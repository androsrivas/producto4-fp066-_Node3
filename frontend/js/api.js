// js/api.js
// Único punto del frontend que habla con el servidor: graphql(query, variables) hace POST /graphql con fetch.
// Cualquier fallo llega al resto de la aplicación como un ErrorApi.
// Las consultas (no las mutations) se guardan en una caché con TTL corto; ver graphql() e invalidar().

const URL_API = "/graphql";
const TIEMPO_MAXIMO_MS = 10000;
const PAGINA_LOGIN = "login.html";

/** Cuánto vive una consulta en la caché. Corto: los cambios llegan además por Socket.io, que la invalida. */
const TTL_CACHE_MS = 30000;
/** Clave de sessionStorage donde se guarda la caché para que sobreviva al cambiar de página. */
const CLAVE_ALMACEN = "tandem-cache";

const MENSAJE_RED = "No se puede conectar con el servidor. Inténtalo de nuevo en unos segundos.";
const MENSAJE_TIEMPO = "El servidor tarda demasiado en responder. Inténtalo de nuevo en unos segundos.";

/** HTTP que corresponde a cada código de error (tabla de contratos del README). */
const STATUS_POR_CODIGO = {
  BAD_USER_INPUT: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
};

/**
 * Error de una llamada al servidor.
 * `code` es el extensions.code de GraphQL (o "RED" si no hay respuesta válida), `campo` el campo del
 * formulario que ha fallado (si el servidor lo indica) y `status` el código HTTP.
 */
export class ErrorApi extends Error {
  /**
   * @param {string} mensaje - Texto que se le puede enseñar al usuario.
   * @param {{ code?:string, campo?:string, status?:number }} [datos]
   */
  constructor(mensaje, { code = "INTERNAL_SERVER_ERROR", campo, status } = {}) {
    super(mensaje);
    this.name = "ErrorApi";
    this.code = code;
    this.campo = campo;
    this.status = status;
  }
}

/* ------------- CACHÉ ------------- */

/** Respuestas guardadas: clave -> { expira, datos }. */
const cache = new Map();
/** Consultas en curso: clave -> promesa. Dos peticiones idénticas a la vez comparten la misma. */
const pendientes = new Map();
/** Sube cada vez que se invalida (también en una invalidación parcial): una respuesta que salió antes del cambio no se guarda. */
let generacion = 0;

/**
 * Recupera la caché de sessionStorage (descartando lo caducado). Si no hay o está corrupta, empieza vacía.
 * Cada página HTML recarga el JS, y sin esto no se cumpliría «navegar entre páginas no repite peticiones».
 * sessionStorage es por pestaña y se borra al cerrarla, y nunca se guardan credenciales.
 * Límite conocido: un logout en una pestaña no vacía la caché de otra, que puede mostrar datos hasta 30 s (el TTL).
 */
function cargarAlmacen() {
  try {
    const guardado = JSON.parse(sessionStorage.getItem(CLAVE_ALMACEN) ?? "[]");
    const ahora = Date.now();
    for (const [clave, entrada] of guardado) {
      if (entrada.expira > ahora) cache.set(clave, entrada);
    }
  } catch {
    // sin sessionStorage o con datos corruptos: se trabaja solo con la memoria
  }
}

/** Guarda la caché en sessionStorage para que la vean las demás páginas. */
function guardarAlmacen() {
  try {
    sessionStorage.setItem(CLAVE_ALMACEN, JSON.stringify([...cache]));
  } catch {
    // sin sessionStorage o lleno: la caché sigue funcionando en memoria
  }
}

cargarAlmacen();

/**
 * Vacía la caché (y descarta las consultas en curso).
 *
 * Sin argumento vacía todo: es lo que deben usar los eventos de Socket.io, porque una consulta como
 * `seleccionados` o `estadisticas` no contiene la palabra «intercambios» y quedaría desfasada.
 * Con `texto` solo se borran las consultas que CONTIENEN ese texto (búsqueda por contenido, no por prefijo).
 *
 * @param {string} [texto] - Texto que debe contener la consulta para borrarla (p. ej. "usuarios").
 */
export function invalidar(texto) {
  // Sube también con una invalidación parcial: una respuesta en curso que no tenía relación tampoco se guarda.
  // Se pierde algo de aprovechamiento, pero nunca se guarda un dato viejo.
  generacion++;
  for (const mapa of [cache, pendientes]) {
    for (const clave of mapa.keys()) {
      if (!texto || clave.includes(texto)) mapa.delete(clave);
    }
  }
  guardarAlmacen();
}

