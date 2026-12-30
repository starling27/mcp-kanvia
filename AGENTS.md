# AGENTS.md

Servidor MCP (stdio) para administrar tableros y tarjetas de [Kanvia](https://github.com/starling27/kanvia). Código, comentarios y descripciones en **español**.

## Comandos

```bash
pnpm install
pnpm build
pnpm test            # offline: red simulada, sin .env
pnpm test:e2e        # sólo contra un Kanvia desechable (ver README)
pnpm lint
pnpm format:check
```

## Arquitectura

`src/index.ts` → `server.ts` → herramienta (`src/tools/`) → `domain/kanban.ts` → `services/api.ts` → API de Kanvia.

- `tools/index.ts` es el registro central; las herramientas se agrupan en `consultas.ts`, `tarjetas.ts` y `tableros.ts`.
- `utils/herramienta.ts` valida con Ajv antes de ejecutar y uniforma los errores (`ErrorKanvia`).
- `services/api.ts`: token `Bearer` de la cuenta de servicio; las lecturas reintentan una vez, las escrituras nunca.

## Reglas

- Todo cambio de comportamiento nace como spec en `specs/` (`INDEX.md` es el tablero) y se aprueba antes de codificar.
- Mantener `TOOLS.md` al día.
- El MCP no crea responsables, cuentas ni clientes.
- `PUT` de tarjeta reemplaza todo: fusionar siempre con el estado actual y la `version` vista.
- stdout es del protocolo: los avisos van a stderr.
- Imports relativos con extensión `.js`. No imprimir ni subir `.env`.
