import type { Api } from "../services/api.js";
import {
  buscarTablero,
  buscarTarjeta,
  exigirVersion,
  fecha,
  leerClientes,
  leerPersonas,
  leerTableros,
  numero,
  type Tablero,
  type Tarjeta
} from "../domain/kanban.js";
import { ErrorKanvia } from "../utils/errores.js";
import { esquema, herramienta, type Herramienta } from "../utils/herramienta.js";

interface Responsable {
  personaId: string;
  horas?: number | null;
  fecha?: string | null;
}

interface Campos {
  carrilId?: string;
  nombre?: string;
  descripcion?: string;
  horasTotales?: number | null;
  jira?: string | null;
  responsables?: Responsable[];
  clienteIds?: string[];
}

/** Cuerpo de POST y PUT /boards/:board/cards. */
interface CuerpoTarjeta {
  name: string;
  description: string;
  totalHours: number | null;
  jira: string | null;
  columnId: string;
  laneId: string;
  assignments: { personId: string; hours: number | null; dueDate: string | null }[];
  clientIds: string[];
}

const horas = { type: ["number", "null"], minimum: 0, maximum: 9999999 };
const propiedadesTarjeta = {
  carrilId: esquema.id,
  nombre: esquema.texto(160),
  descripcion: { type: "string", maxLength: 100000 },
  horasTotales: { ...horas, exclusiveMinimum: 0, description: "Complejidad en horas, con hasta dos decimales." },
  jira: { type: ["string", "null"], maxLength: 80, description: "Código JIRA; null o vacío lo quita." },
  responsables: {
    type: "array",
    maxItems: 100,
    description: "Lista completa de responsables: reemplaza a la anterior.",
    items: {
      type: "object",
      additionalProperties: false,
      properties: {
        personaId: esquema.id,
        horas,
        fecha: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$" }
      },
      required: ["personaId"]
    }
  },
  clienteIds: {
    type: "array",
    maxItems: 100,
    uniqueItems: true,
    items: esquema.id,
    description: "Lista completa de clientes: reemplaza a la anterior."
  }
};

const invalido = (mensaje: string) => new ErrorKanvia("VALIDACION", mensaje);
const centesimas = (valor: number) => Math.round(valor * 100);

/** Kanvia responde "Datos inválidos" sin detalle: se comprueba antes de escribir. */
async function validarCuerpo(api: Api, tablero: Tablero, cuerpo: CuerpoTarjeta): Promise<void> {
  if (!tablero.columns.some(c => c.id === cuerpo.columnId)) throw invalido("La etapa no pertenece al tablero.");
  if (!tablero.lanes.some(l => l.id === cuerpo.laneId)) throw invalido("El carril no pertenece al tablero.");
  const cifras = [cuerpo.totalHours, ...cuerpo.assignments.map(a => a.hours)].filter(n => n !== null);
  if (cifras.some(n => Math.abs(n * 100 - centesimas(n)) > 0.00001))
    throw invalido("Las horas admiten hasta dos decimales.");
  const asignadas = cuerpo.assignments.reduce((suma, a) => suma + centesimas(a.hours ?? 0), 0);
  if (asignadas > centesimas(cuerpo.totalHours ?? 0))
    throw invalido("Las horas asignadas superan las horas totales de la tarjeta.");
  const personas = cuerpo.assignments.map(a => a.personId);
  if (new Set(personas).size !== personas.length) throw invalido("Hay responsables repetidos.");
  for (const { dueDate } of cuerpo.assignments) {
    const dia = dueDate ? new Date(dueDate) : null;
    if (dia && (Number.isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== dueDate))
      throw invalido(`Fecha inválida: ${dueDate}.`);
  }
  if (personas.length) {
    const activas = new Set((await leerPersonas(api)).map(p => p.id));
    const faltan = personas.filter(id => !activas.has(id));
    if (faltan.length) throw invalido(`Responsables inexistentes o archivados: ${faltan.join(", ")}.`);
  }
  if (cuerpo.clientIds.length) {
    const existentes = new Set((await leerClientes(api)).map(c => c.id));
    const faltan = cuerpo.clientIds.filter(id => !existentes.has(id));
    if (faltan.length) throw invalido(`Clientes inexistentes: ${faltan.join(", ")}.`);
  }
}

const asignaciones = (lista: Responsable[]) =>
  lista.map(r => ({ personId: r.personaId, hours: r.horas ?? null, dueDate: r.fecha ?? null }));

