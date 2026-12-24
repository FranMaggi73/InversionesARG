/** Lo que cada sección necesita para dibujarse. */
import type { Copia, Precios } from "./copia.ts";
import type { Cuantiles } from "./cuentas.ts";
import type { Empresa } from "./empresas.ts";
import type { Medicion } from "./historico.ts";

export const FUENTE = "https://data912.com";
export interface Contexto { empresa: Empresa; monto: number; medicion: Medicion; cuantiles: Cuantiles; precios: Precios; copia: Copia }
export interface Seccion { nodo: HTMLElement; pintar: (c: Contexto) => void }
