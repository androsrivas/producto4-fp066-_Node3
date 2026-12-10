// src/graphql/resolvers/usuarios.js
// Resolvers de usuarios y autenticación
import * as usuariosRepo from "../../repositories/usuarios.js";
import * as intercambiosRepo from "../../repositories/intercambios.js";
import { comprobarPassword, hashPassword, HASH_FALSO } from "../../services/auth.js";
import { iniciarSesion, cerrarSesion } from "../../auth/sesion.js";
import { errorValidacion, errorNoEncontrado, errorDemasiadosIntentos, requerirAuth } from "../../utils/errores.js";
import { crearLimitador } from "../../utils/limiteIntentos.js";
import { config } from "../../config.js";
import { esEmail, longitudEntre } from "../../utils/validacion.js";

const ERROR_LOGIN = "Email o contraseña incorrectos";

// Fallos de login por email: tras loginMaxIntentos fallos se bloquea durante la ventana
const limiteLogin = crearLimitador({ max: config.loginMaxIntentos, ventanaMs: config.loginVentanaMs });

// Mismas reglas que el Producto 2 (frontend/js/int_4_usuarios.js)
// Letras (con tildes), espacios, punto, apóstrofo y guion. Debe empezar por letra.
const NOMBRE_RE = /^\p{L}[\p{L} .'-]*$/u;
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
         */
        usuarios: async (_, __, contexto) => {
            requerirAuth(contexto);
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

            const usuario = await usuariosRepo.buscarPorEmail(email);
            // bcrypt se ejecuta siempre (con un hash de relleno si no existe el usuario) para tardar lo mismo
            const correcta = await comprobarPassword(password, usuario?.passwordHash ?? HASH_FALSO);
            if (!usuario || !correcta) {
                limiteLogin.registrarFallo(clave);
                throw errorValidacion(ERROR_LOGIN);
            }
            limiteLogin.reiniciar(clave);

            await iniciarSesion(contexto.req, usuario);
            const { passwordHash, ...usuarioSinHash } = usuario;
            return usuarioSinHash;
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
            await cerrarSesion(contexto.req, contexto.res);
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
         */
        altaUsuario: async (_, { input }, contexto) => {
            requerirAuth(contexto);
            validarAlta(input);

            const passwordHash = await hashPassword(input.password);
            const usuario = await usuariosRepo.crear({ nombre: input.nombre.trim(), email: input.email, passwordHash });
            if (!usuario) throw errorValidacion("Ya existe un usuario con este email.", "email");
            return usuario;
        },

        /**
         * Borra al usuario y, en cascada, todos sus intercambios.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ email: string }} args - Email del usuario a borrar.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<boolean>} true si se ha borrado.
         * @throws {GraphQLError} NOT_FOUND si no existe ningún usuario con ese email.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        borrarUsuario: async (_, { email }, contexto) => {
            requerirAuth(contexto);

            // Se normaliza una sola vez: el repo de intercambios no hace trim() y, sin esto,
            // " Laura@tandem.com " borraría al usuario pero dejaría sus intercambios huérfanos.
            const correo = email.trim().toLowerCase();

            const borrado = await usuariosRepo.borrarPorEmail(correo);
            if (!borrado) throw errorNoEncontrado("Usuario");

            await intercambiosRepo.borrarPorEmail(correo);
            return true;
        },
    },
};
