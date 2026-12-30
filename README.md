# mcp-kanvia

Servidor MCP (stdio) para crear y administrar tableros y tarjetas de [Kanvia](https://github.com/starling27/kanvia). Herramientas en [TOOLS.md](TOOLS.md).

## Requisitos

- Node.js 24 y pnpm.
- Kanvia en ejecución (c083548 o posterior), **con los permisos de tableros para la cuenta de servicio** (rama `mcp-permisos-servicio`). Sin ellos las tarjetas funcionan y la gestión de tableros responde `PERMISO`.
- Un token de servicio: en Kanvia, Administración genera el token de Automatización. Se muestra una vez y generar otro revoca el anterior.

## Instalación

```bash
pnpm install
pnpm build
```

Copia `.env.example` a `.env` y completa `KANVIA_TOKEN`. `KANVIA_BASE_URL` es `http://localhost:3000` por defecto; fuera de localhost debe ser HTTPS.

## Registro en el cliente MCP

```json
{
  "mcpServers": {
    "kanvia": {
      "command": "node",
      "args": ["C:/Users/TU_USUARIO/Documents/Development/mcp-kanvia/build/index.js"]
    }
  }
}
```

En Claude Code:

```bash
claude mcp add --scope user kanvia -- node C:/Users/TU_USUARIO/Documents/Development/mcp-kanvia/build/index.js
```

## Pruebas

`pnpm test` no necesita Kanvia. `pnpm test:e2e` escribe registros que sólo se pueden archivar: úsalo únicamente contra una instancia desechable, con `KANVIA_E2E=desechable`, `KANVIA_BASE_URL`, `KANVIA_TOKEN`, al menos un responsable y un cliente.

## Límites

- El token es único y compartido: en el historial todo queda como "Automatización".
- Kanvia no registra quién cambia la estructura de un tablero.
- No hay borrado, sólo archivado.
- Cambiar de etapa reinicia fechas y cumplimientos; los responsables se conservan o se quitan según se indique.
- Las métricas, recomendaciones y el análisis de proyectos viven en Kanvia, no en este MCP.
