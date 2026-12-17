// src/repositories/intercambios.js
// Repositorio de intercambios y de la selección del Dashboard (versión MONGOOSE). Mantiene las mismas
// funciones que las versiones anteriores, así que los resolvers no cambian. Es el único módulo que sabe
// dónde se guardan los intercambios. Las lecturas usan lean() (.plano()) o aggregate.
import { Intercambio } from "../models/Intercambio.js";
import { Usuario } from "../models/Usuario.js";
import { aPlano, esIdValido } from "../plugins/salidaLimpia.js";

/** Orden de los listados: por fecha (hay un índice) y, a igualdad de fecha, por orden de creación. */
const ORDEN = { fecha: 1, _id: 1 };

/**
 * Etapas de aggregate que añaden a cada intercambio su autor (usuario con ese email).
 * Una sola consulta en lugar de buscar el usuario de cada intercambio por separado.
 * El hash de la contraseña no se trae nunca (proyección dentro del $lookup).
 */
const CON_AUTOR = [
    {
        $lookup: {
            from: Usuario.collection.name,
            localField: "email",
            foreignField: "email",
            pipeline: [{ $project: { passwordHash: 0 } }],
            as: "autor",
        },
    },
    // $lookup devuelve un array: lo convertimos en un objeto (o lo deja sin autor si no existe)
    { $unwind: { path: "$autor", preserveNullAndEmptyArrays: true } },
];

/**
 * Normaliza un email (sin espacios y en minúsculas), como se hacía en el P2.
 * @param {string} email
 * @returns {string}
 */
const normalizar = (email) => email.trim().toLowerCase();

/**
 * Convierte un documento de aggregate ({ _id, autor: { _id, ... } }) en el objeto de la app ({ id, autor: { id, ... } }).
 * @param {object|null} doc
 * @returns {object|null}
 */
function aIntercambio(doc) {
    if (!doc) return null;
    const { autor, ...resto } = doc;
    const intercambio = aPlano(resto);
    if (autor) intercambio.autor = { ...aPlano(autor), rol: autor.rol ?? "usuario" };
    return intercambio;
}

/**
 * Devuelve los intercambios (con su autor ya incluido), opcionalmente filtrados por tipo y/o email.
 * @param {{ tipo?:string, email?:string }} [filtro]
 * @returns {Promise<Array<object>>}
 */
export async function listar(filtro = {}) {
    const consulta = {};
    if (filtro.tipo) consulta.tipo = filtro.tipo;
    if (filtro.email) consulta.email = normalizar(filtro.email);

    const docs = await Intercambio.aggregate([{ $match: consulta }, { $sort: ORDEN }, ...CON_AUTOR]);
    return docs.map(aIntercambio);
}

/**
 * Busca un intercambio por id.
 * @param {string} id - Id como texto; si no es un ObjectId válido devuelve null.
 * @returns {Promise<object|null>}
 */
export async function buscarPorId(id) {
    return Intercambio.buscarPorIdSeguro(id).plano();
}

/**
 * Crea un intercambio (ya validado por la capa superior; Mongoose lo valida de nuevo). Empieza sin seleccionar.
 * @param {{ titulo:string, email:string, fecha:string, descripcion:string, tipo:string }} datos
 * @returns {Promise<object>} El intercambio creado con su id.
 */
export async function crear({ titulo, email, fecha, descripcion, tipo }) {
    const intercambio = await Intercambio.create({ titulo, email, fecha, descripcion, tipo });
    return intercambio.toJSON();
}

/**
 * Borra un intercambio. Si estaba seleccionado, también desaparece de la selección
 * (la selección es un campo del propio documento).
 * @param {string} id
 * @returns {Promise<boolean>} true si existía y se ha borrado.
 */
export async function borrar(id) {
    if (!esIdValido(id)) return false;

    const { deletedCount } = await Intercambio.deleteOne({ _id: id });
    return deletedCount === 1;
}

/**
 * Borra todos los intercambios de un usuario (para el borrado en cascada).
 * @param {string} email
 * @returns {Promise<number>} Cuántos se han borrado.
 */
export async function borrarPorEmail(email) {
    const { deletedCount } = await Intercambio.deleteMany({ email: normalizar(email) });
    return deletedCount;
}

/* ------------- SELECCIÓN DEL DASHBOARD ------------- */

/**
 * Pone el campo `seleccionado` de un intercambio y devuelve el documento ya actualizado.
 * @param {string} id
 * @param {boolean} valor
 * @returns {Promise<object|null>} El intercambio actualizado o null si no existe.
 */
async function marcar(id, valor) {
    if (!esIdValido(id)) return null;

    return Intercambio.findOneAndUpdate({ _id: id }, { seleccionado: valor }, { returnDocument: "after" }).plano();
}

/**
 * Marca un intercambio como seleccionado en el Dashboard.
 * No es error si ya lo estaba.
 * @param {string} id
 * @returns {Promise<object|null>} El intercambio actualizado o null si no existe.
 */
export async function seleccionar(id) {
    return marcar(id, true);
}

/**
 * Marca un intercambio como deseleccionado en el Dashboard.
 * No es error si no lo estaba.
 * @param {string} id
 * @returns {Promise<object|null>} El intercambio actualizado o null si no existe.
 */
export async function deseleccionar(id) {
    return marcar(id, false);
}

/**
 * Devuelve los intercambios seleccionados (con su autor ya incluido).
 * @param {string} [email] - Si se indica, solo los de ese email.
 * @returns {Promise<Array<object>>}
 */
export async function listarSeleccionados(email) {
    const docs = await Intercambio.aggregate([{ $match: { seleccionado: true, ...(email && { email }) } }, { $sort: ORDEN }, ...CON_AUTOR]);
    return docs.map(aIntercambio);
}

/* ------------- ESTADÍSTICAS ------------- */

/**
 * Cuenta los intercambios por tipo y por mes con una sola consulta aggregate ($facet).
 * @param {string} [email] - Si se indica, solo los de ese email.
 * @returns {Promise<{ porTipo: Array<{tipo:string,total:number}>, porMes: Array<{mes:string,total:number}> }>}
 */
export async function estadisticas(email) {
    const [resultado] = await Intercambio.aggregate([
        { $match: email ? { email } : {} },
        {
            $facet: {
                porTipo: [{ $group: { _id: "$tipo", total: { $sum: 1 } } }, { $sort: { _id: 1 } }],
                // fecha es AAAA-MM-DD: los 7 primeros caracteres son AAAA-MM
                porMes: [
                    { $group: { _id: { $substrCP: ["$fecha", 0, 7] }, total: { $sum: 1 } } },
                    { $sort: { _id: 1 } },
                ],
            },
        },
    ]);

    return {
        porTipo: resultado.porTipo.map(({ _id, total }) => ({ tipo: _id, total })),
        porMes: resultado.porMes.map(({ _id, total }) => ({ mes: _id, total })),
    };
}
