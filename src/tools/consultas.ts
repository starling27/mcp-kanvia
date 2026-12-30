import type { Api } from "../services/api.js";
import {
  buscarTablero,
  buscarTarjeta,
  estaTerminada,
  estaVencida,
  hoy,
  leerClientes,
  leerPersonas,
  leerTableros,
  numero,
  significado,
  tablerosRelacionados,
  tipoTablero,
  vistaTarjeta
} from "../domain/kanban.js";
import { ErrorKanvia } from "../utils/errores.js";
import { esquema, herramienta, type Herramienta } from "../utils/herramienta.js";

interface FiltrosTarjetas {
  tarjetaId?: string;
  tableroId?: string;
  etapaId?: string;
  carrilId?: string;
  responsableId?: string;
  clienteId?: string;
  jira?: string;
  texto?: string;
  vencidas?: boolean;
  limit?: number;
  offset?: number;
}

interface Evento {
  type: string;
  createdAt: string;
  actorId: string | null;
  data: Record<string, unknown>;
}

interface Alerta {
  columnId: string;
  count: number;
  limit: number;
  startedAt: string;
  resolvedAt: string | null;
  column?: { name: string };
}

function paginar<T>(elementos: T[], limit = 20, offset = 0) {
  return { total: elementos.length, limit, offset, elementos: elementos.slice(offset, offset + limit) };
}

function resumirEvento(evento: Evento) {
  const base = { fecha: evento.createdAt, tipo: evento.type, autor_id: evento.actorId };
  const d = evento.data;
  if (evento.type === "NOTE") return { ...base, nota: d.text };
  if (evento.type === "COMPLETION") return { ...base, persona_id: d.personId, cumplido: d.completed };
  const nombre = (valor: unknown) =>
    typeof valor === "object" && valor !== null && "name" in valor ? valor.name : undefined;
  return {
    ...base,
    nombre: d.name,
    etapa: nombre(d.column),
    carril: nombre(d.lane),
    horas_totales: numero(d.totalHours as string | null),
    responsables: d.people
  };
}

