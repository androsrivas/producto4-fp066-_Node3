// src/index.js
// Punto de entrada del servidor
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ApolloServer } from "@apollo/server";
import { ApolloServerPluginLandingPageDisabled } from "@apollo/server/plugin/disabled";
import { expressMiddleware } from "@as-integrations/express5";
import { crearContexto } from "./graphql/contexto.js";
import { conectar, cerrar } from "./db/conexion.js";
import { prepararModelos } from "./models/index.js";
import { resolvers } from "./graphql/resolvers/index.js";
import { crearFormatearError } from "./utils/errores.js";
import { crearSesion } from "./auth/sesion.js";
import { crearServidor } from "./servidor.js";
import { iniciarSockets, cerrarSockets } from "./sockets/index.js";

const app = express();
// Detrás del proxy de CodeSandbox o Render (que ponen el HTTPS) las cookies "secure" y req.protocol dependen de esto
app.set("trust proxy", 1);

// Carpeta del frontend (ruta relativa a este fichero, no al directorio desde donde se lanza node)
const rutaFrontend = fileURLToPath(new URL("../../frontend", import.meta.url));

// Cabeceras de seguridad. Fuera de producción se desactiva solo la CSP para que funcione Apollo Sandbox.
// En producción la CSP deja cargar solo lo que usa el frontend: Bootstrap y jQuery (CDN), las fuentes de Google (Poppins y Material Symbols) y las conexiones al mismo origen (fetch a /graphql y Socket.io, polling y WebSocket).
app.use(
    helmet({
        contentSecurityPolicy: config.produccion
            ? {
                  directives: {
                      "script-src": ["'self'", "https://cdn.jsdelivr.net", "https://code.jquery.com"],
                      "style-src": ["'self'", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com"],
                      "font-src": ["'self'", "https://fonts.gstatic.com"],
                      "connect-src": ["'self'", "https://cdn.jsdelivr.net"],
                  },
              }
            : false,
    }),
);
// CORS solo en desarrollo (Apollo Sandbox, Postman). En producción el frontend se sirve desde
// este mismo servidor, así que es el mismo origen y no hace falta (ni es seguro) abrirlo a otros.
if (!config.produccion) {
    app.use(cors(config.corsOrigenes.length ? { origin: config.corsOrigenes, credentials: true } : undefined));
}
app.use(express.json());

// Ruta de prueba para verificar que Express responde
app.get("/healthy", (req, res) => {
    res.json({ estado: "ok", hora: new Date().toISOString() });
});

// Una sola aplicación: Express sirve también el frontend (mismo origen que /graphql)
app.get("/", (req, res) => res.redirect("/pages/index.html"));
app.use(express.static(rutaFrontend));

// Esquema GraphQL (ruta relativa a este fichero, no al directorio desde donde se lanza node)
const typeDefs = readFileSync(new URL("./graphql/typeDefs.graphql", import.meta.url), "utf8");

await conectar(); // el log de conexión lo escribe db/conexion.js
await prepararModelos();
console.log("Modelos e índices listos");

// Sesión en el servidor (después de conectar: el store usa el cliente de Mongo).
// Se registra antes de /graphql para que los resolvers tengan req.session. Socket.io reutiliza `sesion`.
const sesion = crearSesion();
app.use(sesion);

// Los datos de ejemplo se cargan aparte con: npm run seed
const servidorApollo = new ApolloServer({
    typeDefs,
    resolvers,
    // Explícito (no depende de NODE_ENV por defecto): en producción no se envía el stacktrace,
    // porque revelaría rutas locales del servidor.
    includeStacktraceInErrorResponses: !config.produccion,
    formatError: crearFormatearError(config.produccion),
    // En producción la CSP de helmet rompería la landing page de Apollo: se desactiva
    plugins: config.produccion ? [ApolloServerPluginLandingPageDisabled()] : [],
});
await servidorApollo.start();

app.use("/graphql", expressMiddleware(servidorApollo, { context: crearContexto }));

// http.Server o https.Server: Socket.io se engancha a este mismo objeto (mismo puerto, misma sesión)
export const { server, seguro } = crearServidor(app);
iniciarSockets(server, sesion);

server.listen(config.port, () => {
    console.log(`Servidor en ${seguro ? "https" : "http"}://localhost:${config.port}`);
});

/** Cierra MongoDB y termina el proceso (Ctrl+C o parada del servidor) */
async function apagar() {
    await cerrarSockets();
    await cerrar();
    console.log("Conexión con MongoDB cerrada");
    process.exit(0);
}

process.on("SIGINT", apagar); // Ctrl+C
process.on("SIGTERM", apagar); // parada desde Docker / CodeSandbox
