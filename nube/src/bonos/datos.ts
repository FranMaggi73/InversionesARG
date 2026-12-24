/** Precios de los bonos: la copia que viene con la página y, si ya tiene un día, un solo pedido a data912. */
import { decodificar, fechasDe, type Codigo } from "../codigo.ts";
import { aniosDesde, faltaHistoria, motivoDe, UN_DIA } from "../copia.ts";
import { sumarDias } from "../cuentas.ts";
import { aSerie, direccion, interpretar, MAXIMO, revisar as coincide } from "../data912.ts";
import { hoyAca, mes } from "../formato.ts";
import { bajarLista, BONOS as VIVO, olvidarLista } from "../listas.ts";
import { bajarJson } from "../red.ts";
import { mediana, SALTO, type Serie } from "../splits.ts";
import { BONOS, corte, pagos, type Bono } from "./condiciones.ts";

export const VERSION = 1;
const CLAVE = "bonos:ultimos", UNA_HORA = 3_600_000;
/** El bono más negociado da el dólar: su precio en pesos sobre su precio en dólares. */
export const REFERENCIA = "AL30";
export interface Copia { bajada: number; hasta: string; /** Precio en dólares (el ticker con D). */ dolares: Record<string, Serie>; /** Precio en pesos del último día. */ pesos: Record<string, number>; oficial: { fecha: string; valor: number } }
/** Precios en pesos cada 100 de capital original. `hora` está solo si se consultaron recién; `dia` decide qué pagos quedan. */
export interface Precios { dia: string; pesos: Record<string, number>; dolar: number; hora?: number; afuera: string[] }

const positivo = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;
export function leerCopia(v: any): Copia {
  if (v?.version !== VERSION || !Array.isArray(v.dias) || Number.isNaN(Date.parse(v.bajada)) || !positivo(v.oficial?.valor)) throw new Error("copia desconocida");
  const fechas = fechasDe(v.inicio, v.dias), dolares: Record<string, Serie> = {};
  for (const [t, codigo] of Object.entries<Codigo>(v.dolares)) {
    if (codigo.length !== fechas.length || codigo.at(-1) === null || !positivo(v.pesos[t])) throw new Error("copia incompleta");
    const valores = decodificar(codigo), con = valores.flatMap((x, i) => (x === null ? [] : [i]));
    dolares[t] = { fechas: con.map((i) => fechas[i]!), cierres: con.map((i) => valores[i]!) };
  }
  if (!dolares[REFERENCIA]) throw new Error("copia incompleta");
  return { bajada: Date.parse(v.bajada), hasta: fechas.at(-1)!, dolares, pesos: v.pesos, oficial: v.oficial };
}
export const bajarCopia = async (url: string) => leerCopia(await bajarJson(url, 1_000_000));
export const deLaCopia = (c: Copia): Precios => ({ dia: c.hasta, pesos: c.pesos, dolar: c.pesos[REFERENCIA]! / c.dolares[REFERENCIA]!.cierres.at(-1)!, afuera: [] });
export const copiaVieja = (c: Copia) => Date.now() - c.bajada >= UN_DIA;

/**
 * Los días en que los bonos están pagando. La lista no trae fecha: no se sabe si el precio ya descontó el pago, y
 * contar mal eso cambia la cuenta. Si la copia es de después, no hay duda.
 */
export function pagando(hoy: string, hasta: string): boolean {
  const mes = hoy.slice(5, 7), dia = Number(hoy.slice(8));
  return (mes === "01" || mes === "07") && dia >= 5 && dia <= 13 && hasta < corte(`${hoy.slice(0, 8)}09`);
}

/** El precio en dólares más lo que el bono pagó desde la copia: lo comparable con el último precio de la copia. */
const conPagos = (b: Bono, dolares: number, desde: string, hoy: string) => dolares + pagos(b.vence).reduce((a, p) => (corte(p.fecha) > desde && corte(p.fecha) <= hoy ? a + p.interes + p.capital : a), 0);
/** El dólar que sale de la lista, si todos los bonos coinciden. Sirve también en los días de pago: el pago está en los dos precios. */
function dolarDe(v: unknown, c: Copia, hoy: string) {
  if (!Array.isArray(v)) throw new Error("mandó una respuesta desconocida");
  const uno = (t: string) => { const f = v.filter((x) => x?.symbol === t); return f.length === 1 && positivo(f[0].c) ? f[0].c as number : null; };
  const lista = BONOS.filter((b) => c.dolares[b.ticker]), enPesos = uno(REFERENCIA), enDolares = uno(`${REFERENCIA}D`), anterior = deLaCopia(c).dolar;
  if (!enPesos || !enDolares) throw new Error(`no mandó el precio del ${REFERENCIA}`);
  const dolar = enPesos / enDolares, otros = lista.flatMap((b) => { const p = uno(b.ticker), d = uno(`${b.ticker}D`); return p && d ? [p / d] : []; });
  // Los diez bonos tienen que dar casi el mismo dólar; si no, algún precio está en otra moneda o en otra unidad
  if (otros.length < lista.length / 2 || Math.abs(mediana(otros) / dolar - 1) > 0.1 || Math.abs(Math.log(dolar / anterior)) > Math.log(4) * aniosDesde(c.hasta, hoy)) throw new Error("mandó precios que no coinciden entre sí");
  return { dolar, uno, lista };
}
/** Los pagos que cayeron después de la copia. La página no puede saber si el Estado los hizo: hay que decirlo. */
export function sinComprobar(b: Bono, hasta: string, dia: string): string {
  const n = pagos(b.vence).filter((p) => corte(p.fecha) > hasta && corte(p.fecha) <= dia).length;
  return n ? `Damos por hecho que el Estado pagó en fecha desde ${mes(hasta)}: la página no puede comprobarlo. Si dejó de pagar, estas cuentas no sirven.` : "";
}
/** Revisa la lista de data912. Un precio que no se puede explicar no se usa: ese bono sigue con el de la copia. */
export function revisar(v: unknown, c: Copia, hoy: string): Pick<Precios, "pesos" | "dolar" | "afuera"> {
  const { dolar, uno, lista } = dolarDe(v, c, hoy);
  const cambios = new Map(lista.flatMap((b): [string, number][] => { const p = uno(b.ticker); return p ? [[b.ticker, Math.log(conPagos(b, p / dolar, c.hasta, hoy) / c.dolares[b.ticker]!.cierres.at(-1)!)]] : []; }));
  const pesos: Record<string, number> = {};
  for (const [t, x] of cambios) if (Math.abs(x - mediana([...cambios].flatMap(([o, y]) => (o === t ? [] : [y])))) < SALTO) pesos[t] = uno(t)!;
  if (!pesos[REFERENCIA] || Object.keys(pesos).length < lista.length / 2 || Math.abs(mediana([...cambios.values()])) > Math.log(3) * aniosDesde(c.hasta, hoy)) throw new Error("mandó precios que no se parecen a los de la copia");
  return { pesos, dolar, afuera: lista.map((b) => b.ticker).filter((t) => !pesos[t]) };
}

