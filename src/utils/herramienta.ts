import { Ajv } from "ajv";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import { ErrorKanvia } from "./errores.js";

export interface Herramienta {
  toolDef: Tool;
  handler: (args: unknown) => Promise<CallToolResult>;
}

type Esquema = Record<string, object>;

const ajv = new Ajv({ allErrors: true, allowUnionTypes: true });

export function resultado(valor: object, isError = false): CallToolResult {
  return { ...(isError ? { isError: true } : {}), content: [{ type: "text", text: JSON.stringify(valor) }] };
}

function resultadoError(error: unknown): CallToolResult {
  if (!(error instanceof ErrorKanvia))
    return resultado({ estado: "error", codigo: "API_ERROR", mensaje: "No se pudo completar la operación." }, true);
  return resultado(
    {
      estado: error.codigo === "RESULTADO_INDETERMINADO" ? "indeterminado" : "error",
      codigo: error.codigo,
      mensaje: error.message,
      ...error.detalle
    },
    true
  );
}

/** Declara una herramienta con validación previa y errores uniformes. */
export function herramienta<Entrada>(definicion: {
  nombre: string;
  descripcion: string;
  propiedades?: Esquema;
  requeridos?: string[];
  soloLectura?: boolean;
  ejecutar: (entrada: Entrada) => Promise<object>;
}): Herramienta {
  const inputSchema: Tool["inputSchema"] = {
    type: "object",
    additionalProperties: false,
    properties: definicion.propiedades ?? {},
    required: definicion.requeridos ?? []
  };
  const validar = ajv.compile(inputSchema);
  return {
    toolDef: {
      name: definicion.nombre,
      description: definicion.descripcion,
      inputSchema,
      annotations: { readOnlyHint: definicion.soloLectura === true }
    },
    handler: async args => {
      const entrada = structuredClone(args ?? {});
      if (!validar(entrada))
        return resultado(
          {
            estado: "error",
            codigo: "VALIDACION",
            mensaje: "Argumentos inválidos; consulta el esquema de la herramienta.",
            campos: (validar.errors ?? []).map(e => ({ ruta: e.instancePath, regla: e.keyword, params: e.params }))
          },
          true
        );
      try {
        return resultado(await definicion.ejecutar(entrada as Entrada));
      } catch (error: unknown) {
        return resultadoError(error);
      }
    }
  };
}

export const esquema = {
  id: { type: "string", minLength: 1, maxLength: 80, pattern: "^[A-Za-z0-9_-]+$" },
  texto: (maxLength: number, descripcion?: string) => ({
    type: "string",
    minLength: 1,
    maxLength,
    pattern: "\\S",
    ...(descripcion ? { description: descripcion } : {})
  }),
  version: {
    type: "integer",
    minimum: 0,
    description: "Versión de la tarjeta vista por el usuario (consultar_tarjetas)."
  },
  pagina: {
    limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
    offset: { type: "integer", minimum: 0, default: 0 }
  }
};
