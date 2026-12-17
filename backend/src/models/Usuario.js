// src/models/Usuario.js
// Modelo Mongoose de usuarios: esquema con validaciones, índice único de email, rol y hooks de integridad
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { salidaLimpia } from "../plugins/salidaLimpia.js";
import { esEmail, NOMBRE_RE } from "../utils/validacion.js";

/** Rondas de bcrypt (coste del hash) */
export const RONDAS_BCRYPT = 10;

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
            match: [NOMBRE_RE, "El nombre solo puede contener letras, espacios, puntos, apóstrofos y guiones"],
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

// Índice parcial: solo se usa para contar administradores (no se puede quitar el rol al último admin) y ocupa casi nada
esquemaUsuario.index({ rol: 1 }, { name: "admins_parcial", partialFilterExpression: { rol: "admin" } });

// Contraseña en claro: es un virtual, no se guarda. Asignarla (Usuario.create({ ..., password })) dispara el hook de hash.
esquemaUsuario.virtual("password").set(function guardarPassword(password) {
    this._password = password;
});

// Hook: calcula el hash con bcrypt solo si se ha asignado una contraseña nueva. Es pre("validate") y no pre("save")
// porque passwordHash es required y la validación se ejecuta antes del save.
esquemaUsuario.pre("validate", async function calcularHash() {
    if (!this._password) return;
    this.passwordHash = await bcrypt.hash(this._password, RONDAS_BCRYPT);
    this._password = undefined;
});

/**
 * Comprueba una contraseña contra el hash del usuario. Hay que leer el documento sin lean() y con
 * `.select("+passwordHash")`: los objetos de lean() no tienen métodos de instancia.
 * @param {string} password - Contraseña en claro.
 * @returns {Promise<boolean>} true si coincide.
 */
esquemaUsuario.methods.comprobarPassword = function comprobarPassword(password) {
    return bcrypt.compare(password, this.passwordHash);
};

// Middleware: ninguna actualización se salta las validaciones del esquema
esquemaUsuario.pre(["findOneAndUpdate", "updateOne", "updateMany", "findOneAndReplace", "replaceOne"], function activarValidadores() {
    this.setOptions({ runValidators: true });
});

export const Usuario = mongoose.model("Usuario", esquemaUsuario);
