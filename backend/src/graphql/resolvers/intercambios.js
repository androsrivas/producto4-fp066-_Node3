// Resolvers de intercambios y de la selección del Dashboard
import * as intercambiosRepo from "../../repositories/intercambios.js";
import * as usuariosRepo from "../../repositories/usuarios.js";
import { errorNoEncontrado, errorValidacion, requerirAuth, requerirAlcance, requerirPermiso } from "../../utils/errores.js";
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
 * Email por el que hay que limitar un listado de intercambios.
 * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
 * @returns {string|undefined} El email de la sesión si el alcance es `own`; undefined si es `any` (admin: sin límite).
 * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión; FORBIDDEN si el rol no puede leer intercambios.
 */
function emailPropio(contexto) {
    const { usuario, alcance } = requerirAlcance(contexto, "intercambio:leer");
    return alcance === "own" ? usuario.email : undefined;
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
         * Un usuario normal solo ve los suyos: se ignora el email que envíe en el filtro.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {{ filtro?: { tipo?: string, email?: string } | null }} args - Filtro opcional.
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object[]>} Intercambios ordenados por fecha.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         * @throws {GraphQLError} FORBIDDEN si el rol no puede leer intercambios.
         */
        intercambios: async (_, { filtro }, contexto) => {
            const propio = emailPropio(contexto);
            return intercambiosRepo.listar({ ...(filtro ?? {}), ...(propio && { email: propio }) });
        },

        /**
         * Lista los intercambios seleccionados en el Dashboard.
         * Un usuario normal solo ve los suyos.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {object} __ - Argumentos (esta operación no tiene).
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<object[]>} Intercambios seleccionados, con su autor.
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         * @throws {GraphQLError} FORBIDDEN si el rol no puede leer intercambios.
         */
        seleccionados: async (_, __, contexto) => {
            const propio = emailPropio(contexto);
            return intercambiosRepo.listarSeleccionados(propio);
        },

        /**
         * Cuenta los intercambios por tipo y por mes con una sola consulta aggregate.
         * Para un usuario normal solo cuenta los suyos.
         * @param {object} _ - Objeto padre (no se usa).
         * @param {object} __ - Argumentos (esta operación no tiene).
         * @param {import("../contexto.js").Contexto} contexto - Contexto de la petición (usuario autenticado).
         * @returns {Promise<{ porTipo: Array<{ tipo: string, total: number }>, porMes: Array<{ mes: string, total: number }> }>}
         * @throws {GraphQLError} UNAUTHENTICATED si no hay sesión iniciada.
         * @throws {GraphQLError} FORBIDDEN si el rol no puede leer intercambios.
         */
        estadisticas: async (_, __, contexto) => {
            const propio = emailPropio(contexto);
            return intercambiosRepo.estadisticas(propio);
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
         * @throws {GraphQLError} FORBIDDEN si un usuario normal usa un email que no es el suyo.
         */
        altaIntercambio: async (_, { input }, contexto) => {
            requerirPermiso(contexto, "intercambio:crear", normalizarIntercambio(input));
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
         * @throws {GraphQLError} FORBIDDEN si el intercambio no es suyo.
         */
        borrarIntercambio: async (_, { id }, contexto) => {
            requerirAuth(contexto);
            // El email del propietario se lee antes de borrar: hace falta para el permiso y para el evento
            const intercambio = await intercambiosRepo.buscarPorId(id);
            if (!intercambio) return false;
            requerirPermiso(contexto, "intercambio:borrar", intercambio);
            const borrado = await intercambiosRepo.borrar(id);
            if (borrado) publicar(EVENTOS.BORRADO, { id: String(intercambio.id) }, intercambio.email);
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
         * @throws {GraphQLError} FORBIDDEN si el intercambio no es suyo.
         */
        seleccionarIntercambio: async (_, { id }, contexto) => {
            requerirAuth(contexto);
            const existente = await intercambiosRepo.buscarPorId(id);
            // NOT_FOUND antes del permiso: con recurso null, puede() deniega y daría FORBIDDEN
            if (!existente) throw errorNoEncontrado("Intercambio");
            requerirPermiso(contexto, "intercambio:seleccionar", existente);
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
         * @throws {GraphQLError} FORBIDDEN si el intercambio no es suyo.
         */
        deseleccionarIntercambio: async (_, { id }, contexto) => {
            requerirAuth(contexto);
            const existente = await intercambiosRepo.buscarPorId(id);
            if (!existente) throw errorNoEncontrado("Intercambio");
            requerirPermiso(contexto, "intercambio:seleccionar", existente);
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