/** PUT reemplaza la tarjeta: lo no indicado se toma del estado actual. */
function fusionar(actual: Tarjeta, cambios: Campos): CuerpoTarjeta {
  return {
    name: cambios.nombre ?? actual.name,
    description: cambios.descripcion ?? actual.description,
    totalHours: cambios.horasTotales !== undefined ? cambios.horasTotales : numero(actual.totalHours),
    jira: cambios.jira !== undefined ? cambios.jira || null : actual.jira,
    columnId: actual.columnId,
    laneId: cambios.carrilId ?? actual.laneId,
    assignments: cambios.responsables
      ? asignaciones(cambios.responsables)
      : actual.assignments.map(a => ({ personId: a.personId, hours: numero(a.hours), dueDate: fecha(a.dueDate) })),
    clientIds: cambios.clienteIds ?? actual.clients.map(c => c.clientId)
  };
}

function guardada(estado: string, respuesta: unknown, extra: object = {}) {
  const tarjeta = respuesta as { id?: string; version?: number } | null;
  if (!tarjeta?.id)
    throw new ErrorKanvia("RESULTADO_INDETERMINADO", "Kanvia no confirmó el cambio. Consulta antes de repetirlo.");
  return { estado, id: tarjeta.id, version: tarjeta.version, ...extra };
}

