/** La copia de precios de los CEDEARs, que viene con la página. Es aparte de la de las acciones: `dolar` acá es el de la bolsa. */
import { decodificar, fechasDe, type Codigo } from "../codigo.ts";
import { UN_DIA, type Banco } from "../copia.ts";
import { bajarJson } from "../red.ts";
import type { Serie, Series } from "../splits.ts";

export const VERSION = 1;
export interface Copia extends Banco { bajada: number; series: Series; hasta: string }
export function leerCopia(v: any): Copia {
  if (v?.version !== VERSION || !Array.isArray(v.dias) || Number.isNaN(Date.parse(v.bajada))) throw new Error("copia desconocida");
  const fechas = fechasDe(v.inicio, v.dias), serie = (codigo: Codigo): Serie => {
    if (codigo.length !== fechas.length) throw new Error("copia incompleta");
    const valores = decodificar(codigo), con = valores.flatMap((x, i) => (x === null ? [] : [i]));
    return { fechas: con.map((i) => fechas[i]!), cierres: con.map((i) => valores[i]!) };
  };
  return { bajada: Date.parse(v.bajada), hasta: fechas.at(-1)!, cer: serie(v.cer), dolar: serie(v.dolar), tasa: serie(v.tasa), series: Object.fromEntries(Object.entries<any>(v.precios).map(([t, x]) => [t, serie(x)])) };
}
export const bajarCopia = async (url: string) => leerCopia(await bajarJson(url, 3_000_000));
export const copiaVieja = (c: Copia) => Date.now() - c.bajada >= UN_DIA;
