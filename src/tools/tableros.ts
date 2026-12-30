import type { Api } from "../services/api.js";
import {
  buscarTablero,
  leerTableros,
  SIGNIFICADOS,
  TIPOS_TABLERO,
  type Significado,
  type TipoTablero
} from "../domain/kanban.js";
import { ErrorKanvia } from "../utils/errores.js";
import { esquema, herramienta, type Herramienta } from "../utils/herramienta.js";

type Tipo = "tablero" | "etapa" | "carril";

const RUTAS = { tablero: "boards", etapa: "columns", carril: "lanes" } as const;
const invalido = (mensaje: string) => new ErrorKanvia("VALIDACION", mensaje);

function creado(respuesta: unknown): string {
  const id = (respuesta as { id?: string } | null)?.id;
  if (!id)
    throw new ErrorKanvia("RESULTADO_INDETERMINADO", "Kanvia no confirmó el cambio. Consulta antes de repetirlo.");
  return id;
}

const significadoEsquema = {
  type: "string",
  enum: Object.keys(SIGNIFICADOS),
  description: "Significado de la etapa; con él Kanvia mide el avance."
};
const jiraEsquema = { type: ["string", "null"], maxLength: 80, description: "Código JIRA; null lo quita." };
const tipoEsquema = { type: "string", enum: Object.keys(TIPOS_TABLERO) };

/** Las mismas etapas que propone la web para un tablero secundario. */
const ETAPAS_SECUNDARIO: EtapaNueva[] = [
  { nombre: "Por iniciar", significado: "por_iniciar" },
  { nombre: "En desarrollo", significado: "en_desarrollo" },
  { nombre: "Bloqueado", significado: "bloqueado" },
  { nombre: "Terminado", significado: "terminado" }
];

type EtapaNueva = { nombre: string; significado?: Significado };

interface Guardar {
  modo: "crear" | "editar" | "reordenar";
  tipo: Tipo;
  tableroId: string;
  id?: string;
  nombre?: string;
  color?: number;
  orden?: string[];
  significado?: Significado;
  tipoTablero?: TipoTablero;
  jira?: string | null;
}

