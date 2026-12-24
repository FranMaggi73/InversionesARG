/** Las cuentas de la página, sin nada de pantalla. Cada una se prueba contra valores hechos a mano. */
import type { Serie, Series } from "./splits.ts";

const DIA = 86_400_000;
export const sumarDias = (iso: string, n: number) => new Date(Date.parse(iso) + n * DIA).toISOString().slice(0, 10);
/** Primer lugar con fecha igual o posterior; si no hay, el largo de la lista. */
export function lugar(fechas: string[], iso: string): number {
  let a = 0, b = fechas.length;
  while (a < b) { const m = (a + b) >> 1; if (fechas[m]! < iso) a = m + 1; else b = m; }
  return a;
}

// ---------- Rango: modules/feature_engineering.py (volatilidad) y model_trainer.py (calibrar, rango) ----------
const VENTANA = 63, MINIMO = 40, HISTORIA_DIAS = 1095;
export type Cuantiles = [abajo: number, arriba: number];

/** Desvío de los cambios diarios de las últimas 63 ruedas, para cada rueda; null si hay menos de 40. */
export function volatilidades(cierres: number[]): (number | null)[] {
  const d = cierres.map((c, i) => (i ? Math.log(c / cierres[i - 1]!) : 0));
  return cierres.map((_, i) => {
    const desde = Math.max(1, i - VENTANA + 1), n = i - desde + 1;
    if (n < MINIMO) return null;
    let suma = 0, cuadrados = 0;
    for (let j = desde; j <= i; j++) suma += d[j]!;
    for (let j = desde; j <= i; j++) cuadrados += (d[j]! - suma / n) ** 2;
    return Math.sqrt(cuadrados / (n - 1));
  });
}
export function cuantil(valores: number[], q: number): number {
  const o = [...valores].sort((a, b) => a - b), p = (o.length - 1) * q, i = Math.floor(p);
  return o[i]! + ((o[i + 1] ?? o[i]!) - o[i]!) * (p - i);
}
/** Cuánto se alejó el precio, medido en volatilidades de cada empresa, en los tres años previos a `hasta`. */
export function calibrar(series: Series, ruedas: number, hasta: string): Cuantiles {
  const z: number[] = [], desde = sumarDias(hasta, -HISTORIA_DIAS);
  for (const s of Object.values(series)) {
    const c = s.cierres.slice(lugar(s.fechas, desde), lugar(s.fechas, hasta));
    volatilidades(c).forEach((v, i) => { if (v && i + ruedas < c.length) z.push(Math.log(c[i + ruedas]! / c[i]!) / (v * Math.sqrt(ruedas))); });
  }
  if (!z.length) throw new Error("no hay historia para calibrar el rango");
  return [cuantil(z, 0.1), cuantil(z, 0.9)];
}
/** Cambio del precio, como fracción, entre el que queda la mayoría de las veces. */
export const rango = (vol: number, ruedas: number, q: Cuantiles) => ({ abajo: Math.expm1(q[0] * vol * Math.sqrt(ruedas)), arriba: Math.expm1(q[1] * vol * Math.sqrt(ruedas)) });

// ---------- Peor caída ----------
export interface Caida { pico: number; fondo: number; vuelta: number | null; cambio: number }
/** La mayor baja desde un máximo, y la primera rueda en que volvió a ese precio. null si nunca bajó. */
export function peorCaida(valores: number[]): Caida | null {
  let pico = 0, r: Caida | null = null;
  valores.forEach((v, i) => {
    if (v >= valores[pico]!) pico = i;
    const cambio = v / valores[pico]! - 1;
    if (cambio < (r?.cambio ?? 0)) r = { pico, fondo: i, vuelta: null, cambio };
  });
  const x = r as Caida | null;
  if (!x) return null;
  const vuelta = valores.findIndex((v, i) => i > x.fondo && v >= valores[x.pico]!);
  return { ...x, vuelta: vuelta < 0 ? null : vuelta };
}

