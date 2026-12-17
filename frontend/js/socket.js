// js/socket.js
// Cliente Socket.io del Dashboard: recibe los cambios de intercambios que hacen otros usuarios (o este mismo
// usuario desde otra pestaña) y avisa a la página para que se actualice. Contrato: README, "Eventos Socket.io".
// El servidor reparte cada evento al propietario del intercambio y a los administradores.
import { invalidar } from "./api.js";

/** Namespace del servidor. */
const NAMESPACE = "/intercambios";

/** Eventos que publica el servidor (los mismos que backend/src/sockets/index.js). */
export const EVENTOS = Object.freeze([
  "intercambio:creado",
  "intercambio:borrado",
  "intercambio:seleccionado",
  "intercambio:deseleccionado",
]);

/**
 * Carga el cliente que sirve el propio servidor Socket.io (mismo origen: la cookie de sesión viaja sola)
 * y abre la conexión al namespace.
 * @returns {Promise<import("socket.io-client").Socket>} Socket ya creado (puede estar aún conectando).
 */
async function crearSocketReal() {
  const { io } = await import("/socket.io/socket.io.esm.min.js");
  return io(NAMESPACE);
}

/**
 * Abre la conexión en tiempo real. En cada evento (y al reconectar) vacía la caché del cliente y avisa a la página.
 *
 * - `invalidar()` va SIN argumento: una consulta como `seleccionados` o `estadisticas` no contiene la palabra
 *   «intercambios», así que una invalidación parcial dejaría el Dashboard desfasado.
 * - Al reconectar se avisa con `alReconectar`, porque durante la desconexión se pueden haber perdido eventos.
 * - Si el servidor rechaza la conexión por no haber sesión (UNAUTHENTICATED) no se reintenta: la propia página
 *   ya lleva al login cuando una petición responde 401.
 * - Si es el servidor quien corta (motivo "io server disconnect": logout en otra pestaña, cambio de rol o usuario
 *   borrado), Socket.io no reconecta solo. Se reconecta una vez: si la sesión sigue viva entra con las rooms de su
 *   rol actual; si no, el servidor responde UNAUTHENTICATED y se queda desconectado.
 *
 * @param {{ alCambio: (evento:string, datos:object) => void, alReconectar?: () => void }} manejadores
 *   `alCambio` recibe el nombre del evento y su payload; `alReconectar` se llama al volver la conexión.
 * @param {() => Promise<object>} [crearSocket] - Solo se cambia en las pruebas.
 * @returns {Promise<{ cerrar: () => void }>} Permite cerrar la conexión.
 */
export async function conectarTiempoReal({ alCambio, alReconectar }, crearSocket = crearSocketReal) {
  let socket;
  try {
    socket = await crearSocket();
  } catch (error) {
    console.error("Tiempo real no disponible", error); // la página sigue funcionando sin él
    return { cerrar() {} };
  }

  let yaConectado = false;
  socket.on("connect", () => {
    if (yaConectado) {
      invalidar();
      alReconectar?.();
    }
    yaConectado = true;
  });

  socket.on("connect_error", (error) => {
    if (error.message === "UNAUTHENTICATED") socket.disconnect(); // sin sesión no tiene sentido reintentar
  });

  socket.on("disconnect", (motivo) => {
    if (motivo === "io server disconnect") socket.connect();
  });

  for (const evento of EVENTOS) {
    socket.on(evento, (datos) => {
      invalidar();
      alCambio(evento, datos);
    });
  }

  return { cerrar: () => socket.disconnect() };
}
