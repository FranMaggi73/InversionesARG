/**
 * Trae de la SEC las cuentas del último informe anual de cada empresa y arma src/copia/valor.json. Corre solo con `npm run copia`:
 * no hay ningún número cargado a mano. De cada empresa pide la lista de informes y baja el último nada más que si es nuevo.
 * Lo que no pasa los controles queda vacío. Uso: node scripts/valor.ts [--forzar]   CARPETA=ruta lee TICKER.xml de ahí
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { leerCopia } from "../src/copia.ts";
import { valorAl } from "../src/cuentas.ts";
import type { Serie } from "../src/splits.ts";
import { CIK } from "../src/balances.ts";
import { empresa } from "../src/empresas.ts";
import { AFUERA, VERSION, type Cuentas, type Ejercicio } from "../src/informes.ts";

const ARCHIVO = join(import.meta.dirname, "../src/copia/valor.json"), PAUSA_MS = 400, DIAS = 7;
/** Un dato del informe, de toda la empresa. `hasta`: el día, o el último del año. */
export interface Hecho { campo: string; unidad: string; hasta: string; valor: number; precision: number; clase: boolean }

/** Los datos de un informe en XBRL: los de un año entero o los de un día, sin los que hablan de una parte de la empresa. */
export function leerInforme(xml: string): Hecho[] {
  const cuando = new Map<string, { hasta: string; clase: boolean }>(), unidades = new Map<string, string>(), hechos: Hecho[] = [];
  for (const [, id, dentro] of xml.matchAll(/<(?:\w+:)?context\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?context>/g)) {
    const cual = (k: string) => new RegExp(`<(?:\\w+:)?${k}>\\s*([\\d-]{10})`).exec(dentro!)?.[1], desde = cual("startDate"), hasta = cual("endDate") ?? cual("instant"), partes = [...dentro!.matchAll(/<(?:\w+:)?(?:explicit|typed)Member[^>]*>([^<]*)/g)].map((m) => m[1]!);
    if (!hasta) continue;
    const dias = desde ? (Date.parse(hasta) - Date.parse(desde)) / 86_400_000 : 365, clase = partes.length === 1 && partes[0]!.trim() === "us-gaap:CommonClassAMember";
    if (dias >= 349 && dias <= 380 && (!partes.length || clase)) cuando.set(id!, { hasta, clase });
  }
  for (const [, id, dentro] of xml.matchAll(/<(?:\w+:)?unit\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/(?:\w+:)?unit>/g)) unidades.set(id!, [...dentro!.matchAll(/measure>\s*(?:[\w-]+:)?([^<\s]+)/g)].map((m) => m[1]!).join("/"));
  for (const [, campo, atributos, v] of xml.matchAll(/<(?:us-gaap|ifrs-full|dei):(\w+)\s([^>]*?)>\s*(-?[\d.]+)\s*</g)) {
    const de = (k: string) => new RegExp(`${k}="([^"]*)"`).exec(atributos!)?.[1] ?? "", c = cuando.get(de("contextRef")), unidad = unidades.get(de("unitRef")), decimales = de("decimals");
    if (c && unidad) hechos.push({ campo: campo!, unidad, hasta: c.hasta, valor: Number(v), precision: decimales === "INF" ? 99 : Number(decimales) || 0, clase: c.clase });
  }
  return hechos;
}

