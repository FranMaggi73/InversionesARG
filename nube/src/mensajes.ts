/** Lo que se dicen la página y el trabajador que entrena. */
import type { Bajado } from "./iol.ts";

/** Sin `real`, entrena con los precios inventados de la demo. */
export interface Pedido { intentos: number; base: string; real?: Bajado }
export type Mensaje =
  | { tipo: "bajando"; bytes: number }
  | { tipo: "preparando" }
  | { tipo: "avance"; plazo: string; intentos: number }
  | { tipo: "listo"; json: string }
  | { tipo: "error"; etapa: "bajar" | "entrenar"; detalle: string };
