// Red simulada: no necesita Kanvia ni .env.
import assert from "node:assert/strict";
import { test } from "node:test";
import { leerConfiguracion } from "../build/config/env.js";
import { crearApi } from "../build/services/api.js";
import { crearHerramientas } from "../build/tools/index.js";

const TABLEROS = [
  {
    id: "t1",
    name: "Desarrollo",
    type: "PRIMARY",
    jira: null,
    columns: [
      { id: "c1", name: "Inicio", position: 0, color: 0, wipLimit: null, stageType: "OTHER" },
      { id: "c2", name: "Pruebas", position: 1, color: 1, wipLimit: 1, stageType: "DONE" }
    ],
    lanes: [{ id: "l1", name: "Normal", position: 0, color: 0 }],
    cards: [
      {
        id: "k1",
        boardId: "t1",
        columnId: "c1",
        laneId: "l1",
        name: "Tarjeta",
        jira: "ABC-1",
        description: "Texto que no debe perderse",
        totalHours: "8",
        version: 3,
        createdAt: "2026-12-01T00:00:00.000Z",
        assignments: [
          {
            id: "a1",
            personId: "p1",
            hours: "5.5",
            dueDate: "2020-01-01T00:00:00.000Z",
            completedAt: null,
            person: { name: "Ana" }
          }
        ],
        clients: [{ clientId: "cl1", client: { name: "Sura" } }]
      }
    ]
  }
];

const BASE = {
  "GET /api/boards": TABLEROS,
  "GET /api/people": [{ id: "p1", name: "Ana", weeklyHours: "40" }],
  "GET /api/clients": [{ id: "cl1", name: "Sura" }]
};

/** respuestas: "MÉTODO /ruta" -> cuerpo, [status, cuerpo] o Error. */
function montar(respuestas = {}, token = "token-de-prueba") {
  const llamadas = [];
  const fetch = async (url, opciones) => {
    const ruta = new URL(url).pathname;
    const clave = `${opciones.method} ${ruta}`;
    llamadas.push({ clave, cuerpo: opciones.body && JSON.parse(opciones.body), headers: opciones.headers });
    const valor = { ...BASE, ...respuestas }[clave];
    if (valor instanceof Error) throw valor;
    const [status, cuerpo] = valor?.status ? [valor.status, valor.body] : [valor === undefined ? 404 : 200, valor];
    return new Response(cuerpo === undefined ? "" : JSON.stringify(cuerpo), { status });
  };
  const herramientas = crearHerramientas(crearApi({ baseUrl: "http://localhost:3000", token }, { fetch }));
  const llamar = async (nombre, args) => {
    const r = await herramientas.find(h => h.toolDef.name === nombre).handler(args);
    return { isError: r.isError === true, ...JSON.parse(r.content[0].text) };
  };
  const escrituras = () => llamadas.filter(l => !l.clave.startsWith("GET"));
  return { herramientas, llamar, llamadas, escrituras };
}

test("publica 17 herramientas con nombres únicos", () => {
  const nombres = montar().herramientas.map(h => h.toolDef.name);
  assert.equal(nombres.length, 17);
  assert.equal(new Set(nombres).size, 17);
});

test("la configuración exige HTTPS fuera de localhost", () => {
  assert.equal(leerConfiguracion({}).baseUrl, "http://localhost:3000");
  assert.equal(leerConfiguracion({ KANVIA_BASE_URL: "https://kanvia.example/" }).baseUrl, "https://kanvia.example");
  assert.throws(() => leerConfiguracion({ KANVIA_BASE_URL: "http://kanvia.example" }), /HTTPS/);
  assert.throws(() => leerConfiguracion({ KANVIA_TOKEN: "con espacios" }), /formato/);
});

test("sin token no sale ninguna petición", async () => {
  const m = montar({}, "");
  const r = await m.llamar("consultar_tableros", {});
  assert.equal(r.codigo, "CONFIGURACION_INCOMPLETA");
  assert.equal(m.llamadas.length, 0);
});

