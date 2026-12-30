import type { Api } from "../services/api.js";
import type { Herramienta } from "../utils/herramienta.js";
import { herramientasConsulta } from "./consultas.js";
import { herramientasTablero } from "./tableros.js";
import { herramientasTarjeta } from "./tarjetas.js";

/** Registro central: una herramienta no existe hasta que sale de aquí. */
export const crearHerramientas = (api: Api): Herramienta[] => [
  ...herramientasConsulta(api),
  ...herramientasTarjeta(api),
  ...herramientasTablero(api)
];
