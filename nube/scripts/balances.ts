/**
 * Vuelve a armar src/balances.json con los informes anuales que las empresas presentan ante la SEC de Estados Unidos.
 * Uso: node scripts/balances.ts             baja los datos, compara con el archivo y avisa las diferencias (termina en 1)
 *      node scripts/balances.ts --escribir  además guarda el resultado, para revisarlo con git diff
 *      CARPETA=ruta                         usa los TICKER.json que haya ahí en vez de bajarlos
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ANIOS, CIK, type Anio, type Balances, type Signo } from "../src/balances.ts";

const ARCHIVO = join(import.meta.dirname, "../src/balances.json"), PAUSA_MS = 1500;
/** El resultado de toda la empresa; si el informe no lo trae, el de los dueños de las acciones. */
export const TOTAL = "ProfitLoss", DUENIOS = "ProfitLossAttributableToOwnersOfParent";
const POR_ACCION = ["BasicEarningsLossPerShare", "BasicAndDilutedEarningsLossPerShare"], ANTES = "ProfitLossBeforeTax", IMPUESTO = "IncomeTaxExpenseContinuingOperations";

export interface Dato { start?: string; end: string; val: number; accn: string; form: string; filed: string }
export type Hechos = Record<string, { units: Record<string, Dato[]> }>;
export interface Informe { cierre: string; accn: string; form: string; filed: string; moneda: string; campo: string; signo: Signo; cruces: Record<string, Signo>; choca: boolean }
export interface Revisado { signo: Signo; motivo: string; fuente?: string }

const EDENOR = "https://www.edenor.com/files/investors/2025-09/EDENOR-12-2019-Memoria-del-Directorio._0.pdf", CENTRAL = "https://www.centralpuerto.com/wp-content/uploads/2024/04/Earnings-Release-4Q2020-VF.pdf";
const CRESUD = "https://www.prnewswire.com/news-releases/cresud-sacif-y-a-nasdaq-cresy-byma-cres-leading-argentine-agricultural-company-announces-today-its-results-for-the-fiscal-year-2021-ended-june-30-2021-301369977.html";
const AL_REVES = "Uno de sus informes tiene un signo al revés. Lo confirmamos con otro documento de la empresa.", PARTE = "La empresa entera ganó, pero la parte de los dueños de las acciones pasa de ganancia a pérdida de un informe a otro.";
/** Años con un choque, leídos a mano. Los que dicen ganó o perdió se confirmaron con otro documento de la propia empresa. */
export const REVISADOS: Record<string, Revisado> = {
  "CEPU 2019": { signo: "gano", motivo: AL_REVES, fuente: CENTRAL },
  "CEPU 2020": { signo: "gano", motivo: AL_REVES, fuente: CENTRAL },
  "CRES 2017": { signo: "sin confirmar", motivo: PARTE },
  "CRES 2020": { signo: "gano", motivo: AL_REVES, fuente: CRESUD },
  "CRES 2021": { signo: "perdio", motivo: "Sus informes traen un solo dato de ese año. Lo confirmamos con otro documento de la empresa.", fuente: CRESUD },
  "EDN 2018": { signo: "gano", motivo: AL_REVES, fuente: EDENOR },
  "EDN 2019": { signo: "gano", motivo: AL_REVES, fuente: EDENOR },
  "EDN 2020": { signo: "perdio", motivo: AL_REVES, fuente: "https://www.edenor.com/files/investors/2025-09/PressRelease%202021-4T.pdf" },
  "IRSA 2017": { signo: "sin confirmar", motivo: PARTE },
  "YPFD 2021": { signo: "sin confirmar", motivo: "Quedó casi en cero: un informe dice que perdió y otro, que ganó." },
};

const signo = (v: number): Signo => (v < 0 ? "perdio" : "gano");
/** Lo que dice cada informe anual (20-F o su corrección) sobre un año, cruzado con otros datos del mismo informe. Un cero no dice nada. */
export function informes(hechos: Hechos, anio: number): Informe[] {
  const grupos = new Map<string, { d: Dato; moneda: string; valores: Map<string, number[]> }>();
  for (const campo of [TOTAL, DUENIOS, ...POR_ACCION, ANTES, IMPUESTO]) for (const [unidad, datos] of Object.entries(hechos[campo]?.units ?? {})) for (const d of datos) {
    const dias = d.start ? (Date.parse(d.end) - Date.parse(d.start)) / 86_400_000 : 0;
    if (!d.form.startsWith("20-F") || !d.val || dias < 350 || dias > 380 || Number(d.end.slice(0, 4)) !== anio) continue;
    const moneda = unidad.split("/")[0]!, clave = `${d.accn} ${moneda}`;
    if (!grupos.has(clave)) grupos.set(clave, { d, moneda, valores: new Map() });
    const { valores } = grupos.get(clave)!;
    valores.set(campo, [...(valores.get(campo) ?? []), d.val]);
  }
  return [...grupos.values()].flatMap(({ d, moneda, valores }): Informe[] => {
    const campo = valores.has(TOTAL) ? TOTAL : DUENIOS, propios = valores.get(campo);
    if (!propios) return [];
    const total = propios[0]!, cruces: Record<string, Signo> = {}, distinto = (x: number[]) => x.some((v) => signo(v) !== signo(x[0]!));
    let choca = distinto(propios);
    for (const otro of [DUENIOS, ...POR_ACCION]) {
      const v = otro === campo ? undefined : valores.get(otro);
      if (v) { cruces[otro] = signo(v[0]!); choca ||= distinto(v); }
    }
    // Antes de impuestos menos impuestos. Cada empresa anota el impuesto con el signo que quiere: vale la cuenta que da el mismo monto
    const antes = valores.get(ANTES)?.[0], impuesto = valores.get(IMPUESTO)?.[0];
    if (antes !== undefined && impuesto !== undefined) {
      const cuenta = [antes - impuesto, antes + impuesto].find((v) => Math.abs(Math.abs(v) / Math.abs(total) - 1) < 0.005);
      if (cuenta) cruces["antes de impuestos menos impuestos"] = signo(cuenta);
    }
    choca ||= Object.values(cruces).some((s) => s !== signo(total));
    return [{ cierre: d.end, accn: d.accn, form: d.form, filed: d.filed, moneda, campo, signo: signo(total), cruces, choca }];
  }).sort((a, b) => a.filed.localeCompare(b.filed) || a.accn.localeCompare(b.accn));
}

