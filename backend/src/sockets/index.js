// src/sockets/index.js
// Servidor Socket.io: namespace /intercambios, protegido con la sesión de Express (README, "Eventos Socket.io").
// Aquí solo se abre el canal y se reparte a las rooms; quien guarda un cambio en Mongo es quien llama a publicar().
import { Server } from "socket.io";
import { config } from "../config.js";
import * as usuariosRepo from "../repositories/usuarios.js";

/** Namespace al que se conecta el frontend. */
export const NAMESPACE = "/intercambios";

/** Eventos que se publican (el payload de cada uno está en el README). */
export const EVENTOS = Object.freeze({
    CREADO: "intercambio:creado",
    BORRADO: "intercambio:borrado",
    SELECCIONADO: "intercambio:seleccionado",
    DESELECCIONADO: "intercambio:deseleccionado",
});

/** Room de un usuario. Un intercambio guarda el email de su propietario, así que se usa el email. */
export const roomDeUsuario = (email) => `user:${email}`;
/** Room a la que entran todos los administradores. */
export const ROOM_ADMINS = "admins";

/** Room de una sesión concreta (una cookie). Sirve para desconectar solo esa sesión en el logout. */
export const roomDeSesion = (idSesion) => `sesion:${idSesion}`;

/** @type {import("socket.io").Server|null} */
let io = null;

/**
 * Engancha Socket.io al servidor HTTP(S) y protege el namespace con la sesión de Express.
 * - Reutiliza el middleware de sesión (`io.engine.use`): lee la misma cookie que /graphql.
 * - Rechaza la conexión (`connect_error` con message "UNAUTHENTICATED") si no hay sesión válida.
 * - Cada cliente entra en la room `user:<email>`, en `sesion:<id de sesión>` y, si es admin, también en `admins`.
 * - Las rooms se calculan al conectar: si cambian la sesión o el rol, hay que desconectar el socket (ver desconectarSesion y desconectarUsuario).
 *
 * @param {import("node:http").Server} server - El mismo servidor que usa Express (comparten puerto).
 * @param {import("express").RequestHandler} sesion - Middleware de sesión (auth/sesion.js).
 * @param {{ buscarUsuario?: (id:string) => Promise<object|null> }} [opciones] - `buscarUsuario` solo se cambia en las pruebas.
 * @returns {import("socket.io").Server} La instancia de Socket.io.
 */
export function iniciarSockets(server, sesion, { buscarUsuario = usuariosRepo.buscarPorId } = {}) {
    io = new Server(server, {
        // En producción el frontend se sirve desde este mismo servidor (mismo origen): no hace falta CORS.
        cors: !config.produccion && config.corsOrigenes.length ? { origin: config.corsOrigenes, credentials: true } : undefined,
    });
    io.engine.use(sesion);

    const nsp = io.of(NAMESPACE);

    nsp.use(async (socket, siguiente) => {
        const usuarioId = socket.request.session?.usuarioId;
        if (!usuarioId) return siguiente(new Error("UNAUTHENTICATED"));

        try {
            const usuario = await buscarUsuario(usuarioId);
            if (!usuario) return siguiente(new Error("UNAUTHENTICATED")); // sesión huérfana (usuario borrado)
            socket.data.usuario = { id: String(usuario.id), email: usuario.email, rol: usuario.rol };
            siguiente();
        } catch (error) {
            console.error("Socket.io: no se ha podido comprobar la sesión", error);
            siguiente(new Error("INTERNAL_SERVER_ERROR"));
        }
    });

    nsp.on("connection", (socket) => {
        const { email, rol } = socket.data.usuario;
        socket.join(roomDeUsuario(email));
        socket.join(roomDeSesion(socket.request.sessionID));
        if (rol === "admin") socket.join(ROOM_ADMINS);
    });

    return io;
}

/**
 * Publica un evento al propietario del intercambio y a los administradores.
 * Se llama DESPUÉS de guardar en Mongo, nunca antes. Si Socket.io no está iniciado (p. ej. en el seed) no hace nada.
 *
 * @param {string} evento - Uno de EVENTOS.
 * @param {object} payload - El intercambio completo (creado) o `{ id }` (resto).
 * @param {string} emailPropietario - Email del propietario del intercambio.
 * @returns {void}
 */
export function publicar(evento, payload, emailPropietario) {
    io?.of(NAMESPACE).to([roomDeUsuario(emailPropietario), ROOM_ADMINS]).emit(evento, payload);
}

/**
 * Desconecta los sockets abiertos con una sesión. Se llama en el logout: sin esto, la pestaña seguiría
 * recibiendo eventos aunque la sesión ya no exista. El cliente recibe `disconnect` con motivo "io server disconnect".
 * @param {string} idSesion - `req.sessionID` de la sesión que se cierra.
 * @returns {void}
 */
export function desconectarSesion(idSesion) {
    if (idSesion) io?.of(NAMESPACE).in(roomDeSesion(idSesion)).disconnectSockets();
}

/**
 * Desconecta todos los sockets de un usuario (todas sus sesiones). Se llama al borrarlo y al cambiarle el rol:
 * sus rooms (`admins`) se calcularon al conectar y ya no son válidas. Si sigue teniendo sesión, el cliente
 * puede volver a conectar (`socket.connect()`) y entra con las rooms nuevas.
 * @param {string} email - Email del usuario.
 * @returns {void}
 */
export function desconectarUsuario(email) {
    if (email) io?.of(NAMESPACE).in(roomDeUsuario(email)).disconnectSockets();
}

/**
 * Cierra Socket.io (y el servidor HTTP que tiene debajo). Se usa al apagar el servidor y en las pruebas.
 * @returns {Promise<void>}
 */
export async function cerrarSockets() {
    if (!io) return;
    const actual = io;
    io = null;
    await actual.close();
}
