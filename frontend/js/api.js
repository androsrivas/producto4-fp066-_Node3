// js/api.js
// Único punto del frontend que habla con el servidor: graphql(query, variables) hace POST /graphql con fetch.
// Cualquier fallo llega al resto de la aplicación como un ErrorApi.

const URL_API = "/graphql";
const TIEMPO_MAXIMO_MS = 10000;
const PAGINA_LOGIN = "login.html";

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
 * Ejecuta una consulta o mutation GraphQL contra el servidor.
 * @param {string} query - Texto de la query o mutation.
 * @param {object} [variables] - Variables de la operación.
 * @returns {Promise<object>} El campo `data` de la respuesta.
 * @throws {ErrorApi} Si el servidor devuelve errores, no responde a tiempo o hay un fallo de red o un 5xx (code "RED").
 */
export async function graphql(query, variables = {}) {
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
