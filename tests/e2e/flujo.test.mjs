// Contra un Kanvia DESECHABLE: crea registros que Kanvia sólo permite archivar.
// Requiere KANVIA_E2E=desechable, KANVIA_BASE_URL, KANVIA_TOKEN, un responsable y un cliente.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const activo = process.env.KANVIA_E2E === "desechable";

test("ciclo completo de tablero y tarjeta por stdio", { skip: !activo && "Define KANVIA_E2E=desechable" }, async () => {
  const client = new Client({ name: "e2e", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL("../../build/index.js", import.meta.url))],
      env: { ...process.env }
    })
  );
  const llamar = async (name, args = {}, esperado) => {
    const r = await client.callTool({ name, arguments: args });
    const datos = JSON.parse(r.content[0].text);
    assert.equal(r.isError ? datos.codigo : undefined, esperado, `${name}: ${r.content[0].text}`);
    return datos;
  };
  try {
    await llamar("verificar_conexion");
    const { responsables, clientes } = await llamar("consultar_catalogos");
    const personaId = responsables[0].id;

    const tablero = await llamar("crear_tablero", {
      nombre: "E2E MCP",
      jira: "e2e-1",
      etapas: [
        { nombre: "Inicio", significado: "por_iniciar" },
        { nombre: "Fin", significado: "terminado" }
      ],
      carriles: ["Normal"]
    });
    const tableroId = tablero.id;
    const [inicio, fin] = tablero.etapas.map(e => e.id);
    const carrilId = tablero.carriles[0].id;
    const extra = await llamar("guardar_estructura", {
      modo: "crear",
      tipo: "etapa",
      tableroId,
      nombre: "Revisión"
    });
    await llamar("guardar_estructura", { modo: "editar", tipo: "tablero", tableroId, nombre: "E2E MCP (editado)" });
    await llamar("guardar_estructura", {
      modo: "editar",
      tipo: "etapa",
      tableroId,
      id: extra.id,
      significado: "bloqueado"
    });
    const tecnico = await llamar("crear_tablero", {
      nombre: "E2E técnico",
      tipoTablero: "secundario",
      jira: "E2E-1",
      carriles: ["Normal"]
    });
    assert.equal(tecnico.etapas.length, 4);
    await llamar("guardar_estructura", {
      modo: "reordenar",
      tipo: "etapa",
      tableroId,
      orden: [inicio, extra.id, fin]
    });
    await llamar("fijar_wip", { etapaId: fin, limite: 1 });

    const creada = await llamar("crear_tarjeta", {
      tableroId,
      etapaId: inicio,
      carrilId,
      nombre: "Tarjeta E2E",
      descripcion: "Se conserva",
      horasTotales: 6.5,
      jira: "E2E-1",
      responsables: [{ personaId, horas: 2.25, fecha: "2027-03-15" }],
      clienteIds: [clientes[0].id]
    });
    const tarjetaId = creada.id;
    await llamar("marcar_cumplimiento", { tarjetaId, personaId, cumplido: true });
    await llamar("modificar_tarjeta", { tarjetaId, version: 0, nombre: "Vieja" }, "CONFLICTO");
    const editada = await llamar("modificar_tarjeta", { tarjetaId, version: 1, nombre: "Tarjeta editada" });
    let { tarjeta } = await llamar("consultar_tarjetas", { tarjetaId });
    assert.equal(tarjeta.descripcion, "Se conserva");
    assert.equal(tarjeta.horas_totales, 6.5);
    assert.deepEqual(
      [tarjeta.responsables[0].horas, tarjeta.responsables[0].fecha, tarjeta.responsables[0].cumplido],
      [2.25, "2027-03-15", true]
    );

    const traslado = { tarjetaId, etapaId: fin, version: editada.version };
    await llamar("mover_tarjeta", traslado, "CONFIRMACION_REQUERIDA");
    const movida = await llamar("mover_tarjeta", { ...traslado, quitarResponsables: false });
    const detalle = await llamar("consultar_tarjetas", { tarjetaId });
    assert.equal(detalle.tarjeta.responsables[0].cumplido, false);
    assert.ok(detalle.tableros_tecnicos.some(t => t.id === tecnico.id));
    await llamar("agregar_nota", { tarjetaId, texto: "Nota de prueba" });
    const historial = await llamar("consultar_historial", { tarjetaId });
    assert.equal(historial.elementos[0].nota, "Nota de prueba");
    await llamar("consultar_carga", { responsableId: personaId });

    await llamar("archivar_estructura", { tipo: "etapa", id: fin, archivado: true, confirmar: true }, "CONFLICTO");
    const archivada = await llamar("archivar_tarjeta", {
      tarjetaId,
      version: movida.version,
      archivada: true,
      confirmar: true
    });
    assert.ok((await llamar("consultar_archivados")).tarjetas.some(c => c.id === tarjetaId));
    await llamar("archivar_tarjeta", { tarjetaId, version: archivada.version, archivada: false });
    ({ tarjeta } = await llamar("consultar_tarjetas", { tarjetaId }));
    await llamar("archivar_tarjeta", { tarjetaId, version: tarjeta.version, archivada: true, confirmar: true });

    await llamar("archivar_estructura", { tipo: "etapa", id: extra.id, archivado: true, confirmar: true });
    await llamar("archivar_estructura", { tipo: "etapa", id: extra.id, archivado: false });
    const vista = await llamar("consultar_tableros", { tableroId, incluirAlertas: true });
    assert.deepEqual(
      vista.tableros[0].etapas.map(e => e.nombre),
      ["Inicio", "Revisión", "Fin"]
    );
    await llamar("archivar_estructura", { tipo: "tablero", id: tableroId, archivado: true, confirmar: true });
    await llamar("archivar_estructura", { tipo: "tablero", id: tecnico.id, archivado: true, confirmar: true });
  } finally {
    await client.close();
  }
});
