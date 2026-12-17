// js/int_2_login.js
// Página de inicio de sesión: valida el formulario y autentica con almacenaje.js.
import { actualizarBarra } from "./componentes/layout.js";
import * as almacenaje from "./almacenaje.js";
import { ErrorApi } from "./api.js";

// Muestra el nombre del usuario activo, o -no login- si no hay ninguno.
function mostrarUsuarioActivo() {
  return actualizarBarra();
}

// Intenta iniciar sesión en el servidor y avisa del resultado con una alerta.
// Devuelve true si ha entrado. Un fallo del servidor o de la red no se confunde con "contraseña incorrecta".
async function loguearUsuario(email, password) {
  try {
    const usuario = await almacenaje.loguearUsuario(email, password);
    await mostrarUsuarioActivo();
    alert(`Inicio de sesión correcto. Bienvenido/a, ${usuario.nombre}`);
    return true;
  } catch (error) {
    if (error instanceof ErrorApi && error.code === "BAD_USER_INPUT") {
      alert("Correo o contraseña incorrectos");
    } else if (error instanceof ErrorApi && error.code === "TOO_MANY_REQUESTS") {
      alert("Demasiados intentos fallidos. Espera un momento y vuelve a probar.");
    } else {
      console.error(error);
      alert("No se ha podido iniciar sesión. Inténtalo de nuevo.");
    }
    return false;
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  await mostrarUsuarioActivo();

  const formulario = document.getElementById("form-login");
  const loginButton = document.getElementById("loginButton");

  loginButton.addEventListener("click", async (evento) => {
    evento.preventDefault(); // evita que el formulario recargue la página

    // Validación: campos obligatorios y formato de correo (lo comprueba el propio HTML)
    if (!formulario.checkValidity()) {
      formulario.classList.add("was-validated"); // activa los avisos rojos de Bootstrap
      return;
    }
    const email = formulario.elements.email.value;
    const password = formulario.elements.password.value;
    loginButton.disabled = true;
    try {
      if (await loguearUsuario(email, password)) {
        formulario.reset();
        formulario.classList.remove("was-validated");
        window.location.href = "index.html"; // el resto de páginas exigen sesión
      }
    } finally {
      loginButton.disabled = false;
    }
  });
});