export function herramientasTablero(api: Api): Herramienta[] {
  return [
    herramienta<{
      nombre: string;
      tipoTablero?: TipoTablero;
      jira?: string | null;
      etapas?: EtapaNueva[];
      carriles: string[];
    }>({
      nombre: "crear_tablero",
      descripcion:
        "Crea un tablero con sus etapas y carriles, en el orden indicado. Uno secundario es el detalle técnico de un proyecto: si no indicas etapas usa Por iniciar, En desarrollo, Bloqueado y Terminado.",
      propiedades: {
        nombre: esquema.texto(90),
        tipoTablero: tipoEsquema,
        jira: jiraEsquema,
        etapas: {
          type: "array",
          minItems: 1,
          maxItems: 30,
          items: {
            type: "object",
            additionalProperties: false,
            properties: { nombre: esquema.texto(90), significado: significadoEsquema },
            required: ["nombre"]
          }
        },
        carriles: { type: "array", minItems: 1, maxItems: 30, items: esquema.texto(55) }
      },
      requeridos: ["nombre", "carriles"],
      ejecutar: async entrada => {
        const etapas = entrada.etapas ?? (entrada.tipoTablero === "secundario" ? ETAPAS_SECUNDARIO : undefined);
        if (!etapas) throw invalido("Indica las etapas del tablero.");
        const respuesta = await api.escribir("POST", "/api/boards", {
          name: entrada.nombre,
          type: TIPOS_TABLERO[entrada.tipoTablero ?? "principal"],
          jira: entrada.jira || null,
          columns: etapas.map(e => ({ name: e.nombre, stageType: SIGNIFICADOS[e.significado ?? "sin_clasificar"] })),
          lanes: entrada.carriles
        });
        const id = creado(respuesta);
        const { columns, lanes } = respuesta as Record<"columns" | "lanes", { id: string; name: string }[]>;
        const fila = (f: { id: string; name: string }) => ({ id: f.id, nombre: f.name });
        return { estado: "creado", id, etapas: columns.map(fila), carriles: lanes.map(fila) };
      }
    }),
    herramienta<Guardar>({
      nombre: "guardar_estructura",
      descripcion:
        "Modifica la estructura de un tablero. modo=crear añade una etapa o un carril al final. modo=editar cambia nombre, tipo o JIRA de un tablero, nombre o significado de una etapa, o nombre de un carril (indica id salvo en tablero). modo=reordenar recibe en orden todos los IDs activos de etapas o carriles.",
      propiedades: {
        modo: { type: "string", enum: ["crear", "editar", "reordenar"] },
        tipo: { type: "string", enum: ["tablero", "etapa", "carril"] },
        tableroId: esquema.id,
        id: esquema.id,
        nombre: esquema.texto(90),
        color: { type: "integer", minimum: 0, maximum: 7 },
        significado: significadoEsquema,
        tipoTablero: tipoEsquema,
        jira: jiraEsquema,
        orden: { type: "array", minItems: 1, maxItems: 100, uniqueItems: true, items: esquema.id }
      },
      requeridos: ["modo", "tipo", "tableroId"],
      ejecutar: async entrada => {
        const { modo, tipo, tableroId, id, nombre, color, orden } = entrada;
        const tablero = buscarTablero(await leerTableros(api), tableroId);
        const filas = tipo === "etapa" ? tablero.columns : tipo === "carril" ? tablero.lanes : [tablero];
        if (entrada.significado !== undefined && tipo !== "etapa")
          throw invalido("significado sólo aplica a las etapas.");
        if ((entrada.tipoTablero !== undefined || entrada.jira !== undefined) && tipo !== "tablero")
          throw invalido("tipoTablero y jira sólo aplican al tablero.");
        const meta = entrada.significado === undefined ? {} : { stageType: SIGNIFICADOS[entrada.significado] };

        if (modo === "crear") {
          if (tipo === "tablero") throw invalido("Para crear un tablero usa crear_tablero.");
          if (!nombre) throw invalido("Indica el nombre.");
          const respuesta = await api.escribir("POST", `/api/admin/boards/${tableroId}/${RUTAS[tipo]}`, {
            name: nombre,
            ...meta,
            ...(color === undefined ? {} : { color })
          });
          return { estado: "creado", tipo, id: creado(respuesta) };
        }

        if (modo === "editar") {
          const destino = tipo === "tablero" ? tableroId : id;
          if (!destino || !filas.some(f => f.id === destino))
            throw invalido(`Indica el id de un elemento (${tipo}) activo de ese tablero.`);
          const cambios = {
            ...(nombre === undefined ? {} : { name: nombre }),
            ...meta,
            ...(entrada.tipoTablero === undefined ? {} : { type: TIPOS_TABLERO[entrada.tipoTablero] }),
            ...(entrada.jira === undefined ? {} : { jira: entrada.jira || null })
          };
          if (!Object.keys(cambios).length) throw invalido("Indica al menos un campo para cambiar.");
          await api.escribir("PATCH", `/api/admin/structure/${RUTAS[tipo]}/${destino}`, cambios);
          return { estado: "editado", tipo, id: destino };
        }

        if (tipo === "tablero") throw invalido("Los tableros no tienen orden.");
        const activos = new Set(filas.map(f => f.id));
        if (!orden || orden.length !== activos.size || !orden.every(x => activos.has(x)))
          throw invalido(`orden debe incluir exactamente los ${activos.size} IDs activos.`);
        // Kanvia sólo mueve de uno en uno: no es atómico.
        let aplicados = 0;
        for (const [position, destino] of orden.entries()) {
          try {
            await api.escribir("PATCH", `/api/admin/structure/${RUTAS[tipo]}/${destino}`, { position });
            aplicados++;
          } catch (error: unknown) {
            if (!(error instanceof ErrorKanvia)) throw error;
            throw new ErrorKanvia(
              error.codigo,
              "El reordenamiento quedó a medias. Consulta el tablero antes de corregirlo.",
              { aplicados, total: orden.length }
            );
          }
        }
        return { estado: "reordenado", tipo, total: aplicados };
      }
    }),
    herramienta<{ tipo: Tipo; id: string; archivado: boolean; confirmar?: boolean }>({
      nombre: "archivar_estructura",
      descripcion:
        "Archiva (archivado=true, requiere confirmar=true tras el visto bueno del usuario) o restaura un tablero, etapa o carril. Antes hay que mover o archivar sus tarjetas activas.",
      propiedades: {
        tipo: { type: "string", enum: ["tablero", "etapa", "carril"] },
        id: esquema.id,
        archivado: { type: "boolean" },
        confirmar: { type: "boolean" }
      },
      requeridos: ["tipo", "id", "archivado"],
      ejecutar: async ({ tipo, id, archivado, confirmar }) => {
        if (archivado && confirmar !== true)
          throw new ErrorKanvia(
            "CONFIRMACION_REQUERIDA",
            `Archivar retira el elemento (${tipo}) de la vista. Confirma con el usuario y repite con confirmar=true.`
          );
        const respuesta = await api.escribir("POST", `/api/admin/structure/${RUTAS[tipo]}/${id}/archive`, {
          archived: archivado
        });
        return { estado: archivado ? "archivado" : "restaurado", tipo, id: creado(respuesta) };
      }
    }),
    herramienta<{ etapaId: string; limite: number | null }>({
      nombre: "fijar_wip",
      descripcion: "Define el límite WIP de una etapa; null lo quita.",
      propiedades: { etapaId: esquema.id, limite: { type: ["integer", "null"], minimum: 1 } },
      requeridos: ["etapaId", "limite"],
      ejecutar: async ({ etapaId, limite }) => {
        const respuesta = await api.escribir("PUT", `/api/columns/${etapaId}/wip`, { wipLimit: limite });
        return { estado: "guardado", id: creado(respuesta), limite_wip: limite };
      }
    })
  ];
}
