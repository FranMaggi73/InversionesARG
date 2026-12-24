/** Las cuentas de las letras, sin nada de pantalla. Cada una se prueba contra valores hechos a mano. */
import { sumarDias } from "../cuentas.ts";
import * as f from "../formato.ts";
import { CONDICIONES, type Condicion } from "./condiciones.ts";
import type { Datos } from "./precios.ts";

const DIA = 86_400_000;
export const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DIA);

/**
 * Días con meses de 30 y años de 360, como dice la norma. Un vencimiento el 31 cuenta como 31, salvo que se haya
 * emitido un 30 o un 31: es la versión que coincide con los precios oficiales del T31Y7 (README).
 */
export function dias360(desde: string, hasta: string): number {
  const [a, m, d] = desde.split("-").map(Number) as [number, number, number], [A, M, D] = hasta.split("-").map(Number) as [number, number, number], d1 = Math.min(d, 30);
  return (A - a) * 360 + (M - m) * 30 + (D === 31 && d1 === 30 ? 30 : D) - d1;
}
/** Lo que paga al final por cada $ 100 de letra: capital más intereses, todo junto. */
export const pagoFinal = (c: Pick<Condicion, "emision" | "vence" | "tem">) => 100 * (1 + c.tem / 100) ** (dias360(c.emision, c.vence) / 30);

/** Pongo `monto` con la comisión incluida y espero hasta el final. `precio` y `pago`, por cada $ 100; `comision`, en %. */
export const cobro = (monto: number, precio: number, pago: number, comision: number) => monto / (1 + comision / 100) / precio * pago;
/** Un solo plazo fijo, a tasa nominal anual en %, por los mismos días. */
export const unPlazoFijo = (monto: number, tasa: number, dias: number) => monto * (1 + tasa / 100 * dias / 365);

/** El interés por mes, como fracción, que deja una letra comprada a `precio`. */
export const interesMensual = (precio: number, pago: number, desde: string, vence: string) => (pago / precio) ** (30 / Math.max(1, dias360(desde, vence))) - 1;
/** Lo que valdría la letra ese día, por cada $ 100, si el mercado pidiera `interes` por mes. */
export const precioCon = (interes: number, pago: number, desde: string, vence: string) => pago / (1 + interes) ** (Math.max(1, dias360(desde, vence)) / 30);
/** Compro y vendo enseguida, con comisión las dos veces. */
export const venta = (monto: number, precio: number, nuevo: number, comision: number) => cobro(monto, precio, nuevo, comision) * (1 - comision / 100);

/** Cuánto pueden aumentar los precios sin que se pierda poder de compra: en total y por mes, como fracción. */
export function empate(monto: number, cobrado: number, dias: number) {
  const total = cobrado / monto - 1;
  return { total, mensual: (1 + total) ** (365 / 12 / dias) - 1 };
}

/** Una compra se completa el día hábil siguiente; si la letra vence ahí o antes, ya no tiene sentido mostrarla. No mira feriados. */
export function seCompra(hoy: string, vence: string): boolean {
  let d = sumarDias(hoy, 1);
  while ([0, 6].includes(new Date(d).getUTCDay())) d = sumarDias(d, 1);
  return d < vence;
}
/** Las que se pueden comprar hoy y tienen precio, por fecha de vencimiento. */
export const vigentes = (datos: Datos, hoy: string) => CONDICIONES.filter((c) => datos.precios[c.codigo] && seCompra(hoy, c.vence)).sort((a, b) => (a.vence < b.vence ? -1 : 1));
/** Todo lo que se dice de una letra sale de acá. */
export function cuenta(c: Condicion, datos: Datos, monto: number, comision: number) {
  const { precio, negociada } = datos.precios[c.codigo]!, pago = pagoFinal(c), d = diasEntre(datos.dia, c.vence), cobra = cobro(monto, precio, pago, comision);
  return { precio, negociada, pago, d, cobra, sinComision: cobro(monto, precio, pago, 0), plazo: datos.tasa && unPlazoFijo(monto, datos.tasa.valor, d) };
}
/** Compro y la vendo enseguida, si por mes piden 1 punto más o 1 punto menos de interés. */
export function siCambia(c: Condicion, datos: Datos, monto: number, comision: number): [sube: number, baja: number] {
  const { precio, pago } = cuenta(c, datos, monto, comision), i = interesMensual(precio, pago, datos.dia, c.vence);
  return [0.01, -0.01].map((k) => venta(monto, precio, precioCon(i + k, pago, datos.dia, c.vence), comision)) as [number, number];
}

export const enPesos = (v: number) => `$\u00a0${f.entero(v)}`;
/** "2027-01-29" → "29 de enero de 2027" */
export const largo = (iso: string) => `${Number(iso.slice(8))} de ${f.mes(iso)}`;
export const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;
export const tasaTexto = (v: number) => `${v.toLocaleString("es-AR", { maximumFractionDigits: 2 })}\u00a0%`;
/** La letra contra el plazo fijo, en plata. Menos de $ 1 cada $ 1.000 es casi lo mismo. */
export function comparar(monto: number, letra: number, plazo: number): string {
  const d = plazo - letra;
  return Math.abs(d) < monto / 1000 ? "casi lo mismo" : `${enPesos(Math.abs(d))} ${d > 0 ? "más" : "menos"}`;
}
