/**
 * Las listas de precios de data912, compartidas entre apartados: si dos usan la misma, se pide una sola vez por hora.
 * La respuesta no trae fecha: `hora` es cuándo se la pidió.
 */
import { bajarJson } from "./red.ts";

export const BONOS = "https://data912.com/live/arg_bonds";
const UNA_HORA = 3_600_000, MAXIMO = 400_000;
export interface Lista { hora: number; datos: unknown }
const pedidas = new Map<string, { hora: number; pedido: Promise<Lista> }>();

export function bajarLista(url: string): Promise<Lista> {
  const previa = pedidas.get(url), ahora = Date.now();
  if (previa && ahora - previa.hora >= 0 && ahora - previa.hora < UNA_HORA) return previa.pedido;
  const pedido = bajarJson(url, MAXIMO).then((datos) => ({ hora: ahora, datos }));
  pedidas.set(url, { hora: ahora, pedido });
  // Un pedido que falló no cuenta: el próximo intento vuelve a pedir
  pedido.catch(() => { if (pedidas.get(url)?.pedido === pedido) pedidas.delete(url); });
  return pedido;
}
/** La lista llegó pero no servía: «Probar de nuevo» tiene que pedir otra. */
export const olvidarLista = (url: string) => { pedidas.delete(url); };
