# Spec 0001 — Base y conexión

- **Estado:** implementada
- **Creada:** 2026-12-29

## Alcance
Servidor stdio, configuración, cliente API y `verificar_conexion`.

## Criterios de aceptación
- [x] Arranca por stdio sin escribir en stdout fuera del protocolo
- [x] Exige HTTPS fuera de localhost
- [x] `verificar_conexion` valida el token contra un Kanvia real
