// src/services/auth.js
// Tokens de sesión (JWT) y hash de relleno del login. El hash de las contraseñas lo calcula el modelo Usuario.
import bcrypt from "bcryptjs";
import { RONDAS_BCRYPT } from "../models/Usuario.js";

// Hash de relleno: permite ejecutar bcrypt aunque el usuario no exista y así tardar lo mismo
// (evita descubrir qué emails están registrados midiendo el tiempo de respuesta del login).
export const HASH_FALSO = bcrypt.hashSync("relleno-tiempo-constante", RONDAS_BCRYPT);

/**
 * Genera el hash de una contraseña
 * @param {string} password - Contraseña en claro.
 * @returns {Promise<string>} Hash bcrypt.
 */
export function hashPassword(password) {
    return bcrypt.hash(password, RONDAS_BCRYPT);
}

/**
 * Comprueba una contraseña contra su hash.
 * @param {string} password - Contraseña en claro.
 * @param {string} hash - Hash guardado.
 * @returns {Promise<boolean>} true si coinciden.
 */
export function comprobarPassword(password, hash) {
    return bcrypt.compare(password, hash);
}
