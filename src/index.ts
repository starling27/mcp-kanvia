import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { cargarConfiguracion } from "./config/env.js";
import { crearServidorMcp } from "./server.js";
import { crearApi } from "./services/api.js";
import { crearHerramientas } from "./tools/index.js";

async function main(): Promise<void> {
  const config = cargarConfiguracion();
  const servidor = crearServidorMcp(crearHerramientas(crearApi(config)));
  await servidor.connect(new StdioServerTransport());
  // stdout es del protocolo: los avisos van por stderr.
  console.error("Servidor MCP de Kanvia iniciado por stdio.");
  if (!config.token) console.error("Falta KANVIA_TOKEN: las herramientas lo pedirán.");
}

main().catch(() => {
  // No exponer mensajes arbitrarios de dependencias ni secretos de configuración.
  console.error("Error al iniciar el servidor MCP. Revisa KANVIA_BASE_URL y KANVIA_TOKEN.");
  process.exitCode = 1;
});