/**
 * Indica si la operación es una mutation (no se cachea e invalida la caché al terminar).
 * @param {string} query - Texto de la operación GraphQL.
 * @returns {boolean} true si empieza por `mutation`.
 */
function esMutation(query) {
  return /^\s*mutation\b/.test(query);
}

/* ------------- PETICIÓN ------------- */

/**
 * Lleva al usuario a la página de login, salvo que ya esté en ella.
 */
function redirigirALogin() {
  if (document.body?.dataset.pagina !== "login") {
    window.location.href = PAGINA_LOGIN;
  }
}

/**
 * Convierte el primer error de la respuesta GraphQL en un ErrorApi.
 * @param {{ message:string, extensions?:{ code?:string, campo?:string } }} error
 * @param {number} statusHttp
 * @returns {ErrorApi}
 */
function errorDeGraphql(error, statusHttp) {
  const code = error.extensions?.code ?? "INTERNAL_SERVER_ERROR";
  return new ErrorApi(error.message, {
    code,
    campo: error.extensions?.campo,
    status: STATUS_POR_CODIGO[code] ?? statusHttp,
  });
}

/**
 * Hace la petición al servidor (sin caché).
 * @param {string} query
 * @param {object} variables
 * @returns {Promise<object>} El campo `data` de la respuesta.
 * @throws {ErrorApi}
 */
async function enviar(query, variables) {
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), TIEMPO_MAXIMO_MS);

  let respuesta;
  let cuerpo;
  try {
    respuesta = await fetch(URL_API, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "X-Requested-With": "tandem" },
      body: JSON.stringify({ query, variables }),
      signal: controlador.signal,
    });
    // Un 5xx o una respuesta que no es JSON (p. ej. una página de error del proxy) no es una respuesta de la API
    cuerpo = respuesta.status >= 500 ? null : await respuesta.json().catch(() => null);
  } catch (error) {
    const mensaje = error.name === "AbortError" ? MENSAJE_TIEMPO : MENSAJE_RED;
    throw new ErrorApi(mensaje, { code: "RED" });
  } finally {
    clearTimeout(temporizador);
  }

  if (!cuerpo) {
    throw new ErrorApi(MENSAJE_RED, { code: "RED", status: respuesta.status });
  }

  if (cuerpo.errors?.length) {
    const error = errorDeGraphql(cuerpo.errors[0], respuesta.status);
    if (error.code === "UNAUTHENTICATED") redirigirALogin();
    throw error;
  }

  return cuerpo.data;
}

/**
 * Ejecuta una consulta o mutation GraphQL contra el servidor.
 *
 * - Las consultas se guardan en la caché (clave: query + variables) durante TTL_CACHE_MS. Si se piden dos
 *   iguales a la vez, se hace una sola petición. Los errores no se guardan.
 * - Una mutation nunca se cachea y, al terminar (salga bien o mal), vacía toda la caché: un cambio puede
 *   afectar a varias consultas (el borrado de un usuario borra sus intercambios, el login cambia lo que se ve...).
 * - Siempre se devuelve una copia, así que modificar el resultado no estropea la caché.
 *
 * @param {string} query - Texto de la query o mutation.
 * @param {object} [variables] - Variables de la operación.
 * @param {{ cache?:boolean }} [opciones] - `cache: false` fuerza la petición al servidor (y actualiza la caché).
 * @returns {Promise<object>} El campo `data` de la respuesta.
 * @throws {ErrorApi} Si el servidor devuelve errores, no responde a tiempo o hay un fallo de red o un 5xx (code "RED").
 */
export async function graphql(query, variables = {}, { cache: usarCache = true } = {}) {
  if (esMutation(query)) {
    try {
      return await enviar(query, variables);
    } finally {
      invalidar();
    }
  }

  const clave = query + JSON.stringify(variables);

  if (usarCache) {
    const guardado = cache.get(clave);
    if (guardado && guardado.expira > Date.now()) return structuredClone(guardado.datos);
    if (pendientes.has(clave)) return structuredClone(await pendientes.get(clave));
  }

  const generacionInicial = generacion;
  const promesa = enviar(query, variables)
    .then((datos) => {
      // Si algo se ha invalidado mientras esperábamos, esta respuesta puede estar ya desfasada
      if (generacionInicial === generacion) {
        cache.set(clave, { expira: Date.now() + TTL_CACHE_MS, datos });
        guardarAlmacen();
      }
      return datos;
    })
    .finally(() => {
      if (pendientes.get(clave) === promesa) pendientes.delete(clave);
    });
  pendientes.set(clave, promesa);

  return structuredClone(await promesa);
}
