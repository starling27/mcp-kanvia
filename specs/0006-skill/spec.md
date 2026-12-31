# 0006 — Skill de reglas de negocio disponible para clientes MCP

**Qué:** la skill `kanvia-tableros` describe qué va en el tablero principal y en los secundarios, cómo se
relacionan por JIRA y cómo usar las herramientas. **Por qué:** sin esas reglas cada cliente organiza las
tarjetas a su manera.

## Alcance

- `skills/kanvia-tableros/SKILL.md` como única fuente; `pnpm skill` la instala en los clientes del equipo.
- El servidor la publica como recurso `kanvia://reglas` y resume sus reglas en las instrucciones, para
  clientes sin soporte de skills.
- No cambia ninguna herramienta.

## Criterios de aceptación

- `resources/list` incluye `kanvia://reglas` y `resources/read` devuelve el texto de la skill.
- `pnpm test`, `pnpm lint` y `pnpm format:check` pasan.
