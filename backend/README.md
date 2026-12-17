# Tándem · Backend (Producto 4, FP066, equipo Node3)

API GraphQL con **Node.js + Express + Apollo Server** y persistencia en **MongoDB** (driver nativo, sin ODM).
Sustituye a la persistencia en el navegador del Producto 2: mismos datos (usuarios e intercambios de idiomas),
ahora en un servidor con sesión (`express-session`, cookie `tandem.sid`).

## Requisitos

- Node.js 22 o superior
- MongoDB 7: en local con Docker (ver más abajo) o una base en MongoDB Atlas

## Puesta en marcha

Desde la raíz del repositorio:

```bash
docker compose up -d          # MongoDB en localhost:27017
cd backend
npm install
cp .env.example .env          # y edita SESSION_SECRET (ver tabla de variables)
npm run seed                  # carga los datos de ejemplo
npm run dev                   # servidor con recarga en http://localhost:4000/graphql
```

Abre `http://localhost:4000/graphql` en el navegador para usar Apollo Sandbox (fuera de producción).
Comprobación rápida de que el servidor responde: `http://localhost:4000/healthy`.

### Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Arranca el servidor con nodemon (recarga al guardar) |
| `npm start` | Arranca el servidor (producción) |
| `npm run seed` | Carga los datos de ejemplo. Se puede ejecutar varias veces sin duplicar |
| `npm run lint` | Revisa el código con ESLint |

### Variables de entorno (`backend/.env`)

El servidor no arranca si falta una variable obligatoria. `.env` no se sube al repositorio; `.env.example` sirve de plantilla.

| Variable | Obligatoria | Valor por defecto | Descripción |
|---|---|---|---|
| `MONGODB_URI` | Sí | | URI de MongoDB. Local: `mongodb://localhost:27017`. Atlas: la `mongodb+srv://...` |
| `SESSION_SECRET` | Sí | | Secreto que firma la cookie de sesión. Largo y privado. Generar con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `MONGODB_DB` | No | `tandem` | Nombre de la base de datos |
| `MONGODB_MAX_POOL` | No | `10` | Conexiones máximas del pool de Mongoose |
| `MONGODB_TIMEOUT_MS` | No | `5000` | Milisegundos que espera Mongoose a encontrar el servidor antes de dar un intento por fallido |
| `MONGODB_REINTENTOS` | No | `5` | Intentos de la primera conexión, con espera de 1 s, 2 s, 4 s... Si se agotan, el servidor no arranca |
| `PORT` | No | `4000` | Puerto de Express |
| `SESSION_MAX_AGE_MIN` | No | `120` | Minutos que dura la sesión |
| `NODE_ENV` | No | | `production` oculta los detalles de los errores internos y desactiva la landing page de Apollo |
| `CORS_ORIGIN` | No | cualquiera | Orígenes permitidos por CORS, separados por comas. **Solo se usa fuera de producción** (Apollo Sandbox, Postman): en producción el frontend lo sirve el mismo Express, es el mismo origen y no se aplica CORS. Vacío = cualquier origen |
| `LOGIN_MAX_INTENTOS` | No | `5` | Intentos de login fallidos por email antes de bloquear |
| `LOGIN_VENTANA_MIN` | No | `15` | Minutos de bloqueo |

## Datos de ejemplo (`npm run seed`)

| Usuario | Email | Contraseña |
|---|---|---|
| Laura Puig | `laura@tandem.com` | `1234` |
| John Smith | `john@tandem.com` | `abcd` |
| Aya Tanaka | `aya@tandem.com` | `5678` |

Más 4 intercambios de ejemplo. El script crea las colecciones con sus validadores e índices si no existen
y, para cada usuario de ejemplo, borra sus datos anteriores antes de volver a crearlos. Por eso es idempotente.

## Arquitectura

```
backend/src/
  index.js                  Express + helmet + CORS + Apollo en /graphql
  config.js                 Lee .env y falla si falta algo obligatorio
  seed.js                   Script de datos de ejemplo
  auth/sesion.js            express-session + connect-mongo: crearSesion, iniciarSesion, cerrarSesion
  graphql/
    typeDefs.graphql        Esquema GraphQL
    contexto.js             Lee usuarioId de la sesión, carga el usuario de Mongo y lo pone en el contexto
    resolvers/              usuarios.js e intercambios.js (validación y reglas de negocio)
  repositories/             Acceso a MongoDB: usuarios.js e intercambios.js
  services/auth.js          bcrypt (hash de contraseñas) y tiempo constante en el login
  db/                       conexion.js (cliente Mongo) e inicializar.js (validadores $jsonSchema e índices)
  utils/                    errores.js (errores con código), validacion.js, limiteIntentos.js
  data/demo.js              Datos de ejemplo
```

