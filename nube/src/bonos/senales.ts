/** Las señales de un bono: las mismas reglas para los diez. Todo en dólares. */
import { redondo } from "../analisis.ts";
import { sumarDias, valorAl } from "../cuentas.ts";
import * as f from "../formato.ts";
import { ordenar, type Senal } from "../senales.ts";
import type { Serie } from "../splits.ts";
import { corte, pagos, type Bono, type Momento } from "./condiciones.ts";
import { cuenta, duracion, recupera, rendimiento, vendiendoEn, type Cuenta } from "./cuentas.ts";
import type { Precios } from "./datos.ts";

export const REGLAS_BONOS: readonly [string, string][] = [
  ["Riesgo de no pago", "Siempre en contra: el Estado argentino dejó de pagar estos bonos en 2020, y también antes."],
  ["Rendimiento por año, si pagan todo", "En contra con 15 % o más: es lo que la gente pide cuando desconfía. A favor con 8 % o menos. En el medio, neutra."],
  ["Cuánto baja el precio si el rendimiento que se pide sube 1 punto", "En contra si baja más de 5 %. A favor si baja menos de 3 %."],
  ["Cómo viene en 12 meses, en dólares y con los pagos cobrados", "En contra si perdió más de 10 %. A favor si ganó más de 10 %."],
  ["Peor caída, en dólares y con los pagos cobrados", "En contra si bajó más de la mitad. A favor si bajó menos de un cuarto."],
  ["Cuándo juntás lo que pusiste", "En contra si faltan más de 5 años de pagos. A favor si faltan menos de 3."],
];
export interface PerfilBono { tir: number | null; anios: number | null; porPunto: number | null; precio: number; debe: number; tres: number | null; seis: number | null; doce: number | null; vuelve: string | null; senales: Senal[]; c: Cuenta }
/** Lo que cambió entre dos días, sumando los pagos cobrados en el medio. */
export function conPagos(b: Bono, s: Serie, desde: string, hoy: { dia: string; precio: number }): number | null {
  const antes = s.fechas[0]! <= desde ? valorAl(s, desde) : null;
  return antes ? (hoy.precio + pagos(b.vence).filter((x) => corte(x.fecha) > desde && corte(x.fecha) <= hoy.dia).reduce((a, x) => a + x.interes + x.capital, 0)) / antes - 1 : null;
}
export function perfilBono(b: Bono, p: Precios, historia: Serie, x: Momento | null): PerfilBono {
  const c = cuenta(b, 100_000, p), tir = rendimiento(c, p.dia), d = tir === null ? null : duracion(c, p.dia, tir), precio = p.pesos[b.ticker]! / p.dolar, hoy = { dia: p.dia, precio }, hace = (n: number) => conPagos(b, historia, sumarDias(p.dia, -n), hoy), doce = hace(365), vuelve = recupera(c), s: Senal[] = [];
  const lado = (malo: boolean, bueno: boolean): Senal["lado"] => (malo ? "en contra" : bueno ? "a favor" : "neutra"), pct = (v: number) => ({ cifra: redondo(v), decimales: 1, unidad: "%" });
  s.push({ senal: "Puede no pagar", lado: "en contra", cifra: 2020, decimales: 0, unidad: "año", dato: "en 2020 el Estado dejó de pagar sus bonos en dólares y los cambió por otros", periodo: "Último incumplimiento", fecha: "2020-09-04", porque: "Es el riesgo más grande de un bono argentino: si vuelve a pasar, se pierde una parte y se espera más.", peso: 1 });
  if (tir !== null) s.push({ senal: tir >= 0.15 ? "Cuidado: rinde mucho porque la gente desconfía" : tir <= 0.08 ? "Rinde poco porque la gente confía más" : "Rinde lo intermedio", lado: lado(tir >= 0.15, tir <= 0.08), ...pct(tir), dato: `rinde ${f.pct(redondo(tir))} por año en dólares, solo si paga todo`, periodo: "Desde hoy hasta el último pago", fecha: p.dia, porque: "Es lo que pide la gente por prestarle al Estado. Cuanto más alto, más riesgo ve.", peso: 2 });
  if (doce !== null) s.push({ senal: doce < -0.1 ? "Cuidado: viene perdiendo" : doce > 0.1 ? "Viene ganando" : "Viene parecido", lado: lado(doce < -0.1, doce > 0.1), ...pct(doce), dato: `${doce < 0 ? "perdió" : "ganó"} ${f.pct(Math.abs(redondo(doce)))} en dólares en 12 meses, con los pagos cobrados`, periodo: "Últimos 12 meses", fecha: p.dia, porque: "Muestra para dónde viene el precio, no qué va a hacer.", peso: 3 });
  if (d) s.push({ senal: d.porPunto > 0.05 ? "Muy sensible si la gente pide más rendimiento" : d.porPunto < 0.03 ? "Poco sensible si la gente pide más rendimiento" : "Sensible si la gente pide más rendimiento", lado: lado(d.porPunto > 0.05, d.porPunto < 0.03), ...pct(d.porPunto), dato: `su precio baja unos ${f.pct(redondo(d.porPunto))} por cada punto que suba el rendimiento que se pide`, periodo: "Al precio de hoy", fecha: p.dia, porque: "Importa si vas a vender antes del final: los más largos se mueven más.", peso: 4 });
  if (vuelve) { const n = (Date.parse(vuelve) - Date.parse(p.dia)) / 86_400_000 / 365.25; s.push({ senal: n > 5 ? "Tarda en devolverte lo que pusiste" : n < 3 ? "Te devuelve pronto lo que pusiste" : "Te devuelve en un plazo intermedio", lado: lado(n > 5, n < 3), cifra: Math.round(n * 10) / 10, decimales: 1, unidad: "años", dato: `juntás los dólares que pusiste en ${f.mes(vuelve)}, si paga todo`, periodo: "Desde hoy", fecha: p.dia, porque: "Cuanto antes los juntás, menos dependés de que siga pagando.", peso: 5 }); }
  if (x) s.push({ senal: x.queda < 0.5 ? "Llegó a caer más de la mitad" : x.queda > 0.75 ? "Sus caídas fueron más chicas" : "Tuvo caídas fuertes", lado: lado(x.queda < 0.5, x.queda > 0.75), ...pct(1 - x.queda), dato: `en el peor momento bajó ${f.pct(redondo(1 - x.queda))}, entre ${f.mes(x.compra)} y ${f.mes(x.fondo)}`, periodo: `De ${f.mes(historia.fechas[0]!)} a ${f.mes(historia.fechas.at(-1)!)}`, fecha: x.fondo, porque: "Es lo que perdió quien compró en el peor día y tuvo que vender en el otro.", peso: 6 });
  return { tir, anios: d?.anios ?? null, porPunto: d?.porPunto ?? null, precio, debe: 100 - pagos(b.vence).filter((y) => corte(y.fecha) <= p.dia).reduce((a, y) => a + y.capital, 0), tres: hace(91), seis: hace(182), doce, vuelve, senales: ordenar(s), c };
}
/** Plazos y cambios que se prueban si se vende antes. */
export const VENTAS = { anios: [0.5, 1, 5], saltos: [-5, -2, 0, 2, 5, 10, 20] } as const;
export const vender = (x: PerfilBono, dia: string, anios: number, salto: number): number | null => (x.tir !== null && x.tir + salto / 100 > 0 ? vendiendoEn(x.c, dia, anios, x.tir + salto / 100) : null);
