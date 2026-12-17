// src/db/conexion.js
// Conexión única a MongoDB con Mongoose: pool configurado, reintentos con espera creciente y logs de eventos
import mongoose from "mongoose";
import { config } from "../config.js";

// Ignora en las consultas los campos que no están en el esquema
mongoose.set("strictQuery", true);

/** Los eventos se enlazan una sola vez, aunque se llame varias veces a conectar() */
let eventosRegistrados = false;

/**
 * Escribe en el log los cambios de estado de la conexión (conexión, error, caída y recuperación).
 * @returns {void}
 */
function registrarEventos() {
    if (eventosRegistrados) return;
    eventosRegistrados = true;

    const conexion = mongoose.connection;
    conexion.on("connected", () => console.log("[mongo] conectado"));
    conexion.on("error", (error) => console.error(`[mongo] error: ${error.message}`));
    conexion.on("disconnected", () => console.warn("[mongo] desconectado"));
    conexion.on("reconnected", () => console.log("[mongo] reconectado"));
}

/**
 * Espera una cantidad de milisegundos.
 * @param {number} ms - Milisegundos.
 * @returns {Promise<void>}
 */
const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/**
 * Conecta con MongoDB (una sola vez: si ya hay conexión no hace nada).
 * Si la primera conexión falla, lo reintenta con una espera que se duplica (1 s, 2 s, 4 s...)
 * hasta `config.mongoReintentos` intentos, y lo muestra en el log sin romper con una excepción por cada fallo.
 * @returns {Promise<typeof mongoose.connection>} Conexión de Mongoose.
 * @throws {Error} Si se agotan los reintentos.
 */
export async function conectar() {
    registrarEventos();
    if (mongoose.connection.readyState === 1) return mongoose.connection;

    for (let intento = 1; intento <= config.mongoReintentos; intento++) {
        try {
            await mongoose.connect(config.mongoUri, {
                dbName: config.mongoDb,
                maxPoolSize: config.mongoMaxPool,
                serverSelectionTimeoutMS: config.mongoTimeoutMs,
            });
            return mongoose.connection;
        } catch (error) {
            if (intento === config.mongoReintentos) {
                throw new Error(`No se pudo conectar con MongoDB tras ${intento} intentos: ${error.message}`, { cause: error });
            }
            const espera = 1000 * 2 ** (intento - 1);
            console.warn(`[mongo] intento ${intento}/${config.mongoReintentos} fallido (${error.message}). Reintento en ${espera / 1000} s`);
            await esperar(espera);
        }
    }
}

/**
 * Devuelve la base de datos nativa ya conectada (la usan los repositorios del P3 hasta que pasen a Mongoose, #8).
 * @returns {import("mongodb").Db}
 * @throws {Error} Si todavía no se ha llamado a conectar().
 */
export function getDb() {
    if (mongoose.connection.readyState !== 1) throw new Error("MongoDB no está conectado: llama antes a conectar().");
    return mongoose.connection.db;
}

/**
 * Devuelve el cliente nativo de MongoDB que usa Mongoose (lo necesita el store de sesiones de connect-mongo).
 * @returns {import("mongodb").MongoClient}
 * @throws {Error} Si todavía no se ha llamado a conectar().
 */
export function getCliente() {
    if (mongoose.connection.readyState !== 1) throw new Error("MongoDB no está conectado: llama antes a conectar().");
    return mongoose.connection.getClient();
}

/**
 * Cierra la conexión con MongoDB (si la hay). La usan SIGINT y SIGTERM.
 * @returns {Promise<void>}
 */
export async function cerrar() {
    await mongoose.connection.close();
}