const coincide = (x: Informe) => !x.choca && Object.keys(x.cruces).length > 0;
/**
 * Un año vale si ningún informe se contradice, todos dicen lo mismo y al menos uno se pudo cruzar. Si no, queda sin confirmar,
 * salvo que esté en REVISADOS. El informe de origen es el más nuevo que coincide con lo que se muestra.
 */
export function decidir(lista: Informe[], revisado?: Revisado): Omit<Anio, "anio"> {
  const origen = lista.findLast((x) => coincide(x) && (!revisado || x.signo === revisado.signo)) ?? lista.at(-1);
  if (!origen) return { signo: "sin confirmar", motivo: "Ningún informe trae ese año." };
  const de = { cierre: origen.cierre, campo: origen.campo, informe: origen.accn, presentado: origen.filed, cruce: Object.keys(origen.cruces) };
  if (revisado) return { ...de, ...revisado };
  if (lista.some((x) => x.choca || x.signo !== origen.signo)) return { ...de, signo: "sin confirmar", motivo: "Sus informes no coinciden." };
  return coincide(origen) ? { ...de, signo: origen.signo } : { ...de, signo: "sin confirmar", motivo: "No tenemos con qué comprobarlo." };
}

export const armar = (ticker: string, hechos: Hechos): Anio[] => ANIOS.map((anio) => {
  const { signo, ...resto } = decidir(informes(hechos, anio), REVISADOS[`${ticker} ${anio}`]);
  return { anio, signo, ...resto };
});

async function bajar(ticker: string): Promise<Hechos> {
  if (process.env.CARPETA) return JSON.parse(readFileSync(join(process.env.CARPETA, `${ticker}.json`), "utf8")).facts["ifrs-full"];
  const r = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(CIK[ticker]).padStart(10, "0")}.json`, { headers: { "user-agent": "node" }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`la SEC contestó ${r.status} para ${ticker}`);
  await new Promise((listo) => setTimeout(listo, PAUSA_MS));
  return (await r.json()).facts["ifrs-full"];
}

if (import.meta.main) {
  const nuevo: Balances = {}, viejo: Balances = JSON.parse(readFileSync(ARCHIVO, "utf8"));
  for (const t of Object.keys(CIK)) {
    const hechos = await bajar(t);
    nuevo[t] = armar(t, hechos);
    console.log(t.padEnd(6), nuevo[t].map((a) => `${a.anio} ${{ gano: "+", perdio: "-", "sin confirmar": "?" }[a.signo]}`).join("  "));
    for (const a of nuevo[t]) if (a.motivo || process.argv.includes("--detalle")) {
      console.log(`   ${a.anio}: ${a.motivo ?? "coinciden"}`);
      for (const x of informes(hechos, a.anio)) console.log(`      ${x.filed} ${x.form} ${x.moneda} ${x.campo} ${x.signo} | ${Object.entries(x.cruces).map(([k, s]) => `${k} ${s}`).join(", ") || "sin cruce"}`);
    }
  }
  const difieren = [...new Set([...Object.keys(viejo), ...Object.keys(nuevo)])].flatMap((t) => ANIOS.flatMap((anio) => {
    const [a, b] = [viejo, nuevo].map((x) => x[t]?.find((y) => y.anio === anio));
    return JSON.stringify(a) === JSON.stringify(b) ? [] : [`${t} ${anio}: ${a?.signo ?? "no estaba"} (${a?.informe ?? "sin informe"}) → ${b?.signo ?? "no está"} (${b?.informe ?? "sin informe"})`];
  }));
  console.log(difieren.length ? `\nDiferencias con src/balances.json:\n${difieren.join("\n")}` : "\nIgual que src/balances.json.");
  if (process.argv.includes("--escribir")) writeFileSync(ARCHIVO, `{\n${Object.entries(nuevo).map(([t, l]) => `  ${JSON.stringify(t)}: [\n${l.map((a) => `    ${JSON.stringify(a)}`).join(",\n")}\n  ]`).join(",\n")}\n}\n`);
  else if (difieren.length) process.exitCode = 1;
}
