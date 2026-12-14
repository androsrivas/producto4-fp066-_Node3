// src/config.js
// Lee la configuración del entorno (.env) y falla si falta algo
import "dotenv/config";
import { fileURLToPath } from "node:url";

/**
 * Devuelve el valor de una variable de entorno obligatoria
 * @param {string} name - Nombre de la variable.
 * @returns {string} Valor de la variable.
 * @throws {Error} Si la variable no está definida.
 */
function required(name) {
    const value = process.env[name];
    if (!value)  throw new Error(`Falta la variable de entorno ${name} (revisa el fichero .env)`);
    return value;
}

/** Configuración de la aplicación */
export const config = {
    port: Number(process.env.PORT) || 4000,
    mongoUri: required("MONGODB_URI"),
    mongoDb: process.env.MONGODB_DB || "tandem",
    // Certificado y clave para HTTPS. Si los ficheros no existen, el servidor arranca en HTTP.
    httpsClave: process.env.HTTPS_KEY || fileURLToPath(new URL("../certs/key.pem", import.meta.url)),
    httpsCert: process.env.HTTPS_CERT || fileURLToPath(new URL("../certs/cert.pem", import.meta.url)),
    // Pool de conexiones de Mongoose, tiempo máximo para encontrar el servidor y reintentos de la primera conexión
    mongoMaxPool: Number(process.env.MONGODB_MAX_POOL) || 10,
    mongoTimeoutMs: Number(process.env.MONGODB_TIMEOUT_MS) || 5000,
    mongoReintentos: Number(process.env.MONGODB_REINTENTOS) || 5,
    // Secreto con el que express-session firma la cookie de sesión
    sessionSecret: required("SESSION_SECRET"),
    // Duración de la sesión (cookie y documento en Mongo)
    sessionMaxAgeMs: (Number(process.env.SESSION_MAX_AGE_MIN) || 120) * 60 * 1000,
    // En producción (NODE_ENV=production) los errores no revelan detalles internos
    produccion: process.env.NODE_ENV === "production",
    // Orígenes permitidos por CORS, separados por comas. Vacío = cualquier origen (solo desarrollo).
    corsOrigenes: (process.env.CORS_ORIGIN || "").split(",").map((o) => o.trim()).filter(Boolean),
    // Límite de intentos de login fallidos por email
    loginMaxIntentos: Number(process.env.LOGIN_MAX_INTENTOS) || 5,
    loginVentanaMs: (Number(process.env.LOGIN_VENTANA_MIN) || 15) * 60 * 1000,
};
