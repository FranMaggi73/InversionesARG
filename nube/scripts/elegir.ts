/**
 * Qué acciones entran en la página: la misma regla para todas, escrita antes de mirar sus precios. Solo imprime.
 * Uso: CARPETA=ruta node scripts/elegir.ts   lee los TICKER.json de historia de data912 que haya ahí; no pide nada a nadie
 *
 * 1. Está en https://data912.com/live/arg_stocks, en pesos. Las variantes en dólares son la misma acción.
 * 2. Tiene 5 años de precios o más, y llega hasta la última semana.
 * 3. Se negoció (volumen mayor que cero) en 95 de cada 100 ruedas de los últimos 5 años, y también del último año.
 *    El cálculo del rango usa los tres años previos: con ruedas sin operaciones, el precio quieto parece poco riesgo.
 * 4. No le falta ni le sobra nada raro: menos de 2 % de filas sin precio (src/data912.ts) y ningún salto propio de 50 %
 *    para arriba o 33 % para abajo sin una división de acciones confirmada (src/splits.ts), desde 2006.
 *
 * 5. Agregado después de ver los datos: se miraron a mano las bajas propias de 18 a 33 % en un día de todas las que pasaban,
 *    por si una división más chica quedaba tapada. Una quedó afuera: APARTADAS.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lugar, sumarDias } from "../src/cuentas.ts";
import { aSerie, interpretar, type Fila } from "../src/data912.ts";
import { corregirSplits, type Series } from "../src/splits.ts";

export const ANIOS = 5, NEGOCIADA = 0.95;
/** Pasan la regla, pero su precio no se puede comparar con el de antes. */
export const APARTADAS: Record<string, string> = { MOLI: "bajó 25 % propio el 2017-06-19 y no volvió: coincide con un canje de 673 acciones por cada 837, que no pudimos confirmar en una fuente oficial" };
/** Por qué no entra, o null si entra. `ruedas` son los días en que hubo bolsa. */
export function motivo(filas: Fila[], ruedas: string[]): string | null {
  const ultima = ruedas.at(-1)!, fechas = filas.map((x) => x.date), operadas = new Set(filas.filter((x) => x.v > 0).map((x) => x.date));
  if (fechas.at(-1)! < sumarDias(ultima, -7)) return `su último precio es del ${fechas.at(-1)}`;
  if (fechas[0]! > sumarDias(ultima, -Math.round(ANIOS * 365.25))) return `tiene precios desde el ${fechas[0]}`;
  for (const anios of [ANIOS, 1]) {
    const tramo = ruedas.slice(lugar(ruedas, sumarDias(ultima, -Math.round(anios * 365.25)))), parte = tramo.filter((d) => operadas.has(d)).length / tramo.length;
    if (parte < NEGOCIADA) return `se negoció en ${(parte * 100).toFixed(1)} % de las ruedas de ${anios === 1 ? "el último año" : `${anios} años`}`;
  }
  return null;
}

if (import.meta.main) {
  const carpeta = process.env.CARPETA!, hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }), filas: Record<string, Fila[]> = {}, afuera: Record<string, string> = {};
  for (const a of readdirSync(carpeta).filter((x) => x.endsWith(".json"))) {
    const t = a.slice(0, -5);
    try { filas[t] = interpretar(JSON.parse(readFileSync(join(carpeta, a), "utf8")), hoy); } catch (e) { afuera[t] = (e as Error).message; }
  }
  // Hubo bolsa si operó al menos la mitad de las que ya cotizaban
  const cuantas = new Map<string, number>();
  for (const f of Object.values(filas)) for (const x of f) if (x.v > 0) cuantas.set(x.date, (cuantas.get(x.date) ?? 0) + 1);
  const ruedas = [...cuantas].filter(([, n]) => n >= 10).map(([d]) => d).sort(), sirven: Series = {};
  for (const [t, f] of Object.entries(filas)) { const m = motivo(f, ruedas) ?? APARTADAS[t]; if (m) afuera[t] = m; else sirven[t] = aSerie(f); }
  const { series, corregidos, excluidas } = corregirSplits(sirven);
  for (const x of excluidas) afuera[x.ticker] = `un salto sin explicar: ${(Math.expm1(x.cambio) * 100).toFixed(0)} % el ${x.fecha}`;
  console.log(`Entran ${Object.keys(series).length}: ${Object.keys(series).map((t) => `${t} (${series[t]!.fechas[0]!.slice(0, 4)})`).join(", ")}`);
  console.log(`Divisiones corregidas: ${corregidos.map((x) => `${x.ticker} ${x.fecha}`).join(", ")}`);
  console.log(`Afuera ${Object.keys(afuera).length}:\n${Object.entries(afuera).map(([t, m]) => `  ${t}: ${m}`).join("\n")}`);
}
