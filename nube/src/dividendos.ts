/** Lo que cada empresa les pagó a sus dueños mientras se la tenía, y cuánto rinde la acción contándolo. Sin nada de pantalla: se prueba contra valores hechos a mano. */
import type { Celda } from "./analisis.ts";
import { sumarDias, valorAl } from "./cuentas.ts";
import * as f from "./formato.ts";
import type { Dividendos, Pago } from "./informes.ts";
import type { Serie } from "./splits.ts";

export interface Repartido {
  /** Se compró al cierre de `desde`: un pago de ese mismo día ya no se cobraba. Uno del día `hasta`, sí. */
  desde: string; hasta: string; pagos: readonly Pago[];
  /** Por acción, cada pago llevado a plata de hoy con la inflación. */ total: number;
  /** Lo mismo, repartido por año, como fracción del precio de hoy. */ porAnio: number;
  /** Falso si puede faltar algún pago: `total` es entonces lo que sí encontramos, y no un dato completo. */ confirmado: boolean; motivo: string;
}
const DIA = 86_400_000;
export function repartio(d: Dividendos | undefined, desde: string, hasta: string, precio: number, cer: Serie): Repartido {
  const pagos = (d?.pagos ?? []).filter((p) => p.fecha > desde && p.fecha <= hasta), hoy = valorAl(cer, hasta), enHoy = pagos.map((p) => { const x = valorAl(cer, p.fecha); return hoy && x ? p.pesos * hoy / x : NaN; }), total = enHoy.reduce((a, x) => a + x, 0);
  const sabe = !Number.isNaN(total), confirmado = !!d && sabe && desde >= d.desde;
  return { desde, hasta, pagos, total: sabe ? total : 0, porAnio: sabe ? total / precio / ((Date.parse(hasta) - Date.parse(desde)) / (365.25 * DIA)) : 0, confirmado, motivo: confirmado ? "" : !d ? "no pudimos traer sus pagos" : `${d.motivo}${sabe && d.desde > desde && d.desde < hasta ? `. Desde el ${f.dia(d.desde)} sí los tenemos todos` : ""}` };
}
/** Cuántas veces se multiplica la cantidad de acciones si cada dividendo se usa para comprar más, al precio de ese día. */
export const reinvertido = (pagos: readonly Pago[], serie: Serie) => pagos.reduce((a, p) => a * (1 + p.pesos / valorAl(serie, p.fecha)!), 1);
/** Los días que puede faltar el dólar de la bolsa. Con más, no se sabe. */
const VENCE = 10;
/** Cuántas veces se multiplicó el dólar de la bolsa. null si no llega a alguna de las dos fechas. */
export function cuantoElDolar(ccl: Serie, desde: string, hasta: string): number | null {
  const al = (dia: string) => { const v = valorAl(ccl, dia), ultima = ccl.fechas.findLast((x) => x <= dia); return v && ultima! >= sumarDias(dia, -VENCE) ? v : null; }, a = al(desde), b = al(hasta);
  return a && b ? b / a : null;
}
/** Lo que se ve. Sin confirmar no es un cero, y se dice. */
export const porAnioDe = (r: Repartido | null | undefined): Celda => { if (!r?.confirmado) return { texto: "sin confirmar", valor: null }; const v = Math.round(r.porAnio * 1000) / 10; return { texto: r.pagos.length ? f.pct(v) : "no pagó", valor: v, decimales: 1 }; };
export const periodoDe = (r: Repartido) => `Del ${f.dia(r.desde)} al ${f.dia(r.hasta)}`;
export const LIMITES_DIVIDENDOS: readonly string[] = [
  "Los dividendos son los que se pagaron dentro del período, por su fecha de pago. Salen de los formularios que cada empresa presenta en la Comisión Nacional de Valores y, si ahí falta alguno, de sus avisos ante la SEC. Son montos sin descontar impuestos.",
  "«Por año» es todo lo que pagó en el período, llevado a plata de hoy, dividido por los años y por el precio de hoy.",
  "Donde dice «sin confirmar», sabemos o sospechamos que hubo un pago que no pudimos leer: algunas empresas avisan solo con un archivo adjunto. No quiere decir que no haya pagado.",
  "«Con dividendos» supone que con cada pago se compran más acciones al precio de ese día, sin comisiones ni impuestos. Los pagos en dólares o en bonos se pasan a pesos con el dólar de la bolsa.",
  "Si una empresa entregó acciones de regalo, eso no es un dividendo en plata y no se suma: las divisiones de acciones ya están corregidas en los precios.",
];
