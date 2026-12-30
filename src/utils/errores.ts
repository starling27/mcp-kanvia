export type Codigo =
  | "VALIDACION"
  | "CONFIRMACION_REQUERIDA"
  | "CONFIGURACION_INCOMPLETA"
  | "AUTENTICACION"
  | "PERMISO"
  | "NO_ENCONTRADO"
  | "CONFLICTO"
  | "API_ERROR"
  | "TIEMPO_AGOTADO"
  | "RESULTADO_INDETERMINADO";

/** El mensaje se entrega al cliente MCP: nunca debe llevar credenciales ni cuerpos remotos arbitrarios. */
export class ErrorKanvia extends Error {
  constructor(
    readonly codigo: Codigo,
    mensaje: string,
    readonly detalle: Record<string, unknown> = {}
  ) {
    super(mensaje);
    this.name = "ErrorKanvia";
  }
}
