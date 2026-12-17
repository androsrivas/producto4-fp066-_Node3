// test/eventos.test.js
// Comprueba que las mutations publican el evento Socket.io correcto DESPUÉS de guardar, con repositorios simulados
// (sin MongoDB). Necesita --experimental-test-module-mocks, que ya lleva `npm test`.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
process.env.MONGODB_URI ??= "mongodb://localhost:27017/prueba"; // config.js lo exige al importarse; no se conecta
process.env.SESSION_SECRET ??= "prueba";
const B = new URL("../src/", import.meta.url).href;
const bd = new Map([["a1", { id: "a1", email: "ana@t.com", titulo: "x", seleccionado: false }], ["a2", { id: "a2", email: "ana@t.com", titulo: "y" }]]);
const eventos = [];
const desconectados = [];
mock.module(B + "sockets/index.js", { namedExports: { EVENTOS: { CREADO: "c", BORRADO: "b", SELECCIONADO: "s", DESELECCIONADO: "d" }, publicar: (e, p, m) => eventos.push([e, p, m]), desconectarSesion: (id) => desconectados.push(["sesion", id]), desconectarUsuario: (email) => desconectados.push(["usuario", email]) } });
mock.module(B + "repositories/intercambios.js", { namedExports: {
  crear: async (d) => ({ id: "n1", ...d }), buscarPorId: async (id) => bd.get(id) ?? null,
  borrar: async (id) => bd.delete(id), seleccionar: async (id) => bd.get(id) ?? null, deseleccionar: async (id) => bd.get(id) ?? null,
  listar: async (f) => [...bd.values()].filter((x) => x.email === f.email), borrarPorEmail: async () => 2, listarSeleccionados: async () => [], estadisticas: async () => ({}) } });
mock.module(B + "repositories/usuarios.js", { namedExports: { buscarPorEmail: async () => ({ email: "ana@t.com" }), borrarPorEmail: async () => true, listar: async()=>[], buscarPorId: async()=>null, buscarParaLogin: async()=>null, crear: async()=>({}), cambiarRol: async()=>({}), contarPorRol: async()=>1 } });
const { resolversIntercambios: R } = await import(B + "graphql/resolvers/intercambios.js");
const { resolversUsuarios: U } = await import(B + "graphql/resolvers/usuarios.js");
const ctx = { usuario: { email: "ana@t.com", rol: "admin" } };
test("las mutations publican el evento que dice el README", async () => {
  await R.Mutation.altaIntercambio(null, { input: { titulo: "Inglés", email: "Ana@T.com", fecha: "2026-12-01", descripcion: "d", tipo: "OFREZCO_IDIOMA" } }, ctx);
  assert.deepEqual(eventos.at(-1)[0], "c"); assert.equal(eventos.at(-1)[2], "ana@t.com"); assert.equal(eventos.at(-1)[1].id, "n1");
  await R.Mutation.seleccionarIntercambio(null, { id: "a1" }, ctx); assert.deepEqual(eventos.at(-1), ["s", { id: "a1" }, "ana@t.com"]);
  await R.Mutation.deseleccionarIntercambio(null, { id: "a1" }, ctx); assert.deepEqual(eventos.at(-1), ["d", { id: "a1" }, "ana@t.com"]);
  const n = eventos.length;
  assert.equal(await R.Mutation.borrarIntercambio(null, { id: "zzz" }, ctx), false); assert.equal(eventos.length, n); // no existe: sin evento
  assert.equal(await R.Mutation.borrarIntercambio(null, { id: "a1" }, ctx), true); assert.deepEqual(eventos.at(-1), ["b", { id: "a1" }, "ana@t.com"]);
  eventos.length = 0;
  await U.Mutation.borrarUsuario(null, { email: " Ana@T.com " }, { usuario: { email: "laura@t.com", rol: "admin" } }); // otro admin: nadie se borra a sí mismo
  assert.deepEqual(eventos, [["b", { id: "a2" }, "ana@t.com"]]);
  assert.deepEqual(desconectados.at(-1), ["usuario", "ana@t.com"]); // sus sockets se cierran al borrarlo
});
