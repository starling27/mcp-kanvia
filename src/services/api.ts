import type { Configuracion } from "../config/env.js";
import { ErrorKanvia, type Codigo } from "../utils/errores.js";

export type MetodoEscritura = "POST" | "PUT" | "PATCH";

export interface Api {
  get(ruta: string): Promise<unknown>;
  escribir(metodo: MetodoEscritura, ruta: string, cuerpo: unknown): Promise<unknown>;
}

const CODIGOS: Record<number, Codigo> = {
  400: "VALIDACION",
  401: "AUTENTICACION",
  403: "PERMISO",
  404: "NO_ENCONTRADO",
  409: "CONFLICTO"
};

/** Kanvia redacta `error` para el usuario en las respuestas 4xx. */
function mensajeRemoto(texto: string, status: number): string {
  try {
    const cuerpo: unknown = JSON.parse(texto);
    if (typeof cuerpo === "object" && cuerpo !== null && "error" in cuerpo && typeof cuerpo.error === "string")
      return cuerpo.error.slice(0, 200);
  } catch {
    /* Respuesta sin JSON: se informa sólo el estado. */
  }
  return `Kanvia rechazó la solicitud (HTTP ${status}).`;
}

export interface OpcionesApi {
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

/**
 * Las lecturas reintentan una vez. Las escrituras nunca: Kanvia no tiene claves de idempotencia,
 * así que un fallo de red o un 5xx deja el resultado indeterminado.
 */
export function crearApi(config: Configuracion, opciones: OpcionesApi = {}): Api {
  const pedir = opciones.fetch ?? ((...args) => globalThis.fetch(...args));
  const timeoutMs = opciones.timeoutMs ?? 15000;

  async function solicitar(metodo: "GET" | MetodoEscritura, ruta: string, cuerpo?: unknown): Promise<unknown> {
    if (!config.token) throw new ErrorKanvia("CONFIGURACION_INCOMPLETA", "Falta KANVIA_TOKEN en el archivo .env.");
    const lectura = metodo === "GET";
    const indeterminado = () =>
      new ErrorKanvia(
        "RESULTADO_INDETERMINADO",
        "No se pudo confirmar si el cambio se aplicó. No lo repitas: consulta primero el estado actual."
      );
    for (let intento = 0; ; intento++) {
      const reintentar = lectura && intento === 0;
      let status: number;
      let texto: string;
      try {
        const respuesta = await pedir(config.baseUrl + ruta, {
          method: metodo,
          headers: {
            Authorization: `Bearer ${config.token}`,
            ...(lectura ? {} : { "Content-Type": "application/json" })
          },
          body: lectura ? undefined : JSON.stringify(cuerpo),
          redirect: "error",
          signal: AbortSignal.timeout(timeoutMs)
        });
        status = respuesta.status;
        texto = await respuesta.text();
      } catch (error: unknown) {
        if (!lectura) throw indeterminado();
        if (reintentar) continue;
        if (error instanceof Error && error.name === "TimeoutError")
          throw new ErrorKanvia("TIEMPO_AGOTADO", "Kanvia no respondió a tiempo.");
        throw new ErrorKanvia("API_ERROR", "No se pudo conectar con Kanvia. Comprueba que esté en ejecución.");
      }
      if (status >= 500) {
        if (!lectura) throw indeterminado();
        if (reintentar) continue;
        throw new ErrorKanvia("API_ERROR", `Kanvia falló al responder (HTTP ${status}).`);
      }
      if (status >= 400) throw new ErrorKanvia(CODIGOS[status] ?? "API_ERROR", mensajeRemoto(texto, status));
      if (!texto) return null;
      try {
        return JSON.parse(texto) as unknown;
      } catch {
        if (!lectura) throw indeterminado();
        throw new ErrorKanvia("API_ERROR", "Kanvia respondió con un formato inesperado. Revisa KANVIA_BASE_URL.");
      }
    }
  }

  return {
    get: ruta => solicitar("GET", ruta),
    escribir: (metodo, ruta, cuerpo) => solicitar(metodo, ruta, cuerpo)
  };
}
