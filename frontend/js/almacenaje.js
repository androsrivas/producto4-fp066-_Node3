// js/almacenaje.js
// Punto de entrada ÚNICO a todas las operaciones CRUD de la aplicación.
// Las páginas solo importan este archivo: import * as almacenaje from "./almacenaje.js";
// Por dentro, el código está dividido en submódulos de la carpeta almacenaje/:
// - usuarios.js -> usuarios y sesión (API GraphQL del servidor, promesas)
// - intercambios.js -> intercambios, selección del Dashboard y estadísticas (API GraphQL del servidor, promesas)

export {
  obtenerUsuarios,
  altaUsuario,
  borrarUsuario,
  loguearUsuario,
  obtenerUsuarioActivo,
  cerrarSesion
} from "./almacenaje/usuarios.js";

export {
  altaIntercambio,
  obtenerIntercambios,
  borrarIntercambio,
  seleccionarIntercambio,
  deseleccionarIntercambio,
  obtenerSeleccionados,
  obtenerEstadisticas,
} from "./almacenaje/intercambios.js";