test("consultar_tarjetas filtra, convierte decimales y envía el token", async () => {
  const m = montar();
  const r = await m.llamar("consultar_tarjetas", { jira: "abc", vencidas: true });
  assert.equal(r.total, 1);
  assert.equal(r.elementos[0].horas_totales, 8);
  assert.equal(r.elementos[0].responsables[0].horas, 5.5);
  assert.equal(m.llamadas[0].headers.Authorization, "Bearer token-de-prueba");
  assert.equal((await m.llamar("consultar_tarjetas", { texto: "no existe" })).total, 0);
});

test("modificar_tarjeta conserva lo que no se cambia", async () => {
  const m = montar({ "PUT /api/boards/t1/cards/k1": { id: "k1", version: 4 } });
  const r = await m.llamar("modificar_tarjeta", { tarjetaId: "k1", version: 3, nombre: "Nuevo" });
  assert.deepEqual([r.estado, r.version], ["modificada", 4]);
  assert.deepEqual(m.escrituras()[0].cuerpo, {
    name: "Nuevo",
    description: "Texto que no debe perderse",
    totalHours: 8,
    jira: "ABC-1",
    columnId: "c1",
    laneId: "l1",
    assignments: [{ personId: "p1", hours: 5.5, dueDate: "2020-01-01" }],
    clientIds: ["cl1"],
    version: 3
  });
});

test("una versión vieja es conflicto y no se escribe", async () => {
  const m = montar();
  const r = await m.llamar("modificar_tarjeta", { tarjetaId: "k1", version: 2, nombre: "Nuevo" });
  assert.deepEqual([r.codigo, r.version_actual], ["CONFLICTO", 3]);
  assert.equal(m.escrituras().length, 0);
});

test("crear_tarjeta valida antes de escribir", async () => {
  const m = montar();
  const base = { tableroId: "t1", etapaId: "c1", carrilId: "l1", nombre: "Nueva", horasTotales: 4 };
  for (const cambio of [
    { etapaId: "ajena" },
    { responsables: [{ personaId: "p1", horas: 5 }] },
    { responsables: [{ personaId: "nadie" }] },
    { responsables: [{ personaId: "p1", fecha: "2027-02-30" }] },
    { clienteIds: ["nadie"] },
    { horasTotales: 1.234 }
  ])
    assert.equal((await m.llamar("crear_tarjeta", { ...base, ...cambio })).codigo, "VALIDACION");
  assert.equal(m.escrituras().length, 0);
});

test("una escritura con fallo de red o 5xx no se reintenta", async () => {
  for (const fallo of [new TypeError("red"), { status: 500, body: { error: "Error interno" } }]) {
    const m = montar({ "POST /api/cards/k1/notes": fallo });
    const r = await m.llamar("agregar_nota", { tarjetaId: "k1", texto: "hola" });
    assert.equal(r.estado, "indeterminado");
    assert.equal(m.escrituras().length, 1);
  }
});

test("una lectura reintenta una sola vez", async () => {
  const m = montar({ "GET /api/boards": { status: 500, body: {} } });
  assert.equal((await m.llamar("consultar_tableros", {})).codigo, "API_ERROR");
  assert.equal(m.llamadas.length, 2);
});

test("los rechazos de Kanvia conservan su código y mensaje", async () => {
  const m = montar({ "POST /api/boards": { status: 403, body: { error: "Acceso reservado al administrador" } } });
  const r = await m.llamar("crear_tablero", { nombre: "X", etapas: [{ nombre: "A" }], carriles: ["B"] });
  assert.deepEqual([r.codigo, r.mensaje], ["PERMISO", "Acceso reservado al administrador"]);
});

test("archivar exige confirmación", async () => {
  const m = montar();
  for (const [nombre, args] of [
    ["archivar_tarjeta", { tarjetaId: "k1", version: 3, archivada: true }],
    ["archivar_estructura", { tipo: "tablero", id: "t1", archivado: true }]
  ])
    assert.equal((await m.llamar(nombre, args)).codigo, "CONFIRMACION_REQUERIDA");
  assert.equal(m.llamadas.length, 0);
});

