// src/graphql/resolvers/index.js
// Une los resolvers de cada módulo en un único objeto para Apollo.
import { resolversUsuarios } from "./usuarios.js";
import { resolversIntercambios } from "./intercambios.js";

/**
 * Resolvers de toda la API: une los de usuarios y los de intercambios en el objeto que recibe Apollo.
 * @type {{ Query: object, Mutation: object, Intercambio: object, Rol: object }}
 */
export const resolvers = {
    Query: { ...resolversUsuarios.Query, ...resolversIntercambios.Query },
    Mutation: { ...resolversUsuarios.Mutation, ...resolversIntercambios.Mutation },
    Intercambio: resolversIntercambios.Intercambio,
    // Valores internos del enum: GraphQL ADMIN/USUARIO <-> Mongo "admin"/"usuario" (en los dos sentidos)
    Rol: { ADMIN: "admin", USUARIO: "usuario" },
};