/**
 * El precio en dólares de un bono, día por día y hasta hoy. Un pedido. Cada día tiene su fecha, así que se sabe qué pagos descontó.
 * Un salto que los pagos no explican no se usa.
 */
export async function pedirHistoria(c: Copia, b: Bono): Promise<Serie> {
  const previa = c.dolares[b.ticker]!, nueva = aSerie(interpretar(await bajarJson(direccion(`${b.ticker}D`, "bonds"), MAXIMO), hoyAca()));
  coincide(b.ticker, nueva, { [b.ticker]: previa }, (s) => ({ series: s }));
  const i = nueva.fechas.findIndex((d) => d > c.hasta), cola = i < 0 ? { fechas: [], cierres: [] } : { fechas: nueva.fechas.slice(i), cierres: nueva.cierres.slice(i) };
  const r = { fechas: [...previa.fechas, ...cola.fechas], cierres: [...previa.cierres, ...cola.cierres] };
  // Contando el pago de ese día o sin contarlo: si la gente no creía que fuera a pagar, el precio no lo descuenta
  for (let k = previa.fechas.length; k < r.fechas.length; k++) if ([r.cierres[k]!, conPagos(b, r.cierres[k]!, r.fechas[k - 1]!, r.fechas[k]!)].every((x) => Math.abs(Math.log(x / r.cierres[k - 1]!)) >= SALTO)) throw new Error("mandó un salto de precio sin explicación");
  return r;
}
/** Un precio de hace más días que esto no es «el último». */
const PARADO = 15;
/** Los precios de un bono con el último de su historia, que tiene fecha. null si es viejo o si falta el dólar. */
export function deHistoria(b: Bono, s: Serie | null, dolar: number | undefined): Precios | null {
  const dia = s?.fechas.at(-1);
  return s && dia && dolar && dia >= sumarDias(hoyAca(), -PARADO) ? { dia, dolar, pesos: { [b.ticker]: s.cierres.at(-1)! * dolar }, afuera: [] } : null;
}

/** Lo consultado hace menos de una hora con esta misma copia. */
export function guardados(c: Copia): Precios | null {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null"), edad = Date.now() - g.hora;
    if (!(edad >= 0 && edad < UNA_HORA) || g.copia !== c.bajada || g.dia !== hoyAca() || !positivo(g.dolar) || !Array.isArray(g.afuera)) return null;
    if (!Object.entries(g.pesos).every(([t, p]) => c.dolares[t] && positivo(p)) || !Object.keys(c.dolares).every((t) => g.pesos[t] || g.afuera.includes(t))) return null;
    return { dia: g.dia, hora: g.hora, dolar: g.dolar, pesos: g.pesos, afuera: g.afuera };
  } catch {
    return null;
  }
}
/** Un solo pedido. Nunca falla: si algo no sirve, dice por qué. */
export async function pedir(c: Copia): Promise<Precios | { motivo: string; dolar?: number }> {
  if (pagando(hoyAca(), c.hasta)) {
    const motivo = "en estos días los bonos están pagando, y data912 no dice si sus precios ya descuentan ese pago";
    // El de la lista no se usa, pero con el dólar alcanza para el último precio con fecha del elegido
    return faltaHistoria(c.hasta) ? bajarLista(VIVO).then((l) => ({ motivo, dolar: dolarDe(l.datos, c, hoyAca()).dolar })).catch(() => { olvidarLista(VIVO); return { motivo }; }) : { motivo };
  }
  try {
    const { hora, datos } = await bajarLista(VIVO), dia = hoyAca(hora), p: Precios = { hora, dia, ...revisar(datos, c, dia) };
    try { localStorage.setItem(CLAVE, JSON.stringify({ ...p, copia: c.bajada })); } catch { /* sin almacenamiento se vuelve a pedir */ }
    return p;
  } catch (e) {
    olvidarLista(VIVO);
    return { motivo: `data912 ${motivoDe(e)}` };
  }
}
