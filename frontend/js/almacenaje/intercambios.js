// js/almacenaje/intercambios.js
// Intercambios y selección del Dashboard: llamadas a la API GraphQL del servidor (todas devuelven promesas).
// Los ids son texto (ObjectId de Mongo), no números. El tipo se convierte aquí entre el de la interfaz
// ("Ofrezco idioma") y el del servidor ("OFREZCO_IDIOMA"), así que las páginas solo ven el de la interfaz.
import { graphql } from "../api.js";
import { TIPOS, tipoParaApi, tipoParaUi } from "../utils/constantes.js";

/** Campos del intercambio que pide cada consulta. */
const CAMPOS_INTERCAMBIO = "id titulo email fecha descripcion tipo seleccionado";

/**
 * Pasa un intercambio del servidor a como lo usan las páginas (con el tipo de la interfaz).
 * @param {object} intercambio
 * @returns {object}
 */
function aInterfaz(intercambio) {
  return { ...intercambio, tipo: tipoParaUi(intercambio.tipo) };
}

/** ------------- INTERCAMBIOS ------------- */

/**
 * Guarda un intercambio.
 * @param {{ titulo:string, email:string, fecha:string, descripcion:string, tipo:string }} intercambio
 * @returns {Promise<string>} El id que se le ha asignado.
 * @throws {ErrorApi} Datos no válidos (con su `campo`), sin sesión, sin permiso...
 */
export async function altaIntercambio(intercambio) {
  const { titulo, email, fecha, descripcion, tipo } = intercambio;
  const input = { titulo, email, fecha, descripcion, tipo: tipoParaApi(tipo) };

  const datos = await graphql(
    `mutation AltaIntercambio($input: IntercambioInput!) {
      altaIntercambio(input: $input) { id }
    }`,
    { input },
  );
  return datos.altaIntercambio.id;
}

/**
 * Devuelve los intercambios (un usuario normal solo recibe los suyos; lo decide el servidor).
 * @param {{ tipo?:string, email?:string }} [filtro] - `tipo` es el de la interfaz ("Ofrezco idioma").
 * @returns {Promise<Array<object>>}
 * @throws {ErrorApi}
 */
export async function obtenerIntercambios(filtro) {
  const variables = {};
  if (filtro) {
    variables.filtro = { ...filtro };
    if (filtro.tipo) variables.filtro.tipo = tipoParaApi(filtro.tipo);
  }

  const datos = await graphql(
    `query Intercambios($filtro: FiltroIntercambio) {
      intercambios(filtro: $filtro) { ${CAMPOS_INTERCAMBIO} }
    }`,
    variables,
  );
  return datos.intercambios.map(aInterfaz);
}

/**
 * Borra un intercambio. Si estaba seleccionado en el Dashboard, el servidor también lo quita de la selección.
 * @param {string} id
 * @returns {Promise<boolean>} true si existía y se ha borrado.
 * @throws {ErrorApi}
 */
export async function borrarIntercambio(id) {
  const datos = await graphql(
    `mutation BorrarIntercambio($id: ID!) { borrarIntercambio(id: $id) }`,
    { id },
  );
  return datos.borrarIntercambio;
}

/** ------------- SELECCIÓN DEL DASHBOARD ------------- */

/**
 * Marca un intercambio como seleccionado. No es un error si ya lo estaba.
 * @param {string} id
 * @returns {Promise<object>} El intercambio actualizado.
 * @throws {ErrorApi} NOT_FOUND si no existe.
 */
export async function seleccionarIntercambio(id) {
  const datos = await graphql(
    `mutation SeleccionarIntercambio($id: ID!) {
      seleccionarIntercambio(id: $id) { ${CAMPOS_INTERCAMBIO} }
    }`,
    { id },
  );
  return aInterfaz(datos.seleccionarIntercambio);
}

/**
 * Quita la marca de seleccionado. No es un error si no lo estaba.
 * @param {string} id
 * @returns {Promise<object>} El intercambio actualizado.
 * @throws {ErrorApi} NOT_FOUND si no existe.
 */
export async function deseleccionarIntercambio(id) {
  const datos = await graphql(
    `mutation DeseleccionarIntercambio($id: ID!) {
      deseleccionarIntercambio(id: $id) { ${CAMPOS_INTERCAMBIO} }
    }`,
    { id },
  );
  return aInterfaz(datos.deseleccionarIntercambio);
}

/**
 * Devuelve los intercambios COMPLETOS que están seleccionados.
 * @returns {Promise<Array<object>>}
 * @throws {ErrorApi}
 */
export async function obtenerSeleccionados() {
  const datos = await graphql(`query { seleccionados { ${CAMPOS_INTERCAMBIO} } }`);
  return datos.seleccionados.map(aInterfaz);
}

/** ------------- ESTADÍSTICAS ------------- */

/**
 * Cuenta los intercambios de cada tipo por mes para el gráfico (lo calcula el servidor con aggregate).
 * @returns {Promise<Object<string, Object<string, number>>>} Por ejemplo
 *   { "2026-11": { "Ofrezco idioma": 2, "Busco idioma": 1 } }. Cada mes lleva los dos tipos, aunque uno sea 0.
 * @throws {ErrorApi}
 */
export async function obtenerEstadisticas() {
  const datos = await graphql("query { estadisticas { porMesYTipo { mes tipo total } } }");

  const meses = {};
  for (const { mes, tipo, total } of datos.estadisticas.porMesYTipo) {
    meses[mes] ??= Object.fromEntries(TIPOS.map((t) => [t, 0]));
    meses[mes][tipoParaUi(tipo)] = total;
  }
  return meses;
}