const DUENIOS = ["ProfitLossAttributableToOwnersOfParent", "NetIncomeLoss"], TOTAL = ["ProfitLoss"], PATRIMONIO = ["EquityAttributableToOwnersOfParent", "StockholdersEquity"], PATRIMONIO_TOTAL = ["Equity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"];
const VENTAS = ["Revenue", "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractsWithCustomers"], CAJA = ["CashAndCashEquivalents", "CashAndCashEquivalentsAtCarryingValue"], LARGA = ["LongtermBorrowings", "LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations"];
const DIVIDENDOS = ["PaymentsOfDividendsCommonStock", "PaymentsOfDividends", "DividendsPaidToEquityHoldersOfParentClassifiedAsFinancingActivities", "DividendsPaidClassifiedAsFinancingActivities"];
const POR_ACCION = ["DilutedEarningsLossPerShare", "EarningsPerShareDiluted", "BasicAndDilutedEarningsLossPerShare", "BasicEarningsLossPerShare"], PROMEDIO = ["AdjustedWeightedAverageShares", "WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageShares"], EMITIDAS = ["NumberOfSharesOutstanding", "EntityCommonStockSharesOutstanding"];
const cerca = (a: number, b: number, margen: number) => Math.abs(a / b - 1) <= margen;

/** Las cuentas de una empresa, o un texto con el motivo si no se pueden usar. `cierre`: el que dice la lista de informes. */
export function armar(hechos: Hecho[], cierre: string, banco: boolean): (Omit<Cuentas, "informe" | "presentado" | "enlace" | "control"> & { /** De qué campo sale la ganancia del año anterior. */ campo: string | null }) | string {
  /** El primer campo que tenga ese dato. Si el informe lo repite redondeado, vale el más preciso; si se contradice, no vale ninguno. */
  const buscar = (campos: string[], hasta: string, unidad: string, clase = false): Hecho | null => {
    for (const campo of campos) {
      const v = hechos.filter((h) => h.campo === campo && h.hasta === hasta && h.unidad === unidad && h.clase === clase), fino = Math.max(...v.map((h) => h.precision)), finos = v.filter((h) => h.precision === fino);
      if (finos.length) return finos.every((h) => h.valor === finos[0]!.valor) ? finos[0]! : null;
    }
    return null;
  };
  const ganancias = hechos.filter((h) => [...DUENIOS, ...TOTAL].includes(h.campo) && !h.clase && !h.unidad.includes("/")), anios = (m: string) => new Set(ganancias.filter((h) => h.unidad === m).map((h) => h.hasta)).size;
  const moneda = [...new Set(ganancias.filter((h) => h.hasta === cierre).map((h) => h.unidad))].sort((a, b) => anios(b) - anios(a))[0];
  if (!moneda) return `el informe no trae el resultado al ${cierre}`;
  const v = (campos: string[], hasta: string, m = moneda) => buscar(campos, hasta, m)?.valor ?? null;

  // Lo que ganó cada acción sale del informe, y tiene que dar la ganancia al multiplicarlo por las acciones
  const unidad = `${moneda}/shares`, h = buscar(POR_ACCION, cierre, unidad) ?? buscar(POR_ACCION, cierre, unidad, true), promedio = v(PROMEDIO, cierre, "shares"), total = v(TOTAL, cierre);
  let escala = 1, ganancia = v(DUENIOS, cierre), porAccion = h?.valor ?? null, acciones: number | null = null;
  const emitidas = EMITIDAS.flatMap((c) => hechos.filter((x) => x.campo === c && x.unidad === "shares" && !x.clase && x.hasta >= cierre).map((x) => x.valor));
  if (h && promedio) {
    const decimales = /\.(\d+)$/.exec(String(h.valor))?.[1]!.length ?? 0, margen = 0.03 + 0.5 * 10 ** -Math.max(2, decimales) / Math.abs(h.valor || 1);
    // Sin la parte de los dueños, vale la que sale de cada acción si queda cerca del total
    acciones = [1, 1e3, 1e6].map((x) => promedio * x).find((x) => cerca(h.valor * x, ganancia ?? total!, ganancia === null ? 0.1 : margen)) ?? null;
    if (!acciones) porAccion = null;
    else { escala = acciones / promedio; ganancia ??= h.valor * acciones; }
  } else if (h && ganancia && h.valor) acciones = ganancia / h.valor;
  else if (promedio && ganancia !== null) {
    acciones = [1, 1e3, 1e6].map((x) => promedio * x).find((x) => emitidas.some((e) => cerca(x, e, 0.1))) ?? null;
    porAccion = acciones && ganancia / acciones;
  }
  // La ganancia de todos vale por la de los dueños solo si no hay otra y no se sabe de otros dueños
  if (ganancia === null) return "el informe no separa la ganancia de los dueños de las acciones";
  const sinOtros = total === null || cerca(ganancia, total, 0.02);
  /** La parte de los dueños: si el informe no la separa, sale de lo que ganó cada acción. */
  const suya = (c: string) => { const de = v(DUENIOS, c), g = v(POR_ACCION, c, unidad), n = v(PROMEDIO, c, "shares"); return de ?? (hechos.some((x) => DUENIOS.includes(x.campo)) ? null : g !== null && n && acciones ? g * n * escala : sinOtros ? v(TOTAL, c) : null); };
  const cierres = [...new Set(ganancias.filter((x) => x.unidad === moneda && x.hasta <= cierre).map((x) => x.hasta))].sort().slice(-3);
  const ejercicios = cierres.map((c): Ejercicio => {
    const activos = v(["Assets"], c), entero = v(PATRIMONIO_TOTAL, c) ?? v(PATRIMONIO, c), pagados = v(DIVIDENDOS, c);
    return { cierre: c, ventas: banco ? null : v(VENTAS, c), ganancia: c === cierre ? ganancia : suya(c), patrimonio: v(PATRIMONIO, c) ?? (sinOtros ? v(PATRIMONIO_TOTAL, c) : null), activos, debe: activos === null || entero === null ? null : activos - entero, deudaLarga: banco ? null : v(LARGA, c), caja: v(CAJA, c), dividendos: pagados === null ? null : Math.abs(pagados) };
  });
  const enUsd = moneda === "USD" ? 1 : [v(["Assets"], cierre, "USD"), v(["Assets"], cierre)] as const;
  const campo = cierres.length > 1 ? [...DUENIOS, ...TOTAL].find((c) => v([c], cierres.at(-2)!) !== null) ?? null : null;
  return { cierre, moneda, campo, ...(enUsd !== 1 && enUsd[0] && enUsd[1] && { enUsd: enUsd[0] / enUsd[1] }), porAccion, acciones, banco, ejercicios };
}

