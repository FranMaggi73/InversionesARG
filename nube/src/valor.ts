/** ¿Está cara o barata? El precio de hoy contra lo que la empresa gana, tiene y debe, según su último informe anual. Las cuentas las trae scripts/valor.ts al publicar. */
import DATOS from "./copia/valor.json" with { type: "json" };
import { SIN_DATO, type Celda } from "./analisis.ts";
import { valorAl } from "./cuentas.ts";
import * as f from "./formato.ts";
import { AFUERA, type Cuentas, type Ejercicio } from "./informes.ts";
import { CONFIRMADOS, mediana, type Serie } from "./splits.ts";

export const CUENTAS: Readonly<Record<string, Cuentas>> = (DATOS as unknown as { empresas?: Record<string, Cuentas> }).empresas ?? {};

export interface Valor {
  c: Cuentas; ultimo: Ejercicio; previo: Ejercicio | null;
  /** Cuántas veces la ganancia de un año se paga hoy. null si perdió o no se sabe. */
  veces: number | null; perdio: boolean;
  /** El precio dividido por lo que la empresa tiene, descontadas las deudas. */
  sobrePatrimonio: number | null;
  /** Fracciones: lo repartido contra el precio, las deudas contra todo lo que tiene, y lo que cambiaron ventas y ganancia contra el año anterior. */
  dividendo: number | null; deudas: number | null; ventas: number | null; ganancia: number | null; margen: number | null;
}
/** `precio`: lo que cuesta hoy una acción, en la plata del informe, llevada a su fecha de cierre. */
export function valuar(c: Cuentas, precio: number): Valor {
  const ultimo = c.ejercicios.at(-1)!, previo = c.ejercicios.at(-2) ?? null, g = c.porAccion, bolsa = c.acciones && precio * c.acciones, sobre = (a: number | null | undefined, b: number | null | undefined) => (typeof a === "number" && b && b > 0 ? a / b : null);
  const cambio = (k: "ventas" | "ganancia") => { const x = !c.control?.pasa ? null : sobre(ultimo[k], previo?.[k]); return x === null ? null : x - 1; };
  return { c, ultimo, previo, veces: g !== null && g > 0 ? precio / g : null, perdio: (ultimo.ganancia ?? 0) < 0, sobrePatrimonio: sobre(bolsa, ultimo.patrimonio), dividendo: sobre(ultimo.dividendos, bolsa), deudas: sobre(ultimo.debe, ultimo.activos), ventas: cambio("ventas"), ganancia: cambio("ganancia"), margen: sobre(ultimo.ganancia, ultimo.ventas) };
}
/**
 * Una acción argentina. Los informes en pesos están en plata del día de cierre: el precio de hoy se lleva a esa fecha con la
 * inflación. Los que están en dólares usan el dólar oficial. Una división posterior al informe se descuenta.
 */
export function deAccion(ticker: string, precio: number, dia: string, cer: Serie, dolar: Serie, cuentas = CUENTAS): Valor | null {
  const c = cuentas[ticker];
  if (!c) return null;
  const antes = CONFIRMADOS.filter((s) => s.ticker === ticker && s.fecha > c.presentado && s.fecha <= dia).reduce((a, s) => a * s.proporcion, precio), hoy = valorAl(cer, dia), entonces = valorAl(cer, c.cierre), usd = valorAl(dolar, dia);
  if (c.moneda === "ARS") return hoy && entonces ? valuar(c, antes * entonces / hoy) : null;
  return c.moneda === "USD" && usd ? valuar(c, antes / usd) : null;
}
/** La empresa de un CEDEAR. `precio`: uno, en dólares de la bolsa. */
export function deCedear(ticker: string, precio: number, proporcion: number, cuentas = CUENTAS): Valor | null {
  const c = cuentas[ticker], a = AFUERA[ticker], enUsd = c?.moneda === "USD" ? 1 : c?.enUsd;
  return c && a && enUsd ? valuar(c, precio * proporcion / a.por / enUsd) : null;
}