export function herramientasConsulta(api: Api): Herramienta[] {
  return [
    herramienta({
      nombre: "verificar_conexion",
      descripcion: "Comprueba que Kanvia responde y que el token de servicio es válido.",
      soloLectura: true,
      ejecutar: async () => {
        await api.get("/health");
        const cuenta = (await api.get("/api/auth/me")) as { name?: string; role?: string } | null;
        return { estado: "ok", cuenta: cuenta?.name, rol: cuenta?.role };
      }
    }),
    herramienta<{ tableroId?: string; incluirAlertas?: boolean }>({
      nombre: "consultar_tableros",
      descripcion:
        "Lista los tableros activos con sus etapas (con límite WIP y conteo) y carriles. Da los IDs para las demás operaciones.",
      propiedades: {
        tableroId: esquema.id,
        incluirAlertas: { type: "boolean", description: "Añade las alertas de WIP sin resolver." }
      },
      soloLectura: true,
      ejecutar: async entrada => {
        const todos = await leerTableros(api);
        const tableros = entrada.tableroId ? [buscarTablero(todos, entrada.tableroId)] : todos;
        const vista = tableros.map(t => ({
          id: t.id,
          nombre: t.name,
          tipo: tipoTablero(t.type),
          jira: t.jira,
          tarjetas: t.cards.length,
          etapas: t.columns.map(c => {
            const total = t.cards.filter(card => card.columnId === c.id).length;
            return {
              id: c.id,
              nombre: c.name,
              posicion: c.position,
              significado: significado(c.stageType),
              limite_wip: c.wipLimit,
              tarjetas: total,
              excedida: c.wipLimit !== null && total > c.wipLimit
            };
          }),
          carriles: t.lanes.map(l => ({ id: l.id, nombre: l.name, posicion: l.position }))
        }));
        if (!entrada.incluirAlertas) return { tableros: vista };
        const etapas = new Set(tableros.flatMap(t => t.columns.map(c => c.id)));
        const alertas = ((await api.get("/api/alerts")) as Alerta[])
          .filter(a => a.resolvedAt === null && etapas.has(a.columnId))
          .map(a => ({
            etapa_id: a.columnId,
            etapa: a.column?.name,
            tarjetas: a.count,
            limite: a.limit,
            desde: a.startedAt
          }));
        return { tableros: vista, alertas };
      }
    }),
    herramienta<FiltrosTarjetas>({
      nombre: "consultar_tarjetas",
      descripcion:
        "Busca tarjetas activas por filtros combinables. Con tarjetaId devuelve el detalle con descripción. La version devuelta es necesaria para modificar, mover o archivar.",
      propiedades: {
        tarjetaId: esquema.id,
        tableroId: esquema.id,
        etapaId: esquema.id,
        carrilId: esquema.id,
        responsableId: esquema.id,
        clienteId: esquema.id,
        jira: esquema.texto(80, "Código JIRA o parte de él."),
        texto: esquema.texto(160, "Texto en el nombre o la descripción."),
        vencidas: { type: "boolean", description: "Sólo con fechas pasadas sin cumplir." },
        ...esquema.pagina
      },
      soloLectura: true,
      ejecutar: async f => {
        const tableros = await leerTableros(api);
        if (f.tarjetaId) {
          const { tablero, tarjeta } = buscarTarjeta(tableros, f.tarjetaId);
          return {
            tarjeta: vistaTarjeta(tablero, tarjeta, true),
            tableros_tecnicos: tablerosRelacionados(tableros, tarjeta)
          };
        }
        const contiene = (valor: string | null, buscado: string) =>
          (valor ?? "").toLowerCase().includes(buscado.toLowerCase());
        const dia = hoy();
        const halladas = (f.tableroId ? [buscarTablero(tableros, f.tableroId)] : tableros).flatMap(t =>
          t.cards
            .filter(
              c =>
                (!f.etapaId || c.columnId === f.etapaId) &&
                (!f.carrilId || c.laneId === f.carrilId) &&
                (!f.responsableId || c.assignments.some(a => a.personId === f.responsableId)) &&
                (!f.clienteId || c.clients.some(x => x.clientId === f.clienteId)) &&
                (!f.jira || contiene(c.jira, f.jira)) &&
                (!f.texto || contiene(c.name, f.texto) || contiene(c.description, f.texto)) &&
                (!f.vencidas || estaVencida(t, c, dia))
            )
            .map(c => vistaTarjeta(t, c))
        );
        return paginar(halladas, f.limit, f.offset);
      }
    }),
    herramienta<{ tarjetaId: string; limit?: number; offset?: number }>({
      nombre: "consultar_historial",
      descripcion: "Bitácora de una tarjeta (cambios, movimientos y notas), de la más reciente a la más antigua.",
      propiedades: { tarjetaId: esquema.id, ...esquema.pagina },
      requeridos: ["tarjetaId"],
      soloLectura: true,
      ejecutar: async f => {
        const eventos = (await api.get(`/api/cards/${f.tarjetaId}/history`)) as Evento[];
        if (!eventos.length) throw new ErrorKanvia("NO_ENCONTRADO", "No hay historial para ese ID de tarjeta.");
        return paginar([...eventos].reverse().map(resumirEvento), f.limit, f.offset);
      }
    }),
    herramienta<{ tipo?: "responsables" | "clientes" }>({
      nombre: "consultar_catalogos",
      descripcion:
        "Responsables y clientes disponibles para asignar. Sólo lectura: se administran desde la web de Kanvia.",
      propiedades: { tipo: { type: "string", enum: ["responsables", "clientes"] } },
      soloLectura: true,
      ejecutar: async ({ tipo }) => ({
        ...(tipo === "clientes"
          ? {}
          : {
              responsables: (await leerPersonas(api)).map(p => ({
                id: p.id,
                nombre: p.name,
                horas_semanales: numero(p.weeklyHours)
              }))
            }),
        ...(tipo === "responsables"
          ? {}
          : { clientes: (await leerClientes(api)).map(c => ({ id: c.id, nombre: c.name })) })
      })
    }),
    herramienta<{ responsableId?: string }>({
      nombre: "consultar_carga",
      descripcion:
        "Horas pendientes (sin cumplir) por responsable en todos los tableros, frente a su capacidad semanal.",
      propiedades: { responsableId: esquema.id },
      soloLectura: true,
      ejecutar: async ({ responsableId }) => {
        const [personas, tableros] = await Promise.all([leerPersonas(api), leerTableros(api)]);
        const elegidas = responsableId ? personas.filter(p => p.id === responsableId) : personas;
        if (responsableId && !elegidas.length)
          throw new ErrorKanvia("NO_ENCONTRADO", "No existe un responsable activo con ese ID.");
        const dia = hoy();
        const pendientes = tableros
          .flatMap(t => t.cards.filter(c => !estaTerminada(t, c)).flatMap(c => c.assignments))
          .filter(a => !a.completedAt);
        return {
          carga: elegidas.map(p => {
            const propias = pendientes.filter(a => a.personId === p.id);
            return {
              persona_id: p.id,
              nombre: p.name,
              horas_semanales: numero(p.weeklyHours),
              horas_pendientes: propias.reduce((suma, a) => suma + Math.round(Number(a.hours ?? 0) * 100), 0) / 100,
              compromisos: propias.length,
              sin_estimar: propias.filter(a => a.hours === null).length,
              vencidos: propias.filter(a => a.dueDate !== null && a.dueDate.slice(0, 10) < dia).length
            };
          })
        };
      }
    }),
    herramienta({
      nombre: "consultar_archivados",
      descripcion: "Tableros, etapas, carriles y tarjetas archivados, para localizar lo que se quiera restaurar.",
      soloLectura: true,
      ejecutar: async () => {
        type Fila = { id: string; name: string; boardId?: string; version?: number };
        const datos = (await api.get("/api/admin/archive")) as Record<"boards" | "columns" | "lanes" | "cards", Fila[]>;
        const fila = (f: Fila) => ({ id: f.id, nombre: f.name, tablero_id: f.boardId });
        return {
          tableros: datos.boards.map(fila),
          etapas: datos.columns.map(fila),
          carriles: datos.lanes.map(fila),
          tarjetas: datos.cards.map(c => ({ ...fila(c), version: c.version }))
        };
      }
    })
  ];
}