// ---------- Comprar y esperar ----------
/** Un valor por fecha; para un día sin dato vale el último conocido. */
export function valorAl(s: Serie, iso: string): number | null {
  const i = lugar(s.fechas, iso);
  return s.fechas[i] === iso ? s.cierres[i]! : i > 0 ? s.cierres[i - 1]! : null;
}
/** Días que puede faltar la tasa (los feriados largos llegan a 7). Con más, no se sabe a cuánto se renovó. */
export const TASA_VENCE = 10;
const PLAZO = 30;
/**
 * Cuántas veces se multiplicó un plazo fijo renovado cada 30 días con sus intereses. `tasa` es nominal anual, en %:
 * cada renovación paga tasa × 30 / 365. El último, sin terminar, suma los días que pasaron.
 */
export function plazoFijo(tasa: Serie, desde: string, hasta: string): number | null {
  let capital = 1;
  for (let dia = desde; dia < hasta; dia = sumarDias(dia, PLAZO)) {
    const i = lugar(tasa.fechas, sumarDias(dia, 1)) - 1;
    if (i < 0 || tasa.fechas[i]! < sumarDias(dia, -TASA_VENCE)) return null;
    capital *= 1 + tasa.cierres[i]! / 100 * Math.min(PLAZO, (Date.parse(hasta) - Date.parse(dia)) / DIA) / 365;
  }
  return capital;
}

export interface Juntas { fechas: string[]; /** Cuántas veces se multiplicó cada empresa, por fecha. */ solas: number[][]; repartido: number[] }
/**
 * Partes iguales el primer día con precio de todas, y nada más: no se vuelve a repartir. Por eso el conjunto
 * es el promedio de lo que se multiplicó cada una. Todas usan las mismas fechas.
 */
export function juntar(series: Serie[], desde: string): Juntas | null {
  const dias = [...new Set(series.flatMap((s) => s.fechas.slice(lugar(s.fechas, desde))))].sort();
  const inicio = dias.findIndex((d) => series.every((s) => s.fechas[lugar(s.fechas, d)] === d)), fechas = dias.slice(inicio);
  if (inicio < 0 || fechas.length < 2) return null;
  const solas = series.map((s) => { const compra = valorAl(s, fechas[0]!)!; return fechas.map((d) => valorAl(s, d)! / compra); });
  return { fechas, solas, repartido: fechas.map((_, i) => solas.reduce((a, s) => a + s[i]!, 0) / solas.length) };
}
export interface Espera { desde: string; hasta: string; accion: number; inflacion: number; dolar: number | null }
/** Cuántas veces se multiplicó cada cosa entre la primera rueda desde `desde` y `hasta`. */
export function esperar(precio: Serie, cer: Serie, dolar: Serie, desde: string, hasta: string): Espera | null {
  const a = lugar(precio.fechas, desde), b = lugar(precio.fechas, sumarDias(hasta, 1)) - 1;
  if (a >= b) return null;
  const compra = precio.fechas[a]!, venta = precio.fechas[b]!, veces = (s: Serie) => {
    const x = valorAl(s, compra), y = valorAl(s, venta);
    return x && y ? y / x : null;
  };
  const inflacion = veces(cer);
  return inflacion === null ? null : { desde: compra, hasta: venta, accion: precio.cierres[b]! / precio.cierres[a]!, inflacion, dolar: veces(dolar) };
}
/** Primera rueda de cada mes de la historia, sin el último año: comprar hace dos meses no es esperar. */
export function comienzos(fechas: string[], hasta: string): string[] {
  const tope = sumarDias(hasta, -365);
  return fechas.filter((f, i) => f <= tope && f.slice(0, 7) !== fechas[i - 1]?.slice(0, 7));
}
/** En cuántos de esos comienzos hoy se estaría por debajo de la inflación. */
export function perdidas(precio: Serie, cer: Serie, hasta: string): { perdio: number; total: number } {
  const v = comienzos(precio.fechas, hasta).flatMap((f) => esperar(precio, cer, cer, f, hasta) ?? []);
  return { perdio: v.filter((x) => x.accion < x.inflacion).length, total: v.length };
}

/** Reparte `total` según las partes, sin que la suma deje de dar `total`. */
export function repartir(partes: number[], total: number): number[] {
  const suma = partes.reduce((a, b) => a + b, 0), x = partes.map((p) => p / suma * total), r = x.map(Math.floor);
  const orden = x.map((v, i) => [v - r[i]!, i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0, falta = total - r.reduce((a, b) => a + b, 0); k < falta; k++) r[orden[k]![1]]!++;
  return r;
}
