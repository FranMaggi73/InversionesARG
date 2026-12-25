/**
 * Los dividendos que pagó cada empresa, según los formularios que presenta en la CNV. No pide nada y no tiene ninguna cifra escrita.
 *
 * No todas presentan siempre el formulario: algunas avisan solo con un PDF. Por eso cada lista se controla con la de Yahoo, que no es
 * oficial y no se publica: si ahí figura un pago que no encontramos, o un formulario no se puede leer, la lista queda confirmada recién
 * desde el día siguiente. Lo anterior no es un cero: es algo que no sabemos.
 */
import { sumarDias, valorAl } from "../src/cuentas.ts";
import type { Dividendos, Pago } from "../src/informes.ts";
import { CONFIRMADOS, type Serie } from "../src/splits.ts";
import { MONEDA, TIPO, type Aviso, type Formulario } from "./fichas.ts";

export interface Pagado { presentado: string; numero: string; enlace: string; f: Formulario | null }
/** Un pago, según el control: el día en que la acción deja de tener derecho a cobrarlo y cuánto por acción. */
export type Control = readonly [corte: string, porAccion: number];
export interface Entrada { ticker: string; formularios: readonly Pagado[]; /** Los avisos que hablan de dividendos y no son el formulario. */ avisos: readonly Aviso[]; control: readonly Control[]; /** Los que se comprobaron en otro documento oficial. */ otros?: readonly (Pago & { corte: string })[];
  /** Cuántas acciones había ese día, y el valor nominal de cada una. null si no se sabe. */ acciones: (dia: string) => number | null; nominal: (dia: string) => number | null; /** El dólar de la bolsa. */ dolar: Serie; hasta: string }

const cerca = (a: number, b: number, margen: number) => Math.abs(a / b - 1) <= margen;
/** En cuántas partes se dividió después cada acción de ese día. */
export const divisiones = (ticker: string, dia: string, hasta: string) => CONFIRMADOS.filter((s) => s.ticker === ticker && s.fecha > dia && s.fecha <= hasta).reduce((a, s) => a * s.proporcion, 1);
/** Se cobra unos días después del corte. */
const seCobra = (corte: string, paga: string) => paga >= sumarDias(corte, -5) && paga <= sumarDias(corte, 25);

/** Lo que se pagó por acción, en pesos de ese día. El formulario trae el total y el porcentaje, y a veces uno de los dos está mal: vale el que coincide con el otro o con el control. */
export function porAccion({ f }: Pagado, dia: string, acciones: number | null, nominal: number | null, dolar: Serie, control: number | null): { pesos: number; en?: "dólares" | "especie" } | null {
  if (!f) return null;
  const filas = f.tipo.map((tipo, i) => ({ tipo, moneda: f.moneda[i], monto: f.monto[i] ?? null, porcentaje: f.porcentaje[i] ?? null })).filter((x) => x.tipo !== TIPO.acciones), sumadas: { pesos: number; en?: "dólares" | "especie" }[] = [];
  for (const x of filas) {
    const d = x.moneda === MONEDA.pesos ? 1 : x.moneda === MONEDA.dolares ? valorAl(dolar, dia) : null, margen = d === 1 ? 0.03 : 0.12;
    if (!d) return null;
    const total = x.monto !== null && acciones ? x.monto / acciones * d : null, dePorcentaje = x.porcentaje === null || !nominal ? [] : [x.porcentaje / 100 * nominal, x.porcentaje].map((v) => v * d);
    const todos = [...(total ? [total] : []), ...dePorcentaje], v = todos.find((y) => control !== null && cerca(y, control, margen)) ?? (total && dePorcentaje.some((y) => cerca(y, total, 0.03)) ? total : filas.length > 1 && total ? total : null);
    if (v === null || v === undefined) return null;
    const en = x.tipo === TIPO.especie ? "especie" : d === 1 ? undefined : "dólares";
    sumadas.push({ pesos: v, ...(en && { en }) });
    if (control !== null && cerca(v, control, margen)) return sumadas.at(-1)!;
  }
  if (!sumadas.length) return null;
  const pesos = sumadas.reduce((a, x) => a + x.pesos, 0), en = sumadas.find((x) => x.en)?.en;
  return sumadas.length === 1 || (control !== null && cerca(pesos, control, 0.12)) ? { pesos, ...(en && { en }) } : null;
}

