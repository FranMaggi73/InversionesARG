/**
 * Arma la copia de precios de los bonos: src/bonos/precios-bonos.json. Son 21 pedidos, uno por segundo; si la última
 * tiene menos de 12 horas no pide nada. Si algo falla, deja la que había y avisa.
 * Uso: node scripts/bonos.ts [--forzar]
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BCRA, DOLAR } from "../src/bcra.ts";
import { BONOS, peorMomento } from "../src/bonos/condiciones.ts";
import { REFERENCIA, VERSION } from "../src/bonos/datos.ts";
import { codificar, distancias } from "../src/codigo.ts";
import { sumarDias, valorAl } from "../src/cuentas.ts";
import { aSerie, interpretar } from "../src/data912.ts";
import type { Serie } from "../src/splits.ts";

const DATOS = join(import.meta.dirname, "../src/bonos/precios-bonos.json"), PAUSA_MS = 1100, HORAS = 12;
async function json(url: string): Promise<any> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "copia de precios para una pagina educativa" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}
/** `interpretar` saca los días sueltos en otra unidad, como el 04/11/2021 (mil veces menos), y los corruptos, como el 03/08/2023. */
async function historia(ticker: string, hoy: string): Promise<Serie> {
  const s = aSerie(interpretar(await json(`https://data912.com/historical/bonds/${ticker}`), hoy));
  await new Promise((r) => setTimeout(r, PAUSA_MS));
  return s;
}

async function armar() {
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }), pesos: Record<string, Serie> = {}, dolares: Record<string, Serie> = {};
  for (const { ticker } of BONOS) {
    pesos[ticker] = await historia(ticker, hoy);
    dolares[ticker] = await historia(`${ticker}D`, hoy);
  }
  const series = [...Object.values(pesos), ...Object.values(dolares)], tiene = series.map((s) => new Set(s.fechas));
  const hasta = pesos[REFERENCIA]!.fechas.findLast((d) => tiene.every((t) => t.has(d)));
  if (!hasta || hasta < sumarDias(hoy, -15)) throw new Error("no hay un día reciente con precio de todos los bonos");
  const dolar = (d: string) => valorAl(pesos[REFERENCIA]!, d)! / valorAl(dolares[REFERENCIA]!, d)!;
  for (const { ticker, vence } of BONOS) {
    // El último día, el mismo dólar en todos; y la peor caída, parecida por los dos caminos
    const implicito = valorAl(pesos[ticker]!, hasta)! / valorAl(dolares[ticker]!, hasta)! / dolar(hasta);
    if (Math.abs(implicito - 1) > 0.1) throw new Error(`${ticker}: su precio en pesos y en dólares no coinciden`);
    const dias = pesos[ticker]!.fechas.filter((d) => d >= dolares[REFERENCIA]!.fechas[0]!), otra = { fechas: dias, cierres: dias.map((d) => valorAl(pesos[ticker]!, d)! / dolar(d)) };
    const a = peorMomento(dolares[ticker]!, vence)?.queda ?? 1, b = peorMomento(otra, vence)?.queda ?? 1;
    if (Math.abs(a - b) > 0.05) console.warn(`ATENCIÓN: ${ticker}, la peor caída da ${(a * 100).toFixed(1)} con su precio en dólares y ${(b * 100).toFixed(1)} con el de pesos.`);
  }
  const oficiales = (await json(`${BCRA}/${DOLAR}?desde=${sumarDias(hasta, -10)}&hasta=${hasta}&limit=20`)).results.find((r: any) => r.idVariable === DOLAR).detalle.sort((a: any, b: any) => (a.fecha < b.fecha ? 1 : -1));
  const fechas = [...new Set(Object.values(dolares).flatMap((s) => s.fechas))].filter((d) => d <= hasta).sort();
  const v = {
    version: VERSION, bajada: new Date().toISOString(), inicio: fechas[0], dias: distancias(fechas), oficial: { fecha: oficiales[0].fecha, valor: oficiales[0].valor }, pesos: Object.fromEntries(BONOS.map(({ ticker }) => [ticker, valorAl(pesos[ticker]!, hasta)])),
    dolares: Object.fromEntries(BONOS.map(({ ticker }) => { const s = dolares[ticker]!, mapa = new Map(s.fechas.map((f, i) => [f, s.cierres[i]!])); return [ticker, codificar(fechas.map((f) => mapa.get(f) ?? null))]; })),
  };
  writeFileSync(`${DATOS}.nuevo`, JSON.stringify(v));
  renameSync(`${DATOS}.nuevo`, DATOS);
  console.log(`bonos: ${BONOS.length} bonos, precios al ${hasta}`);
}

if (import.meta.main) {
  const guardada = existsSync(DATOS) ? JSON.parse(readFileSync(DATOS, "utf8")) : null, previa = guardada?.version === VERSION ? Date.parse(guardada.bajada) : null;
  if (previa === null || process.argv.includes("--forzar") || Date.now() - previa > HORAS * 3_600_000) {
    try { await armar(); } catch (e) {
      if (previa === null) throw e;
      console.warn(`ATENCIÓN: no se pudo renovar la copia de los bonos (${e instanceof Error ? e.message : e}). Queda la del ${new Date(previa).toISOString().slice(0, 10)}.`);
    }
  }
}