Flujo de una petición: **resolver** (comprueba la sesión y valida los datos) → **repositorio** (consulta MongoDB) → **base de datos**.
Los resolvers nunca hablan con MongoDB directamente y los repositorios no conocen GraphQL.

### Base de datos

Dos colecciones, con validadores `$jsonSchema` creados al arrancar:

- `usuarios`: `nombre`, `email` (único), `passwordHash` (hash bcrypt, nunca la contraseña).
- `intercambios`: `titulo` (3-100), `email` del autor, `fecha` (`AAAA-MM-DD`), `descripcion` (1-500), `tipo`, `seleccionado`. Índice por fecha.

Borrar un usuario borra también sus intercambios (en cascada).

## API GraphQL

Endpoint: `POST /graphql`. Todas las operaciones exigen sesión salvo `login`. El login responde con la cookie `tandem.sid` (`HttpOnly`); el navegador, Postman y Apollo Sandbox la reenvían solos en las peticiones siguientes.

No hay token ni cabecera `Authorization`.

### Consultas

| Consulta | Devuelve |
|---|---|
| `yo` | El usuario autenticado |
| `usuarios` | Todos los usuarios (sin contraseña) |
| `intercambios(filtro: { tipo, email })` | Intercambios, opcionalmente filtrados por tipo y/o email. Incluye el `autor` |
| `seleccionados` | Intercambios seleccionados en el Dashboard |
| `estadisticas` | Recuento de intercambios `porTipo` y `porMes` (`AAAA-MM`) |

### Mutaciones

| Mutación | Qué hace |
|---|---|
| `login(email, password)` | **Pública.** Regenera la sesión, guarda `usuarioId` y devuelve el `Usuario` |
| `logout` | Destruye la sesión y borra la cookie `tandem.sid`. Devuelve `true` |
| `altaUsuario(input)` | Crea un usuario. Nombre 2-50 caracteres, email válido, contraseña de 4 a 30 sin espacios |
| `borrarUsuario(email)` | Borra el usuario y sus intercambios |
| `altaIntercambio(input)` | Crea un intercambio. El email debe ser de un usuario existente |
| `borrarIntercambio(id)` | Borra un intercambio |
| `seleccionarIntercambio(id)` / `deseleccionarIntercambio(id)` | Marca o desmarca en el Dashboard |

### Ejemplo

```graphql
mutation {
  login(email: "laura@tandem.com", password: "1234") { id nombre email }
}
```

Con la cookie de sesión que ha dejado el login:

```graphql
query {
  intercambios(filtro: { tipo: OFREZCO_IDIOMA }) { titulo fecha autor { nombre email } }
  estadisticas { porTipo { tipo total } porMes { mes total } }
}
```

### Errores

Los errores llevan un código en `extensions.code`:

| Código | Cuándo |
|---|---|
| `BAD_USER_INPUT` | Datos no válidos, credenciales incorrectas, email duplicado |
| `NOT_FOUND` | El usuario o el intercambio no existe |
| `UNAUTHENTICATED` | No hay sesión o ha caducado (HTTP 401) |
| `FORBIDDEN` | Hay sesión, pero el rol no puede hacer esa acción o no sobre ese recurso (HTTP 403) | 
| `TOO_MANY_REQUESTS` | Demasiados logins fallidos para ese email (HTTP 429). Indica `reintentarEnSegundos` |
| `INTERNAL_SERVER_ERROR` | Error inesperado. En producción solo se envía un mensaje genérico, sin stacktrace |

### Seguridad

- Contraseñas con **bcrypt**; el hash nunca sale en la API.
- **Sesión en el servidor** (`express-session` + `connect-mongo`, colección `sessions`): cookie `tandem.sid` firmada con `SESSION_SECRET`, `httpOnly`, `sameSite: "lax"` y `secure` en producción. EL login regenera la sesión (evita la fijación de sesión).
- **Roles y permisos en el servidor** (`auth/permisos.js`): un usuario normal solo ve y modifica sus intercambios; gestionar usuarios es solo del admin. Ver «Roles y permisos» en el README principal.
- **helmet** (cabeceras de seguridad, con CSP en producción) y **CORS** solo en desarrollo (en producción el frontend y la API comparten origen).
- Límite de **intentos de login** por email (5 fallos, 15 minutos) y tiempo de respuesta constante, exista o no el usuario.
- Los errores internos y el stacktrace no se envían al cliente en producción.

