/**
 * Arma la copia de precios que se sirve con la página, al compilar: src/copia/datos.json. Si la última
 * tiene menos de 12 horas no pide nada. Todas las empresas terminan en la misma rueda. Si algo falla, deja la que había y avisa.
 * Uso: node scripts/copia.ts [--forzar]
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { codificar, distancias, type Codigo } from "../src/codigo.ts";
import { lugar, sumarDias, TASA_VENCE, valorAl } from "../src/cuentas.ts";
import { aSerie, DESDE, direccion, interpretar } from "../src/data912.ts";
import { BCRA, CER, DOLAR, TASA } from "../src/bcra.ts";
import { VERSION } from "../src/copia.ts";
import { EMPRESAS } from "../src/empresas.ts";
import { corregirSplits, type Serie, type Series } from "../src/splits.ts";

const CARPETA = join(import.meta.dirname, "../src/copia"), DATOS = join(CARPETA, "datos.json");
const PAUSA_MS = 700, HORAS = 12, PARADA = 5, MAX_AFUERA = 4;

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function json(url: string): Promise<any> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "copia de precios para una pagina educativa" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}
async function serieBcra(id: number, hasta: string): Promise<Serie> {
  const filas: { fecha: string; valor: number }[] = [];
  for (;;) {
    const d = await json(`${BCRA}/${id}?desde=${DESDE}&hasta=${hasta}&limit=3000&offset=${filas.length}`);
    const pagina = d.results.filter((r: any) => r.idVariable === id).flatMap((r: any) => r.detalle);
    filas.push(...pagina);
    if (filas.length >= d.metadata.resultset.count) break;
    if (!pagina.length) throw new Error(`BCRA ${id}: serie incompleta`);
  }
  if (!filas.length || filas.some((x) => !Number.isFinite(x.valor))) throw new Error(`BCRA ${id}: serie vacía o rota`);
  filas.sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  return { fechas: filas.map((x) => x.fecha), cierres: filas.map((x) => x.valor) };
}
function escribir(ruta: string, v: unknown) {
  writeFileSync(`${ruta}.nuevo`, JSON.stringify(v));
  renameSync(`${ruta}.nuevo`, ruta);
}

/**
 * data912 carga cada rueda de a poco: por un rato, unas empresas la tienen y otras no. Corta todas en la última rueda
 * que tienen todas. La que lleva más de 5 ruedas sin precio está suspendida o dejó de cotizar: queda afuera y no atrasa al resto.
 */
export function emparejar(crudas: Series): { series: Series; hasta: string; ultima: string; atrasadas: string[]; paradas: { ticker: string; fecha: string }[] } {
  const ruedas = [...new Set(Object.values(crudas).flatMap((s) => s.fechas))].sort().slice(-PARADA - 1), ultima = ruedas.at(-1)!, todas = Object.entries(crudas);
  const paradas = todas.filter(([, s]) => s.fechas.at(-1)! < ruedas[0]!).map(([ticker, s]) => ({ ticker, fecha: s.fechas.at(-1)! })), siguen = todas.filter(([, s]) => s.fechas.at(-1)! >= ruedas[0]!);
  const hasta = ruedas.findLast((d) => siguen.every(([, s]) => s.fechas[lugar(s.fechas, d)] === d));
  if (!hasta) throw new Error("ninguna de las últimas ruedas está completa");
  const series = Object.fromEntries(siguen.map(([t, s]) => { const n = lugar(s.fechas, hasta) + 1; return [t, { fechas: s.fechas.slice(0, n), cierres: s.cierres.slice(0, n) }]; }));
  return { series, hasta, ultima, atrasadas: siguen.filter(([, s]) => s.fechas.at(-1)! < ultima).map(([t]) => t), paradas };
}

async function armar() {
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }), crudas: Series = {};
  const banco = Promise.all([serieBcra(CER, hoy), serieBcra(DOLAR, hoy), serieBcra(TASA, hoy)]);
  banco.catch(() => {}); // se espera más abajo
  for (const { ticker } of EMPRESAS) {
    crudas[ticker] = aSerie(interpretar(await json(direccion(ticker)), hoy));
    await pausa(PAUSA_MS);
  }
  const { series: parejas, hasta, ultima, atrasadas, paradas } = emparejar(crudas);
  for (const x of paradas) console.warn(`ATENCIÓN: ${x.ticker} no se va a mostrar. Su último precio es del ${x.fecha}, más de ${PARADA} ruedas atrás: puede estar suspendida o haber dejado de cotizar.`);
  if (hasta < ultima) console.warn(`ATENCIÓN: los precios terminan el ${hasta} y no el ${ultima}, porque a data912 todavía le falta alguna rueda de ${atrasadas.join(", ") || "alguna empresa"}.`);
  const { series, corregidos, excluidas } = corregirSplits(parejas);
  for (const x of corregidos) console.log(`copia: ${x.ticker}, división de acciones del ${x.fecha} corregida`);
  for (const x of excluidas) console.warn(`ATENCIÓN: ${x.ticker} no se va a mostrar. Su precio saltó ${(Math.expm1(x.cambio) * 100).toFixed(0)} % el ${x.fecha} y no hay una división confirmada que lo explique.`);
  if (excluidas.length + paradas.length > MAX_AFUERA) throw new Error("demasiadas empresas sin precios que sirvan");

  const [cer, dolar, tasa] = await banco;
  const fechas = [...new Set(Object.values(series).flatMap((s) => s.fechas))].sort();
  mkdirSync(CARPETA, { recursive: true });
  escribir(DATOS, {
    version: VERSION, bajada: new Date().toISOString(), inicio: fechas[0], dias: distancias(fechas), cer: codificar(fechas.map((f) => valorAl(cer, f))), dolar: codificar(fechas.map((f) => valorAl(dolar, f))),
    // Si la serie se corta, la copia no sigue repitiendo la última tasa
    tasa: codificar(fechas.map((f) => (tasa.fechas.some((d) => d <= f && d >= sumarDias(f, -TASA_VENCE)) ? valorAl(tasa, f) : null))),
    precios: Object.fromEntries(Object.entries(series).map(([t, s]) => { const mapa = new Map(s.fechas.map((f, i) => [f, s.cierres[i]!])); return [t, codificar(fechas.map((f) => mapa.get(f) ?? null))]; })),
  });
  console.log(`copia: ${Object.keys(series).length} empresas, precios al ${fechas.at(-1)}`);
}

if (import.meta.main) {
  // Una copia de otra versión no le sirve a esta página: es como no tener ninguna. Una despareja se renueva aunque sea reciente
  const guardada = existsSync(DATOS) ? JSON.parse(readFileSync(DATOS, "utf8")) : null, previa = guardada?.version === VERSION ? Date.parse(guardada.bajada) : null;
  const pareja = previa !== null && Object.values<Codigo>(guardada.precios).every((x) => x.at(-1) !== null);
  if (previa === null || !pareja || process.argv.includes("--forzar") || Date.now() - previa > HORAS * 3_600_000) {
    try { await armar(); } catch (e) {
      if (previa === null) throw e;
      console.warn(`ATENCIÓN: no se pudo renovar la copia de precios (${e instanceof Error ? e.message : e}). Queda la del ${new Date(previa).toISOString().slice(0, 10)}.`);
    }
  }
}
