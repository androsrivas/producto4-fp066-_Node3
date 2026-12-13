// src/graphql/contexto.js
// Construye el contexto de Apollo en cada petición: { usuario, req, res } a partir de la sesión.
import * as usuariosRepo from "../repositories/usuarios.js";

/**
 * Contexto que Apollo pasa a todos los resolvers de una petición.
 * @typedef {object} Contexto
 * @property {object|null} usuario - Usuario autenticado (sin passwordHash), o null si no hay sesión válida.
 * @property {import("express").Request} req - Petición HTTP (login y logout usan req.session).
 * @property {import("express").Response} res - Respuesta HTTP (logout borra la cookie).
 */

/**
 * Lee el id de usuario de la sesión (`req.session.usuarioId`) y carga el usuario al que pertenece.
 * Si no hay sesión o el usuario ya no existe, el usuario del contexto es null
 * (la operación se rechaza después con `requerirAuth`, no aquí). Si el usuario ya no existe (sesión huérfana: usuario borrado o seed recargado), se quita `usuarioId` de la sesión para no buscarlo en cada petición.
 * @param {{ req: import("express").Request, res: import("express").Response }} params - Petición y respuesta de Express.
 * @returns {Promise<Contexto>} Contexto con el usuario autenticado o null.
 */
export async function crearContexto({ req, res }) {
    const usuarioId = req.session.usuarioId;
    if (!usuarioId) return { usuario: null, req, res };

    const usuario = await usuariosRepo.buscarPorId(usuarioId);
    if (!usuario) {
        // No se destruye la sesión: login y logout usan req.session en esta misma petición.
        delete req.session.usuarioId;
        return { usuario: null, req, res }; 
    }

    const { passwordHash, ...usuarioSinHash } = usuario;
    return { usuario: usuarioSinHash, req, res };
}
