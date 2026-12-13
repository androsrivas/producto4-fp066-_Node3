// src/models/Usuario.js
// Modelo Mongoose de usuarios: esquema con validaciones, índice único de email, rol y hooks de integridad
import mongoose from "mongoose";
import { salidaLimpia } from "../plugins/salidaLimpia.js";
import { esEmail } from "../utils/validacion.js";

/** Roles de la aplicación (en GraphQL se exponen como el enum Rol { ADMIN USUARIO }) */
export const ROLES = ["admin", "usuario"];

const esquemaUsuario = new mongoose.Schema(
    {
        nombre: {
            type: String,
            required: [true, "El nombre es obligatorio"],
            trim: true,
            minlength: [2, "El nombre debe tener entre 2 y 50 caracteres"],
            maxlength: [50, "El nombre debe tener entre 2 y 50 caracteres"],
        },
        email: {
            type: String,
            required: [true, "El email es obligatorio"],
            trim: true,
            lowercase: true,
            unique: true, // crea el índice único: el email identifica al usuario
            validate: { validator: esEmail, message: "Introduce un email válido" },
        },
        // Hash bcrypt. select:false: nunca sale en una consulta salvo que se pida con .select("+passwordHash") (login)
        passwordHash: {
            type: String,
            required: [true, "Falta el hash de la contraseña"],
            select: false,
        },
        rol: {
            type: String,
            enum: { values: ROLES, message: "Rol no válido: {VALUE}" },
            default: "usuario",
        },
    },
    {
        collection: "usuarios", // la misma colección que el P3
        timestamps: true, // createdAt y updatedAt
        versionKey: false,
    },
);

// Plugin propio: id en lugar de _id, buscarPorIdSeguro() y .plano(). `ocultos` quita passwordHash de toJSON,
// pero con lean()/.plano() lo que lo protege es el select:false del esquema (por eso solo el login lo pide con "+passwordHash").
esquemaUsuario.plugin(salidaLimpia, { ocultos: ["passwordHash"] });

// Para contar administradores (no se puede quitar el rol al último admin)
esquemaUsuario.index({ rol: 1 });

// Middleware: las actualizaciones (findOneAndUpdate, updateOne...) pasan también por las validaciones del esquema
esquemaUsuario.pre(["findOneAndUpdate", "updateOne"], function activarValidadores() {
    this.setOptions({ runValidators: true });
});

export const Usuario = mongoose.model("Usuario", esquemaUsuario);
