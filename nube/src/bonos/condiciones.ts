/** Qué prometió el Estado en cada bono, y las cuentas de sus pagos. Todo es cada 100 dólares de capital original, como los precios de la bolsa. */
import { sumarDias } from "../cuentas.ts";

export const DECRETO = "https://www.argentina.gob.ar/normativa/nacional/norma-341150/texto";
/** Las condiciones de los de ley argentina: Decreto 676/2020, anexo IV (15/08/2020). */
export const ANEXO_LOCAL = "https://www.argentina.gob.ar/normativa/341150_dec676-4_pdf/archivo";
/** El prospecto de los de ley de Nueva York, anexo I del mismo decreto, páginas S-64 a S-69 (76 a 81 del archivo). */
export const PROSPECTO = "https://www.argentina.gob.ar/normativa/341150_dec676-1_pdf/archivo";

export type Vence = "2029" | "2030" | "2035" | "2038" | "2041";
export interface Bono { ticker: string; vence: Vence; ley: "argentina" | "Nueva York" }
export const BONOS: readonly Bono[] = (["2029", "2030", "2035", "2038", "2041"] as const).flatMap((vence): Bono[] => [
  { ticker: `${vence === "2038" ? "AE" : "AL"}${vence.slice(2)}`, vence, ley: "argentina" }, { ticker: `GD${vence.slice(2)}`, vence, ley: "Nueva York" }]);
export const bono = (ticker: string) => BONOS.find((b) => b.ticker === ticker)!;

/** `tasas`: % anual desde esa fecha. `cuotas`: en cuántas partes devuelve el capital, desde `primera`, cada 9 de enero y 9 de julio. */
interface Condiciones { tasas: [desde: string, anual: number][]; primera: string; cuotas: number[] }
const iguales = (n: number) => Array.from({ length: n }, () => 100 / n), EMISION = "2020-09-04";
/** Las dos leyes tienen las mismas tasas, cuotas y fechas. */
export const CONDICIONES: Record<Vence, Condiciones> = {
  2029: { tasas: [[EMISION, 1]], primera: "2025-01-09", cuotas: iguales(10) },
  2030: { tasas: [[EMISION, 0.125], ["2021-07-09", 0.5], ["2023-07-09", 0.75], ["2027-07-09", 1.75]], primera: "2024-07-09", cuotas: [4, ...Array.from({ length: 12 }, () => 8)] },
  2035: { tasas: [[EMISION, 0.125], ["2021-07-09", 1.125], ["2022-07-09", 1.5], ["2023-07-09", 3.625], ["2024-07-09", 4.125], ["2027-07-09", 4.75], ["2028-07-09", 5]], primera: "2031-01-09", cuotas: iguales(10) },
  2038: { tasas: [[EMISION, 0.125], ["2021-07-09", 2], ["2022-07-09", 3.875], ["2023-07-09", 4.25], ["2024-07-09", 5]], primera: "2027-07-09", cuotas: iguales(22) },
  2041: { tasas: [[EMISION, 0.125], ["2021-07-09", 2.5], ["2022-07-09", 3.5], ["2029-07-09", 4.875]], primera: "2028-01-09", cuotas: iguales(28) },
};

export interface Pago { fecha: string; interes: number; capital: number }
/** Todos los pagos prometidos desde la emisión. Años de 360 días y meses de 30: el primer período tiene 305 días y los demás, 180. */
export function pagos(vence: Vence): Pago[] {
  const { tasas, primera, cuotas } = CONDICIONES[vence], r: Pago[] = [];
  for (let desde = EMISION, fecha = "2021-07-09", debe = 100, n = 0; n < cuotas.length;) {
    const anual = tasas.findLast(([d]) => d <= desde)![1], capital = fecha >= primera ? cuotas[n++]! : 0;
    r.push({ fecha, interes: debe * anual / 100 * (desde === EMISION ? 305 : 180) / 360, capital });
    debe -= capital;
    desde = fecha;
    fecha = fecha.slice(5, 7) === "01" ? `${fecha.slice(0, 4)}-07-09` : `${Number(fecha.slice(0, 4)) + 1}-01-09`;
  }
  return r;
}

const habil = (iso: string) => ![0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay()) && iso.slice(5) !== "07-09";
/**
 * Primera rueda en que el precio ya no incluye el pago: quien compra desde ese día no lo cobra. Se entrega un día hábil
 * después de comprar (dos, hasta mayo de 2024). El 9 de julio es feriado; otro feriado pegado podría adelantarlo.
 */
export function corte(pago: string): string {
  let d = pago;
  while (!habil(d)) d = sumarDias(d, 1);
  for (let faltan = pago < "2024-05-27" ? 2 : 1; faltan;) { d = sumarDias(d, -1); if (habil(d)) faltan--; }
  return d;
}
/** Lo que falta cobrar si se compra al precio del día `dia`. */
export const porCobrar = (vence: Vence, dia: string) => pagos(vence).filter((p) => corte(p.fecha) > dia);
export const total = (p: Pago[]) => p.reduce((a, x) => a + x.interes + x.capital, 0);

/** Por año, para no mostrar treinta renglones. */
export function porAnio(p: Pago[]): { anio: string; interes: number; capital: number }[] {
  const r = new Map<string, { anio: string; interes: number; capital: number }>();
  for (const x of p) {
    const anio = x.fecha.slice(0, 4), a = r.get(anio) ?? { anio, interes: 0, capital: 0 };
    r.set(anio, { anio, interes: a.interes + x.interes, capital: a.capital + x.capital });
  }
  return [...r.values()];
}

export interface Momento { compra: string; fondo: string; vuelta: string | null; /** De cada 1 puesto, cuánto quedaba. */ queda: number; /** De eso, cuánto ya se había cobrado. */ cobrado: number; fechas: string[]; /** Cuánto se tenía cada día por cada 1 puesto. */ valores: number[] }
/**
 * El peor par de días para comprar y vender: el precio de venta más los pagos cobrados en el medio, sobre lo pagado.
 * Así, el día que el bono paga y su precio baja no parece una pérdida.
 */
export function peorMomento(s: { fechas: string[]; cierres: number[] }, vence: Vence): Momento | null {
  const lista = pagos(vence).map((p) => ({ corte: corte(p.fecha), monto: p.interes + p.capital })), { fechas, cierres } = s;
  const cobrado = fechas.map((d) => lista.reduce((a, p) => (p.corte <= d ? a + p.monto : a), 0));
  let mejor = { compra: 0, fondo: 0, queda: 1 };
  for (let a = 0; a < cierres.length; a++) for (let b = a + 1; b < cierres.length; b++) {
    const queda = (cierres[b]! + cobrado[b]! - cobrado[a]!) / cierres[a]!;
    if (queda < mejor.queda) mejor = { compra: a, fondo: b, queda };
  }
  if (mejor.queda === 1) return null;
  const { compra, fondo, queda } = mejor, tiene = cierres.map((c, i) => (c + cobrado[i]! - cobrado[compra]!) / cierres[compra]!);
  const vuelta = tiene.findIndex((v, i) => i > fondo && v >= 1), fin = vuelta < 0 ? tiene.length - 1 : vuelta;
  return { compra: fechas[compra]!, fondo: fechas[fondo]!, vuelta: vuelta < 0 ? null : fechas[vuelta]!, queda, cobrado: (cobrado[fondo]! - cobrado[compra]!) / cierres[compra]!, fechas: fechas.slice(compra, fin + 1), valores: tiene.slice(compra, fin + 1) };
}
