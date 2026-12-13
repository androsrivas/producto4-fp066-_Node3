// src/data/demo.js
// Datos de ejemplo para poder probar la aplicación.
import { Usuario, Intercambio } from "../models/index.js";
import * as usuariosRepo from "../repositories/usuarios.js";
import * as intercambiosRepo from "../repositories/intercambios.js";
import { hashPassword } from "../services/auth.js";

export const USUARIOS_DEMO = [
  { nombre: "Laura Puig", email: "laura@tandem.com", password: "1234", rol: "admin" },
  { nombre: "John Smith", email: "john@tandem.com", password: "abcd", rol: "usuario" },
  { nombre: "Aya Tanaka", email: "aya@tandem.com", password: "5678", rol: "usuario" },
];

export const INTERCAMBIOS_DEMO = [
  {
    titulo: "Conversación en inglés los martes",
    email: "john@tandem.com",
    fecha: "2026-11-03",
    descripcion:
      "Practico inglés una hora por videollamada a cambio de practicar español.",
    tipo: "OFREZCO_IDIOMA",
  },
  {
    titulo: "Busco practicar catalán",
    email: "aya@tandem.com",
    fecha: "2026-11-05",
    descripcion: "Quedada semanal para hablar catalán en un ambiente relajado.",
    tipo: "BUSCO_IDIOMA",
  },
  {
    titulo: "Intercambio español-inglés en la biblioteca",
    email: "laura@tandem.com",
    fecha: "2026-11-07",
    descripcion:
      "Sesiones de 45 minutos. Se necesita un nivel mínimo B1 de inglés.",
    tipo: "OFREZCO_IDIOMA",
  },
  {
    titulo: "Quiero perder el miedo a hablar inglés",
    email: "laura@tandem.com",
    fecha: "2026-11-09",
    descripcion:
      "Busco a alguien paciente para charlar por videollamada dos veces por semana.",
    tipo: "BUSCO_IDIOMA",
  },
];

/**
 * Carga los usuarios e intercambios de ejemplo. Es idempotente: vacía las dos colecciones antes de insertar,
 * así que ejecutarla varias veces deja siempre los mismos datos (1 admin y 2 usuarios normales).
 * Los errores no se capturan aquí: los gestiona seed.js.
 * @returns {Promise<void>}
 */
export async function cargarDatosDemo() {
  await Intercambio.deleteMany({});
  await Usuario.deleteMany({});

  for (const u of USUARIOS_DEMO) {
    const passwordHash = await hashPassword(u.password);
    await usuariosRepo.crear({
      nombre: u.nombre,
      email: u.email,
      passwordHash,
      rol: u.rol,
    });
  }
  console.log("Usuarios cargados", (await usuariosRepo.listar()).length);

  for (const i of INTERCAMBIOS_DEMO) {
    await intercambiosRepo.crear(i);
  }
  console.log(
    "Intercambios cargados",
    (await intercambiosRepo.listar()).length,
  );
}
