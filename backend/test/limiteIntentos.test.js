// test/limiteIntentos.test.js
// Pruebas del limitador de intentos fallidos (utils/limiteIntentos.js). Se lanza con: npm test
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { crearLimitador } from "../src/utils/limiteIntentos.js";

const MAX = 5;
const VENTANA_MS = 60_000;

/** Limitador nuevo con un reloj falso que el test controla con reloj.t */
function nuevoLimitador() {
    const reloj = { t: 0 };
    const limitador = crearLimitador({ max: MAX, ventanaMs: VENTANA_MS, ahora: () => reloj.t });
    return { limitador, reloj };
}

/** Registra n fallos seguidos para la clave */
function fallar(limitador, clave, n) {
    for (let i = 0; i < n; i++) limitador.registrarFallo(clave);
}

describe("crearLimitador", () => {
    it("con menos fallos que el máximo no bloquea", () => {
        const { limitador } = nuevoLimitador();
        fallar(limitador, "ana@example.com", MAX - 1);
        assert.equal(limitador.segundosRestantes("ana@example.com"), 0);
    });
    it("al llegar al máximo bloquea durante toda la ventana", () => {
        const { limitador } = nuevoLimitador();
        fallar(limitador, "ana@example.com", MAX);
        assert.equal(limitador.segundosRestantes("ana@example.com"), VENTANA_MS / 1000);
    });
    it("cuando pasa la ventana se puede volver a intentar", () => {
        const { limitador, reloj } = nuevoLimitador();
        fallar(limitador, "ana@example.com", MAX);
        reloj.t += VENTANA_MS;
        assert.equal(limitador.segundosRestantes("ana@example.com"), 0);
    });
    it("reiniciar (tras un login correcto) pone el contador a cero", () => {
        const { limitador } = nuevoLimitador();
        fallar(limitador, "ana@example.com", MAX - 1);
        limitador.reiniciar("ana@example.com");
        fallar(limitador, "ana@example.com", 1);
        assert.equal(limitador.segundosRestantes("ana@example.com"), 0);
    });
    it("cada clave lleva su propio contador", () => {
        const { limitador } = nuevoLimitador();
        fallar(limitador, "ana@example.com", MAX);
        assert.ok(limitador.segundosRestantes("ana@example.com") > 0);
        assert.equal(limitador.segundosRestantes("otro@example.com"), 0);
    });
});
