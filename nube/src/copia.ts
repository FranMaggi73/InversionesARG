/** De dónde sale cada precio: la copia que viene con la página y, si ya pasó un día, data912 para la empresa elegida. El último precio de las demás está en ultimos.ts. */
import { BCRA, CER, DOLAR, TASA } from "./bcra.ts";
import { decodificar, fechasDe, type Codigo } from "./codigo.ts";
import { lugar, sumarDias } from "./cuentas.ts";
import { diasDesde, hoyAca } from "./formato.ts";
import { aSerie, direccion, interpretar, MAXIMO, revisar } from "./data912.ts";
import { bajarJson } from "./red.ts";
import type { Serie, Series } from "./splits.ts";

export const UN_DIA = 86_400_000;
/** Con una copia de más días que estos, de lo elegido se baja la historia: con menos, el tramo que falta es corto. */
const PIDE_HISTORIA = 30;
export const faltaHistoria = (hasta: string) => diasDesde(hasta) > PIDE_HISTORIA;
/**
 * Hasta cuántos días después de la copia alcanza con el último precio de cada una. Un precio suelto que se alejó de los demás puede
 * ser una división o un cambio de verdad. A seis meses se confunde 1 de cada 10; a dos años, casi la mitad (README).
 */
const COMPARABLES = 183;
export const muyVieja = (hasta: string) => diasDesde(hasta) > COMPARABLES;
/** Los años que pasaron, uno como mínimo: los límites de lo que puede cambiar el dólar crecen con el tiempo. */
export const aniosDesde = (hasta: string, hoy: string) => Math.max(1, (Date.parse(hoy) - Date.parse(hasta)) / (365.25 * UN_DIA));
export interface Banco { cer: Serie; dolar: Serie; /** Plazo fijo de personas, % nominal anual. */ tasa: Serie }
/**
 * `series` empieza con las 16 principales; `sumarMas` le agrega las otras. `mas` dice cuáles hay para pedir.
 * `plata` es cuánto se negoció por día de bolsa, en pesos y en promedio, desde `plataDesde` hasta la última fecha.
 */
export interface Copia extends Banco { bajada: number; series: Series; hasta: string; fechas: string[]; mas: string[]; plata: Record<string, number>; plataDesde?: string }
export const VERSION = 4;
/** `alDia` es falso si hubo que quedarse con la copia; `motivo` dice por qué. */
export interface Precios extends Banco { serie: Serie; alDia: boolean; motivo?: string }

/** Los precios de una empresa, con un lugar por cada fecha de la copia. */
function leerSerie(fechas: string[], codigo: Codigo): Serie {
  if (codigo.length !== fechas.length) throw new Error("copia incompleta");
  const valores = decodificar(codigo), con = valores.flatMap((x, i) => (x === null ? [] : [i]));
  return { fechas: con.map((i) => fechas[i]!), cierres: con.map((i) => valores[i]!) };
}
export function leerCopia(v: any): Copia {
  if (v?.version !== VERSION || !Array.isArray(v.dias) || Number.isNaN(Date.parse(v.bajada))) throw new Error("copia desconocida");
  const fechas = fechasDe(v.inicio, v.dias), serie = (codigo: Codigo) => leerSerie(fechas, codigo);
  return { bajada: Date.parse(v.bajada), hasta: fechas.at(-1)!, fechas, mas: v.mas ?? [], plata: { ...v.plata }, ...(v.plataDesde && { plataDesde: v.plataDesde }), cer: serie(v.cer), dolar: serie(v.dolar), tasa: serie(v.tasa), series: Object.fromEntries(Object.entries<any>(v.precios).map(([t, x]) => [t, serie(x)])) };
}
export const bajarCopia = async (url: string) => leerCopia(await bajarJson(url, 3_000_000));

/** Suma las otras empresas a la copia que ya está abierta. Las dos partes tienen que ser de la misma descarga. */
export function sumarMas(c: Copia, v: any) {
  if (v?.version !== VERSION || Date.parse(v.bajada) !== c.bajada) throw new Error("es de otra copia");
  const nuevas = c.mas.map((t) => [t, leerSerie(c.fechas, v.precios[t])] as const);
  Object.assign(c.plata, v.plata);
  Object.assign(c.series, Object.fromEntries(nuevas));
}
export const bajarMas = async (url: string, c: Copia) => sumarMas(c, await bajarJson(url, 3_000_000));

/** Agrega al final lo que `nueva` trae después de la copia, llevado a la misma escala. */
export function sumarCola(base: Serie, nueva: Serie): Serie {
  const ultima = base.fechas.at(-1)!, i = lugar(nueva.fechas, ultima);
  if (nueva.fechas[i] !== ultima) throw new Error("no coincide con la copia");
  const k = base.cierres.at(-1)! / nueva.cierres[i]!;
  return { fechas: [...base.fechas, ...nueva.fechas.slice(i + 1)], cierres: [...base.cierres, ...nueva.cierres.slice(i + 1).map((c) => c * k)] };
}

export function interpretarBcra(v: any, id: number, base: Serie, limite = 2): Serie {
  const r = v?.results?.find?.((x: any) => x?.idVariable === id);
  if (!Array.isArray(r?.detalle)) throw new Error("respuesta desconocida");
  const filas = r.detalle.filter((x: any) => /^\d{4}-\d{2}-\d{2}$/.test(x?.fecha) && Number.isFinite(x.valor) && x.valor > 0).sort((a: any, b: any) => (a.fecha < b.fecha ? -1 : 1));
  const nuevas = filas.filter((x: any) => x.fecha > base.fechas.at(-1)!), salto = (nuevas[0]?.valor ?? base.cierres.at(-1)!) / base.cierres.at(-1)!;
  if (salto < 1 / limite || salto > limite) throw new Error("un salto sin explicación");
  return { fechas: [...base.fechas, ...nuevas.map((x: any) => x.fecha)], cierres: [...base.cierres, ...nuevas.map((x: any) => x.valor)] };
}

