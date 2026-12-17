// src/auth/sesion.js
// Sesión en el servidor: express-session con el store en MongoDB (connect-mongo)
import session from "express-session";
import MongoStore from "connect-mongo";
import { config } from "../config.js";
import { getCliente } from "../db/conexion.js";

/** Nombre de la cookie de sesión (no se usa el genérico connect.sid, que delata la tecnología) */
const NOMBRE_COOKIE = "tandem.sid";

/** Opciones de la cookie. Se reutilizan al borrarla en el logout: si no coinciden, el navegador no la borra. */
const OPCIONES_COOKIE = {
    httpOnly: true, // JavaScript no puede leerla (un XSS no la roba)
    sameSite: "lax", // no se envía en peticiones POST desde otros dominios (CSRF)
    secure: config.produccion, // solo por HTTPS en producción
};

/**
 * Crea el middleware de sesión. Se llama después de conectar(), porque el store usa el cliente ya conectado.
 * Socket.io (#21) reutiliza esta misma instancia.
 * @returns {import("express").RequestHandler} Middleware de express-session.
 */
export function crearSesion() {
    return session({
        name: NOMBRE_COOKIE,
        secret: config.sessionSecret,
        resave: false, // no reescribe en Mongo la sesión si no ha cambiado
        saveUninitialized: false, // no guarda sesiones vacías (visitantes sin login)
        store: MongoStore.create({ client: getCliente(), dbName: config.mongoDb }),
        cookie: { ...OPCIONES_COOKIE, maxAge: config.sessionMaxAgeMs },
    });
}

/**
 * Inicia la sesión de un usuario. Regenera el id de sesión para evitar la fijación de sesión.
 * @param {import("express").Request} req - Petición HTTP.
 * @param {{ id: string }} usuario - Usuario autenticado.
 * @returns {Promise<void>}
 */
export function iniciarSesion(req, usuario) {
    return new Promise((resolve, reject) => {
        req.session.regenerate((error) => {
            if (error) return reject(error);
            req.session.usuarioId = usuario.id;
            resolve();
        });
    });
}

/**
 * Cierra la sesión: la borra del store (Mongo) y elimina la cookie del navegador.
 * @param {import("express").Request} req - Petición HTTP.
 * @param {import("express").Response} res - Respuesta HTTP (para borrar la cookie).
 * @returns {Promise<void>}
 */
export function cerrarSesion(req, res) {
    return new Promise((resolve, reject) => {
        req.session.destroy((error) => {
            if (error) return reject(error);
            res.clearCookie(NOMBRE_COOKIE, OPCIONES_COOKIE);
            resolve();
        });
    });
}
