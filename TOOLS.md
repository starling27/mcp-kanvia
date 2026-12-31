# Herramientas

## Consulta

| Herramienta | Hace |
|---|---|
| `verificar_conexion` | Salud de Kanvia y validez del token |
| `consultar_tableros` | Tableros, etapas (WIP y conteo), carriles y alertas |
| `consultar_tarjetas` | Por ID o filtros; paginado |
| `consultar_historial` | Bitácora de una tarjeta |
| `consultar_catalogos` | Responsables y clientes (sólo lectura) |
| `consultar_carga` | Horas pendientes frente a capacidad semanal |
| `consultar_archivados` | Lo archivado, para restaurar |

## Tarjetas

| Herramienta | Hace |
|---|---|
| `crear_tarjeta` | Alta en una etapa y carril |
| `modificar_tarjeta` | Cambios parciales con `version` |
| `mover_tarjeta` | Cambio de etapa y carril; decide qué pasa con los responsables |
| `agregar_nota` | Nota en la bitácora |
| `marcar_cumplimiento` | Confirma o reabre un compromiso |
| `archivar_tarjeta` | Archiva (con confirmación) o restaura |

## Tableros

| Herramienta | Hace |
|---|---|
| `crear_tablero` | Tablero principal o secundario, con JIRA, etapas y carriles |
| `guardar_estructura` | Agrega, edita (nombre, tipo, JIRA, significado) y reordena |
| `archivar_estructura` | Archiva (con confirmación) o restaura tablero, etapa o carril |
| `fijar_wip` | Límite WIP de una etapa |

## Reglas de negocio

El recurso `kanvia://reglas` entrega la skill `skills/kanvia-tableros`. `pnpm skill` la instala en los clientes de este equipo.
