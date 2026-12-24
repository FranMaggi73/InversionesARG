/**
 * Arma la copia de precios de los CEDEARs, al compilar: src/cedears/copia/cedears.json, con la misma forma que la de las acciones.
 * Si la última tiene menos de 12 horas no pide nada, y si algo falla deja la que había y avisa.
 * Uso: node scripts/cedears.ts [--forzar]
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BCRA, CER, TASA } from "../src/bcra.ts";
import { codificar, decodificar, distancias, fechasDe } from "../src/codigo.ts";
import { leerCopia, VERSION } from "../src/cedears/copia.ts";
import { sumarDias, TASA_VENCE, valorAl } from "../src/cuentas.ts";
import { aSerie, interpretar } from "../src/data912.ts";
import { hoyAca } from "../src/formato.ts";
import { dolarDeBonos } from "../src/cedears/dolar.ts";
import { CEDEARS } from "../src/cedears/lista.ts";
import { corregir, DIAS_MALOS } from "../src/cedears/proporciones.ts";
import type { Serie, Series } from "../src/splits.ts";
import { emparejar } from "./copia.ts";

/** Antes de 2015 a varios CEDEARs les faltan semanas enteras de precios. */
export const DESDE_CEDEARS = "2015-01-01", PAUSA_MS = 1100, AGENTE = "copia de precios para una pagina educativa";
const CEDEAR = join(import.meta.dirname, "../src/cedears"), CARPETA = join(CEDEAR, "copia"), DATOS = join(CARPETA, "cedears.json"), HORAS = 12, MAX_AFUERA = 5;

export const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function json(url: string): Promise<any> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": AGENTE } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}
export async function historia(panel: "cedears" | "bonds", ticker: string, hoy: string): Promise<Serie> {
  return aSerie(interpretar(await json(`https://data912.com/historical/${panel}/${ticker}`), hoy).filter((x) => x.date >= DESDE_CEDEARS && !DIAS_MALOS.includes(x.date)));
}
async function serieBcra(id: number, hasta: string): Promise<Serie> {
  const filas: { fecha: string; valor: number }[] = [];
  for (;;) {
    const d = await json(`${BCRA}/${id}?desde=${sumarDias(DESDE_CEDEARS, -TASA_VENCE)}&hasta=${hasta}&limit=3000&offset=${filas.length}`), pagina = d.results.filter((r: any) => r.idVariable === id).flatMap((r: any) => r.detalle);
    filas.push(...pagina);
    if (filas.length >= d.metadata.resultset.count) break;
    if (!pagina.length) throw new Error(`BCRA ${id}: serie incompleta`);
  }
  if (!filas.length || filas.some((x) => !(x.valor > 0))) throw new Error(`BCRA ${id}: serie vacía o rota`);
  filas.sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  return { fechas: filas.map((x) => x.fecha), cierres: filas.map((x) => x.valor) };
}
export function dolarGuardado(): Serie {
  const d = JSON.parse(readFileSync(join(CEDEAR, "dolar.json"), "utf8"));
  return { fechas: fechasDe(d.inicio, d.dias), cierres: decodificar(d.valores) as number[] };
}

async function armar() {
  const hoy = hoyAca(), crudas: Series = {}, bonos: Series = {};
  const banco = Promise.all([serieBcra(CER, hoy), serieBcra(TASA, hoy)]);
  banco.catch(() => {}); // se espera más abajo
  for (const { ticker } of CEDEARS) { crudas[ticker] = await historia("cedears", ticker, hoy); await pausa(PAUSA_MS); }
  for (const t of ["AL30", "AL30C", "GD30", "GD30C"]) { bonos[t] = await historia("bonds", t, hoy); await pausa(PAUSA_MS); }
  const { series: parejas, hasta, ultima, atrasadas, paradas } = emparejar(crudas), { series, corregidos, excluidos } = corregir(parejas);
  for (const x of paradas) console.warn(`ATENCIÓN: el CEDEAR ${x.ticker} no se va a mostrar. Su último precio es del ${x.fecha}.`);
  if (hasta < ultima) console.warn(`ATENCIÓN: los precios de CEDEARs terminan el ${hasta} y no el ${ultima}: falta alguna rueda de ${atrasadas.join(", ")}.`);
  for (const x of corregidos) console.log(`cedears: ${x.ticker}, cambio de proporción del ${x.fecha} corregido`);
  for (const x of excluidos) console.warn(`ATENCIÓN: el CEDEAR ${x.ticker} no se va a mostrar. Su precio saltó ${(Math.expm1(x.cambio) * 100).toFixed(0)} % el ${x.fecha} y no hay un cambio de proporción confirmado que lo explique.`);
  if (CEDEARS.length - Object.keys(series).length > MAX_AFUERA) throw new Error("demasiados CEDEARs sin precios que sirvan");

  const viejo = dolarGuardado(), nuevo = dolarDeBonos([{ pesos: bonos.AL30!, dolares: bonos.AL30C! }, { pesos: bonos.GD30!, dolares: bonos.GD30C! }], viejo.fechas.at(-1)!);
  const dolar: Serie = { fechas: [...viejo.fechas, ...nuevo.fechas], cierres: [...viejo.cierres, ...nuevo.cierres] }, ultimo = dolar.fechas.findLast((d) => d <= hasta)!;
  if (ultimo < sumarDias(hasta, -7)) throw new Error("no hay un dólar de la bolsa de estos días");
  const [cer, tasa] = await banco, fechas = [...new Set(Object.values(series).flatMap((s) => s.fechas))].filter((d) => d >= dolar.fechas[0]!).sort();
  const fila = (s: Serie) => { const mapa = new Map(s.fechas.map((d, i) => [d, s.cierres[i]!])); return codificar(fechas.map((d) => mapa.get(d) ?? null)); };
  const datos = {
    version: VERSION, bajada: new Date().toISOString(), inicio: fechas[0], dias: distancias(fechas), cer: codificar(fechas.map((d) => valorAl(cer, d))), dolar: fila(dolar),
    // Si la serie se corta, la copia no sigue repitiendo la última tasa
    tasa: codificar(fechas.map((d) => (tasa.fechas.some((x) => x <= d && x >= sumarDias(d, -TASA_VENCE)) ? valorAl(tasa, d) : null))),
    precios: Object.fromEntries(Object.entries(series).map(([t, s]) => [t, fila(s)])),
  };
  leerCopia(datos);
  mkdirSync(CARPETA, { recursive: true });
  writeFileSync(`${DATOS}.nuevo`, JSON.stringify(datos));
  renameSync(`${DATOS}.nuevo`, DATOS);
  console.log(`cedears: ${Object.keys(series).length}, precios al ${hasta}, dólar de la bolsa al ${ultimo}`);
}

if (import.meta.main) {
  const guardada = existsSync(DATOS) ? JSON.parse(readFileSync(DATOS, "utf8")) : null, previa = guardada?.version === VERSION ? Date.parse(guardada.bajada) : null;
  if (previa === null || process.argv.includes("--forzar") || Date.now() - previa > HORAS * 3_600_000) {
    try { await armar(); } catch (e) {
      if (previa === null) throw e;
      console.warn(`ATENCIÓN: no se pudo renovar la copia de CEDEARs (${e instanceof Error ? e.message : e}). Queda la del ${new Date(previa).toISOString().slice(0, 10)}.`);
    }
  }
}
