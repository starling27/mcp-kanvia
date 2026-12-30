import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const raizProyecto = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export interface Configuracion {
  baseUrl: string;
  token: string | undefined;
}

const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** El token sólo viaja cifrado, salvo hacia el propio equipo. */
export function leerConfiguracion(env: Record<string, string | undefined>): Configuracion {
  const url = new URL(env.KANVIA_BASE_URL?.trim() || "http://localhost:3000");
  const local = HOSTS_LOCALES.has(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local))
    throw new Error("KANVIA_BASE_URL debe usar HTTPS fuera de localhost.");
  if (url.username || url.password || url.search || url.hash)
    throw new Error("KANVIA_BASE_URL no admite credenciales, consulta ni fragmento.");
  const token = env.KANVIA_TOKEN?.trim() || undefined;
  if (token !== undefined && !/^[A-Za-z0-9_-]+$/.test(token))
    throw new Error("KANVIA_TOKEN tiene un formato inválido.");
  return { baseUrl: url.href.replace(/\/+$/, ""), token };
}

/** Los clientes MCP arrancan desde cualquier carpeta: .env se resuelve desde el proyecto. */
export function cargarConfiguracion(): Configuracion {
  // quiet: dotenv escribe en stdout, reservado para el protocolo.
  dotenv.config({ path: resolve(raizProyecto, ".env"), quiet: true });
  return leerConfiguracion(process.env);
}