const HABLA = /(AVISO|PAGO|PUESTA A DISPOSICI|DISTRIBUCI).*DIVIDENDO|DIVIDENDO.*(PAGO|DISPOSICI)/i, NO_ES = /ACCIONES|SUBSIDIARIA|COBRO|PROPUESTA|IMPUEST|RETENCI|ACLARA|COMPLEMENTA|TIPO DE CAMBIO|PROHIBI|ACTA|CONVOCA|ASAMBLEA|MORATORIA/i;
/** La lista de una empresa. Va al revés de lo común: primero se busca qué no se pudo explicar, y lo confirmado empieza después. */
export function listar(e: Entrada): Dividendos {
  const pagos: (Pago & { presentado: string })[] = [], dudas: [dia: string, motivo: string][] = [], controles = e.control.map(([corte, v]) => ({ corte, v, usado: false }));
  for (const o of e.otros ?? []) { const { corte, ...pago } = o; pagos.push({ ...pago, presentado: "" }); for (const c of controles) if (c.corte === corte) c.usado = true; }
  for (const x of [...e.formularios].sort((a, b) => a.presentado.localeCompare(b.presentado) || Number(a.numero) - Number(b.numero))) {
    const paga = x.f?.paga;
    if (x.f && x.f.tipo.every((t) => t === TIPO.acciones)) continue;
    if (!x.f || !paga) { if (!pagos.some((p) => p.fecha >= sumarDias(x.presentado, -5) && p.fecha <= sumarDias(x.presentado, 40))) dudas.push([x.presentado, "un formulario de pago no trae el monto cargado: está solo en un PDF"]); continue; }
    if (paga > e.hasta) continue;
    const partes = divisiones(e.ticker, paga, e.hasta), acciones = e.acciones(paga), nominal = e.nominal(paga);
    // El control a veces ya cuenta las divisiones y a veces no
    const suyos = controles.filter((c) => seCobra(c.corte, paga)), intentos = [...suyos.flatMap((c) => [c.v * partes, c.v]), null], lecturas = intentos.map((v) => porAccion(x, paga, acciones, nominal, e.dolar, v)), visto = lecturas.find((v) => v), firme = !!lecturas.at(-1);
    if (!visto) { dudas.push([paga, "un formulario de pago trae un monto que no coincide con las acciones que había"]); continue; }
    const pago = { fecha: paga, pesos: visto.pesos / partes, ...(visto.en && { en: visto.en }), numero: x.numero, enlace: x.enlace, presentado: x.presentado };
    // Si el monto y el porcentaje del formulario coinciden entre sí, valen aunque el control diga otro monto para ese pago
    for (const c of suyos) if ((firme && suyos.length === 1) || [c.v, c.v * partes].some((v) => cerca(v, visto.pesos, visto.en === "dólares" ? 0.12 : 0.03))) c.usado = true;
    // Una corrección repite el mismo pago: vale la última
    const antes = pagos.findIndex((p) => Math.abs(Date.parse(p.fecha) - Date.parse(paga)) <= 3 * 86_400_000 && cerca(p.pesos, pago.pesos, 0.05));
    if (antes < 0) pagos.push(pago); else pagos[antes] = pago;
  }
  for (const c of controles) if (!c.usado && c.corte <= e.hasta) dudas.push([c.corte, "hubo un pago del que no encontramos el formulario con el monto"]);
  for (const a of e.avisos) if (HABLA.test(a.que) && !NO_ES.test(a.que) && !pagos.some((p) => p.fecha >= sumarDias(a.fecha, -10) && p.fecha <= sumarDias(a.fecha, 75)) && a.fecha < sumarDias(e.hasta, -30)) dudas.push([a.fecha, "avisó un pago y no encontramos el formulario con el monto"]);
  const [dia, motivo] = dudas.sort(([a], [b]) => b.localeCompare(a))[0] ?? [];
  return { desde: dia ? sumarDias(dia, 1) : "", ...(motivo && { motivo }), pagos: pagos.map(({ presentado: _, ...p }) => ({ ...p, pesos: Number(p.pesos.toPrecision(8)) })).sort((a, b) => a.fecha.localeCompare(b.fecha)) };
}

const INGLES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/**
 * Busca en un aviso ante la SEC, en inglés, el monto por acción del control y el día en que se paga. Vale solo si están los dos: el monto que
 * se publica es el del aviso.
 */
export function enAviso(texto: string, [corte, v]: Control): { pesos: number; fecha: string } | null {
  if (!/dividend/i.test(texto)) return null;
  for (const m of texto.matchAll(/(?<![\d.,])\d{1,3}(?:,\d{3})*\.\d+(?![\d,])/g)) {
    const n = Number(m[0].replace(/,/g, "")), escala = [1, 100].find((k) => cerca(n / k, v, 0.004)), alrededor = texto.slice(Math.max(0, m.index - 2500), m.index + 2500);
    if (!escala || !/dividend/i.test(alrededor) || (escala === 100 && !/^\s*%/.test(texto.slice(m.index + m[0].length)))) continue;
    for (const [, mes, dia, anio] of alrededor.matchAll(/(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:\s*(?:st|nd|rd|th))?\s*,?\s*(\d{4})/gi)) {
      const fecha = `${anio}-${String(INGLES.indexOf(mes!.toLowerCase()) + 1).padStart(2, "0")}-${dia!.padStart(2, "0")}`;
      if (fecha > corte && fecha <= sumarDias(corte, 20)) return { pesos: n / escala, fecha };
    }
  }
  return null;
}
