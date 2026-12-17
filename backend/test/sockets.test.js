// test/sockets.test.js
// Pruebas del servidor Socket.io con una sesión en memoria y sin MongoDB. Se lanzan con: npm test
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import session from "express-session";
import { io as conectarCliente } from "socket.io-client";

// config.js exige estas variables al importarse; las pruebas no usan MongoDB, así que valen valores de relleno
process.env.MONGODB_URI ??= "mongodb://localhost:27017/prueba";
process.env.SESSION_SECRET ??= "prueba";
const { EVENTOS, NAMESPACE, cerrarSockets, desconectarSesion, desconectarUsuario, iniciarSockets, publicar } = await import("../src/sockets/index.js");

const usuarios = {
    ana: { id: "1", email: "ana@t.com", rol: "usuario" },
    pere: { id: "2", email: "pere@t.com", rol: "usuario" },
    laura: { id: "3", email: "laura@t.com", rol: "admin" },
};

let server;
let url;

before(async () => {
    const app = express();
    const sesion = session({ secret: "prueba", resave: false, saveUninitialized: false });
    app.use(sesion);
    // Ruta de prueba que hace de login: guarda el id en la sesión y devuelve la cookie
    app.get("/entrar/:id", (req, res) => {
        req.session.usuarioId = req.params.id;
        res.json({ ok: true, sesion: req.sessionID });
    });
    server = createServer(app);
    iniciarSockets(server, sesion, {
        buscarUsuario: async (id) => Object.values(usuarios).find((u) => u.id === id) ?? null,
    });
    await new Promise((resolve) => server.listen(0, resolve));
    url = `http://localhost:${server.address().port}`;
});

after(async () => {
    await cerrarSockets();
});

/** Devuelve la cookie de sesión de ese usuario (o "" si no hay login). */
async function cookieDe(id) {
    if (!id) return "";
    const respuesta = await fetch(`${url}/entrar/${id}`);
    return respuesta.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
}

/** Conecta un cliente al namespace y espera a estar dentro (o al error de conexión). */
function conectar(id) {
    return new Promise((resolve) => {
        cookieDe(id).then((cookie) => {
            const cliente = conectarCliente(url + NAMESPACE, {
                extraHeaders: cookie ? { cookie } : {},
                transports: ["polling"], // las cookies solo se envían con polling desde Node
                reconnection: false,
            });
            cliente.on("connect", () => resolve({ cliente }));
            cliente.on("connect_error", (error) => {
                cliente.close();
                resolve({ error });
            });
        });
    });
}

/** Recoge los eventos que recibe un cliente. */
function escuchar(cliente) {
    const recibidos = [];
    for (const evento of Object.values(EVENTOS)) cliente.on(evento, (payload) => recibidos.push([evento, payload]));
    return recibidos;
}

const esperar = (ms = 100) => new Promise((resolve) => setTimeout(resolve, ms));

describe("conexión", () => {
    it("rechaza con UNAUTHENTICATED si no hay sesión", async () => {
        const { error } = await conectar(null);
        assert.equal(error?.message, "UNAUTHENTICATED");
    });

    it("rechaza una sesión de un usuario que ya no existe", async () => {
        const { error } = await conectar("999");
        assert.equal(error?.message, "UNAUTHENTICATED");
    });

    it("acepta una sesión válida", async () => {
        const { cliente, error } = await conectar("1");
        assert.equal(error, undefined);
        cliente.close();
    });
});

describe("reparto de eventos", () => {
    it("lo reciben el propietario y los admins, y nadie más", async () => {
        const { cliente: ana } = await conectar("1");
        const { cliente: pere } = await conectar("2");
        const { cliente: laura } = await conectar("3");
        const deAna = escuchar(ana);
        const dePere = escuchar(pere);
        const deLaura = escuchar(laura);

        publicar(EVENTOS.CREADO, { id: "a1", titulo: "Inglés" }, "ana@t.com");
        await esperar();

        assert.deepEqual(deAna, [[EVENTOS.CREADO, { id: "a1", titulo: "Inglés" }]]);
        assert.deepEqual(deLaura, [[EVENTOS.CREADO, { id: "a1", titulo: "Inglés" }]]);
        assert.deepEqual(dePere, []);
        [ana, pere, laura].forEach((c) => c.close());
    });

    it("un admin que además es el propietario lo recibe una sola vez", async () => {
        const { cliente: laura } = await conectar("3");
        const recibidos = escuchar(laura);
        publicar(EVENTOS.BORRADO, { id: "x" }, "laura@t.com");
        await esperar();
        assert.equal(recibidos.length, 1);
        laura.close();
    });

    it("publicar sin clientes conectados no falla", () => {
        assert.doesNotThrow(() => publicar(EVENTOS.SELECCIONADO, { id: "z" }, "nadie@t.com"));
    });
});

/** Conecta un cliente y devuelve también el id de su sesión. */
async function conectarConSesion(id) {
    const respuesta = await fetch(`${url}/entrar/${id}`);
    const { sesion } = await respuesta.json();
    const cookie = respuesta.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    const cliente = conectarCliente(url + NAMESPACE, { extraHeaders: { cookie }, transports: ["polling"], reconnection: false });
    await new Promise((resolve) => cliente.on("connect", resolve));
    return { cliente, sesion };
}

/** Espera a que el servidor desconecte al cliente y devuelve el motivo. */
const desconexion = (cliente) => new Promise((resolve) => cliente.on("disconnect", resolve));

describe("desconexión al cerrar sesión, borrar o cambiar el rol", () => {
    it("desconectarSesion cierra solo esa sesión y deja de recibir eventos", async () => {
        const a = await conectarConSesion("1");
        const b = await conectarConSesion("1"); // el mismo usuario en otro navegador
        const deA = escuchar(a.cliente);
        const motivo = desconexion(a.cliente);

        desconectarSesion(a.sesion);
        assert.equal(await motivo, "io server disconnect");

        publicar(EVENTOS.CREADO, { id: "s1" }, "ana@t.com");
        await esperar();
        assert.deepEqual(deA, []);
        assert.equal(b.cliente.connected, true); // la otra sesión sigue
        b.cliente.close();
    });

    it("desconectarUsuario cierra todas las sesiones de ese usuario y no las de otros", async () => {
        const a = await conectarConSesion("1");
        const b = await conectarConSesion("1");
        const pere = await conectarConSesion("2");
        const motivos = Promise.all([desconexion(a.cliente), desconexion(b.cliente)]);

        desconectarUsuario("ana@t.com");
        assert.deepEqual(await motivos, ["io server disconnect", "io server disconnect"]);
        await esperar();
        assert.equal(pere.cliente.connected, true);
        pere.cliente.close();
    });

    it("sin id ni email no hace nada", () => {
        assert.doesNotThrow(() => desconectarSesion(undefined));
        assert.doesNotThrow(() => desconectarUsuario(""));
    });
});
