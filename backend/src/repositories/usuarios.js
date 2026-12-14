// src/repositories/usuarios.js
// Repositorio de usuarios (versión MONGOOSE). Mantiene las mismas funciones que las versiones anteriores,
// así que los resolvers y el contexto no cambian. Es el único módulo que sabe dónde se guardan los usuarios.
// Las lecturas usan lean() (.plano()): objetos planos, sin hidratar documentos de Mongoose.
import { Usuario } from "../models/Usuario.js";

/** Código de error de MongoDB para una clave duplicada (índice único de email). */
const ERROR_DUPLICADO = 11000;

/**
 * Normaliza un email (sin espacios y en minúsculas), como se hacía en el P2.
 * @param {string} email
 * @returns {string}
 */
const normalizar = (email) => email.trim().toLowerCase();

/**
 * Los usuarios del P3 se guardaron sin rol: con lean() no se aplica el valor por defecto, así que se añade aquí.
 * @param {object|null} usuario
 * @returns {object|null}
 */
const conRol = (usuario) => (usuario ? { ...usuario, rol: usuario.rol ?? "usuario" } : null);

/**
 * Devuelve todos los usuarios (sin passwordHash: el esquema lo excluye de las consultas).
 * @returns {Promise<Array<object>>}
 */
export async function listar() {
    const usuarios = await Usuario.find().sort({ nombre: 1 }).plano();
    return usuarios.map(conRol);
}

/**
 * Busca un usuario por email (sin passwordHash).
 * @param {string} email
 * @returns {Promise<object|null>}
 */
export async function buscarPorEmail(email) {
    return conRol(await Usuario.findOne({ email: normalizar(email) }).plano());
}

/**
 * Busca un usuario para el login. ÚNICA función que trae el passwordHash, y devuelve el documento de Mongoose
 * (sin lean()) para poder llamar a `usuario.comprobarPassword(password)`: los objetos de lean() no tienen métodos.
 * El resolver responde con `usuario.toJSON()`, que ya quita el hash gracias al plugin.
 * @param {string} email
 * @returns {Promise<import("mongoose").HydratedDocument<object>|null>}
 */
export async function buscarParaLogin(email) {
    return Usuario.findOne({ email: normalizar(email) }).select("+passwordHash");
}

/**
 * Busca un usuario por id (sin passwordHash).
 * @param {string} id - Id como texto; si no es un ObjectId válido devuelve null.
 * @returns {Promise<object|null>}
 */
export async function buscarPorId(id) {
    return conRol(await Usuario.buscarPorIdSeguro(id).plano());
}

/**
 * Crea un usuario. Devuelve null si el email ya existe (error 11000 del índice único).
 * @param {{ nombre:string, email:string, password:string, rol?:string }} datos - Contraseña en claro: el hook del modelo
 * calcula el hash con bcrypt. El rol por defecto es "usuario".
 * @returns {Promise<object|null>} El usuario creado (sin hash) o null si está duplicado.
 */
export async function crear({ nombre, email, password, rol }) {
    try {
        const usuario = await Usuario.create({ nombre, email, password, ...(rol && { rol }) });
        return usuario.toJSON(); // el plugin quita passwordHash y deja id
    } catch (error) {
        if (error.code === ERROR_DUPLICADO) return null;
        throw error;
    }
}

/**
 * Cambia el rol de un usuario.
 * @param {string} email
 * @param {"admin"|"usuario"} rol
 * @returns {Promise<object|null>} El usuario actualizado o null si no existe.
 */
export async function cambiarRol(email, rol) {
    return conRol(
        await Usuario.findOneAndUpdate({ email: normalizar(email) }, { rol }, { returnDocument: "after" }).plano(),
    );
}

/**
 * Cuenta los usuarios con un rol (para no dejar la aplicación sin administradores).
 * @param {"admin"|"usuario"} rol
 * @returns {Promise<number>}
 */
export async function contarPorRol(rol) {
    return Usuario.countDocuments({ rol });
}

/**
 * Borra un usuario por email.
 * @param {string} email
 * @returns {Promise<boolean>} true si existía y se ha borrado.
 */
export async function borrarPorEmail(email) {
    const { deletedCount } = await Usuario.deleteOne({ email: normalizar(email) });
    return deletedCount === 1;
}
