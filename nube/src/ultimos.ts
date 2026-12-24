/**
 * El último precio de todas las empresas, en un solo pedido a data912. La respuesta no trae fecha: puede ser
 * de hoy o de la última rueda, así que solo se afirma cuándo se consultó.
 */
import { banco, bajarBanco, cola, compartirBanco, motivoDe, muyVieja, UN_DIA, type Banco, type Copia } from "./copia.ts";
import { lugar, sumarDias, valorAl } from "./cuentas.ts";
import { EMPRESAS } from "./empresas.ts";
import { hoyAca } from "./formato.ts";
import { bajarJson } from "./red.ts";
import { CONFIRMADOS, mediana, SALTO, type Serie } from "./splits.ts";

export const VIVO = "https://data912.com/live/arg_stocks";
const CLAVE = "ultimos", UNA_HORA = 3_600_000;
/** El panel, descontada la inflación, nunca se multiplicó ni se dividió por 4 en un año desde 2006. */
const PANEL = Math.log(4);
interface Fila { symbol: string; c: unknown }
export type Falta = "sin precio" | "salto";
/** `precios` está en la escala de la copia. `afuera`: empresas que siguen con el precio de la copia. */
export interface Ultimos extends Banco { hora: number; dia: string; /** Lo que mandó data912 de las empresas de la página, también de las que todavía no se abrieron. */ lista: Fila[]; precios: Record<string, number>; afuera: Record<string, Falta> }

/**
 * Compara cada precio con el último de la copia. Uno que se aleja de la mediana de las demás tanto como un
 * split no se usa, salvo que lo explique un split confirmado posterior a la copia. Si dos explicaciones
 * sirven, tampoco: no se adivina.
 */
export function revisarUltimos(v: unknown, c: Copia, cer: Serie, hoy: string): Pick<Ultimos, "precios" | "afuera"> {
  if (!Array.isArray(v)) throw new Error("mandó una respuesta desconocida");
  const tickers = Object.keys(c.series), afuera: Record<string, Falta> = {}, precios: Record<string, number> = {}, minimo = tickers.length / 2;
  const cambios = new Map(tickers.flatMap((t): [string, number][] => {
    const filas = v.filter((x) => x?.symbol === t), p = filas[0]?.c;
    if (filas.length === 1 && typeof p === "number" && Number.isFinite(p) && p > 0) return [[t, Math.log(p / c.series[t]!.cierres.at(-1)!)]];
    afuera[t] = "sin precio";
    return [];
  }));
  if (cambios.size < minimo || cambios.size < 4) throw new Error("mandó muy pocos precios");
  const inflacion = Math.log(valorAl(cer, hoy)! / valorAl(cer, c.hasta)!);
  if (Math.abs(mediana([...cambios.values()]) - inflacion) >= PANEL) throw new Error("mandó precios que no se parecen a los de la copia");
  for (const [t, cambio] of cambios) {
    const mercado = mediana([...cambios].flatMap(([otra, x]) => (otra === t ? [] : [x]))), split = CONFIRMADOS.find((s) => s.ticker === t && s.fecha > c.hasta && s.fecha <= hoy);
    const sirven = [1, ...(split ? [split.proporcion] : [])].filter((k) => Math.abs(cambio + Math.log(k) - mercado) < SALTO);
    if (sirven.length === 1) precios[t] = c.series[t]!.cierres.at(-1)! * Math.exp(cambio) * sirven[0]!;
    else afuera[t] = "salto";
  }
  if (Object.keys(precios).length < minimo) throw new Error("mandó demasiados precios que no se pueden explicar");
  return { precios, afuera };
}

/** Vuelve a revisar la misma lista, después de sumarle empresas a la copia. */
export const otraVez = (u: Ultimos, c: Copia): Ultimos => ({ ...u, ...revisarUltimos(u.lista, c, u.cer, u.dia) });

/** La serie, con el último precio puesto en el día de la consulta. Es para comparar, no para mostrar esa fecha. */
export function conUltimo(s: Serie, dia: string, precio: number): Serie {
  const i = lugar(s.fechas, dia);
  return { fechas: [...s.fechas.slice(0, i), dia], cierres: [...s.cierres.slice(0, i), precio] };
}

/** Lo pedido hace menos de una hora con esta misma copia. */
export function ultimosGuardados(c: Copia): Ultimos | null {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null"), edad = Date.now() - g.hora;
    if (!(edad >= 0 && edad < UNA_HORA) || g.copia !== c.bajada || g.dia !== hoyAca(g.hora)) return null;
    const b = banco(c, g), u = { hora: g.hora, dia: g.dia, lista: g.lista, ...revisarUltimos(g.lista, c, b.cer, g.dia), ...b };
    compartirBanco(c, b);
    return u;
  } catch {
    return null;
  }
}

/** Un solo pedido, más las tres series del Banco Central. Nunca falla: devuelve quién no contestó bien y por qué. */
export async function pedirUltimos(c: Copia): Promise<Ultimos | { motivo: string }> {
  if (muyVieja(c.hasta)) return { motivo: "pasaron más de seis meses y ya no se distingue una división de acciones de un cambio de precio" };
  const hora = Date.now(), dia = hoyAca(hora);
  const [lista, b] = await Promise.all([bajarJson(VIVO, 200_000).catch((e: unknown) => ({ falla: motivoDe(e) })), bajarBanco(c)]);
  if (lista && typeof lista === "object" && "falla" in lista) return { motivo: `data912 ${lista.falla}` };
  // Un precio de hoy contra una inflación de hace meses daría una ganancia que no existe
  if (dia <= c.hasta || b.cer.fechas.at(-1)! < sumarDias(dia, -7) || b.dolar.fechas.at(-1)! < sumarDias(dia, -10)) return { motivo: "el Banco Central no mandó la inflación y el dólar de estos días" };
  try {
    const revisado = revisarUltimos(lista, c, b.cer, dia), propias = (lista as any[]).flatMap((x): Fila[] => (EMPRESAS.some((e) => e.ticker === x?.symbol) ? [{ symbol: x.symbol, c: x.c }] : []));
    const u: Ultimos = { hora, dia, lista: propias, ...revisado, ...b }, desde = sumarDias(c.hasta, 1);
    try { localStorage.setItem(CLAVE, JSON.stringify({ hora, dia, lista: propias, copia: c.bajada, cer: cola(b.cer, desde), dolar: cola(b.dolar, desde), tasa: cola(b.tasa, desde) })); } catch { /* sin almacenamiento se vuelve a pedir */ }
    return u;
  } catch (e) {
    return { motivo: `data912 ${motivoDe(e)}` };
  }
}
export const copiaVieja = (c: Copia) => Date.now() - c.bajada >= UN_DIA;
