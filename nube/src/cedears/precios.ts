/** De dónde sale cada precio: la copia que viene con la página y, si ya pasó un día, un solo pedido a data912 por todos. */
import { BCRA, CER, TASA } from "../bcra.ts";
import { cola, interpretarBcra, interpretarTasa, motivoDe, type Copia } from "../copia.ts";
import { sumarDias } from "../cuentas.ts";
import { MAXIMO } from "../data912.ts";
import { hoyAca } from "../formato.ts";
import { bajarJson } from "../red.ts";
import type { Serie } from "../splits.ts";
import { revisarUltimos, type Falta } from "../ultimos.ts";
import { dolarDeLista } from "./dolar.ts";

export const VIVO = "https://data912.com/live/arg_cedears";
const CLAVE = "cedears", UNA_HORA = 3_600_000;
/** Con más que esto entre la copia y hoy, el dólar nuevo no se usa: puede ser un error. */
const SALTO_DOLAR = Math.log(2);
/** Lo de hoy, en la escala de la copia. `afuera`: CEDEARs que siguen con el precio de la copia. */
export interface Nuevos { hora: number; dia: string; precios: Record<string, number>; afuera: Record<string, Falta>; dolar: number; cer: Serie; tasa: Serie }

export function revisarNuevos(v: unknown, c: Copia, cer: Serie, dia: string): Pick<Nuevos, "precios" | "afuera" | "dolar"> {
  const dolar = dolarDeLista(v);
  if (Math.abs(Math.log(dolar / c.dolar.cierres.at(-1)!)) > SALTO_DOLAR) throw new Error("mandó un dólar que no se parece al de la copia");
  return { ...revisarUltimos(v, c, cer, dia), dolar };
}
const sumar = (base: Serie, x: Serie): Serie => {
  if (x.fechas.length !== x.cierres.length || !x.cierres.every((n) => n > 0) || x.fechas.some((d) => typeof d !== "string" || d <= base.fechas.at(-1)!)) throw new Error("guardado roto");
  return { fechas: [...base.fechas, ...x.fechas], cierres: [...base.cierres, ...x.cierres] };
};

/** Lo pedido hace menos de una hora con esta misma copia. */
export function guardados(c: Copia): Nuevos | null {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null"), edad = Date.now() - g.hora, precios = Object.entries<any>(g.precios), afuera = Object.entries<any>(g.afuera);
    if (!(edad >= 0 && edad < UNA_HORA) || g.copia !== c.bajada || g.dia !== hoyAca(g.hora) || !(g.dolar > 0)) return null;
    if (!precios.length || !precios.every(([t, p]) => c.series[t] && Number.isFinite(p) && p > 0) || !afuera.every(([t, x]) => c.series[t] && (x === "salto" || x === "sin precio"))) return null;
    return { hora: g.hora, dia: g.dia, precios: g.precios, afuera: g.afuera, dolar: g.dolar, cer: sumar(c.cer, g.cer), tasa: sumar(c.tasa, g.tasa) };
  } catch {
    return null;
  }
}

/** Tres pedidos: la lista, la inflación y la tasa. Nunca falla: si algo no sirve, dice qué, y queda la copia. */
export async function pedirNuevos(c: Copia): Promise<Nuevos | { motivo: string }> {
  const hora = Date.now(), dia = hoyAca(hora), desde = sumarDias(c.hasta, 1);
  const serie = (id: number, base: Serie, leer: (v: unknown) => Serie) => bajarJson(`${BCRA}/${id}?desde=${desde}&hasta=${dia}&limit=3000`, MAXIMO).then(leer).catch(() => base);
  const [lista, cer, tasa] = await Promise.all([bajarJson(VIVO, 600_000).catch((e: unknown) => ({ falla: motivoDe(e) })), serie(CER, c.cer, (v) => interpretarBcra(v, CER, c.cer)), serie(TASA, c.tasa, (v) => interpretarTasa(v, c.tasa))]);
  if (lista && typeof lista === "object" && "falla" in lista) return { motivo: `data912 ${lista.falla}` };
  // Un precio de hoy contra una inflación de hace meses daría una ganancia que no existe
  if (dia <= c.hasta || cer.fechas.at(-1)! < sumarDias(dia, -7)) return { motivo: "el Banco Central no mandó la inflación de estos días" };
  try {
    const n: Nuevos = { hora, dia, ...revisarNuevos(lista, c, cer, dia), cer, tasa }, despues = (s: Serie, base: Serie) => cola(s, sumarDias(base.fechas.at(-1)!, 1));
    try { localStorage.setItem(CLAVE, JSON.stringify({ ...n, copia: c.bajada, cer: despues(cer, c.cer), tasa: despues(tasa, c.tasa) })); } catch { /* sin almacenamiento se vuelve a pedir */ }
    return n;
  } catch (e) {
    return { motivo: `data912 ${motivoDe(e)}` };
  }
}
