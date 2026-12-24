/**
 * De dónde sale el precio de cada letra: la copia que viene con la página y, si ya pasó un día, un pedido a data912
 * por cada lista. Las respuestas no traen fecha: solo se afirma cuándo se consultaron.
 */
import { BCRA, TASA } from "../bcra.ts";
import { interpretarTasa, motivoDe, UN_DIA } from "../copia.ts";
import { sumarDias, TASA_VENCE } from "../cuentas.ts";
import { hoyAca } from "../formato.ts";
import { bajarLista, BONOS, olvidarLista } from "../listas.ts";
import { bajarJson } from "../red.ts";
import { mediana } from "../splits.ts";
import { CONDICIONES, ES_FIJA } from "./condiciones.ts";
import { interesMensual, pagoFinal, precioCon, seCompra } from "./cuentas.ts";

export const NOTAS = "https://data912.com/live/arg_notes";
export { BONOS };
export const INFLACION = 27, VERSION = 1;
const CLAVE = "letras", UNA_HORA = 3_600_000;
/** Un precio a más de 10 % del que darían las otras letras no se usa. */
const LEJOS = 0.1;
/** El interés mensual de todas juntas tiene que estar entre estos dos, como fracción. */
const PISO = -0.02, TECHO = 0.2;

export interface Dato { fecha: string; valor: number }
/** Lo mínimo de cada fila de data912: el último precio y si hubo operaciones. */
export interface Fila { symbol: string; c: number; v: number }
/** Cómo viaja y se guarda. */
export interface Crudo { version: number; bajada: string; filas: Fila[]; tasa: Dato | null; inflacion: Dato | null }
export interface Precio { precio: number; /** Falso si la fuente no informa operaciones: el precio puede ser de antes. */ negociada: boolean }
export interface Lista { precios: Record<string, Precio>; /** Conocidas, pero con un precio que no sirve. */ sinPrecio: string[]; /** De tasa fija, sin condiciones cargadas. */ nuevas: string[]; inflacion: string[]; dolar: string[]; variable: string[]; otras: string[] }
export interface Datos extends Lista { hora: number; dia: string; tasa: Dato | null; ultimaInflacion: Dato | null }

/** De las dos listas, solo lo que esta página mira. */
export function elegir(notas: unknown, bonos: unknown): Fila[] {
  if (!Array.isArray(notas) || !Array.isArray(bonos) || !notas.length || !bonos.length) throw new Error("mandó una respuesta desconocida");
  const sirve = (x: any) => typeof x?.symbol === "string" && /^[A-Z0-9]{3,8}$/.test(x.symbol);
  return [...notas.filter(sirve), ...bonos.filter((x) => sirve(x) && ES_FIJA.test(x.symbol))].map((x) => ({ symbol: x.symbol, c: x.c, v: x.v }));
}

/** Se queda con los precios que tienen sentido. Un cero, un texto, un repetido o uno muy lejos del resto no se usan. */
export function revisar(filas: Fila[], dia: string): Lista {
  const vigentes = CONDICIONES.filter((c) => seCompra(dia, c.vence)), codigos = new Set(CONDICIONES.map((c) => c.codigo)), simbolos = [...new Set(filas.map((x) => x.symbol))].sort();
  const leidas = vigentes.flatMap((c) => {
    const f = filas.filter((x) => x.symbol === c.codigo), p = f[0]?.c, pago = pagoFinal(c);
    return f.length === 1 && typeof p === "number" && Number.isFinite(p) && p > 0 ? [{ c, p, pago, negociada: Number(f[0]!.v) > 0, interes: interesMensual(p, pago, dia, c.vence) }] : [];
  });
  if (!leidas.length || leidas.length < vigentes.length / 2) throw new Error("mandó muy pocos precios");
  const comun = mediana(leidas.map((x) => x.interes));
  if (!(comun > PISO && comun < TECHO)) throw new Error("mandó precios que no se parecen a lo que pagan las letras");
  const buenas = leidas.filter((x) => Math.abs(Math.log(x.p / precioCon(comun, x.pago, dia, x.c.vence))) < LEJOS);
  if (buenas.length < vigentes.length / 2) throw new Error("mandó demasiados precios que no se pueden explicar");
  const precios = Object.fromEntries(buenas.map((x) => [x.c.codigo, { precio: x.p, negociada: x.negociada }]));
  const tipo = (re: RegExp) => simbolos.filter((s) => re.test(s)), clasificadas = /^[XDMST]\d{1,2}[EFMAYJLGSOND]\d$/;
  return {
    precios, sinPrecio: vigentes.map((c) => c.codigo).filter((t) => !precios[t]), nuevas: simbolos.filter((s) => ES_FIJA.test(s) && !codigos.has(s)),
    inflacion: tipo(/^X\d{1,2}[A-Z]\d$/), dolar: tipo(/^D\d{1,2}[A-Z]\d$/), variable: tipo(/^M\d{1,2}[A-Z]\d$/), otras: simbolos.filter((s) => !clasificadas.test(s)),
  };
}