// ---------- Palabras ----------
const n1 = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const una = (v: number) => Math.round(v * 10) / 10;
export const enVeces = (v: number): Celda => ({ texto: `${n1.format(una(v))} veces`, valor: una(v), decimales: 1 });
export const vecesDe = (v: Valor | null): Celda => (!v ? SIN_DATO : v.veces !== null ? enVeces(v.veces) : v.perdio ? { texto: "perdió plata", valor: null } : SIN_DATO);
/** Millones de la moneda del informe: «US$ 1.998 millones». */
const MONEDAS: Record<string, [signo: string, nombre: string]> = { ARS: ["$", "pesos"], USD: ["US$", "dólares"], CNY: ["¥", "yuanes"] };
export const enMoneda = (m: string) => MONEDAS[m]?.[1] ?? m;
export const millones = (v: number, m: string) => { const r = Number((Math.abs(v) / 1e6).toPrecision(3)); return `${v < 0 ? "−" : ""}${MONEDAS[m]?.[0] ?? m}\u00a0${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(r)}\u00a0${r === 1 ? "millón" : "millones"}`; };
/** Con quiénes se compara: los bancos, entre ellos, porque sus cuentas son otra cosa. */
export type Grupo = "bancos" | "resto" | "cedears";
export const grupoDe = (v: Valor, cedear: boolean): Grupo => (cedear ? "cedears" : v.c.banco ? "bancos" : "resto");
export const QUIENES: Record<Grupo, string> = { bancos: "los bancos de esta página con esos datos", resto: "las empresas de esta página con esos datos, sin los bancos", cedears: "las empresas de los CEDEARs de esta página" };
/** Lo del medio de un grupo. null si son menos de tres. */
export interface Medio { veces: number | null; patrimonio: number | null }
export function delMedio(v: readonly (Valor | null)[]): Medio {
  const de = (k: "veces" | "sobrePatrimonio") => { const x = v.flatMap((y) => y?.[k] ?? []); return x.length >= 3 ? mediana(x) : null; };
  return { veces: de("veces"), patrimonio: de("sobrePatrimonio") };
}
/** Hace cuánto cerraron las cuentas. */
export const cerraron = (v: Valor, hoy = f.hoyAca()) => `Cerró esas cuentas el ${f.dia(v.c.cierre)}, hace ${f.lapso(v.c.cierre, hoy)}.`;
/** La respuesta corta. */
export function respuestaValor(v: Valor): string {
  return v.veces !== null ? `Pagás ${enVeces(v.veces).texto} lo que ganó en un año.` : v.perdio ? "En su último año perdió plata: no hay ganancia con qué comparar el precio." : "Su informe no alcanza para comparar el precio con la ganancia.";
}
export interface Renglon { rotulo: string; cifra: Celda; unidad: string; palabras: string }
/** Los montos, en millones de la moneda del informe y con tres cifras. */
const monto = (v: number, m: string): Celda => { const r = Math.round(Number((v / 1e6).toPrecision(3)) * 10) / 10; return { texto: millones(v, m), valor: r, decimales: Number.isInteger(r) ? 0 : 1 }; };
const enPct = (v: number): Celda => { const r = Math.round(Math.abs(v) * 1000) / 10 * Math.sign(v) || 0; return { texto: f.pct(r), valor: r, decimales: 1 }; };
/** Lo que se muestra, en la pantalla y en el Excel. Lo que el informe no trae no aparece. */
export function renglones(v: Valor): Renglon[] {
  const { ultimo: u, c } = v, m = c.moneda, unidad = `millones de ${enMoneda(m)}`, plata = m === "ARS" ? `En plata de ${f.mes(c.cierre)}.` : "", r: Renglon[] = [];
  const va = (rotulo: string, cifra: Celda, unidad: string, palabras: string) => r.push({ rotulo, cifra, unidad, palabras });
  if (v.veces !== null) va("Precio contra la ganancia de un año", enVeces(v.veces), "veces", "Si ganara siempre lo mismo, son los años que tardaría en juntar lo que cuesta hoy.");
  if (v.sobrePatrimonio !== null) va("Precio contra lo que tiene, sin sus deudas", enVeces(v.sobrePatrimonio), "veces", "Con 1 se paga justo lo que dicen sus cuentas. Con más, se paga de más por lo que se espera que gane.");
  if (u.ganancia !== null) va(u.ganancia < 0 ? "Lo que perdió en el año" : "Lo que ganó en el año", monto(Math.abs(u.ganancia), m), unidad, plata);
  if (v.ganancia !== null && u.ganancia! > 0) va("Cambio de la ganancia contra el año anterior", enPct(v.ganancia), "%", m === "ARS" ? "Sin contar la inflación." : "");
  if (u.ventas !== null) va("Lo que vendió en el año", monto(u.ventas, m), unidad, plata);
  if (v.ventas !== null) va("Cambio de las ventas contra el año anterior", enPct(v.ventas), "%", m === "ARS" ? "Sin contar la inflación." : "");
  if (v.margen !== null && v.margen > 0) va("De lo que vende, cuánto le queda", enPct(v.margen), "%", "Después de pagar gastos e impuestos.");
  if (v.deudas !== null) va("De todo lo que tiene, cuánto debe", enPct(v.deudas), "%", c.banco ? "En un banco es normal que sea alto: la plata que la gente deposita es una deuda." : "Con más de 100 debe más de lo que tiene.");
  if (v.dividendo) va("Lo que repartió a sus dueños en el año, contra el precio de hoy", enPct(v.dividendo), "%", "Son los dividendos. No están en las demás cuentas de la página, y no es seguro que los repita.");
  return r;
}
/** Cuánto se tarda en volver a presentar un informe: con más, ya tendría que haber otro. */
const VIEJAS = 550;
export const cuentasViejas = (v: Valor, hoy = f.hoyAca()) => (Date.parse(hoy) - Date.parse(v.c.cierre)) / 86_400_000 > VIEJAS;
/** Contra la del medio de las demás. `quienes`: «las empresas de los CEDEARs de esta página». */
export function contraElMedio(v: Valor, medio: Medio | null, quienes: string): string {
  if (v.veces === null || !medio?.veces) return "";
  const a = una(v.veces), b = una(medio.veces);
  return `Entre ${quienes}, la del medio cuesta ${enVeces(medio.veces).texto} lo que gana: esta ${a === b ? "cuesta lo mismo" : a > b ? "es más cara" : "es más barata"}.`;
}
export const LIMITES_VALOR = [
  "Barata no quiere decir buena. Muchas veces el precio está bajo porque la gente espera que la empresa gane menos.",
  "El precio es el de hoy y las cuentas son las del último informe anual que se presentó ante la SEC cuando se publicó la página: lo que pasó después no está.",
  "Una ganancia puede venir de algo que pasa una sola vez, como vender un edificio. En las empresas argentinas, también de cómo se cuenta la inflación.",
];
