// src/models/index.js
// Punto único de los modelos de Mongoose
import { Usuario } from "./Usuario.js";
import { Intercambio } from "./Intercambio.js";

export { Usuario, Intercambio };

/**
 * Espera a que Mongoose cree los índices de los modelos (idempotente: se puede llamar en cada arranque).
 * Sustituye a db/inicializar.js del P3: los validadores ahora viven en los esquemas.
 * @returns {Promise<void>}
 */
export async function prepararModelos() {
    await Promise.all([Usuario.init(), Intercambio.init()]);
}
