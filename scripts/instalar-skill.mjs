// Copia la skill a las carpetas de los clientes MCP instalados en este equipo.
import { cpSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const origen = fileURLToPath(new URL("../skills/kanvia-tableros", import.meta.url));
const destinos = [".claude/skills", ".codex/skills", ".agents/skills", ".gemini/config/skills", ".gemini/skills"];

for (const destino of destinos) {
  const carpeta = join(homedir(), destino);
  if (!existsSync(carpeta)) continue;
  cpSync(origen, join(carpeta, "kanvia-tableros"), { recursive: true });
  process.stdout.write(`Instalada en ~/${destino}/kanvia-tableros\n`);
}
