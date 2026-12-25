/** Lo que cada sección necesita para dibujarse. */
import type { Copia, Precios } from "./copia.ts";
import type { Cuantiles } from "./cuentas.ts";
import type { Empresa } from "./empresas.ts";
import type { Medicion, Prueba } from "./historico.ts";
import type { Ultimos } from "./ultimos.ts";

export const FUENTE = "https://data912.com";
/** `ultimos` es null mientras no haya precios más nuevos que la copia; si falló, `motivo` dice por qué. `desde` es el mes de compra pedido, AAAA-MM. */
export interface Contexto {
  empresa: Empresa; monto: number; desde: string; medicion: Medicion;
  /** Los años del análisis general: con esos se cuentan los dividendos, para que la ficha y la tabla digan lo mismo. */ anios: number;
  /** Cómo le fue al rango con el grupo de esta empresa. */
  prueba: Prueba;
  /** Trae las empresas que no vinieron con la primera carga y vuelve a dibujar todo. Falla si no se puede. */
  completar: () => Promise<void>;
  cuantiles: Cuantiles; precios: Precios; copia: Copia; ultimos: Ultimos | null; motivo?: string;
}
export interface Seccion { nodo: HTMLElement; pintar: (c: Contexto) => void }
