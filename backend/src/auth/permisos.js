// src/auth/permisos.js
// Matriz de permisos por rol (contrato del README, «Roles y permisos»). Es el único sitio donde se definen.

/**
 * Permisos de cada rol, con la forma `recurso:acción:alcance`.
 * El alcance es `any` (cualquiera) u `own` (solo lo propio). `*` en lugar de `recurso:acción` vale para todo.
 * Añadir un permiso nuevo solo requiere tocar esta tabla.
 * @type {Readonly<Record<string, readonly string[]>>}
 */
export const PERMISOS = Object.freeze({
    admin: Object.freeze(["*:any"]),
    usuario: Object.freeze([
        "intercambio:crear:own",
        "intercambio:leer:own",
        "intercambio:borrar:own",
        "intercambio:seleccionar:own",
        "usuario:leer:own",
    ]),
});

/**
 * Alcance con el que un rol puede hacer una acción.
 * Si el rol tiene la acción con los dos alcances, gana `any`.
 * @param {string|undefined} rol - Rol tal como se guarda en Mongo: "admin" o "usuario".
 * @param {string} accion - `recurso:acción`, sin alcance (p. ej. "intercambio:borrar").
 * @returns {"any"|"own"|null} null si el rol no existe o no tiene esa acción.
 */
export function alcanceDe(rol, accion) {
    const permisos = Object.hasOwn(PERMISOS, rol) ? PERMISOS[rol] : [];
    let alcance = null;
    for (const permiso of permisos) {
        const separador = permiso.lastIndexOf(":");
        const patron = permiso.slice(0, separador);
        if (patron !== "*" && patron !== accion) continue;
        if (permiso.slice(separador + 1) === "any") return "any";
        alcance = "own";
    }
    return alcance;
}

/**
 * Comprueba si un usuario puede hacer una acción, opcionalmente sobre un recurso concreto.
 * Con alcance `own` y recurso, el recurso tiene que ser suyo (`recurso.email === usuario.email`).
 * Sin recurso, solo comprueba que el rol tenga la acción: entonces el resolver debe limitar la consulta a lo propio con `alcanceDe` (p. ej. forzar el email del filtro en los listados).
 * @param {{ email: string, rol?: string }|null|undefined} usuario - Usuario de la sesión.
 * @param {string} accion - `recurso:acción`, sin alcance (p. ej. "intercambio:borrar").
 * @param {{ email?: string }|null} [recurso] - Intercambio o usuario sobre el que se actúa.
 * @returns {boolean} true si tiene permiso.
 */
export function puede(usuario, accion, recurso) {
    if (!usuario) return false;
    const alcance = alcanceDe(usuario.rol, accion);
    if (alcance === "any") return true;
    if (alcance !== "own") return false;
    if (recurso === undefined) return true;
    return Boolean(usuario.email) && recurso?.email === usuario.email;
}