export function herramientasTarjeta(api: Api): Herramienta[] {
  return [
    herramienta<Campos & { tableroId: string; etapaId: string; carrilId: string; nombre: string }>({
      nombre: "crear_tarjeta",
      descripcion: "Crea una tarjeta en una etapa y un carril de un tablero.",
      propiedades: { tableroId: esquema.id, etapaId: esquema.id, ...propiedadesTarjeta },
      requeridos: ["tableroId", "etapaId", "carrilId", "nombre"],
      ejecutar: async entrada => {
        const tablero = buscarTablero(await leerTableros(api), entrada.tableroId);
        const cuerpo: CuerpoTarjeta = {
          name: entrada.nombre,
          description: entrada.descripcion ?? "",
          totalHours: entrada.horasTotales ?? null,
          jira: entrada.jira || null,
          columnId: entrada.etapaId,
          laneId: entrada.carrilId,
          assignments: asignaciones(entrada.responsables ?? []),
          clientIds: entrada.clienteIds ?? []
        };
        await validarCuerpo(api, tablero, cuerpo);
        return guardada("creada", await api.escribir("POST", `/api/boards/${tablero.id}/cards`, cuerpo));
      }
    }),
    herramienta<Campos & { tarjetaId: string; version: number }>({
      nombre: "modificar_tarjeta",
      descripcion:
        "Cambia sólo los campos indicados de una tarjeta. No cambia de etapa (usa mover_tarjeta). El cumplimiento se pierde en los responsables cuya fecha cambie.",
      propiedades: { tarjetaId: esquema.id, version: esquema.version, ...propiedadesTarjeta },
      requeridos: ["tarjetaId", "version"],
      ejecutar: async ({ tarjetaId, version, ...cambios }) => {
        if (!Object.keys(cambios).length) throw invalido("Indica al menos un campo para cambiar.");
        const { tablero, tarjeta } = buscarTarjeta(await leerTableros(api), tarjetaId);
        exigirVersion(tarjeta, version);
        const cuerpo = fusionar(tarjeta, cambios);
        await validarCuerpo(api, tablero, cuerpo);
        const ruta = `/api/boards/${tablero.id}/cards/${tarjetaId}`;
        return guardada("modificada", await api.escribir("PUT", ruta, { ...cuerpo, version }));
      }
    }),
    herramienta<{
      tarjetaId: string;
      etapaId: string;
      version: number;
      carrilId?: string;
      quitarResponsables?: boolean;
    }>({
      nombre: "mover_tarjeta",
      descripcion:
        "Cambia la etapa (y opcionalmente el carril) de una tarjeta dentro de su tablero. Al cambiar de etapa se reinician fechas y cumplimientos; si hay responsables, pregunta al usuario si se conservan o se quitan y envía quitarResponsables.",
      propiedades: {
        tarjetaId: esquema.id,
        etapaId: esquema.id,
        version: esquema.version,
        carrilId: esquema.id,
        quitarResponsables: { type: "boolean" }
      },
      requeridos: ["tarjetaId", "etapaId", "version"],
      ejecutar: async ({ tarjetaId, etapaId, version, carrilId, quitarResponsables }) => {
        const { tablero, tarjeta } = buscarTarjeta(await leerTableros(api), tarjetaId);
        exigirVersion(tarjeta, version);
        const etapa = tablero.columns.find(c => c.id === etapaId);
        if (!etapa) throw invalido("La etapa no pertenece al tablero de la tarjeta.");
        if (carrilId && !tablero.lanes.some(l => l.id === carrilId))
          throw invalido("El carril no pertenece al tablero de la tarjeta.");
        const cambiaEtapa = tarjeta.columnId !== etapaId;
        if (!cambiaEtapa && (!carrilId || carrilId === tarjeta.laneId))
          return { estado: "sin_cambios", id: tarjetaId, version };
        if (cambiaEtapa && tarjeta.assignments.length && quitarResponsables === undefined)
          throw new ErrorKanvia(
            "CONFIRMACION_REQUERIDA",
            "La tarjeta tiene responsables. Pregunta al usuario si se conservan o se quitan y envía quitarResponsables."
          );
        const enDestino = tablero.cards.filter(c => c.columnId === etapaId).length + 1;
        const respuesta = await api.escribir("POST", `/api/cards/${tarjetaId}/move`, {
          columnId: etapaId,
          version,
          ...(carrilId ? { laneId: carrilId } : {}),
          ...(cambiaEtapa && quitarResponsables ? { clearAssignees: true } : {})
        });
        const excedida = cambiaEtapa && etapa.wipLimit !== null && enDestino > etapa.wipLimit;
        return guardada(
          "movida",
          respuesta,
          excedida ? { aviso: `La etapa supera su límite WIP de ${etapa.wipLimit}.` } : {}
        );
      }
    }),
    herramienta<{ tarjetaId: string; texto: string }>({
      nombre: "agregar_nota",
      descripcion: "Añade una nota a la bitácora de una tarjeta. Las notas no se pueden editar ni borrar.",
      propiedades: { tarjetaId: esquema.id, texto: esquema.texto(10000) },
      requeridos: ["tarjetaId", "texto"],
      ejecutar: async ({ tarjetaId, texto }) => {
        await api.escribir("POST", `/api/cards/${tarjetaId}/notes`, { text: texto });
        return { estado: "nota_agregada", id: tarjetaId };
      }
    }),
    herramienta<{ tarjetaId: string; personaId: string; cumplido: boolean }>({
      nombre: "marcar_cumplimiento",
      descripcion: "Confirma o reabre el compromiso de un responsable en una tarjeta. Cambia la versión de la tarjeta.",
      propiedades: { tarjetaId: esquema.id, personaId: esquema.id, cumplido: { type: "boolean" } },
      requeridos: ["tarjetaId", "personaId", "cumplido"],
      ejecutar: async ({ tarjetaId, personaId, cumplido }) => {
        const { tarjeta } = buscarTarjeta(await leerTableros(api), tarjetaId);
        const asignacion = tarjeta.assignments.find(a => a.personId === personaId);
        if (!asignacion) throw invalido("Esa persona no es responsable de la tarjeta.");
        if ((asignacion.completedAt !== null) === cumplido)
          return { estado: "sin_cambios", id: tarjetaId, version: tarjeta.version };
        await api.escribir("POST", `/api/admin/assignments/${asignacion.id}/complete`, { completed: cumplido });
        return { estado: cumplido ? "cumplido" : "reabierto", id: tarjetaId, version: tarjeta.version + 1 };
      }
    }),
    herramienta<{ tarjetaId: string; version: number; archivada: boolean; confirmar?: boolean }>({
      nombre: "archivar_tarjeta",
      descripcion:
        "Archiva (archivada=true, requiere confirmar=true tras el visto bueno del usuario) o restaura una tarjeta. Kanvia no borra tarjetas.",
      propiedades: {
        tarjetaId: esquema.id,
        version: esquema.version,
        archivada: { type: "boolean" },
        confirmar: { type: "boolean" }
      },
      requeridos: ["tarjetaId", "version", "archivada"],
      ejecutar: async ({ tarjetaId, version, archivada, confirmar }) => {
        if (archivada && confirmar !== true)
          throw new ErrorKanvia(
            "CONFIRMACION_REQUERIDA",
            "Archivar retira la tarjeta del tablero. Confirma con el usuario y repite con confirmar=true."
          );
        const respuesta = await api.escribir("POST", `/api/cards/${tarjetaId}/archive`, {
          archived: archivada,
          version
        });
        return guardada(archivada ? "archivada" : "restaurada", respuesta);
      }
    })
  ];
}
