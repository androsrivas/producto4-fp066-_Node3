# Tándem · Producto 4 (FP066, equipo Node3)

Aplicación **fullstack** de intercambio de idiomas. Une el frontend del Producto 2 y la API GraphQL del Producto 3
en una sola aplicación servida por Express, con:

- **Mongoose** como ODM (sustituye al driver nativo de MongoDB).
- **Sesión en el servidor** (`express-session` + `connect-mongo`) y **roles** `admin` / `usuario` con matriz de permisos.
- Frontend que habla con el servidor mediante **fetch** (`frontend/js/api.js`) en lugar de localStorage / IndexedDB.
- **Socket.io** (PUB/SUB): si alguien publica o selecciona un intercambio, el Dashboard se actualiza solo.
- **HTTPS**.

Stack: Node.js 22 · Express 5 · Apollo Server · MongoDB 7 · Mongoose · Socket.io · Vanilla JS (módulos ES) · Bootstrap 5.3.3.

**Demo desplegada (Render + MongoDB Atlas):** https://node3-tandem-p4.onrender.com · la primera visita puede tardar unos 50 s si el servicio está dormido. Pasos en [backend/README.md](backend/README.md#despliegue-render--mongodb-atlas).

> **Estado (Fase 2).** Ya están la sesión en el servidor (#11), Express sirviendo el frontend (#2) y el cliente `api.js` (#14).
> Mongoose, roles, Socket.io y HTTPS están en pull requests abiertas. Este README describe cómo arrancarlo **hoy**, el plan del P4 y los **contratos** que el equipo ha acordado. La versión final del README se escribe en la issue #28.

## Puesta en marcha (estado actual)

### Backend
Instrucciones completas en [`backend/README.md`](backend/README.md). Resumen, desde la raíz del repositorio:

```bash
docker compose up -d          # MongoDB en localhost:27017
cd backend
npm install
cp .env.example .env          # y edita SESSION_SECRET
npm run seed                  # datos de ejemplo
npm run dev                   # http://localhost:4000/graphql
```

### Frontend
Express sirve también el frontend (una sola aplicación, mismo origen que `/graphql`): con el servidor en marcha basta abrir
`http://localhost:4000/`, que redirige a `/pages/index.html`. Ya no hace falta Live Server.

En producción (`NODE_ENV=production`) helmet aplica una CSP que solo permite cargar Bootstrap y jQuery desde sus CDN, las fuentes de Google (Poppins y Material Symbols), y conectar con el mismo origen (`/graphql` y Socket.io) y jsDelivr, para los *source maps* de Bootstrap.

En producción CORS queda desactivado porque el navegador y la API comparten origen.

### HTTPS en local

Si existen `backend/certs/key.pem` y `backend/certs/cert.pem`, el servidor arranca en **HTTPS** (`https://localhost:4000`); si no, en HTTP.
Los certificados no se suben al repositorio (`backend/certs/` está en `.gitignore`). Para generarlos, desde la raíz:

```bash
# Opción A: mkcert (el navegador confía en el certificado, sin avisos)
mkcert -install
mkdir backend/certs
mkcert -key-file backend/certs/key.pem -cert-file backend/certs/cert.pem localhost 127.0.0.1 ::1

# Opción B: openssl (certificado autofirmado; el navegador pide aceptar el aviso una vez)
mkdir backend/certs
openssl req -x509 -newkey rsa:2048 -nodes -days 365 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" \
  -keyout backend/certs/key.pem -out backend/certs/cert.pem
```

En CodeSandbox y Render no hacen falta: el proxy ya ofrece HTTPS y el servidor detrás va en HTTP (`trust proxy` activado para que las cookies `secure` funcionen).

## Plan del Producto 4

| Fase | Fechas | Qué se hace |
|---|---|---|
| 0 · Arranque | 1–3 dic | Repositorio nuevo, Express sirve el frontend, contratos (este README) |
| 1 · Bases en paralelo | 4–10 dic | Mongoose (modelos, plugin, seed), HTTPS, sesión, permisos, `api.js` y caché |
| 2 · Integración | 11–13 dic | Permisos en los resolvers, `almacenaje` con fetch, UI por rol, Socket.io |
| 3 · Pruebas | 14–15 dic | Colección Postman P4, pruebas cruzadas, revisión de seguridad |
| 4 · Entrega | 16–18 dic | Render + Atlas, README final y JSDoc, memoria, vídeo |

### Roles del equipo

| Rol | Etiqueta | Responsable | Ámbito |
|---|---|---|---|
| A | `rol:mongoose` | Federico Tito | Modelos y repositorios Mongoose, HTTPS, despliegue |
| B | `rol:tiempo-real` | Gerard Garro | `api.js` (fetch), reescritura de `almacenaje`, Socket.io |
| C | `rol:roles-seguridad` | Andrea Ros | `express-session`, matriz de permisos, UI por rol, Postman, README |

### Estructura prevista
Los archivos marcados con `+` son nuevos en el P4 y los marcados con `−` desaparecen.

```
backend/src/
  index.js                  Express + Apollo + estáticos del frontend + servidor HTTP(S)    (#2, #10)
  models/                 + Usuario.js, Intercambio.js                                      (#5, #6)
  plugins/                + plugin propio de Mongoose                                        (#7)
  auth/                   + sesion.js (express-session), permisos.js (matriz y puede())     (#11, #12)
  sockets/index.js        + Servidor Socket.io y publicar()                                  (#21)
  repositories/             usuarios.js, intercambios.js, ahora con Mongoose                 (#8)
  db/conexion.js            mongoose.connect con reintentos                                  (#4)
  db/inicializar.js       − sustituido por los esquemas Mongoose
frontend/js/
  api.js                  + graphql(query, variables): único punto que usa fetch            (#14, #15)
  socket.js               + Cliente Socket.io del Dashboard                                  (#23)
  almacenaje/usuarios.js    con fetch en lugar de localStorage                               (#17)
  almacenaje/intercambios.js  con fetch en lugar de IndexedDB                                (#18)
  almacenaje/bd.js        − 
  almacenaje/demo.js      − 
```

## Contratos

Interfaces entre las tres partes, acordadas en el issue #3. Si hay que cambiar alguna, se cambia **aquí primero** y se avisa al resto.

### Roles y permisos

En Mongo el rol se guarda como `admin` / `usuario`; en GraphQL se expone como el enum `Rol { ADMIN USUARIO }`.
Los permisos tienen la forma `recurso:acción:alcance`, donde el alcance es `any` (cualquiera) u `own` (solo lo propio:
el `email` del intercambio o del usuario coincide con el de la sesión).

| Rol | Permisos |
|---|---|
| `admin` | `*:any` (todo) |
| `usuario` | `intercambio:crear:own`, `intercambio:leer:own`, `intercambio:borrar:own`, `intercambio:seleccionar:own`, `usuario:leer:own` |

- La matriz vive solo en `backend/src/auth/permisos.js`. Los resolvers llaman a `requerirPermiso(contexto, accion, recurso?)`, que lanza `UNAUTHENTICATED` o `FORBIDDEN`. La acción se pide **sin alcance** (`"intercambio:borrar"`): la matriz decide si es `any` u `own`.
  Con alcance `own` el `recurso` es obligatorio: sin él se deniega (falla cerrado). En los listados, el resolver usa `requerirAlcance(contexto, accion)` y, si devuelve `own`, filtra por el email de la sesión.
- La seguridad está en el **servidor**. La UI solo oculta lo que el usuario no puede hacer.
- Un usuario normal solo ve sus intercambios aunque envíe otro email en el filtro. Gestionar usuarios es solo del admin.
- Un admin no se puede borrar a sí mismo ni quitarse el rol si es el último admin.

### Sesión

- `express-session` + `connect-mongo`: la sesión se guarda en la colección `sessions` y sobrevive a un reinicio del servidor.
- Cookie `httpOnly`, `secure` en HTTPS y `sameSite: "lax"`. El frontend **no guarda credenciales**: ni token ni usuario. Solo guarda en `sessionStorage` la caché de consultas (se borra al cerrar la pestaña).
- `login` regenera la sesión (evita la fijación de sesión) y guarda `usuarioId`; el rol se lee de Mongo en cada petición (así un `cambiarRol` se aplica al momento). `logout` la destruye y borra la cookie.
- Desaparece el JWT: `jsonwebtoken`, `JWT_SECRET` y la cabecera `Authorization`. Se añade `SESSION_SECRET` (obligatoria).

### Cambios en el esquema GraphQL

| Cambio | Detalle |
|---|---|
| `enum Rol { ADMIN USUARIO }` | Nuevo |
| `Usuario.rol: Rol!` | Nuevo campo |
| `UsuarioInput.rol: Rol` | Opcional. Solo lo tiene en cuenta un admin; un usuario normal que lo envía recibe `FORBIDDEN` |
| `login(email, password): Usuario!` | Antes devolvía `AuthPayload { token, usuario }`. `AuthPayload` desaparece |
| `cambiarRol(email, rol): Usuario!` | Nueva mutación, solo admin |

El resto de consultas y mutaciones del P3 se mantienen con el mismo nombre (ver [`backend/README.md`](backend/README.md#api-graphql)).

### Cliente fetch (`frontend/js/api.js`)

- `graphql(query, variables, { cache })` hace `POST /graphql` con `credentials: "include"` y las cabeceras
  `Content-Type: application/json` y `X-Requested-With: tandem`. Timeout de 10 s con `AbortController`.
- Ningún otro archivo del frontend llama a `fetch`. `almacenaje/*.js` mantiene los nombres de función del P2,
  pero ahora **todas devuelven promesas**.
- Los errores llegan como `ErrorApi { code, campo, status }`. `campo` permite marcar el campo del formulario.
  Un fallo de red o un HTTP 5xx da `code: "RED"`. `UNAUTHENTICATED` redirige a `login.html`.
- Caché de las consultas (no de las mutaciones) con un TTL corto, guardada en `sessionStorage` (por pestaña, se borra al cerrarla). Se vacía entera después de cada mutación (incluidos `login` y `logout`) y con cada evento del socket (`invalidar()` sin argumento).

### Eventos Socket.io

Namespace `/intercambios`. La conexión reutiliza la sesión de Express y se rechaza (`connect_error`) si no hay `usuarioId`.
Al conectarse, cada cliente entra en la room `user:<email>` (un intercambio guarda el email de su propietario) y, si es admin, también en `admins`.

| Evento | Payload | Lo reciben |
|---|---|---|
| `intercambio:creado` | El intercambio completo | `user:<email del propietario>` + `admins` |
| `intercambio:borrado` | `{ id }` | `user:<email del propietario>` + `admins` |
| `intercambio:seleccionado` | `{ id }` | `user:<email del propietario>` + `admins` |
| `intercambio:deseleccionado` | `{ id }` | `user:<email del propietario>` + `admins` |

- Se publica **después** de guardar en Mongo, nunca antes.
- `borrarUsuario` emite `intercambio:borrado` por cada intercambio borrado en cascada.
- Al reconectar, el cliente vuelve a pedir los datos, porque se pueden haber perdido eventos durante la desconexión.

### Códigos de error (`extensions.code`)

| Código | HTTP | Cuándo |
|---|---|---|
| `BAD_USER_INPUT` | 400 | Datos no válidos, credenciales incorrectas, email duplicado |
| `UNAUTHENTICATED` | 401 | No hay sesión o ha caducado |
| `FORBIDDEN` | 403 | **Nuevo.** Hay sesión, pero el rol no tiene permiso para esa acción o ese recurso |
| `NOT_FOUND` | 404 | El usuario o el intercambio no existe |
| `TOO_MANY_REQUESTS` | 429 | Demasiados logins fallidos para ese email |
| `INTERNAL_SERVER_ERROR` | 500 | Error inesperado (mensaje genérico en producción) |

### Flujo de trabajo

- Una rama por issue: `feature/<issue>-<nombre>` (p. ej. `feature/14-api-fetch`).
- Commits como en el P3. Pull request a `main` con `Closes #n` y al menos una revisión aprobada.
- Las tareas están en los issues del milestone del Producto 4, con las etiquetas `fase:N` y `rol:*`.

### Credenciales de demo

`npm run seed` (desde `backend/`) vacía las colecciones `usuarios` e `intercambios` y carga estos datos; se puede repetir y siempre deja lo mismo.

| Rol | Nombre | Email | Contraseña | Intercambios |
|---|---|---|---|---|
| `admin` | Laura Puig | `laura@tandem.com` | `1234` | 2 |
| `usuario` | John Smith | `john@tandem.com` | `abcd` | 1 |
| `usuario` | Aya Tanaka | `aya@tandem.com` | `5678` | 1 |

Las contraseñas se guardan con hash bcrypt, nunca en claro.

## Frontend: organización y componentes

Se mantiene la organización del Producto 2. Con el P4 cambia lo que hay dentro de `almacenaje/` (ver «Estructura prevista»).

```
frontend/
  pages/
    index.html              Dashboard
    login.html              Login
    exchanges.html          Intercambios
    users.html              Usuarios
  css/
    styles.css              estilos propios
  js/
    almacenaje.js           punto de entrada único al CRUD (fachada que reexporta los submódulos)
    almacenaje/             usuarios.js, intercambios.js (+ bd.js y demo.js hasta #18)
    componentes/
      layout.js             cabecera y pie comunes, usuario activo, cerrar sesión
      formulario.js         formulario con validación Bootstrap (alta de intercambios y usuarios)
      tabla.js              tabla de consulta y borrado (intercambios y usuarios)
      tarjeta.js            tarjeta arrastrable del Dashboard
      grafico.js            gráfico de barras con canvas
    utils/
      constantes.js         TIPOS, COLORES_TIPO
      dom.js                escaparHtml, mostrarAviso, celda
      formato.js            formatearFecha, formatearMes
      validacion.js         esEmail, esFecha, longitudEntre, marcar, limpiarMarcas
    int_1_dashboard.js      script de la página Dashboard
    int_2_login.js          script de la página Login
    int_3_intercambios.js   script de la página Intercambios
    int_4_usuarios.js       script de la página Usuarios
```

Dependencias en un solo sentido:
`int_N_*.js` → `componentes/` y `utils/` → `almacenaje.js` → `almacenaje/*` → `api.js` (P4).

### Reglas del proyecto
1. Las páginas acceden a los datos solo con `import * as almacenaje from "./almacenaje.js"`. Nunca usan `fetch`, localStorage ni IndexedDB directamente.
2. Cada script de página importa primero `./componentes/layout.js`, que genera la barra de navegación (con `#usuarioActivo`) y el pie.
3. Cada HTML indica su página en `<body data-pagina="...">` (`dashboard`, `login`, `intercambios`, `usuarios`) e incluye `<header id="layout-header">` y `<footer id="layout-footer">` vacíos.
4. Todos los `import` llevan la extensión `.js` (el navegador no la completa).
5. Los nombres de las APIs del navegador no se traducen (`fetch`, `transaction`, `getItem`...).
6. Los formularios de alta y las tablas de consulta y borrado se construyen con `componentes/formulario.js` y `componentes/tabla.js`. Las páginas solo aportan las reglas de validación, la fila y lo que pasa al guardar o borrar.

### formulario.js
`crearFormulario(formulario, reglas)` recibe el `<form>` y un objeto con una regla por campo (la clave es el `id` del campo).
Cada regla devuelve:
1. `true`: campo válido (verde).
2. `false`: no válido; se muestra el `.invalid-feedback` escrito en el HTML.
3. Un texto: no válido; ese texto sustituye al del `.invalid-feedback` (p. ej. «Ya existe un usuario con este email»).

Devuelve un objeto con:

| Miembro | Uso |
|---|---|
| `campos` | Los elementos del formulario por `id` |
| `validar()` | Valida y marca todos los campos; devuelve `true`/`false` |
| `valores()` | Valores recortados (las contraseñas no se recortan) |
| `limpiar(conservar)` | Vacía el formulario y quita las marcas; mantiene los campos indicados |
| `invalidar(id, mensaje)` | Marca un campo en rojo desde fuera (en el P4, con el `campo` de un `ErrorApi`) |
| `alEnviar(manejador, alFallar)` | Evita la recarga, valida, desactiva el botón y llama a `manejador(valores)` |

Incluye validación en vivo: al salir de un campo con texto y al corregir uno ya marcado.

### tabla.js
| Función | Uso |
|---|---|
| `pintarTabla({ tbody, datos, crearFila, mensajeVacio, contador })` | Pinta las filas; si no hay datos, una fila con el mensaje que ocupa todas las columnas. Actualiza el contador |
| `crearBotonBorrar(datos, etiqueta)` | Devuelve un `<td>` con el botón «Borrar»; `datos` se guarda en `data-*` |
| `alBorrar(tbody, manejador)` | Un solo listener para todos los botones (delegación). `manejador(datos)` devuelve `false` si se cancela o falla, y el botón se reactiva |

## Equipo Node3
| Nombre | GitHub | LinkedIn |
|---|---|---|
| Gerard Garro | @GerardGarroo |
| Andrea Ros | @androsrivas |
| Federico Tito | @FedericoTito21 |

