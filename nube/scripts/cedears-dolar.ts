/**
 * Arma src/cedears/dolar.json: el dólar de la bolsa de cada día desde 2015. Se corre a mano, no al compilar: lo pasado no cambia.
 * Cada CEDEAR vale una parte fija de su acción, así que precio en pesos × proporción ÷ precio en Estados Unidos es un dólar.
 * Se calcula con 12 y queda el del medio. Un día en que no se ponen de acuerdo no se usa.
 * Después compara, CEDEAR por CEDEAR, lo que la página le atribuye a la empresa con lo que hizo la acción allá.
 * Los precios de Estados Unidos son de Yahoo Finance (corregidos por divisiones, sin dividendos) y no se guardan.
 * Uso: node scripts/cedears-dolar.ts [carpeta para no volver a bajar lo mismo]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decodificar, distancias, codificar } from "../src/codigo.ts";
import { cuantil, valorAl } from "../src/cuentas.ts";
import { hoyAca } from "../src/formato.ts";
import { CEDEARS } from "../src/cedears/lista.ts";
import { corregir } from "../src/cedears/proporciones.ts";
import { mediana, type Serie, type Series } from "../src/splits.ts";
import { AGENTE, DESDE_CEDEARS, historia, pausa, PAUSA_MS } from "./cedears.ts";

/** Con la proporción de hoy: data912 ya trae corregidos los cambios anteriores de estos doce. */
const CON = ["AAPL", "KO", "VALE", "GOOGL", "MELI", "INTC", "TSLA", "AMZN", "BABA", "PBR", "EWZ", "QQQ"], MINIMO = 3, ACUERDO = 0.05;
const carpeta = process.argv[2], hoy = hoyAca();
if (carpeta) mkdirSync(carpeta, { recursive: true });
async function guardar(nombre: string, bajar: () => Promise<Serie>): Promise<Serie> {
  const ruta = carpeta && join(carpeta, `${nombre}.json`);
  if (ruta && existsSync(ruta)) return JSON.parse(readFileSync(ruta, "utf8"));
  const s = await bajar();
  if (ruta) writeFileSync(ruta, JSON.stringify(s));
  await pausa(PAUSA_MS);
  return s;
}
async function afuera(ticker: string): Promise<Serie> {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?period1=${Date.parse(DESDE_CEDEARS) / 1000}&period2=${Math.floor(Date.now() / 1000)}&interval=1d`, { headers: { "user-agent": AGENTE }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`Yahoo contestó ${r.status} para ${ticker}`);
  const x = (await r.json() as any).chart.result[0], filas = (x.timestamp as number[]).flatMap((s, i) => { const c = x.indicators.quote[0].close[i]; return c > 0 ? [[new Date(s * 1000).toISOString().slice(0, 10), c] as [string, number]] : []; });
  return { fechas: filas.map((f) => f[0]), cierres: filas.map((f) => f[1]) };
}
const crudas: Series = {}, usa: Series = {};
for (const { ticker } of CEDEARS) [crudas[ticker], usa[ticker]] = await Promise.all([guardar(`${ticker}-pesos`, () => historia("cedears", ticker, hoy)), guardar(`${ticker}-usa`, () => afuera(ticker))]);
const { series, excluidos } = corregir(crudas);
if (excluidos.length) console.warn("quedan afuera:", excluidos);

const porDia = new Map<string, number[]>(), mapas = Object.fromEntries(Object.entries(usa).map(([t, s]) => [t, new Map(s.fechas.map((d, i) => [d, s.cierres[i]!]))]));
for (const t of CON) series[t]!.fechas.forEach((d, i) => {
  const u = mapas[t]!.get(d), k = CEDEARS.find((x) => x.ticker === t)!.proporcion;
  if (u && d < hoy) porDia.set(d, [...(porDia.get(d) ?? []), series[t]!.cierres[i]! * k / u]);
});
const sirve = ([, v]: [string, number[]]) => v.length >= MINIMO && Math.log(cuantil(v, 0.75) / cuantil(v, 0.25)) <= ACUERDO, dias = [...porDia].filter(sirve).sort(([a], [b]) => (a < b ? -1 : 1));
const dolar: Serie = { fechas: dias.map(([d]) => d), cierres: dias.map(([, v]) => mediana(v)) };
console.log(`${dias.length} días, del ${dolar.fechas[0]} al ${dolar.fechas.at(-1)}. Sin acuerdo: ${[...porDia].filter((x) => !sirve(x)).map(([d]) => d).join(", ") || "ninguno"}`);
const valores = codificar(dolar.cierres);
writeFileSync(join(import.meta.dirname, "../src/cedears/dolar.json"), `${JSON.stringify({ inicio: dolar.fechas[0], dias: distancias(dolar.fechas), valores })}\n`);
dolar.cierres = decodificar(valores) as number[];

console.log("\nLo que se le atribuye a la empresa ÷ lo que hizo la acción en EE. UU., de cada día al último. Error en %:\nticker  medio  9 de 10  máximo (día)");
for (const [t, s] of Object.entries(series)) {
  const juntos = s.fechas.flatMap((d, i) => { const u = mapas[t]!.get(d), v = valorAl(dolar, d); return u && v && d <= dolar.fechas.at(-1)! ? [{ d, k: s.cierres[i]! / v / u }] : []; }), fin = juntos.at(-1)!.k;
  const e = juntos.map((x) => ({ d: x.d, e: Math.abs(fin / x.k - 1) * 100 })), peor = e.reduce((a, b) => (b.e > a.e ? b : a));
  console.log(t.padEnd(7), ...[cuantil(e.map((x) => x.e), 0.5), cuantil(e.map((x) => x.e), 0.9), peor.e].map((x) => x.toFixed(1).padStart(6)), peor.d);
}
