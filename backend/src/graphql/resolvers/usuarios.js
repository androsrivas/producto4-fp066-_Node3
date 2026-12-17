// src/graphql/resolvers/usuarios.js
// Resolvers de usuarios y autenticación
import * as usuariosRepo from "../../repositories/usuarios.js";
import * as intercambiosRepo from "../../repositories/intercambios.js";
import bcrypt from "bcryptjs";
import { HASH_FALSO } from "../../services/auth.js";
import { iniciarSesion, cerrarSesion } from "../../auth/sesion.js";
import { errorValidacion, errorNoEncontrado, errorDemasiadosIntentos, requerirAuth, requerirPermiso } from "../../utils/errores.js";
import { crearLimitador } from "../../utils/limiteIntentos.js";
import { config } from "../../config.js";
import { esEmail, longitudEntre, NOMBRE_RE } from "../../utils/validacion.js";
import { EVENTOS, publicar, desconectarSesion, desconectarUsuario } from "../../sockets/index.js";

const ERROR_LOGIN = "Email o contraseña incorrectos";

// Fallos de login por email: tras loginMaxIntentos fallos se bloquea durante la ventana
const limiteLogin = crearLimitador({ max: config.loginMaxIntentos, ventanaMs: config.loginVentanaMs });

// Mismas reglas que el Producto 2 (frontend/js/int_4_usuarios.js); NOMBRE_RE vive en utils/validacion.js
const PASSWORD_MIN = 4;
const PASSWORD_MAX = 30;

/**
 * Valida los datos de alta de un usuario.
 * @param {{ nombre:string, email:string, password:string }} input
 * @throws {import("graphql").GraphQLError} BAD_USER_INPUT indicando el campo que falla.
 */
function validarAlta({ nombre, email, password }) {
    if (!longitudEntre(nombre, 2, 50) || !NOMBRE_RE.test(nombre.trim())) {
        throw errorValidacion("El nombre debe tener entre 2 y 50 caracteres: letras, espacios, punto, apóstrofo o guion.", "nombre");
    }
    if (!esEmail(email)) throw errorValidacion("Introduce un email válido.", "email");
    if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX || /\s/.test(password)) {
        throw errorValidacion(`La contraseña debe tener entre ${PASSWORD_MIN} y ${PASSWORD_MAX} caracteres y no puede llevar espacios.`, "password");
    }
}

/**
 * Resolvers de usuarios y de autenticación (login, logout, alta y borrado).
 * @type {{ Query: object, Mutation: object }}
 */