const datoSano = (x: any, minimo: number, maximo: number): Dato | null => (/^\d{4}-\d{2}-\d{2}$/.test(x?.fecha) && Number.isFinite(x.valor) && x.valor > minimo && x.valor < maximo ? { fecha: x.fecha, valor: x.valor } : null);
const filasBcra = (v: any, id: number): any[] => { const d = v?.results?.find?.((x: any) => x?.idVariable === id)?.detalle; if (!Array.isArray(d)) throw new Error("respuesta desconocida"); return d; };
/** La última tasa, si no cambió de golpe respecto de la anterior. */
export function leerTasa(v: unknown): Dato | null {
  const f = filasBcra(v, TASA).flatMap((x) => datoSano(x, 0, 1000) ?? []).sort((a, b) => (a.fecha < b.fecha ? -1 : 1)), primera = f[0];
  if (!primera) return null;
  const s = interpretarTasa(v, { fechas: [primera.fecha], cierres: [primera.valor] });
  return { fecha: s.fechas.at(-1)!, valor: s.cierres.at(-1)! };
}
export const leerInflacion = (v: unknown): Dato | null => filasBcra(v, INFLACION).flatMap((x) => datoSano(x, -10, 100) ?? []).sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0] ?? null;
export const direccionBcra = (id: number, hoy: string, dias: number) => `${BCRA}/${id}?desde=${sumarDias(hoy, -dias)}&hasta=${hoy}&limit=100`;

export function interpretar(x: any): Datos {
  const hora = Date.parse(x?.bajada);
  if (x?.version !== VERSION || !Array.isArray(x.filas) || Number.isNaN(hora)) throw new Error("copia desconocida");
  const dia = hoyAca(hora), tasa = datoSano(x.tasa, 0, 1000);
  return { ...revisar(x.filas, dia), hora, dia, tasa: tasa && tasa.fecha >= sumarDias(dia, -TASA_VENCE) ? tasa : null, ultimaInflacion: datoSano(x.inflacion, -10, 100) };
}
export const bajarCopia = async (url: string) => interpretar(await bajarJson(url, 100_000));
export const vieja = (d: Datos) => Date.now() - d.hora >= UN_DIA;

/** Lo pedido hace menos de una hora. */
export function guardados(): Datos | null {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null"), edad = Date.now() - Date.parse(g.bajada);
    return edad >= 0 && edad < UNA_HORA ? interpretar(g) : null;
  } catch {
    return null;
  }
}

/** Nunca falla: si algo no sirve, devuelve el motivo y queda la copia. La tasa y la inflación de la copia valen si no llegan otras. */
export async function pedir(copia: Datos): Promise<Datos | { motivo: string }> {
  const hoy = hoyAca();
  const oficial = (id: number, dias: number, leer: (v: unknown) => Dato | null, previo: Dato | null) => bajarJson(direccionBcra(id, hoy, dias), 200_000).then(leer).then((d) => d ?? previo, () => previo);
  let llegaron = false;
  try {
    const [notas, bonos, tasa, inflacion] = await Promise.all([bajarLista(NOTAS), bajarLista(BONOS), oficial(TASA, 20, leerTasa, copia.tasa), oficial(INFLACION, 100, leerInflacion, copia.ultimaInflacion)]);
    llegaron = true;
    const crudo: Crudo = { version: VERSION, bajada: new Date(Math.min(notas.hora, bonos.hora)).toISOString(), filas: elegir(notas.datos, bonos.datos), tasa, inflacion }, datos = interpretar(crudo);
    try { localStorage.setItem(CLAVE, JSON.stringify(crudo)); } catch { /* sin almacenamiento se vuelve a pedir */ }
    return datos;
  } catch (e) {
    // La que no llegó ya se olvidó sola; si llegaron y no sirven, la próxima vez se piden de nuevo
    if (llegaron) for (const x of [NOTAS, BONOS]) olvidarLista(x);
    return { motivo: motivoDe(e) };
  }
}
