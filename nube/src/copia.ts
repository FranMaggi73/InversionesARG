/** De dónde sale cada precio: la copia que viene con la página y, si ya pasó un día, data912 para la empresa elegida. */
import { BCRA, CER, DOLAR } from "./bcra.ts";
import URL_COPIA from "./copia/datos.json?url";
import { decodificar, fechasDe, type Codigo } from "./codigo.ts";
import { lugar, sumarDias } from "./cuentas.ts";
import { aSerie, direccion, interpretar, MAXIMO, revisar } from "./data912.ts";
import { bajarJson } from "./red.ts";
import type { Serie, Series } from "./splits.ts";

const UN_DIA = 86_400_000;
export interface Copia { bajada: number; series: Series; cer: Serie; dolar: Serie; hasta: string }
/** `alDia` es falso si hubo que quedarse con la copia; `motivo` dice por qué. */
export interface Precios { serie: Serie; cer: Serie; dolar: Serie; alDia: boolean; motivo?: string }

export function leerCopia(v: any): Copia {
  if (v?.version !== 1 || !Array.isArray(v.dias) || Number.isNaN(Date.parse(v.bajada))) throw new Error("copia desconocida");
  const fechas = fechasDe(v.inicio, v.dias), serie = (codigo: Codigo): Serie => {
    if (codigo.length !== fechas.length) throw new Error("copia incompleta");
    const valores = decodificar(codigo), con = valores.flatMap((x, i) => (x === null ? [] : [i]));
    return { fechas: con.map((i) => fechas[i]!), cierres: con.map((i) => valores[i]!) };
  };
  return { bajada: Date.parse(v.bajada), hasta: fechas.at(-1)!, cer: serie(v.cer), dolar: serie(v.dolar), series: Object.fromEntries(Object.entries<any>(v.precios).map(([t, x]) => [t, serie(x)])) };
}
export const bajarCopia = async () => leerCopia(await bajarJson(new URL(URL_COPIA, document.baseURI).href, 3_000_000));

/** Agrega al final lo que `nueva` trae después de la copia, llevado a la misma escala. */
export function sumarCola(base: Serie, nueva: Serie): Serie {
  const ultima = base.fechas.at(-1)!, i = lugar(nueva.fechas, ultima);
  if (nueva.fechas[i] !== ultima) throw new Error("no coincide con la copia");
  const k = base.cierres.at(-1)! / nueva.cierres[i]!;
  return { fechas: [...base.fechas, ...nueva.fechas.slice(i + 1)], cierres: [...base.cierres, ...nueva.cierres.slice(i + 1).map((c) => c * k)] };
}

export function interpretarBcra(v: any, id: number, base: Serie): Serie {
  const r = v?.results?.find?.((x: any) => x?.idVariable === id);
  if (!Array.isArray(r?.detalle)) throw new Error("respuesta desconocida");
  const filas = r.detalle.filter((x: any) => /^\d{4}-\d{2}-\d{2}$/.test(x?.fecha) && Number.isFinite(x.valor) && x.valor > 0).sort((a: any, b: any) => (a.fecha < b.fecha ? -1 : 1));
  const nuevas = filas.filter((x: any) => x.fecha > base.fechas.at(-1)!), salto = (nuevas[0]?.valor ?? base.cierres.at(-1)!) / base.cierres.at(-1)!;
  if (salto < 0.5 || salto > 2) throw new Error("un salto sin explicación");
  return { fechas: [...base.fechas, ...nuevas.map((x: any) => x.fecha)], cierres: [...base.cierres, ...nuevas.map((x: any) => x.valor)] };
}

interface Guardado { hora: number; copia: number; precio: Serie; cer: Serie; dolar: Serie }
const clave = (t: string) => `precios:${t}`;
const cola = (s: Serie, desde: string): Serie => { const i = lugar(s.fechas, desde); return { fechas: s.fechas.slice(i), cierres: s.cierres.slice(i) }; };
function guardado(t: string, c: Copia): Precios | null {
  try {
    const g: Guardado = JSON.parse(localStorage.getItem(clave(t)) ?? "null"), edad = Date.now() - g.hora;
    if (!(edad >= 0 && edad < UN_DIA) || g.copia !== c.bajada) return null;
    const juntar = (base: Serie, x: Serie) => {
      if (x.fechas.length !== x.cierres.length || !x.cierres.every((n) => n > 0) || x.fechas.some((f) => typeof f !== "string" || f <= c.hasta)) throw new Error();
      return { fechas: [...base.fechas, ...x.fechas], cierres: [...base.cierres, ...x.cierres] };
    };
    return { serie: juntar(c.series[t]!, g.precio), cer: juntar(c.cer, g.cer), dolar: juntar(c.dolar, g.dolar), alDia: true };
  } catch {
    return null;
  }
}
const deLaCopia = (c: Copia, t: string) => ({ serie: c.series[t]!, cer: c.cer, dolar: c.dolar });

/** Lo que ya se sabe sin pedir nada. `falta` avisa que conviene pedir precios nuevos. */
export function alInstante(c: Copia, t: string): Precios & { falta: boolean } {
  const g = guardado(t, c), fresca = Date.now() - c.bajada < UN_DIA;
  return { ...(g ?? { ...deLaCopia(c, t), alDia: fresca }), falta: !g && !fresca };
}

/** Pide a data912 solo esta empresa. Nunca falla: si algo no sirve, devuelve la copia y el motivo. */
export async function pedir(c: Copia, t: string, cortar: AbortSignal): Promise<Precios> {
  try {
    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
    const nueva = revisar(t, aSerie(interpretar(await bajarJson(direccion(t), MAXIMO, cortar), hoy)), c.series);
    const serie = sumarCola(c.series[t]!, nueva);
    // Sin inflación o dólar nuevos, la comparación llega hasta donde llega la copia
    const banco = (id: number, base: Serie) => bajarJson(`${BCRA}/${id}?desde=${sumarDias(c.hasta, 1)}&hasta=${hoy}&limit=3000`, MAXIMO, cortar).then((v) => interpretarBcra(v, id, base)).catch(() => base);
    const [cer, dolar] = serie.fechas.at(-1)! > c.hasta ? await Promise.all([banco(CER, c.cer), banco(DOLAR, c.dolar)]) : [c.cer, c.dolar];
    const desde = sumarDias(c.hasta, 1);
    try { localStorage.setItem(clave(t), JSON.stringify({ hora: Date.now(), copia: c.bajada, precio: cola(serie, desde), cer: cola(cer, desde), dolar: cola(dolar, desde) } satisfies Guardado)); } catch { /* sin almacenamiento se vuelve a pedir */ }
    return { serie, cer, dolar, alDia: true };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return { ...deLaCopia(c, t), alDia: false, motivo: e instanceof DOMException && e.name === "TimeoutError" ? "tardó demasiado" : /^HTTP|fetch|network|load/i.test(m) ? "no contestó" : e instanceof SyntaxError ? "contestó algo que no se entiende" : m || "no contestó" };
  }
}