## Pruebas

La colección de Postman está en [`../postman/Tandem-P4.postman_collection.json`](../postman/Tandem-P4.postman_collection.json)
(57 peticiones, con comprobaciones automáticas de casos correctos y de error).
Con el servidor en marcha y los datos de ejemplo cargados:

- **Postman:** importa la colección y ejecútala con el *Collection Runner*, en orden. EL login guarda la cookie de sesión `tandem.sid` y Postman la envía sola en las peticiones siguientes (no hace falta configurar ninguna autorización).
- **Línea de comandos:** `npx newman run postman/Tandem-P4.postman_collection.json` (desde la raíz del repositorio).

## Despliegue (Render + MongoDB Atlas)

**Demo desplegada:** https://node3-tandem-p4.onrender.com (credenciales de demo más arriba).
El plan gratuito de Render se duerme tras unos 15 minutos sin uso: la primera visita puede tardar unos 50 s.

Express sirve el frontend, GraphQL y Socket.io en el mismo servicio y puerto, así que no hay CORS y la cookie de sesión vale para todo.

1. **Atlas:** clúster gratuito (M0) y un usuario de base de datos con **permisos mínimos**: rol `readWrite` solo sobre la base de datos `tandem_p4` (no `atlasAdmin`). En *Network Access*, acceso desde cualquier IP (`0.0.0.0/0`), porque Render Free no tiene IP fija. Copia la URI `mongodb+srv://...`.
2. **Render:** *New Web Service* con este repositorio (como repositorio Git público), *Root Directory* `backend`, *Build Command* `npm ci`, *Start Command* `npm start` y plan *Free*.
3. **Variables de entorno:**

   | Variable | Valor |
   |---|---|
   | `MONGODB_URI` | La URI de Atlas |
   | `MONGODB_DB` | `tandem_p4` |
   | `SESSION_SECRET` | Cadena aleatoria (botón *Generate* de Render) |
   | `NODE_ENV` | `production` |
   | `NODE_VERSION` | `22` |

   Render define `PORT` por su cuenta y `CORS_ORIGIN` no hace falta (mismo origen). Sin `MONGODB_URI` el servidor no arranca (`Falta la variable de entorno MONGODB_URI`): es lo esperado.
4. **Datos de ejemplo, una sola vez:** cambia temporalmente el *Build Command* a `npm ci && npm run seed`, deja que despliegue (en el log sale «Datos de ejemplo cargados») y vuelve a ponerlo en `npm ci`. Así el seed usa la URI guardada en Render y no hace falta tenerla en local. El seed vacía y vuelve a cargar usuarios e intercambios.

### Qué cambia en producción
- **HTTPS:** lo pone el proxy de Render. Con `trust proxy`, Express ve la petición como HTTPS y la cookie `tandem.sid` sale con `HttpOnly; Secure; SameSite=Lax`.
- **Errores:** sin stacktrace ni detalles internos.
- **Cabeceras:** helmet con CSP propia y HSTS.
- **Socket.io:** usa la misma sesión y conecta por WebSocket a través del proxy.

### Comprobado en la URL pública
`/healthy` 200; `/` redirige a `/pages/index.html`; HSTS y CSP; login como admin (`ADMIN`) y como usuario (`USUARIO`) con cookie `Secure`; `usuarios` devuelve 3 al admin y `FORBIDDEN` al usuario; el usuario solo ve sus intercambios; Socket.io conecta para los dos y, cuando el usuario crea y borra un intercambio, el evento le llega a él y al admin; sin sesión, `UNAUTHENTICATED`.

**CodeSandbox:** el repositorio también trae `.devcontainer/` y `.codesandbox/tasks.json` (Node 22, arranque en el puerto 4000, tareas de seed y tests) por si se quiere abrir allí, con las mismas variables (`MONGODB_DB=tandem` o la que se use).

## Flujo de trabajo del equipo

Una rama por tarea (`feature/faseN-...`), pull request a `main` con "Closes #n" y al menos una revisión aprobada.
Las tareas están en los issues del milestone *Producto 3 · 30/11/2026*.
