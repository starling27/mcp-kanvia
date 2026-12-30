import type { Api } from "../services/api.js";
import { ErrorKanvia } from "../utils/errores.js";

/** Formas de Kanvia que usa el MCP. Los decimales llegan como texto. */
export interface Posicion {
  id: string;
  name: string;
  position: number;
  color: number;
}
export interface Etapa extends Posicion {
  wipLimit: number | null;
  stageType: string;
}

/** Significado de una etapa: nombre en el MCP y valor en Kanvia. */
export const SIGNIFICADOS = {
  sin_clasificar: "OTHER",
  por_iniciar: "BACKLOG",
  en_desarrollo: "IN_PROGRESS",
  bloqueado: "BLOCKED",
  terminado: "DONE"
} as const;
export type Significado = keyof typeof SIGNIFICADOS;
export const significado = (valor: string) =>
  Object.entries(SIGNIFICADOS).find(([, v]) => v === valor)?.[0] ?? "sin_clasificar";

export const TIPOS_TABLERO = { principal: "PRIMARY", secundario: "SECONDARY" } as const;
export type TipoTablero = keyof typeof TIPOS_TABLERO;
export const tipoTablero = (valor: string) => (valor === "SECONDARY" ? "secundario" : "principal");

export interface Asignacion {
  id: string;
  personId: string;
  hours: string | number | null;
  dueDate: string | null;
  completedAt: string | null;
  person?: { name: string };
}
export interface Tarjeta {
  id: string;
  boardId: string;
  columnId: string;
  laneId: string;
  name: string;
  jira: string | null;
  description: string;
  totalHours: string | number | null;
  version: number;
  createdAt: string;
  assignments: Asignacion[];
  clients: { clientId: string; client?: { name: string } }[];
}
export interface Tablero {
  id: string;
  name: string;
  type: string;
  jira: string | null;
  columns: Etapa[];
  lanes: Posicion[];
  cards: Tarjeta[];
}
export interface Persona {
  id: string;
  name: string;
  weeklyHours: string | number | null;
}
export interface Cliente {
  id: string;
  name: string;
}

export const numero = (valor: string | number | null | undefined) => (valor == null ? null : Number(valor));
export const fecha = (valor: string | null) => (valor ? valor.slice(0, 10) : null);
export const hoy = () => new Date().toLocaleDateString("sv-SE");

async function lista<T>(api: Api, ruta: string): Promise<T[]> {
  const datos = await api.get(ruta);
  if (!Array.isArray(datos)) throw new ErrorKanvia("API_ERROR", "Kanvia respondió con un formato inesperado.");
  return datos as T[];
}
export const leerTableros = (api: Api) => lista<Tablero>(api, "/api/boards");
export const leerPersonas = (api: Api) => lista<Persona>(api, "/api/people");
export const leerClientes = (api: Api) => lista<Cliente>(api, "/api/clients");

export function buscarTablero(tableros: Tablero[], id: string): Tablero {
  const tablero = tableros.find(t => t.id === id);
  if (!tablero) throw new ErrorKanvia("NO_ENCONTRADO", "No existe un tablero activo con ese ID.");
  return tablero;
}

export function buscarTarjeta(tableros: Tablero[], id: string) {
  for (const tablero of tableros) {
    const tarjeta = tablero.cards.find(c => c.id === id);
    if (tarjeta) return { tablero, tarjeta };
  }
  throw new ErrorKanvia("NO_ENCONTRADO", "No existe una tarjeta activa con ese ID. Puede estar archivada.");
}

export function exigirVersion(tarjeta: Tarjeta, version: number): void {
  if (tarjeta.version !== version)
    throw new ErrorKanvia(
      "CONFLICTO",
      "La tarjeta cambió desde que se consultó. Revisa su estado actual con el usuario antes de aplicar el cambio.",
      { version_actual: tarjeta.version }
    );
}

export function vistaTarjeta(tablero: Tablero, tarjeta: Tarjeta, detalle = false) {
  const etapa = tablero.columns.find(c => c.id === tarjeta.columnId);
  const carril = tablero.lanes.find(l => l.id === tarjeta.laneId);
  return {
    id: tarjeta.id,
    nombre: tarjeta.name,
    jira: tarjeta.jira,
    version: tarjeta.version,
    tablero: { id: tablero.id, nombre: tablero.name },
    etapa: { id: tarjeta.columnId, nombre: etapa?.name ?? null },
    carril: { id: tarjeta.laneId, nombre: carril?.name ?? null },
    horas_totales: numero(tarjeta.totalHours),
    responsables: tarjeta.assignments.map(a => ({
      persona_id: a.personId,
      nombre: a.person?.name ?? null,
      horas: numero(a.hours),
      fecha: fecha(a.dueDate),
      cumplido: a.completedAt !== null
    })),
    clientes: tarjeta.clients.map(c => ({ id: c.clientId, nombre: c.client?.name ?? null })),
    ...(detalle ? { descripcion: tarjeta.description, creada: tarjeta.createdAt } : {})
  };
}

/** En una etapa terminada no queda carga ni atraso. */
export const estaTerminada = (tablero: Tablero, tarjeta: Tarjeta) =>
  tablero.columns.some(c => c.id === tarjeta.columnId && c.stageType === "DONE");

export const estaVencida = (tablero: Tablero, tarjeta: Tarjeta, dia = hoy()) =>
  !estaTerminada(tablero, tarjeta) &&
  tarjeta.assignments.some(a => !a.completedAt && a.dueDate !== null && a.dueDate.slice(0, 10) < dia);

/** Tableros técnicos del mismo código JIRA, como los enlaza la web. */
export function tablerosRelacionados(tableros: Tablero[], tarjeta: Tarjeta) {
  const codigo = tarjeta.jira?.trim().toUpperCase();
  if (!codigo) return [];
  return tableros
    .filter(t => t.id !== tarjeta.boardId && t.type === "SECONDARY" && t.jira?.trim().toUpperCase() === codigo)
    .map(t => ({ id: t.id, nombre: t.name }));
}
