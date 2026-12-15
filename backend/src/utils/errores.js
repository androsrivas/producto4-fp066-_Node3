// src/utils/errores.js
// Errores GraphQL con un código en extensions.code para que el cliente pueda distinguirlos.
import { GraphQLError } from "graphql";
import { alcanceDe, puede } from "../auth/permisos.js";

/**
 * Error de datos de entrada no válidos.
 * @param {string} mensaje
 * @param {string} [campo] - Campo que ha fallado.
 * @returns {GraphQLError}
 */
export function errorValidacion(mensaje, campo) {
    return new GraphQLError(mensaje, { extensions: { code: "BAD_USER_INPUT", campo } });
}

/**
 * Error de recurso inexistente.
 * @param {string} recurso - Por ejemplo "Usuario" o "Intercambio".
 * @returns {GraphQLError}
 */
export function errorNoEncontrado(recurso) {
    return new GraphQLError(`${recurso} no encontrado`, { extensions: { code: "NOT_FOUND" } });
}

/**
 * Error por demasiados intentos (p. ej. login fallido muchas veces).
 * @param {number} segundos - Segundos que faltan para poder reintentar.
 * @returns {GraphQLError}
 */
export function errorDemasiadosIntentos(segundos) {
    const minutos = Math.ceil(segundos / 60);
    return new GraphQLError(
        `Demasiados intentos fallidos. Prueba de nuevo en ${minutos} minuto${minutos === 1 ? "" : "s"}.`,
        { extensions: { code: "TOO_MANY_REQUESTS", http: { status: 429 }, reintentarEnSegundos: segundos } },
    );
}

/**
 * Error de permisos: hay sesión, pero el rol no puede hacer esa acción o no sobre ese recurso.
 * @returns {GraphQLError}
 */
export function errorProhibido() {
    return new GraphQLError("No tienes permiso para realizar esta operación.", { extensions: { code: "FORBIDDEN", http: { status: 403 } } });
}

/**
 * Comprueba que la petición viene de un usuario autenticado.
 * @param {{ usuario: object|null }} contexto - Contexto de Apollo (ver graphql/contexto.js).
 * @returns {object} El usuario autenticado.
 * @throws {GraphQLError} UNAUTHENTICATED si no hay usuario.
 */
export function requerirAuth(contexto) {
    if (!contexto.usuario) {
        throw new GraphQLError("Debes iniciar sesión para realizar esta operación.", { extensions: { code: "UNAUTHENTICATED", http: { status: 401 } } });
    }
    return contexto.usuario;
}

/**
 * Comprueba que hay sesión y que el usuario tiene permiso para la acción (matriz de auth/permisos.js).
 * @param {{ usuario: object|null }} contexto - Contexto de Apollo (ver graphql/contexto.js).
 * @param {string} accion - `recurso:acción`, sin alcance (p. ej. "intercambio:borrar").
 * @param {{ email?: string }|null} [recurso] - Intercambio o usuario sobre el que se actúa. Con alcance `own`, tiene que ser suyo.
 * @returns {object} El usuario autenticado.
 * @throws {GraphQLError} UNAUTHENTICATED si no hay usuario; FORBIDDEN si no tiene permiso.
 */
export function requerirPermiso(contexto, accion, recurso) {
    const usuario = requerirAuth(contexto);
    if (!puede(usuario, accion, recurso)) throw errorProhibido();
    return usuario;
}

/**
 * Para los listados: comprueba que hay sesión y que el rol tiene la acción, y devuelve con qué alcance.
 * Con alcance `own`, el resolver tiene que limitar la consulta al email de la sesión.
 * @param {{ usuario: object|null }} contexto - Contexto de Apollo (ver graphql/contexto.js).
 * @param {string} accion - `recurso:acción`, sin alcance (p. ej. "intercambio:leer").
 * @returns {{ usuario: object, alcance: "any"|"own" }} El usuario autenticado y su alcance.
 * @throws {GraphQLError} UNAUTHENTICATED si no hay usuario; FORBIDDEN si el rol no tiene la acción.
 */
export function requerirAlcance(contexto, accion) {
    const usuario = requerirAuth(contexto);
    const alcance = alcanceDe(usuario.rol, accion);
    if (!alcance) throw errorProhibido();
    return { usuario, alcance };
}

/**
 * Crea la función que Apollo usa para dar forma a cada error antes de enviarlo al cliente.
 * Los errores previstos (BAD_USER_INPUT, NOT_FOUND, UNAUTHENTICATED...) pasan tal cual.
 * Los errores inesperados (INTERNAL_SERVER_ERROR: fallo de Mongo, bug...) se registran
 * en el servidor y, en producción, el cliente solo recibe un mensaje genérico, para no
 * filtrar rutas, nombres de colecciones ni datos de conexión.
 * @param {boolean} produccion - true si el servidor corre en producción.
 * @returns {(formateado: object, error: unknown) => object} Función para la opción formatError de Apollo.
 */
export function crearFormatearError(produccion) {
    return (formateado, error) => {
        if (formateado.extensions?.code !== "INTERNAL_SERVER_ERROR") return formateado;

        console.error("Error interno:", error);
        if (!produccion) return formateado;

        return { message: "Error interno del servidor", extensions: { code: "INTERNAL_SERVER_ERROR" } };
    };
}
