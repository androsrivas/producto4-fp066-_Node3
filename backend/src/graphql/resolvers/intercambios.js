// Resolvers de intercambios y de la selección del Dashboard
import * as intercambiosRepo from "../../repositories/intercambios.js";
import * as usuariosRepo from "../../repositories/usuarios.js";
import { errorNoEncontrado, errorValidacion, requerirAuth } from "../../utils/errores.js";
import { esEmail, esFecha, longitudEntre } from "../../utils/validacion.js";
import { EVENTOS, publicar } from "../../sockets/index.js";

/**
 * Valida los datos de alta de un intercambio.
 * El tipo no se comprueba aquí: el enum TipoIntercambio del esquema ya rechaza valores no válidos.
 * @param {{ titulo:string, email:string, fecha:string, descripcion:string }} datos
 * @throws {GraphQLError} BAD_USER_INPUT si algún campo no es válido o el email no existe.
 */
async function validarIntercambio({ titulo, email, fecha, descripcion }) {
    if (!longitudEntre(titulo, 3, 100)) {
        throw errorValidacion("El título debe tener entre 3 y 100 caracteres.", "titulo");
    }
    if (!esEmail(email)) {
        throw errorValidacion("Introduce un email válido.", "email");
    }
    if (!esFecha(fecha)) {
        throw errorValidacion("La fecha debe tener el formato AAAA-MM-DD.", "fecha");
    }
    if (!longitudEntre(descripcion, 1, 500)) {
        throw errorValidacion("La descripción debe tener entre 1 y 500 caracteres.", "descripcion");
    }
    if (!(await usuariosRepo.buscarPorEmail(email))) {
        throw errorValidacion("No existe ningún usuario con ese email.", "email");
    }
}

/**
 * Limpia los datos antes de guardarlos: quita espacios laterales y pasa el email a minúsculas,
 * igual que hace el repositorio de usuarios, para que los filtros y el borrado en cascada lo encuentren.
 * @param {{ titulo:string, email:string, fecha:string, descripcion:string, tipo:string }} datos
 * @returns {{ titulo:string, email:string, fecha:string, descripcion:string, tipo:string }}
 */
function normalizarIntercambio(datos) {
    return {
        ...datos,
        titulo: datos.titulo.trim(),
        email: datos.email.trim().toLowerCase(),
        descripcion: datos.descripcion.trim(),
    };
}

/**
 * Resolvers de intercambios, de la selección del Dashboard, de las estadísticas y del campo `autor`.
 * @type {{ Query: object, Mutation: object, Intercambio: object }}
 */
export const resolversIntercambios = {
    Query: {
        /**
         * Lista los intercambios (cada uno con su autor), opcionalmente filtrados por tipo y/o email.
         * El filtro es null si no se envía; el repositorio espera un objeto vacío.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ filtro?: { tipo?: string, email?: string } | null }} args - Filtro opcional.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object[]>} Intercambios ordenados por fecha.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        intercambios: async (_, { filtro }, contexto) => {
            requerirAuth(contexto);
            return intercambiosRepo.listar(filtro ?? {});
        },

        /**
         * Lista los intercambios seleccionados en el Dashboard.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {object} __ - Argumentos (esta operación no tiene).
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object[]>} Intercambios seleccionados, con su autor.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        seleccionados: async (_, __, contexto) => {
            requerirAuth(contexto);
            return intercambiosRepo.listarSeleccionados();
        },

        /**
         * Cuenta los intercambios por tipo y por mes con una sola consulta aggregate.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {object} __ - Argumentos (esta operación no tiene).
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<{ porTipo: Array<{ tipo: string, total: number }>, porMes: Array<{ mes: string, total: number }> }>}
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        estadisticas: async (_, __, contexto) => {
            requerirAuth(contexto);
            return intercambiosRepo.estadisticas();
        },
    },

    Mutation: {
        /**
         * Crea un intercambio. El email debe ser el de un usuario existente.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ input: { titulo: string, email: string, fecha: string, descripcion: string, tipo: string } }} args - Datos del intercambio.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object>} Intercambio creado.
         * @throws {GraphQLError} BAD_USER_INPUT si algún dato no es válido o el email no pertenece a ningún usuario.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        altaIntercambio: async (_, { input }, contexto) => {
            requerirAuth(contexto);
            await validarIntercambio(input);
            const intercambio = await intercambiosRepo.crear(normalizarIntercambio(input));
            publicar(EVENTOS.CREADO, intercambio, intercambio.email); // después de guardar en Mongo
            return intercambio;
        },

        /**
         * Borra un intercambio (y, si estaba seleccionado, desaparece de la selección).
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ id: string }} args - Id del intercambio.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<boolean>} true si existía y se ha borrado; false si no existe o el id no es válido.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        borrarIntercambio: async (_, { id }, contexto) => {
            requerirAuth(contexto);
            // El email del propietario hay que leerlo antes de borrar: después ya no existe el documento
            const existente = await intercambiosRepo.buscarPorId(id);
            const borrado = await intercambiosRepo.borrar(id);
            if (borrado && existente) publicar(EVENTOS.BORRADO, { id: String(existente.id) }, existente.email);
            return borrado;
        },

        /**
         * Marca un intercambio como seleccionado en el Dashboard.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ id: string }} args - Id del intercambio.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object>} Intercambio actualizado.
         * @throws {GraphQLError} NOT_FOUND si el intercambio no existe.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        seleccionarIntercambio: async (_, { id }, contexto) => {
            requerirAuth(contexto);
            const intercambio = await intercambiosRepo.seleccionar(id);
            if (!intercambio) throw errorNoEncontrado("Intercambio");
            publicar(EVENTOS.SELECCIONADO, { id: String(intercambio.id) }, intercambio.email);
            return intercambio;
        },

        /**
         * Quita un intercambio de la selección del Dashboard.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ id: string }} args - Id del intercambio.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object>} Intercambio actualizado.
         * @throws {GraphQLError} NOT_FOUND si el intercambio no existe.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         */
        deseleccionarIntercambio: async (_, { id }, contexto) => {
            requerirAuth(contexto);
            const intercambio = await intercambiosRepo.deseleccionar(id);
            if (!intercambio) throw errorNoEncontrado("Intercambio");
            publicar(EVENTOS.DESELECCIONADO, { id: String(intercambio.id) }, intercambio.email);
            return intercambio;
        },
    },

    // Resolver de campo: los listados ya traen el autor unido con $lookup (una sola consulta).
    // Solo si el intercambio viene sin autor (p. ej. recién creado o seleccionado) se busca por email.
    // Usuario no tiene passwordHash en el esquema, así que no se expone aunque el repositorio lo devuelva.
    Intercambio: {
        /**
         * Autor de un intercambio. Los listados ya lo traen unido con $lookup; si viene sin autor
         * (p. ej. recién creado o seleccionado) se busca por email.
         * @param {{ autor?: object, email: string }} intercambio - Intercambio padre.
         * @returns {object|null|Promise<object|null>} Usuario autor, o null si ya no existe.
         */
        autor: (intercambio) => intercambio.autor ?? usuariosRepo.buscarPorEmail(intercambio.email),
    },
};