const pedir = async (url: string) => {
  await new Promise((listo) => setTimeout(listo, PAUSA_MS));
  const r = await fetch(url, { headers: { "user-agent": "node" }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`la SEC contestó ${r.status}`);
  return r.text();
};
/** El mismo dato del año anterior, como lo presentó en su informe de entonces. */
export function controlar(datos: { end: string; start?: string; val: number; accn: string; form: string; filed: string }[], informe: string, cierre: string, ahora: number | null, moneda: string, cer: Serie, ultimo: string): Cuentas["control"] {
  const antes = datos.filter((d) => d.end === cierre && d.accn !== informe && /^(20-F|10-K)/.test(d.form) && d.start && Date.parse(d.end) - Date.parse(d.start) > 349 * 86_400_000).sort((a, b) => a.filed.localeCompare(b.filed)).at(-1)?.val;
  if (!antes || !ahora) return null;
  const x = valorAl(cer, cierre), y = valorAl(cer, ultimo), esperado = moneda === "ARS" ? (x && y ? y / x : NaN) : 1;
  return Number.isNaN(esperado) ? null : { antes, ahora, esperado, pasa: cerca(ahora / antes, esperado, 0.05) };
}
async function traer(ticker: string, cik: number, previa: Cuentas | undefined, cer: Serie): Promise<Cuentas> {
  const { form, accessionNumber, primaryDocument, reportDate, filingDate } = JSON.parse(await pedir(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`)).filings.recent, i = form.findIndex((x: string) => x === "20-F" || x === "10-K");
  if (i < 0) throw new Error("no hay un informe anual reciente");
  if (previa && previa.informe === accessionNumber[i]) return previa;
  const carpeta = `https://www.sec.gov/Archives/edgar/data/${cik}/${accessionNumber[i].replaceAll("-", "")}/`;
  const xml = process.env.CARPETA ? readFileSync(join(process.env.CARPETA, `${ticker}.xml`), "utf8") : await pedir(carpeta + primaryDocument[i].replace(/\.html?$/, "_htm.xml"));
  const r = armar(leerInforme(xml), reportDate[i], ticker in CIK && empresa(ticker).grupo === "Bancos y bolsa");
  if (typeof r === "string") throw new Error(r);
  const { campo, ...resto } = r, otro = r.ejercicios.at(-2)?.cierre;
  let control: Cuentas["control"] = null;
  if (campo && otro) try {
    const hay = JSON.parse(await pedir(`https://data.sec.gov/api/xbrl/companyconcept/CIK${String(cik).padStart(10, "0")}/${/ProfitLoss/.test(campo) && form[i] === "20-F" ? "ifrs-full" : "us-gaap"}/${campo}.json`)).units[r.moneda] ?? [], hechos = leerInforme(xml).filter((h) => h.campo === campo && h.hasta === otro && h.unidad === r.moneda && !h.clase);
    control = controlar(hay, accessionNumber[i], otro, hechos.sort((a, b) => b.precision - a.precision)[0]?.valor ?? null, r.moneda, cer, r.cierre);
  } catch (e) { if (/ (403|429)$/.test((e as Error).message)) throw e; /* sin ese dato, no se comparan los años */ }
  if (!control?.pasa) console.error(`${ticker}: ${control ? `el año anterior cambió por ${(control.ahora / control.antes).toFixed(3)} y se esperaba ${control.esperado.toFixed(3)}` : "no hay con qué comprobar el año anterior"}. No se calculan variaciones.`);
  return { ...resto, control, informe: accessionNumber[i], presentado: filingDate[i], enlace: carpeta + primaryDocument[i] };
}

if (import.meta.main) {
  let vieja: { version?: number; bajada?: string; empresas?: Record<string, Cuentas> } = {};
  try { vieja = JSON.parse(readFileSync(ARCHIVO, "utf8")); } catch { /* es la primera vez */ }
  if (vieja.version !== VERSION) vieja = {};
  if (!process.argv.includes("--forzar") && vieja.bajada && Date.now() - Date.parse(vieja.bajada) < DIAS * 86_400_000) { console.log(`Cuentas de las empresas: se bajaron hace menos de ${DIAS} días.`); process.exit(); }
  const { cer } = leerCopia(JSON.parse(readFileSync(join(import.meta.dirname, "../src/copia/datos.json"), "utf8"))), empresas: Record<string, Cuentas> = {};
  let fallas = 0;
  for (const [t, cik] of [...Object.entries(CIK), ...Object.entries(AFUERA).map(([t, x]) => [t, x.cik] as const)]) try {
    empresas[t] = await traer(t, cik, process.argv.includes("--forzar") ? undefined : vieja.empresas?.[t], cer);
  } catch (e) {
    fallas++;
    console.error(`ATENCIÓN: ${t}: ${(e as Error).message}. ${vieja.empresas?.[t] ? "Queda el informe anterior." : "Queda sin este dato."}`);
    if (vieja.empresas?.[t]) empresas[t] = vieja.empresas[t];
    // Si la SEC frena los pedidos, no se insiste
    if (/ (403|429)$/.test((e as Error).message)) break;
  }
  for (const [t, x] of Object.entries(vieja.empresas ?? {})) empresas[t] ??= x;
  if (!Object.keys(empresas).length) process.exit(1);
  mkdirSync(dirname(ARCHIVO), { recursive: true });
  // Con alguna falla no se anota la fecha: la próxima vez se vuelve a intentar
  writeFileSync(ARCHIVO, JSON.stringify({ version: VERSION, ...(!fallas && { bajada: new Date().toISOString() }), empresas }));
  console.log(`Cuentas de ${Object.keys(empresas).length} empresas, de la SEC.`);
}
