/** Lo que se dicen la página y el trabajador que entrena. */
export interface Pedido { intentos: number; base: string }
export type Mensaje =
  | { tipo: "bajando"; bytes: number }
  | { tipo: "preparando" }
  | { tipo: "avance"; plazo: string; intentos: number }
  | { tipo: "listo"; json: string }
  | { tipo: "error"; etapa: "bajar" | "entrenar"; detalle: string };
