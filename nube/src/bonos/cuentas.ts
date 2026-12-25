/** Las cuentas de una compra de bonos, sin nada de pantalla. */
import * as f from "../formato.ts";
import { porCobrar, type Bono, type Pago } from "./condiciones.ts";
import type { Precios } from "./datos.ts";

export const nDolar = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Con centavos hasta 20 dólares; más arriba, enteros. */
export const dolares = (v: number) => `US$\u00a0${v < 20 ? nDolar.format(v) : v < 1e6 ? f.entero(v) : `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(v / 1e6)} millones`}`;

export interface Cuenta { /** Dólares que valen hoy los pesos puestos. */ hoy: number; pagos: Pago[]; intereses: number; capital: number; total: number }
/** Lo que se compra con `monto` pesos, y lo que promete pagar. Los precios son cada 100 de capital original. */
export function cuenta(b: Bono, monto: number, p: Precios): Cuenta {
  const veces = monto / p.pesos[b.ticker]!, pagos = porCobrar(b.vence, p.dia).map((x) => ({ fecha: x.fecha, interes: x.interes * veces, capital: x.capital * veces }));
  const suma = (q: "interes" | "capital") => pagos.reduce((a, x) => a + x[q], 0), intereses = suma("interes"), capital = suma("capital");
  return { hoy: monto / p.dolar, pagos, intereses, capital, total: intereses + capital };
}

const DIA = 86_400_000;
/**
 * El rendimiento por año, como fracción, si se cobra cada pago en su fecha: la tasa con la que esos pagos valen hoy lo que se
 * pone (TIR efectiva anual, con años de 365 días). null si no hay pagos.
 */
export function rendimiento({ hoy, pagos }: Pick<Cuenta, "hoy" | "pagos">, dia: string): number | null {
  if (!pagos.length || !(hoy > 0)) return null;
  const vale = (r: number) => pagos.reduce((a, p) => a + (p.interes + p.capital) / (1 + r) ** ((Date.parse(p.fecha) - Date.parse(dia)) / DIA / 365), 0);
  let menos = -0.99, mas = 100;
  for (let i = 0; i < 100; i++) { const r = (menos + mas) / 2; if (vale(r) > hoy) menos = r; else mas = r; }
  return (menos + mas) / 2;
}
type Cobros = Pick<Cuenta, "hoy" | "pagos">;
const enAnios = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DIA / 365;
/** Lo que valen los pagos que quedan después de `dia`, si se les pide `tasa` por año. */
const valen = (pagos: Pago[], dia: string, tasa: number) => pagos.reduce((a, p) => (p.fecha > dia ? a + (p.interes + p.capital) / (1 + tasa) ** enAnios(dia, p.fecha) : a), 0);
/** Cuánto baja el precio, como fracción, si el rendimiento que pide la gente sube un punto (duración modificada). También los años que se tarda, en promedio, en cobrar. */
export function duracion({ hoy, pagos }: Cobros, dia: string, tasa: number): { anios: number; porPunto: number } {
  const anios = pagos.reduce((a, p) => a + enAnios(dia, p.fecha) * (p.interes + p.capital) / (1 + tasa) ** enAnios(dia, p.fecha), 0) / hoy;
  return { anios, porPunto: anios / (1 + tasa) / 100 };
}
/** Vender dentro de unos años, si para entonces se pide `tasa`: lo cobrado más el precio de ese día, contra lo puesto. Fracción, en dólares. */
export function vendiendoEn({ hoy, pagos }: Cobros, dia: string, anios: number, tasa: number): number {
  const fin = new Date(Date.parse(dia) + Math.round(anios * 365) * DIA).toISOString().slice(0, 10), cobrado = pagos.reduce((a, p) => (p.fecha <= fin ? a + p.interes + p.capital : a), 0);
  return (cobrado + valen(pagos, fin, tasa)) / hoy - 1;
}
/** Con qué pago se junta lo que se puso, sin contar nada más. null si ni con todos alcanza. */
export function recupera({ hoy, pagos }: Pick<Cuenta, "hoy" | "pagos">): string | null {
  let suma = 0;
  return pagos.find((p) => (suma += p.interes + p.capital) >= hoy)?.fecha ?? null;
}
