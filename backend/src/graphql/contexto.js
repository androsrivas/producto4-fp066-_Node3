// src/graphql/contexto.js
// Construye el contexto de Apollo en cada petición: { usuario } a partir del JWT.
import { verificarToken } from "../services/auth.js";
import * as usuariosRepo from "../repositories/usuarios.js";

/**
 * Contexto que Apollo pasa a todos los resolvers de una petición.
 * @typedef {object} Contexto
 * @property {object|null} usuario - Usuario autenticado (sin passwordHash), o null si no hay un token válido.
 */

/**
 * Lee el JWT de la cabecera `Authorization: Bearer <token>` y carga el usuario al que pertenece.
 * Si falta, está mal formado, ha caducado o el usuario ya no existe, el usuario del contexto es null
 * (la operación se rechaza después con `requerirAuth`, no aquí).
 * @param {{ req: import("express").Request }} params - Petición HTTP de Express.
 * @returns {Promise<Contexto>} Contexto con el usuario autenticado o null.
 */
export async function crearContexto({ req }) {
    const cabecera = req.headers.authorization ?? "";
    if (!cabecera.startsWith("Bearer ")) {
        return { usuario: null };
    }
    const token = cabecera.slice(7);
    
    const payload = verificarToken(token);
    if (!payload) return { usuario: null };
    
    const usuario = await usuariosRepo.buscarPorId(payload.sub);
    if (!usuario) return { usuario: null };

    const { passwordHash, ...usuarioSinHash } = usuario;
    return { usuario: usuarioSinHash };
}