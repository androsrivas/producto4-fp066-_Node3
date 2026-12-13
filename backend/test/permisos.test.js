// test/permisos.test.js
// Pruebas de la matriz de permisos (auth/permisos.js) y de requerirPermiso. Se lanza con: npm test
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PERMISOS, alcanceDe, puede } from "../src/auth/permisos.js";
import { requerirPermiso } from "../src/utils/errores.js";

const ana = { email: "ana@example.com", rol: "usuario" };
const admin = { email: "admin@example.com", rol: "admin" };
const deAna = { email: ana.email };
const deOtro = { email: "otro@example.com" };

const NO_AUTENTICADO = { extensions: { code: "UNAUTHENTICATED", http: { status: 401 } } };
const PROHIBIDO = { extensions: { code: "FORBIDDEN", http: { status: 403 } } };

describe("alcanceDe", () => {
    it("el admin tiene culaquier acción con alcane any", () => {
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
    it("sin recurso solo comprueba que el rol tenga la acción", () => {
        assert.equal(puede(ana, "intercambio:leer"), true);
        assert.equal(puede(ana, "usuario:borrar"), false);
    });
    it("deniega sin usuario, sin email o con recurso null", () => {
        assert.equal(puede(null, "intercambio:leer"), false);
        assert.equal(puede({ rol: "usuario" }, "intercambio:borrar", {}), false);
        assert.equal(puede(ana, "intercambio:borrar", null), false);
    });
});

describe("PERMISOS", () => {
    it("no se peude modificar en ejecución", () => {
        assert.throws(() => PERMISOS.usuario.push("*:any"), TypeError);
    });
});

describe("requerirPermiso", () => {
    it("lanza UNAUTHENTICATED si no hay sesión",  () => {
        assert.throws(() => requerirPermiso({ usuario: null }, "intercambio:leer"), NO_AUTENTICADO);
    });
    it("lanza FORBIDDEN si el rol no tiene la acción", () => {
        assert.throws(() => requerirPermiso({ usuario: ana }, "Intercambio:borrar", deOtro), PROHIBIDO);
    });
    it("lanza FORBIDDEN si el recurso no es suyo", () => {
        assert.throws(() => requerirPermiso({ usuario: ana }, "intercambio:borrar", deOtro), PROHIBIDO);
    });
    it("devuelve el usuario si tiene permiso", () => {
        assert.equal(requerirPermiso({ usuario: ana }, "intercambio:borrar", deAna), ana);
    });
});
