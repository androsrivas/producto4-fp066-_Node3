// src/plugins/salidaLimpia.js
// Plugin propio de Mongoose: el mismo comportamiento para todos los modelos sin repetirlo en cada esquema.
//  - `toJSON` usa `id` (texto) en lugar de `_id` y no incluye `__v` ni los campos ocultos.
//    OJO: `ocultos` solo afecta a toJSON. Con `.plano()` y `aPlano()` (lean/aggregate) no se quita ningún campo:
//    ahí la protección de, p. ej., `passwordHash` es el `select: false` del esquema.
//  - `Modelo.buscarPorIdSeguro(id)`: busca por id y devuelve null si el id no es válido, en vez de lanzar CastError.
//  - `consulta.plano()`: lee con lean() y devuelve objetos planos de la app ({ id, ... }).

/** Un ObjectId se escribe como 24 caracteres hexadecimales. */
const ID_VALIDO = /^[0-9a-f]{24}$/i;

/**
 * Indica si un valor es un id de MongoDB bien formado.
 * @param {unknown} id
 * @returns {boolean}
 */
export const esIdValido = (id) => typeof id === "string" && ID_VALIDO.test(id);

/**
 * Convierte un documento de Mongo ({ _id: ObjectId, __v }) en el objeto de la app ({ id: string }).
 * No quita ningún campo oculto (ver la nota del plugin). Si no hay `_id` (p. ej. un `$group: { _id: null }`
 * de totales), devuelve el documento sin `id`.
 * @param {object|null} doc - Documento obtenido con lean() o con aggregate.
 * @returns {object|null} El objeto de la app, o null si no hay documento.
 */
export function aPlano(doc) {
    if (!doc) return null;
    const { _id, __v, ...resto } = doc;
    return _id == null ? resto : { id: String(_id), ...resto };
}

/**
 * Plugin de Mongoose. Se aplica con `esquema.plugin(salidaLimpia, { ocultos: ["passwordHash"] })`.
 * @param {import("mongoose").Schema} esquema - Esquema al que se añade el comportamiento.
 * @param {{ ocultos?: string[] }} [opciones] - `ocultos`: campos que no salen en toJSON (no afecta a lean(), `.plano()` ni `aPlano()`).
 * @returns {void}
 */
export function salidaLimpia(esquema, { ocultos = [] } = {}) {
    // toJSON: id en vez de _id y sin __v ni campos ocultos. Con virtuals para no perder, p. ej., un autor
    // rellenado con populate. toObject se deja como está: es la representación interna y hay código que espera _id.
    const transform = (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        for (const campo of ocultos) delete ret[campo];
        return ret;
    };
    esquema.set("toJSON", { virtuals: true, transform });

    // Con un id mal formado la consulta no encuentra nada (siempre devuelve una Query, así se puede encadenar)
    esquema.statics.buscarPorIdSeguro = function buscarPorIdSeguro(id) {
        return this.findOne({ _id: esIdValido(id) ? id : null });
    };

    // Lectura optimizada: lean() (sin hidratar documentos) y resultado ya convertido al objeto de la app
    esquema.query.plano = function plano() {
        return this.lean().transform((resultado) =>
            Array.isArray(resultado) ? resultado.map(aPlano) : aPlano(resultado),
        );
    };
}
