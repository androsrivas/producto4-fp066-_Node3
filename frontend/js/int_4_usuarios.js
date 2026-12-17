// js/int_4_usuarios.js
// Página de Usuarios: alta con validación, consulta y borrado (servidor vía almacenaje.js).
import { actualizarBarra } from "./componentes/layout.js";
import * as almacenaje from "./almacenaje.js";
import { ErrorApi } from "./api.js";
import { crearFormulario } from "./componentes/formulario.js";
import {
  pintarTabla,
  crearBotonBorrar,
  alBorrar,
} from "./componentes/tabla.js";
import { mostrarAviso, celda } from "./utils/dom.js";
import { esEmail, longitudEntre } from "./utils/validacion.js";
import { esAdmin } from "./utils/constantes.js";

// Letras (con tildes), espacios, punto, apóstrofo y guion. Debe empezar por letra.
const NOMBRE_RE = /^\p{L}[\p{L} .'-]*$/u;
// const PASSWORD_MIN = 4;
// const PASSWORD_MAX = 30;

// Elementos de la página
const tbody = document.getElementById("tablaUsuarios");
const total = document.getElementById("totalUsuarios");
const contenedorMensajes = document.getElementById("mensajes");
const contenido = document.getElementById("contenidoUsuarios");

// MENSAJES
function mostrarMensaje(texto, tipo = "success") {
  mostrarAviso(contenedorMensajes, texto, tipo, 4000);
}

// VALIDACIÓN: el formulario solo comprueba el formato; que el email ya exista lo decide el servidor
// (altaUsuario devuelve false) y se marca en el campo al enviar.
// FORMULARIO (componente): reglas de validación de cada campo.
const formulario = crearFormulario(document.getElementById("formUsuario"), {
  nombre: (v) => longitudEntre(v, 2, 50) && NOMBRE_RE.test(v.trim()),
  email: (v) => esEmail(v) || "Introduce un email válido.",
  password: (v) => v.length >= 4 && v.length <= 30 && !/\s/.test(v),
});

// ALTA
formulario.alEnviar(
  async ({ nombre, email, password }) => {
    const usuario = { nombre, email: email.toLowerCase(), password };
    try {
      // altaUsuario devuelve false si el email ya existe
      if (!(await almacenaje.altaUsuario(usuario))) {
        formulario.invalidar("email", "Ya existe un usuario con este email.");
        mostrarMensaje("Ese email ya está registrado.", "warning");
        return;
      }

      formulario.limpiar();
      await refrescar(usuario.email);
      mostrarMensaje(`Usuario «${usuario.nombre}» dado de alta.`);
    } catch (error) {
      console.error(error);
      mostrarMensaje(textoDeError(error, "No se ha podido guardar el usuario."), "danger");
    }
  },
  () => mostrarMensaje("Revisa los campos marcados.", "warning"),
);

// Texto para el aviso: el del servidor si es un error esperado (sin permiso, datos no válidos...).
function textoDeError(error, porDefecto) {
  const esperado = ["FORBIDDEN", "BAD_USER_INPUT", "NOT_FOUND"];
  return error instanceof ErrorApi && esperado.includes(error.code) ? error.message : porDefecto;
}

// CONSULTA
function crearFila(usuario, emailActivo, emailNuevo) {
  const fila = document.createElement("tr");
  if (usuario.email === emailNuevo) fila.classList.add("fila-nueva");

  // Nombre (con distintivo si es el usuario con la sesión abierta)
  const tdNombre = celda(usuario.nombre);
  if (usuario.email === emailActivo) {
    const badge = document.createElement("span");
    badge.className = "badge text-bg-info ms-2";
    badge.textContent = "Sesión activa";
    tdNombre.appendChild(badge);
  }

  // Un admin no puede borrarse a sí mismo (el servidor lo rechaza): en su fila no hay botón
  const propio = usuario.email === emailActivo;
  fila.append(
    tdNombre,
    celda(usuario.email),
    propio
      ? celda("")
      : crearBotonBorrar(
        { email: usuario.email, nombre: usuario.nombre },
        `Borrar a ${usuario.nombre}`,
      ),
  );
  return fila;
}

// Vuelve a leer los usuarios y repinta la tabla (orden alfabético por nombre).
async function refrescar(emailNuevo = null) {
  let usuarios = [];
  let emailActivo = null;
  try {
    usuarios = [...(await almacenaje.obtenerUsuarios())].sort((a, b) =>
      String(a.nombre).localeCompare(String(b.nombre), "es"),
    );
    emailActivo = (await almacenaje.obtenerUsuarioActivo())?.email ?? null;
  } catch (error) {
    console.error(error);
    const sinPermiso = error instanceof ErrorApi && error.code === "FORBIDDEN";
    mostrarMensaje(
      sinPermiso ? "Solo un administrador puede ver la lista de usuarios." : "No se han podido cargar los usuarios.",
      sinPermiso ? "warning" : "danger",
    );
  }

  pintarTabla({
    tbody,
    datos: usuarios,
    contador: total,
    mensajeVacio: "No hay usuarios registrados.",
    crearFila: (u) => crearFila(u, emailActivo, emailNuevo),
  });
}

// BORRADO
alBorrar(tbody, async ({ email, nombre }) => {
    const activo = await almacenaje.obtenerUsuarioActivo();
    const aviso = activo && activo.email === email
        ? "\nEs el usuario con la sesión abierta: se cerrará la sesión."
        : "";

    if (!confirm(`¿Borrar al usuario «${nombre}» (${email})?${aviso}`)) return false;

    try {
        await almacenaje.borrarUsuario(email);
        await refrescar();
        await actualizarBarra(); // por si se ha borrado el usuario activo
        mostrarMensaje(`Usuario «${nombre}» borrado.`);
        return true;
    } catch (error) {
        console.error(error);
        mostrarMensaje(textoDeError(error, "No se ha podido borrar el usuario."), "danger");
        return false;
    }
});

// INICIO: solo un admin gestiona usuarios. A un usuario normal no se le enseña nada ni se piden datos.
document.addEventListener("DOMContentLoaded", async () => {
  let usuario;
  try {
    usuario = await almacenaje.obtenerUsuarioActivo();
  } catch (error) {
    console.error(error);
    mostrarMensaje("No se ha podido comprobar la sesión.", "danger");
    return;
  }

  if (!usuario) return; //sin sesión: api.js ya está llevando al login

  if (!esAdmin(usuario)) {
    // Sin duración: el aviso se queda, porque en esta página no hay nada más que ver
    mostrarAviso(contenedorMensajes, "Solo un administrador puede gestionar usuarios.", "warning");
    return;
  }

  contenido.classList.remove("d-none");
  await refrescar();
});
