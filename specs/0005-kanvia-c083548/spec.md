# Spec 0005 — Tableros secundarios y nuevo movimiento

- **Estado:** implementada
- **Creada:** 2026-12-30

## Contexto
Kanvia (c083548) añadió tipo y JIRA de tablero, significado de etapas y opciones al mover.

## Alcance
`crear_tablero`, `guardar_estructura` (el modo `renombrar` pasa a `editar`), `mover_tarjeta` y las consultas. Sin métricas ni análisis: son de Kanvia.

## Criterios de aceptación
- [x] Un tablero secundario sin etapas indicadas usa las cuatro de la web
- [x] Mover con responsables exige decidir si se quitan
- [x] Lo que está en etapas terminadas no cuenta como carga ni atraso
- [x] El detalle de una tarjeta enlaza los tableros secundarios de su JIRA
