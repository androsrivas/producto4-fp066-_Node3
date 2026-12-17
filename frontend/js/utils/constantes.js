// js/utils/constantes.js
// Valores compartidos por varias páginas y componentes

/** Tipos tal y como se ven en la interfaz. */
export const TIPOS = ["Ofrezco idioma", "Busco idioma"];

export const COLORES_TIPO = {
    "Ofrezco idioma": "#0d6efd",
    "Busco idioma": "#198754",
};

/**
 * Valor del enum Rol del servidor para el administrador (el usuario normal es "USUARIO")
 */
export const ROL_ADMIN = "ADMIN";

/**
 * Indica si el usuario es administrador. Solo sirve para decidir qué se ve en la interfaz:
 * los permisos los comprueba el servidor.
 * @param {{ rol?:string }|null} usuario - El usuario activo (o null si no hay sesión).
 * @returns {boolean} true si es admin; false si es un usuario normal o no hay sesión. 
 */
export function esAdmin(usuario) {
    return usuario?.rol === ROL_ADMIN;
}

/** Valor del enum TipoIntercambio del servidor que corresponde a cada tipo de la interfaz. */
const TIPO_A_API = {
    "Ofrezco idioma": "OFREZCO_IDIOMA",
    "Busco idioma": "BUSCO_IDIOMA",
};

const TIPO_A_UI = Object.fromEntries(Object.entries(TIPO_A_API).map(([ui, api]) => [api, ui]));

/**
 * Convierte un tipo de la interfaz ("Ofrezco idioma") al del servidor ("OFREZCO_IDIOMA").
 * Un valor desconocido se deja como está: el servidor lo rechazará.
 * @param {string} tipo
 * @returns {string}
 */
export function tipoParaApi(tipo) {
    return TIPO_A_API[tipo] ?? tipo;
}

/**
 * Convierte un tipo del servidor ("OFREZCO_IDIOMA") al de la interfaz ("Ofrezco idioma").
 * @param {string} tipo
 * @returns {string}
 */
export function tipoParaUi(tipo) {
    return TIPO_A_UI[tipo] ?? tipo;
}