/** Una tasa puede moverse mucho en meses, pero no por 4 de un dato al siguiente. */
export function interpretarTasa(v: any, base: Serie): Serie {
  const s = interpretarBcra(v, TASA, base, 4), i = base.fechas.length;
  if (s.cierres.some((x, j) => j > i && Math.abs(Math.log(x / s.cierres[j - 1]!)) > Math.log(4))) throw new Error("un salto sin explicación");
  return s;
}

/** Lo que se está pidiendo o ya llegó en esta visita: la lista y la empresa elegida lo comparten. */
const enCurso = new WeakMap<Copia, { dia: string; pedido: Promise<Banco> }>();
/** Inflación, dólar y tasa hasta hoy, un pedido por serie. Si una falla queda la de la copia, y se puede volver a pedir. */
export function bajarBanco(c: Copia): Promise<Banco> {
  const dia = hoyAca(), previo = enCurso.get(c);
  if (previo?.dia === dia) return previo.pedido;
  const una = (id: number, base: Serie, leer = (v: unknown) => interpretarBcra(v, id, base)) => bajarJson(`${BCRA}/${id}?desde=${sumarDias(c.hasta, 1)}&hasta=${dia}&limit=3000`, MAXIMO).then(leer).catch(() => { enCurso.delete(c); return base; });
  const pedido = Promise.all([una(CER, c.cer), una(DOLAR, c.dolar), una(TASA, c.tasa, (v) => interpretarTasa(v, c.tasa))]).then(([cer, dolar, tasa]) => ({ cer, dolar, tasa }));
  enCurso.set(c, { dia, pedido });
  return pedido;
}

/** Lo guardado con la lista también le sirve a la empresa elegida. */
export function compartirBanco(c: Copia, b: Banco) { if (!enCurso.has(c)) enCurso.set(c, { dia: hoyAca(), pedido: Promise.resolve(b) }); }

interface Guardado extends Banco { hora: number; copia: number; precio: Serie }
const clave = (t: string) => `precios:${t}`;
export const cola = (s: Serie, desde: string): Serie => { const i = lugar(s.fechas, desde); return { fechas: s.fechas.slice(i), cierres: s.cierres.slice(i) }; };
/** Suma a la copia una cola guardada en el navegador, si está sana. */
function juntar(c: Copia, base: Serie, x: Serie): Serie {
  if (x.fechas.length !== x.cierres.length || !x.cierres.every((n) => n > 0) || x.fechas.some((f) => typeof f !== "string" || f <= c.hasta)) throw new Error("guardado roto");
  return { fechas: [...base.fechas, ...x.fechas], cierres: [...base.cierres, ...x.cierres] };
}
export const banco = (c: Copia, g: Banco): Banco => ({ cer: juntar(c, c.cer, g.cer), dolar: juntar(c, c.dolar, g.dolar), tasa: juntar(c, c.tasa, g.tasa) });
function guardado(t: string, c: Copia): Precios | null {
  try {
    const g: Guardado = JSON.parse(localStorage.getItem(clave(t)) ?? "null"), edad = Date.now() - g.hora;
    if (!(edad >= 0 && edad < UN_DIA) || g.copia !== c.bajada) return null;
    return { serie: juntar(c, c.series[t]!, g.precio), ...banco(c, g), alDia: true };
  } catch {
    return null;
  }
}
const deLaCopia = (c: Copia, t: string) => ({ serie: c.series[t]!, cer: c.cer, dolar: c.dolar, tasa: c.tasa });

/** Lo que ya se sabe sin pedir nada. `falta` avisa que conviene pedir precios nuevos. */
export function alInstante(c: Copia, t: string): Precios & { falta: boolean } {
  const g = guardado(t, c), fresca = Date.now() - c.bajada < UN_DIA;
  return { ...(g ?? { ...deLaCopia(c, t), alDia: fresca }), falta: !g && !fresca };
}

/** Por qué no sirvió un pedido a data912, para completar «data912 …». */
export function motivoDe(e: unknown): string {
  const m = e instanceof Error ? e.message : "";
  return e instanceof DOMException && e.name === "TimeoutError" ? "tardó demasiado" : /^HTTP|fetch|network|load/i.test(m) ? "no contestó" : e instanceof SyntaxError ? "contestó algo que no se entiende" : m || "no contestó";
}

/** Pide a data912 solo esta empresa. Nunca falla: si algo no sirve, devuelve la copia y el motivo. */
export async function pedir(c: Copia, t: string, cortar: AbortSignal): Promise<Precios> {
  try {
    const nueva = revisar(t, aSerie(interpretar(await bajarJson(direccion(t), MAXIMO, cortar), hoyAca())), c.series);
    const serie = sumarCola(c.series[t]!, nueva);
    // Sin inflación o dólar nuevos, la comparación llega hasta donde llega la copia. Sin tasa, el plazo fijo no se muestra
    const { cer, dolar, tasa } = serie.fechas.at(-1)! > c.hasta ? await bajarBanco(c) : c;
    const desde = sumarDias(c.hasta, 1);
    try { localStorage.setItem(clave(t), JSON.stringify({ hora: Date.now(), copia: c.bajada, precio: cola(serie, desde), cer: cola(cer, desde), dolar: cola(dolar, desde), tasa: cola(tasa, desde) } satisfies Guardado)); } catch { /* sin almacenamiento se vuelve a pedir */ }
    return { serie, cer, dolar, tasa, alDia: true };
  } catch (e) {
    return { ...deLaCopia(c, t), alDia: false, motivo: motivoDe(e) };
  }
}