export const resolversUsuarios = {
    Query: {
        /**
         * Devuelve el usuario autenticado. Firma de un resolver: (padre, argumentos, contexto).
         * @param {object} _ - Objeto padre (no se usa).
         * @param {object} __ - Argumentos (esta operación no tiene).
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {object} Usuario autenticado, sin passwordHash.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        yo: (_, __, contexto) => requerirAuth(contexto),

        /**
         * Lista todos los usuarios (sin contraseña).
         * @param {object} _ - Objeto padre (no se usa).
         * @param {object} __ - Argumentos (esta operación no tiene).
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object[]>} Usuarios ordenados por nombre.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         * @throws {GraphQLError} FORBIDDEN si no es admin.
         */
        usuarios: async (_, __, contexto) => {
            // Sin recurso: el admin tiene "any" y pasa; un usuario normal tiene "usuario:leer:own", pero own sin recurso falla cerrado en puede() -> FORBIDDEN (listar usuarios es solo del admin).
            requerirPermiso(contexto, "usuario:leer");
            return usuariosRepo.listar();
        },
    },
    Mutation: {
        /**
         * Inicia sesión. Es la única operación pública (no exige sesión).
         * Tras `config.loginMaxIntentos` fallos para un mismo email se bloquea durante `config.loginVentanaMs`.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ email: string, password: string }} args - Credenciales.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (req para iniciar la sesión).
         * @returns {Promise<object>} Usuario sin passwordHash (la sesión viaja en la cookie).
         * @throws {GraphQLError} BAD_USER_INPUT si el email o la contraseña no son correctos.
         * @throws {GraphQLError} TOO_MANY_REQUESTS (HTTP 429) si el email está bloqueado por demasiados fallos.
         */
        login: async (_, { email, password }, contexto) => {
            const clave = email.trim().toLowerCase();
            const espera = limiteLogin.segundosRestantes(clave);
            if (espera > 0) throw errorDemasiadosIntentos(espera);

            const usuario = await usuariosRepo.buscarParaLogin(email);
            // bcrypt se ejecuta siempre (con un hash de relleno si no existe el usuario) para tardar lo mismo
            const correcta = usuario ? await usuario.comprobarPassword(password) : await bcrypt.compare(password, HASH_FALSO);
            if (!usuario || !correcta) {
                limiteLogin.registrarFallo(clave);
                throw errorValidacion(ERROR_LOGIN);
            }
            limiteLogin.reiniciar(clave);

            await iniciarSesion(contexto.req, usuario);
            return usuario.toJSON();
        },

        /**
         * Cierra la sesión: la borra de Mongo y elimina la cookie del navegador.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {object} __ - Argumentos (esta operación no tiene).
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario, req y res).
         * @returns {Promise<boolean>} Siempre true si había sesión.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        logout: async (_, __, contexto) => {
            requerirAuth(contexto);
            // El id se lee antes de destruir la sesión: después req.sessionID ya no es el de esta sesión
            const idSesion = contexto.req.sessionID;
            await cerrarSesion(contexto.req, contexto.res);
            // Sin esto, el Dashboard de esta sesión seguiría conectado y recibiendo eventos tras el logout
            desconectarSesion(idSesion);
            return true;
        },

        /**
         * Crea un usuario guardando el hash bcrypt de su contraseña.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ input: { nombre: string, email: string, password: string } }} args - Datos del nuevo usuario.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object>} Usuario creado, sin passwordHash.
         * @throws {GraphQLError} BAD_USER_INPUT si algún dato no es válido o ya existe un usuario con ese email.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         * @throws {GraphQLError} FORBIDDEN si no es admin
         */
        altaUsuario: async (_, { input }, contexto) => {
            requerirPermiso(contexto, "usuario:crear");
            validarAlta(input);

            // La contraseña en claro llega al modelo, cuyo hook de validate la convierte en hash bcrypt
            const usuario = await usuariosRepo.crear({ nombre: input.nombre.trim(), email: input.email, password: input.password, rol: input.rol });
            if (!usuario) throw errorValidacion("Ya existe un usuario con este email.", "email");
            return usuario;
        },

        /**
         * Borra al usuario y, en cascada, todos sus intercambios. Solo admin.
         * Un admin no puede borrarse a sí mismo: se quedaría con una sesión que apunta a un usuario que ya no existe.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ email: string }} args - Email del usuario a borrar.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<boolean>} true si se ha borrado.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión; FORBIDDEN si no es admin.
         * @throws {GraphQLError} BAD_USER_INPUT si el admin intenta borrarse a sí mismo.
         * @throws {GraphQLError} NOT_FOUND si no existe ningún usuario con ese email.
         */
        borrarUsuario: async (_, { email }, contexto) => {
            // Permiso primero (como cambiarRol): un no-admin no puede averiguar qué emails existen
            const usuario = requerirPermiso(contexto, "usuario:borrar");

            // Se normaliza una sola vez: el repo de intercambios no hace trim() y, sin esto,
            // " Laura@tandem.com " borraría al usuario pero dejaría sus intercambios huérfanos.
            const correo = email.trim().toLowerCase();

            // Antes de buscarlo: si es su propio email, existe seguro
            if (correo === usuario.email) {
                throw errorValidacion("No puedes borrar tu propio usuario.", "email");
            }
            
            const borrado = await usuariosRepo.borrarPorEmail(correo);
            if (!borrado) throw errorNoEncontrado("Usuario");

            // Se leen antes los ids: tras el borrado en cascada ya no se pueden saber, y el Dashboard
            // necesita un intercambio:borrado por cada uno para quitarlos de pantalla.
            const aBorrar = await intercambiosRepo.listar({ email: correo });
            await intercambiosRepo.borrarPorEmail(correo);
            for (const intercambio of aBorrar) {
                publicar(EVENTOS.BORRADO, { id: String(intercambio.id) }, correo);
            }
            // El usuario ya no existe: se cierran todos sus sockets (si vuelven a conectar, la sesión huérfana se rechaza)
            desconectarUsuario(correo);
            return true;
        },

        /**
         * Cambia el rol de un usuario. Solo admin.
         * No deja quitar el rol al último admin: la aplicación se quedaría sin nadie que gestione usuarios.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ email: string, rol: "admin"|"usuario" }} args - Email del usuario y nuevo rol (el enum Rol ya llega traducido).
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object>} Usuario con el rol actualizado.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión; FORBIDDEN si no es admin.
         * @throws {GraphQLError} NOT_FOUND si no existe ningún usuario con ese email.
         * @throws {GraphQLError} BAD_USER_INPUT si se intenta quitar el rol al último admin.
         */
        cambiarRol: async (_, { email, rol }, contexto) => {
            // Permiso primero: la acción no depende del recurso y así un no-admin no puede averiguar qué emails existen
            requerirPermiso(contexto, "usuario:cambiarRol");

            const usuario = await usuariosRepo.buscarPorEmail(email);
            if (!usuario) throw errorNoEncontrado("Usuario");

            // Solo cuenta cuando se degrada a un admin (admin -> admin no hace nada)
            // No es atómico: dos admins degradándose a la vez podrían dejar 0. Aceptable con pocos admins.
            if (usuario.rol === "admin" && rol !== "admin" && (await usuariosRepo.contarPorRol("admin")) <= 1) {
                throw errorValidacion("No se puede quitar el rol al último administrador.", "rol");
            }

            const actualizado = await usuariosRepo.cambiarRol(email, rol);
            if (!actualizado) throw errorNoEncontrado("Usuario"); // borrado entre la lectura y la escritura
            // Las rooms (admins) se calcularon al conectar: se desconecta para que al volver entre con las del rol nuevo
            desconectarUsuario(actualizado.email);
            return actualizado;
        },
    },
};
