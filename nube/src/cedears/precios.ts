/** De dónde sale cada precio: la copia que viene con la página y, si ya pasó un día, un solo pedido a data912 por todos. */
import { BCRA, CER, TASA } from "../bcra.ts";
import { aniosDesde, cola, interpretarBcra, interpretarTasa, motivoDe, muyVieja, sumarCola } from "../copia.ts";
import { sumarDias, valorAl } from "../cuentas.ts";
import { aSerie, direccion, interpretar, MAXIMO, revisar } from "../data912.ts";
import { hoyAca } from "../formato.ts";
import { bajarJson } from "../red.ts";
import { mediana, SALTO, type Serie } from "../splits.ts";
import type { Copia } from "./copia.ts";
import { dolarDeLista } from "./dolar.ts";
import { corregir, DIAS_MALOS } from "./proporciones.ts";
import { conUltimo } from "../ultimos.ts";

export const VIVO = "https://data912.com/live/arg_cedears";
const CLAVE = "cedears", UNA_HORA = 3_600_000;
/** Sin contar la inflación: si entre la copia y hoy el dólar cambia más que esto por año, o todos los precios más que esto otro, puede ser un error y no se usa nada. */
const SALTO_DOLAR = Math.log(2), SALTO_TODOS = Math.log(4);
/** «vieja»: la copia es de hace tanto que con el último precio solo no se puede saber si hubo un cambio de proporción. */
export type Falta = "sin precio" | "salto" | "vieja";
/** `lista`: lo que mandó data912, sin revisar. `precios`: los que se pueden comparar con la copia. `afuera`: CEDEARs que siguen con el precio de la copia. */
export interface Nuevos { hora: number; dia: string; lista: Record<string, number>; precios: Record<string, number>; afuera: Record<string, Falta>; dolar: number; cer: Serie; tasa: Serie }

/**
 * Cada precio contra el último de la copia, como en ../ultimos.ts: el que se aleja del cambio del medio tanto como un cambio
 * de proporción no se usa. Los precios vienen sin corregir y no se adivina.
 */
export function revisarNuevos(v: unknown, c: Copia, cer: Serie, dia: string): Pick<Nuevos, "lista" | "precios" | "afuera" | "dolar"> {
  const dolar = dolarDeLista(v), inflacion = Math.log(valorAl(cer, dia)! / valorAl(cer, c.hasta)!);
  if (Math.abs(Math.log(dolar / c.dolar.cierres.at(-1)!) - inflacion) > SALTO_DOLAR * aniosDesde(c.hasta, dia)) throw new Error("mandó un dólar que no se parece al de la copia");
  const tickers = Object.keys(c.series), precios: Record<string, number> = {}, afuera: Record<string, Falta> = {}, lista: Record<string, number> = {}, cambios = new Map<string, number>();
  for (const t of tickers) {
    const filas = (v as any[]).filter((x) => x?.symbol === t), p = filas[0]?.c;
    if (filas.length === 1 && typeof p === "number" && Number.isFinite(p) && p > 0) { lista[t] = p; cambios.set(t, Math.log(p / c.series[t]!.cierres.at(-1)!)); }
    else afuera[t] = "sin precio";
  }
  if (cambios.size < tickers.length / 2) throw new Error("mandó muy pocos precios");
  if (muyVieja(c.hasta)) return { lista, precios, afuera: Object.fromEntries(tickers.map((t) => [t, "vieja"])), dolar };
  const medio = mediana([...cambios.values()]);
  if (Math.abs(medio - inflacion) >= SALTO_TODOS) throw new Error("mandó precios que no se parecen a los de la copia");
  for (const [t, cambio] of cambios) {
    if (Math.abs(cambio - medio) < SALTO) precios[t] = c.series[t]!.cierres.at(-1)! * Math.exp(cambio);
    else afuera[t] = "salto";
  }
  if (Object.keys(precios).length < tickers.length / 2) throw new Error("mandó demasiados precios que no se pueden explicar");
  return { lista, precios, afuera, dolar };
}

/** La historia de un CEDEAR hasta hoy, en la escala de la copia. `crudo`: su último precio, tal como lo mandó data912. */
export interface Historia { serie: Serie; crudo: number }
/** Un pedido. Se revisa día por día: un cambio de proporción que no está en la tabla se nota, y entonces no se usa. */
export async function pedirHistoria(c: Copia, t: string): Promise<Historia> {
  const filas = interpretar(await bajarJson(direccion(t, "cedears"), MAXIMO), hoyAca()).filter((x) => x.date >= c.series[t]!.fechas[0]! && !DIAS_MALOS.includes(x.date));
  return { serie: sumarCola(c.series[t]!, revisar(t, aSerie(filas), c.series, corregir)), crudo: filas.at(-1)!.c };
}
/** Un precio de hace más días que esto no es «el último»: dejó de negociarse. */
const PARADO = 10;
/** El precio de ahora de un CEDEAR, puesto al final de su serie, y cuánto cuesta. null si no hay uno que se haya podido revisar. */
export function deAhora(c: Copia, t: string, n: Nuevos | null, x: Historia | null): { serie: Serie; precio: number } | null {
  if (!n) return null;
  if (!x || x.serie.fechas.at(-1)! < sumarDias(n.dia, -PARADO)) return n.precios[t] ? { serie: conUltimo(c.series[t]!, n.dia, n.precios[t]!), precio: n.precios[t]! } : null;
  const suelto = n.lista[t], precio = suelto && Math.abs(Math.log(suelto / x.crudo)) < SALTO ? suelto : x.crudo;
  return { serie: conUltimo(x.serie, n.dia, x.serie.cierres.at(-1)! * precio / x.crudo), precio };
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
    if (!precios.every(([t, p]) => c.series[t] && Number.isFinite(p) && p > 0) || !afuera.every(([t, x]) => c.series[t] && ["salto", "sin precio", "vieja"].includes(x)) || !Object.values<any>(g.lista).every((p) => p > 0)) return null;
    return { hora: g.hora, dia: g.dia, lista: g.lista, precios: g.precios, afuera: g.afuera, dolar: g.dolar, cer: sumar(c.cer, g.cer), tasa: sumar(c.tasa, g.tasa) };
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
