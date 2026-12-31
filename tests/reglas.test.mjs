import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { crearServidorMcp } from "../build/server.js";

test("publica las reglas de negocio como recurso", async () => {
  const [cliente, servidor] = InMemoryTransport.createLinkedPair();
  const server = crearServidorMcp([]);
  const client = new Client({ name: "prueba", version: "1.0.0" });
  await Promise.all([server.connect(servidor), client.connect(cliente)]);

  const { resources } = await client.listResources();
  assert.deepEqual(
    resources.map(r => r.uri),
    ["kanvia://reglas"]
  );
  const { contents } = await client.readResource({ uri: "kanvia://reglas" });
  assert.match(contents[0].text, /name: kanvia-tableros/);
  assert.match(client.getInstructions(), /una sola tarjeta por JIRA/);
  await assert.rejects(client.readResource({ uri: "kanvia://otra" }), /Recurso desconocido/);
  await client.close();
});