test("reordenar exige todos los IDs e informa si queda a medias", async () => {
  const m = montar({
    "PATCH /api/admin/structure/columns/c2": { id: "c2" },
    "PATCH /api/admin/structure/columns/c1": { status: 500, body: {} }
  });
  const base = { modo: "reordenar", tipo: "etapa", tableroId: "t1" };
  assert.equal((await m.llamar("guardar_estructura", { ...base, orden: ["c2"] })).codigo, "VALIDACION");
  const r = await m.llamar("guardar_estructura", { ...base, orden: ["c2", "c1"] });
  assert.deepEqual([r.estado, r.aplicados, r.total], ["indeterminado", 1, 2]);
});

test("mover avisa si supera el WIP y la carga excluye lo cumplido", async () => {
  const conOcupante = structuredClone(TABLEROS);
  conOcupante[0].cards.push({ ...conOcupante[0].cards[0], id: "k2", columnId: "c2", assignments: [], clients: [] });
  const m = montar({ "GET /api/boards": conOcupante, "POST /api/cards/k1/move": { id: "k1", version: 4 } });
  const mover = { tarjetaId: "k1", etapaId: "c2", version: 3, quitarResponsables: false };
  assert.match((await m.llamar("mover_tarjeta", mover)).aviso, /WIP/);
  const [ana] = (await m.llamar("consultar_carga", {})).carga;
  assert.deepEqual([ana.horas_pendientes, ana.vencidos, ana.horas_semanales], [5.5, 1, 40]);
});

test("mover con responsables exige decidir qué pasa con ellos", async () => {
  const m = montar({ "POST /api/cards/k1/move": { id: "k1", version: 4 } });
  const base = { tarjetaId: "k1", etapaId: "c2", version: 3 };
  assert.equal((await m.llamar("mover_tarjeta", base)).codigo, "CONFIRMACION_REQUERIDA");
  assert.equal(m.escrituras().length, 0);
  await m.llamar("mover_tarjeta", { ...base, quitarResponsables: true });
  assert.deepEqual(m.escrituras()[0].cuerpo, { columnId: "c2", version: 3, clearAssignees: true });
});

test("un tablero secundario nace con las cuatro etapas y su JIRA", async () => {
  const m = montar({ "POST /api/boards": { id: "t2", columns: [], lanes: [] } });
  await m.llamar("crear_tablero", { nombre: "Técnico", tipoTablero: "secundario", jira: "abc-1", carriles: ["N"] });
  const { cuerpo } = m.escrituras()[0];
  assert.equal(cuerpo.type, "SECONDARY");
  assert.deepEqual(
    cuerpo.columns.map(c => c.stageType),
    ["BACKLOG", "IN_PROGRESS", "BLOCKED", "DONE"]
  );
  const falta = await m.llamar("crear_tablero", { nombre: "P", carriles: ["N"] });
  assert.equal(falta.codigo, "VALIDACION");
});

test("lo terminado no cuenta como carga y el detalle enlaza el tablero técnico", async () => {
  const datos = structuredClone(TABLEROS);
  datos[0].cards[0].columnId = "c2";
  datos.push({ id: "t2", name: "Técnico", type: "SECONDARY", jira: "ABC-1", columns: [], lanes: [], cards: [] });
  const m = montar({ "GET /api/boards": datos });
  assert.equal((await m.llamar("consultar_tarjetas", { vencidas: true })).total, 0);
  assert.equal((await m.llamar("consultar_carga", {})).carga[0].horas_pendientes, 0);
  const detalle = await m.llamar("consultar_tarjetas", { tarjetaId: "k1" });
  assert.deepEqual(detalle.tableros_tecnicos, [{ id: "t2", nombre: "Técnico" }]);
});
