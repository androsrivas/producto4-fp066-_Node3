// src/index.js
// Punto de entrada del servidor
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config.js";
import { readFileSync } from "node:fs";
import { ApolloServer } from "@apollo/server";
import { ApolloServerPluginLandingPageDisabled } from "@apollo/server/plugin/disabled";
import { expressMiddleware } from "@as-integrations/express5";
import { crearContexto } from "./graphql/contexto.js";
import { conectar, cerrar } from "./db/conexion.js";
import { prepararModelos } from "./models/index.js";
import { resolvers } from "./graphql/resolvers/index.js";
import { crearFormatearError } from "./utils/errores.js";

const app = express();
// Cabeceras de seguridad. Fuera de producción se desactiva solo la CSP para que funcione Apollo Sandbox.
app.use(helmet({ contentSecurityPolicy: config.produccion ? undefined : false }));
// CORS: solo los orígenes de CORS_ORIGIN; si está vacío, cualquiera (desarrollo)
app.use(cors(config.corsOrigenes.length ? { origin: config.corsOrigenes } : undefined));
app.use(express.json());

// Ruta de prueba para verificar que Express responde
app.get("/healthy", (req, res) => {
    res.json({ estado: "ok", hora: new Date().toISOString() });
});

// Esquema GraphQL (ruta relativa a este fichero, no al directorio desde donde se lanza node)
const typeDefs = readFileSync(new URL("./graphql/typeDefs.graphql", import.meta.url), "utf8");

await conectar(); // el log de conexión lo escribe db/conexion.js
await prepararModelos();
console.log("Modelos e índices listos");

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

app.listen(config.port, () => {
    console.log(`Servidor en http://localhost:${config.port}`);
});

/** Cierra MongoDB y termina el proceso (Ctrl+C o parada del servidor) */
async function apagar() {
    await cerrar();
    console.log("Conexión con MongoDB cerrada");
    process.exit(0);
}

process.on("SIGINT", apagar); // Ctrl+C
process.on("SIGTERM", apagar); // parada desde Docker / CodeSandbox

