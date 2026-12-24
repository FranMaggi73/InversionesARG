/** Las cuentas de las letras, sin nada de pantalla. Cada una se prueba contra valores hechos a mano. */
import { sumarDias } from "../cuentas.ts";
import type { Condicion } from "./condiciones.ts";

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
