/** ¿Está cara o barata? El precio de hoy contra lo que la empresa gana, tiene y debe. De las acciones, según sus últimos 4 trimestres (cnv.ts); de los CEDEARs, según su último informe anual, que trae scripts/valor.ts al publicar. */
import DATOS from "./copia/valor.json" with { type: "json" };
import { SIN_DATO, type Celda } from "./analisis.ts";
import { valorAl } from "./cuentas.ts";
import * as f from "./formato.ts";
import { AFUERA, type Cuentas, type Ejercicio } from "./informes.ts";
import { CONFIRMADOS, mediana, type Serie } from "./splits.ts";

/** Las de los informes anuales ante la SEC. */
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
export function deAccion(ticker: string, precio: number, dia: string, cer: Serie, dolar: Serie, cuentas: Readonly<Record<string, Cuentas>>): Valor | null {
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
export const QUIENES: Record<Grupo, string> = { bancos: "los bancos y la bolsa de esta página con esos datos", resto: "las empresas de esta página con esos datos, sin los bancos", cedears: "las empresas de los CEDEARs de esta página" };
/** Lo del medio de un grupo. null si son menos de tres. */
export interface Medio { veces: number | null; patrimonio: number | null }
export function delMedio(v: readonly (Valor | null)[]): Medio {
  const de = (k: "veces" | "sobrePatrimonio") => { const x = v.flatMap((y) => y?.[k] ?? []); return x.length >= 3 ? mediana(x) : null; };
  return { veces: de("veces"), patrimonio: de("sobrePatrimonio") };
}
/** Hace cuánto cerraron las cuentas. */
export const cerraron = (v: Valor, hoy = f.hoyAca()) => (v.c.trimestres ? `Son los 4 trimestres que van del ${f.dia(v.c.trimestres.desde)} al ${f.dia(v.c.cierre)}: terminaron hace ${f.lapso(v.c.cierre, hoy)}.` : `Cerró esas cuentas el ${f.dia(v.c.cierre)}, hace ${f.lapso(v.c.cierre, hoy)}.`);
/** La respuesta corta. */
export function respuestaValor(v: Valor): string {
  if (v.c.trimestres) return v.veces !== null ? `Pagás ${enVeces(v.veces).texto} lo que ganó en los últimos 4 trimestres.` : v.perdio ? "En los últimos 4 trimestres perdió plata: no hay ganancia con qué comparar el precio." : "Sus balances no alcanzan para comparar el precio con la ganancia.";
  return v.veces !== null ? `Pagás ${enVeces(v.veces).texto} lo que ganó en un año.` : v.perdio ? "En su último año perdió plata: no hay ganancia con qué comparar el precio." : "Su informe no alcanza para comparar el precio con la ganancia.";
}
/** `fecha`: de cuándo es la cifra. Solo con los últimos 4 trimestres; un informe anual tiene una sola para todo. */
export interface Renglon { rotulo: string; cifra: Celda; unidad: string; palabras: string; fecha?: string }
/** Los montos, en millones de la moneda del informe y con tres cifras. */
const monto = (v: number, m: string): Celda => { const r = Math.round(Number((v / 1e6).toPrecision(3)) * 10) / 10; return { texto: millones(v, m), valor: r, decimales: Number.isInteger(r) ? 0 : 1 }; };
const enPct = (v: number): Celda => { const r = Math.round(Math.abs(v) * 1000) / 10 * Math.sign(v) || 0; return { texto: f.pct(r), valor: r, decimales: 1 }; };
/** Lo mismo que `renglones`, con los últimos 4 trimestres. */
function conTrimestres(v: Valor): Renglon[] {
  const { ultimo: u, c } = v, m = c.moneda, t = c.trimestres!, unidad = `millones de ${enMoneda(m)}`, plata = m === "ARS" ? `En plata de ${f.mes(c.cierre)}.` : "", van = `Del ${f.dia(t.desde)} al ${f.dia(c.cierre)}`, al = `Al ${f.dia(c.cierre)}`, r: Renglon[] = [];
  const va = (rotulo: string, cifra: Celda, unidad: string, palabras: string, fecha = van) => r.push({ rotulo, cifra, unidad, palabras, fecha }), sin = m === "ARS" ? "Sin contar la inflación." : "En dólares.";
  if (v.veces !== null) va("Precio contra la ganancia de un año", enVeces(v.veces), "veces", "Si ganara siempre lo mismo, son los años que tardaría en juntar lo que cuesta hoy.", `Ganancia: ${van.toLowerCase()}`);
  if (v.sobrePatrimonio !== null) va("Precio contra lo que tiene, sin sus deudas", enVeces(v.sobrePatrimonio), "veces", "Con 1 se paga justo lo que dicen sus cuentas. Con más, se paga de más por lo que se espera que gane.", `Lo que tiene: ${al.toLowerCase()}`);
  if (u.ganancia !== null) va(`Lo que ${u.ganancia < 0 ? "perdió" : "ganó"} en los últimos 4 trimestres`, monto(Math.abs(u.ganancia), m), unidad, plata);
  if (v.ganancia !== null && u.ganancia! > 0) va("Cambio de la ganancia contra los 4 trimestres anteriores", enPct(v.ganancia), "%", sin);
  if (u.ventas !== null) va("Lo que vendió en los últimos 4 trimestres", monto(u.ventas, m), unidad, plata);
  if (v.ventas !== null) va("Cambio de las ventas contra los 4 trimestres anteriores", enPct(v.ventas), "%", sin);
  if (v.margen !== null && v.margen > 0) va("De lo que vende, cuánto le queda", enPct(v.margen), "%", "Después de pagar gastos e impuestos.");
  if (v.deudas !== null) va("De todo lo que tiene, cuánto debe", enPct(v.deudas), "%", c.banco ? DEUDA_BANCO : "Con más de 100 debe más de lo que tiene.", al);
  return r;
}
export const DEUDA_BANCO = "En un banco o en la bolsa es normal que sea alto: la plata de sus clientes figura como una deuda.";
/** Qué dato de los trimestres quedó vacío y por qué, en palabras. */
const VACIOS = { ganancia: "la ganancia", ventas: "las ventas", patrimonio: "lo que tiene", acciones: "el precio contra sus cuentas", variacion: "el cambio contra los 4 trimestres anteriores" } as const;
export const loQueFalta = (c: Cuentas) => Object.entries(c.trimestres?.faltan ?? {}).map(([k, porque]) => `No mostramos ${VACIOS[k as keyof typeof VACIOS]}: ${porque}.`);
/** Lo que se muestra, en la pantalla y en el Excel. Lo que el informe no trae no aparece. */
export function renglones(v: Valor): Renglon[] {
  if (v.c.trimestres) return conTrimestres(v);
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
const VIEJAS = 550, VIEJOS_TRIMESTRES = 200;
export const cuentasViejas = (v: Valor, hoy = f.hoyAca()) => (Date.parse(hoy) - Date.parse(v.c.cierre)) / 86_400_000 > (v.c.trimestres ? VIEJOS_TRIMESTRES : VIEJAS);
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
/** Los de las acciones: las cuentas son otras. */
export const LIMITES_TRIMESTRES: readonly string[] = [
  LIMITES_VALOR[0]!,
  "El precio es el de hoy. Las cuentas son las de los últimos 4 trimestres que cada empresa había presentado en la Comisión Nacional de Valores (CNV) cuando se publicó la página. Se actualizan solo al publicar: un balance que salió después no está.",
  LIMITES_VALOR[2]!,
  "Los balances del año vienen acumulados. Para sacar los últimos 4 trimestres se suma lo que va del año al año pasado entero, y se le resta lo mismo del año pasado, todo en la misma plata. Si una empresa corrigió un balance, vale el último que presentó.",
  "Las empresas que llevan sus cuentas en dólares las presentan en pesos. Las volvimos a dólares con el dólar oficial mayorista: es una cuenta aproximada, y puede diferir algunos puntos de lo que informa la empresa.",
  "«Lo que ganó» y «lo que tiene» son la parte de los dueños de la empresa, sin la de los otros socios de sus controladas.",
  "Antes de publicar se controla que las cuentas cierren: que los totales sumen, que las acciones coincidan y que los trimestres se puedan comparar. La cifra que no pasa queda vacía, con el motivo.",
];
