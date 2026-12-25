/** Lee lo que publica la CNV de cada empresa: la lista de presentaciones, la ficha de cada balance y la de cada pago de dividendos. No calcula nada. */
import { sumarDias } from "../src/cuentas.ts";

/** Una presentación de la lista. `ficha`: el identificador de la página con sus datos. */
export interface Aviso { fecha: string; numero: string; que: string; ficha: string | null }
/** Las cuentas de un balance, como las cargó la empresa: `unidad` es la que declara, y puede estar mal. */
export interface Balance { cierre: string; anual: boolean; consolidado: boolean; unidad: number; /** Las que declara. */ acciones: number | null; c: Record<string, number> }
/** Un pago de dividendos, renglón por renglón: a veces paga una parte en pesos y otra en dólares, y otras veces deja elegir. */
export interface Formulario { tipo: string[]; moneda: string[]; monto: (number | null)[]; porcentaje: (number | null)[]; paga: string | null }
/** Los códigos del formulario. */
export const TIPO = { acciones: "1", efectivo: "2", especie: "3" } as const, MONEDA = { pesos: "7", dolares: "36" } as const;
export type Leida = { b: Balance } | { d: Formulario };

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const texto = (t: string) => t.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
/** Las filas de la lista. Si un número está repetido, se juntan sus enlaces. */
export function leerLista(html: string): Aviso[] {
  const r = new Map<string, Aviso>();
  for (const m of html.matchAll(/<tr>\s*<td>\s*(\d+) ([a-z]+)\.? (\d{4})\s*<\/td>\s*<td>[^<]*<\/td>\s*<td>([\s\S]*?)<\/td>\s*<td>(\d+)<\/td>([\s\S]*?)<\/tr>/g)) {
    const mes = MESES.indexOf(m[2]!.replace("set", "sep").slice(0, 3)) + 1, numero = m[5]!;
    if (!mes) continue;
    r.set(numero, { fecha: `${m[3]}-${String(mes).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`, numero, que: texto(m[4]!), ficha: /publicview\/([\w-]+)/.exec(m[6]!)?.[1] ?? r.get(numero)?.ficha ?? null });
  }
  return [...r.values()];
}
export const esBalance = (a: Aviso) => /ESTADOS CONTABLES - (NIIF|BANCOS)/.test(a.que) && !/OTROS IDIOMAS/.test(a.que);
export const esDividendo = (a: Aviso) => /PAGO DE DIVIDENDOS$/.test(a.que);
export const cierreDe = (a: Aviso) => /CIERRE: (\d{4}-\d\d-\d\d)/.exec(a.que)?.[1] ?? null;

const propiedades = (h: string, id: string) => [...h.matchAll(new RegExp(`<propiedad id="${id}"[^>]*>([^<]*)<`, "g"))].map((m) => m[1]!.trim());
/** «1.234.567,89», «1234567.89» o «3..039.281.542». Vacío si no es un número: nunca cero. */
export function numero(t: string): number | null {
  const s = t.replace(/[\s$%]/g, "").replace(/\.{2,}/g, "."), puntos = s.split(".").length - 1, comas = s.split(",").length - 1;
  if (!/^-?[\d.,]*\d[\d.,]*$/.test(s)) return null;
  // La última marca es la de los decimales, salvo que se repita. Un punto solo con tres cifras detrás separa miles
  const n = puntos && comas ? (s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "")) : comas ? (comas > 1 ? s.replace(/,/g, "") : s.replace(",", ".")) : puntos > 1 || /^-?[1-9]\d{0,2}\.\d{3}$/.test(s) ? s.replace(/\./g, "") : s;
  return Number.isFinite(Number(n)) ? Number(n) : null;
}
/** Las cuentas que se usan, por su número en el formulario de la CNV. */
export const RUBROS = { activo: "1999999", caja: "1122500", pasivo: "2399999", patrimonio: "2299999", otros: "2211300", capital: "2210999", ajuste: "2210300", larga: "2312300", ventas: "3000100", inflacion: "3021800", resultado: "3049999", porAccion: "8000000", anterior: "8000002" } as const;
const UNIDADES: Record<string, number> = { "$": 1, "Miles de $": 1e3, "Millones de $": 1e6 };

/** null si la ficha no trae las cuentas cargadas. */
export function leerBalance(html: string, aviso: Aviso): Balance | null {
  const una = (id: string) => propiedades(html, id)[0] ?? "", c: Record<string, number> = {}, usados = new Set<string>(Object.values(RUBROS));
  for (const [, fila] of html.matchAll(/<fila [^>]*>([\s\S]*?)<\/fila>/g)) {
    const de = (id: string) => new RegExp(`id="${id}"[^>]*>([^<]*)`).exec(fila!)?.[1]?.replace(/\s/g, "") ?? "", nro = de("Nro"), v = de("Monto");
    if (usados.has(nro) && /^-?\d+(\.\d+)?$/.test(v)) c[nro] = Number(v);
  }
  const unidad = UNIDADES[una("UnidadMedida")], cierre = /^\d{4}-\d\d-\d\d/.exec(una("FechaCierre"))?.[0] ?? cierreDe(aviso);
  if (!unidad || !cierre || c[RUBROS.activo] === undefined || c[RUBROS.patrimonio] === undefined) return null;
  return { cierre, anual: una("PeriodoBalance") === "1" || / ANUAL/.test(aviso.que), consolidado: / CONSOLIDADO/.test(aviso.que), unidad, acciones: numero(una("ODBCantidadAcciones")), c };
}
export function leerFormulario(html: string): Formulario | null {
  const tipo = propiedades(html, "TipoDeDividendo"), f = propiedades(html, "FechaEnQueSePoneADisposicion")[0] ?? "", iso = /^(\d{4}-\d\d-\d\d)/.exec(f)?.[1], d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(f);
  if (!tipo.length) return null;
  return { tipo, moneda: propiedades(html, "MonedaDelDividendo"), monto: propiedades(html, "MontoDelDividendo").map(numero), porcentaje: propiedades(html, "PorcentajeSobreElValorNonimal").map(numero), paga: iso ?? (d ? `${d[3]}-${d[2]!.padStart(2, "0")}-${d[1]!.padStart(2, "0")}` : null) };
}
/** El último día del trimestre contable que terminó ese día o antes. `mes`: en el que cierra el año. */
export function finDeTrimestre(iso: string, mes: number): string {
  let [a, m] = [Number(iso.slice(0, 4)), Number(iso.slice(5, 7))] as [number, number];
  for (;; m--) {
    if (!m) { m = 12; a--; }
    const fin = sumarDias(m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`, -1);
    if ((m - mes + 12) % 3 === 0 && fin <= iso) return fin;
  }
}
