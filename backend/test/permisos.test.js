// test/permisos.test.js
// Pruebas de la matriz de permisos (auth/permisos.js) y de requerirPermiso. Se lanza con: npm test
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PERMISOS, alcanceDe, puede } from "../src/auth/permisos.js";
import { requerirAlcance, requerirPermiso } from "../src/utils/errores.js";

const ana = { email: "ana@example.com", rol: "usuario" };
const admin = { email: "admin@example.com", rol: "admin" };
const deAna = { email: ana.email };
const deOtro = { email: "otro@example.com" };

const NO_AUTENTICADO = { extensions: { code: "UNAUTHENTICATED", http: { status: 401 } } };
const PROHIBIDO = { extensions: { code: "FORBIDDEN", http: { status: 403 } } };

describe("alcanceDe", () => {
    it("el admin tiene cualquiera acción con alcance any", () => {
        assert.equal(alcanceDe("admin", "usuario:borrar"), "any");
    });
    it("el usuario tiene sus acciones con alcance own", () => {
        assert.equal(alcanceDe("usuario", "intercambio:borrar"), "own");
        assert.equal(alcanceDe("usuario", "usuario:leer"), "own");
    });
    it("devuelve null si el rol no tiene la acción o no existe", () => {
        assert.equal(alcanceDe("usuario", "usuario:borrar"), null);
        assert.equal(alcanceDe(undefined, "intercambio:leer"), null);
        assert.equal(alcanceDe("toString", "intercambio:leer"), null);
    });
});

describe("puede", () => {
    it("un usuario normal no puede borrar el intercambio de otro", () => {
        assert.equal(puede(ana, "intercambio:borrar", deOtro), false);
    });
    it("un usuario normal puede borrar su propio intercambio", () => {
        assert.equal(puede(ana, "intercambio:borrar", deAna), true);
    });
    it("el admin puede actuar sobre recursos de otros", () => {
        assert.equal(puede(admin, "usuario:borrar", deOtro), true);
    });
    it("con alcance own y sin recurso deniega (falla cerrado)", () => {
        assert.equal(puede(ana, "intercambio:borrar"), false);
        assert.equal(puede(ana, "usuario:borrar"), false);
    });
    it("con alcance any no hace falta recurso", () => {
        assert.equal(puede(admin, "usuario:borrar"), true);
    });
    it("deniega sin usuario, sin email o con recurso null", () => {
        assert.equal(puede(null, "intercambio:leer"), false);
        assert.equal(puede({ rol: "usuario" }, "intercambio:borrar", {}), false);
        assert.equal(puede(ana, "intercambio:borrar", null), false);
    });
});

describe("PERMISOS", () => {
    it("no se puede modificar en ejecución", () => {
        assert.throws(() => PERMISOS.usuario.push("*:any"), TypeError);
    });
});

describe("requerirPermiso", () => {
    it("lanza UNAUTHENTICATED si no hay sesión", () => {
        assert.throws(() => requerirPermiso({ usuario: null }, "intercambio:leer"), NO_AUTENTICADO);
    });
    it("lanza FORBIDDEN si el rol no tiene la acción", () => {
        assert.throws(() => requerirPermiso({ usuario: ana }, "usuario:borrar", deOtro), PROHIBIDO);
    });
    it("lanza FORBIDDEN si el recurso no es suyo", () => {
        assert.throws(() => requerirPermiso({ usuario: ana }, "intercambio:borrar", deOtro), PROHIBIDO);
    });
    it("devuelve el usuario si tiene permiso", () => {
        assert.equal(requerirPermiso({ usuario: ana }, "intercambio:borrar", deAna), ana);
    });
});

describe("requerirAlcance", () => {
    it("devuelve own para el usuario y any para el admin", () => {
        assert.equal(requerirAlcance({ usuario: ana }, "intercambio:leer").alcance, "own");
        assert.equal(requerirAlcance({ usuario: admin }, "intercambio:leer").alcance, "any");
    });
    it("lanza UNAUTHENTICATED sin sesión y FORBIDDEN si el rol no tiene la acción", () => {
        assert.throws(() => requerirAlcance({ usuario: null }, "intercambio:leer"), NO_AUTENTICADO);
        assert.throws(() => requerirAlcance({ usuario: ana }, "usuario:borrar"), PROHIBIDO);
    });
});
