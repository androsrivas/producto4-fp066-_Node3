// js/almacenaje/usuarios.js
// Usuarios y sesión: llamadas a la API GraphQL del servidor (todas las funciones devuelven promesas).
// La sesión vive en el servidor (cookie httpOnly): aquí no se guarda nada.
import { ErrorApi, graphql } from "../api.js";

/** Campos del usuario que pide cada consulta (nunca la contraseña: el servidor no la expone). */
const CAMPOS_USUARIO = "id nombre email rol";

/** ------------- USUARIOS -------------  */

/**
 * Devuelve todos los usuarios (solo admin; un usuario normal recibe FORBIDDEN).
 * @returns {Promise<Array<{ id:string, nombre:string, email:string, rol:string }>>} La lista de usuarios, sin contraseñas.
 * @throws {ErrorApi} FORBIDDEN si quien lo pide no es admin, UNAUTHENTICATED si no hay sesión, o un error de red (code "RED").
 */
export async function obtenerUsuarios() {
  const datos = await graphql(`query { usuarios { ${CAMPOS_USUARIO} } }`);
  return datos.usuarios;
}

/**
 * Da de alta un usuario.
 * @param {{ nombre:string, email:string, password:string, rol?:string }} usuario - `rol` ("ADMIN" o "USUARIO")
 *   solo lo tiene en cuenta el servidor si quien lo pide es administrador.
 * @returns {Promise<boolean>} true si se da de alta y false si el email ya existe (como en el P2).
 * @throws {ErrorApi} Cualquier otro error (datos no válidos, sin permiso, red...); `campo` indica el campo del formulario.
 */
export async function altaUsuario(usuario) {
  const { nombre, email, password, rol } = usuario;
  const input = { nombre, email: email.trim(), password, ...(rol && { rol }) };

  try {
    await graphql(
      `mutation AltaUsuario($input: UsuarioInput!) {
        altaUsuario(input: $input) { ${CAMPOS_USUARIO} }
      }`,
      { input },
    );
    return true;
  } catch (error) {
    // El servidor responde BAD_USER_INPUT con campo "email" y este texto cuando el email ya existe
    if (error instanceof ErrorApi && error.campo === "email" && /ya existe/i.test(error.message)) {
      return false;
    }
    throw error;
  }
}

/**
 * Borra un usuario y, en cascada (lo hace el servidor), todos sus intercambios.
 * @param {string} email - Email del usuario que se borra.
 * @returns {Promise<boolean>} true si se ha borrado.
 * @throws {ErrorApi} NOT_FOUND si no existe, FORBIDDEN si no tienes permiso (p. ej. un admin no puede borrarse a sí mismo).
 */
export async function borrarUsuario(email) {
  const datos = await graphql(
    `mutation BorrarUsuario($email: String!) { borrarUsuario(email: $email) }`,
    { email: email.trim() },
  );
  return datos.borrarUsuario;
}

/** ------------- SESIÓN ------------- */

/**
 * Inicia sesión. El servidor guarda la sesión y envía la cookie.
 * @param {string} email - Email del usuario (se recortan los espacios; el servidor no distingue mayúsculas).
 * @param {string} password - Contraseña en claro; solo viaja al servidor y no se guarda en el navegador.
 * @returns {Promise<{ id:string, nombre:string, email:string, rol:string }>} El usuario que ha entrado.
 * @throws {ErrorApi} BAD_USER_INPUT si las credenciales no son correctas, TOO_MANY_REQUESTS si hay demasiados intentos fallidos.
 */
export async function loguearUsuario(email, password) {
  const datos = await graphql(
    `mutation Login($email: String!, $password: String!) {
      login(email: $email, password: $password) { ${CAMPOS_USUARIO} }
    }`,
    { email: email.trim(), password },
  );
  return datos.login;
}

/**
 * Devuelve el usuario con la sesión abierta.
 * @returns {Promise<{ id:string, nombre:string, email:string, rol:string }|null>} null si no hay sesión
 *   (api.js ya lleva al login si la página no es la de login).
 * @throws {ErrorApi} Cualquier error que no sea "no hay sesión" (red, servidor...).
 */
export async function obtenerUsuarioActivo() {
  try {
    const datos = await graphql(`query { yo { ${CAMPOS_USUARIO} } }`);
    return datos.yo;
  } catch (error) {
    if (error instanceof ErrorApi && error.code === "UNAUTHENTICATED") return null;
    throw error;
  }
}

/**
 * Cierra la sesión: el servidor la destruye y borra la cookie.
 * @returns {Promise<void>} Se resuelve cuando el servidor ha cerrado la sesión.
 * @throws {ErrorApi} UNAUTHENTICATED si ya no había sesión, o un error de red (code "RED").
 */
export async function cerrarSesion() {
  await graphql("mutation { logout }");
}
