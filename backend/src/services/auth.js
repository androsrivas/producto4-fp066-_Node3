// src/services/auth.js
// Tokens de sesión (JWT) y hash de relleno del login. El hash de las contraseñas lo calcula el modelo Usuario.
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { RONDAS_BCRYPT } from "../models/Usuario.js";

// Hash de relleno: permite ejecutar bcrypt aunque el usuario no exista y así tardar lo mismo
// (evita descubrir qué emails están registrados midiendo el tiempo de respuesta del login).
export const HASH_FALSO = bcrypt.hashSync("relleno-tiempo-constante", RONDAS_BCRYPT);

/**
 * Firma un JWT con el id del usuario en `sub`.
 * @param {{ id: string, email: string }} usuario
 * @returns {string} Token.
 */
export function firmarToken(usuario) {
    return jwt.sign(
        { sub: usuario.id, email: usuario.email }, // payload, lo que viaja dentro del token
        config.jwtSecret, // clave con la que se firma
        { expiresIn: config.jwtExpires }, // caducidad ("2h")
    );
}

/**
 * Verifica un JWT.
 * @param {string} token
 * @returns {object|null} El contenido del token, o null si es inválido o ha caducado.
 */
export function verificarToken(token) {
    try {
        return jwt.verify(token, config.jwtSecret);
    } catch {
        return null;
    }
}