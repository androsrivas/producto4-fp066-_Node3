// src/models/Intercambio.js
// Modelo Mongoose de intercambios: esquema con validaciones, índices pensados para las consultas y relación con el autor
import mongoose from "mongoose";
import { salidaLimpia } from "../plugins/salidaLimpia.js";
import { esEmail } from "../utils/validacion.js";

/** Tipos de intercambio (el mismo enum TipoIntercambio que en GraphQL) */
export const TIPOS = ["OFREZCO_IDIOMA", "BUSCO_IDIOMA"];

/**
 * Comprueba que el texto es una fecha real con formato AAAA-MM-DD (rechaza, por ejemplo, 2026-02-31).
 * @param {string} texto
 * @returns {boolean}
 */
function esFechaReal(texto) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
    const fecha = new Date(`${texto}T00:00:00.000Z`);
    return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(texto);
}

const esquemaIntercambio = new mongoose.Schema(
    {
        titulo: {
            type: String,
            required: [true, "El título es obligatorio"],
            trim: true,
            minlength: [3, "El título debe tener entre 3 y 100 caracteres"],
            maxlength: [100, "El título debe tener entre 3 y 100 caracteres"],
        },
        // Email del usuario que lo publica (así se relaciona con el autor, como en el P3)
        email: {
            type: String,
            required: [true, "El email es obligatorio"],
            trim: true,
            lowercase: true,
            validate: { validator: esEmail, message: "Introduce un email válido" },
        },
        // Se guarda como texto AAAA-MM-DD, igual que en el frontend y en el P3
        fecha: {
            type: String,
            required: [true, "La fecha es obligatoria"],
            validate: { validator: esFechaReal, message: "La fecha debe ser real y tener el formato AAAA-MM-DD" },
        },
        descripcion: {
            type: String,
            required: [true, "La descripción es obligatoria"],
            trim: true,
            minlength: [1, "La descripción debe tener entre 1 y 500 caracteres"],
            maxlength: [500, "La descripción debe tener entre 1 y 500 caracteres"],
        },
        tipo: {
            type: String,
            required: [true, "El tipo es obligatorio"],
            enum: { values: TIPOS, message: "Tipo no válido: {VALUE}" },
        },
        seleccionado: { type: Boolean, default: false },
    },
    {
        collection: "intercambios", // la misma colección que el P3
        timestamps: true,
        versionKey: false,
    },
);

// Plugin propio: id en lugar de _id, buscarPorIdSeguro() y .plano()
esquemaIntercambio.plugin(salidaLimpia);

// Índices según las consultas de los repositorios
esquemaIntercambio.index({ fecha: 1, _id: 1 }); // listados ordenados por fecha
esquemaIntercambio.index({ email: 1, fecha: 1 }); // filtro por usuario (y borrado en cascada)
esquemaIntercambio.index({ tipo: 1 }); // filtro por tipo
esquemaIntercambio.index({ seleccionado: 1 }, { partialFilterExpression: { seleccionado: true } }); // solo los del Dashboard

// Relación con el autor (Usuario) por email: se rellena con populate("autor") cuando se necesita el documento
esquemaIntercambio.virtual("autor", {
    ref: "Usuario",
    localField: "email",
    foreignField: "email",
    justOne: true,
});

// Middleware: las actualizaciones (marcar/desmarcar selección...) pasan también por las validaciones del esquema
esquemaIntercambio.pre(["findOneAndUpdate", "updateOne"], function activarValidadores() {
    this.setOptions({ runValidators: true });
});

export const Intercambio = mongoose.model("Intercambio", esquemaIntercambio);
