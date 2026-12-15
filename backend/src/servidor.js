// src/servidor.js
// Crea el servidor HTTP o HTTPS según haya certificados. Aparte de index.js para que Socket.io
// (#21) reciba el mismo objeto `server` y comparta el puerto con Express.
import { createServer as crearHttp } from "node:http";
import { createServer as crearHttps } from "node:https";
import { existsSync, readFileSync } from "node:fs";
import { config } from "./config.js";

/**
 * Indica si hay certificado y clave para servir por HTTPS.
 * @returns {boolean}
 */
export const hayCertificados = () => existsSync(config.httpsClave) && existsSync(config.httpsCert);

/**
 * Crea el servidor para la aplicación de Express.
 * Con `certs/key.pem` y `certs/cert.pem` (o las rutas de HTTPS_KEY y HTTPS_CERT) sirve por HTTPS; sin ellos,
 * por HTTP: así arranca en CodeSandbox y Render, que ya ponen HTTPS delante (proxy).
 * @param {import("express").Express} app - Aplicación de Express.
 * @returns {{ server: import("node:http").Server, seguro: boolean }} El servidor y si es HTTPS.
 */
export function crearServidor(app) {
    if (!hayCertificados()) return { server: crearHttp(app), seguro: false };

    const opciones = { key: readFileSync(config.httpsClave), cert: readFileSync(config.httpsCert) };
    return { server: crearHttps(opciones, app), seguro: true };
}
