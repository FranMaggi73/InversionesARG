/**
 * Los dividendos que pagó cada empresa, según los formularios que presenta en la CNV. No pide nada y no tiene ninguna cifra escrita.
 *
 * No todas presentan siempre el formulario: algunas avisan solo con un PDF. Por eso cada lista se controla con la de Yahoo, que no es
 * oficial y no se publica: si ahí figura un pago que no encontramos, o un formulario no se puede leer, la lista queda confirmada recién
 * desde el día siguiente. Lo anterior no es un cero: es algo que no sabemos.
 */
import { sumarDias, valorAl } from "../src/cuentas.ts";
import type { Dividendos, Pago } from "../src/informes.ts";
import type { Serie } from "../src/splits.ts";
import { MONEDA, TIPO, type Aviso, type Formulario } from "./fichas.ts";
import { divisiones, igual, type Cambio } from "./trimestres.ts";

export interface Pagado { presentado: string; numero: string; enlace: string; f: Formulario | null }
/** Un pago, según el control: el día en que la acción deja de tener derecho a cobrarlo y cuánto por acción. */
export type Control = readonly [corte: string, porAccion: number];
export interface Entrada { ticker: string; formularios: readonly Pagado[]; /** Los avisos que hablan de dividendos y no son el formulario. */ avisos: readonly Aviso[]; control: readonly Control[]; /** Los que se comprobaron en otro documento oficial. */ otros?: readonly (Pago & { corte: string; parcial?: true })[];
  /** Cuántas acciones había ese día, y el valor nominal de cada una. null si no se sabe. */ acciones: (dia: string) => number | null; nominal: (dia: string) => number | null; /** Cuántas acciones hay hoy, y las veces que cambió esa cantidad además de las divisiones conocidas. */ hoy: number | null; cambios: readonly Cambio[]; /** El dólar de la bolsa. */ dolar: Serie; hasta: string }

const cerca = (a: number, b: number, margen: number) => Math.abs(a / b - 1) <= margen;
/**
 * Cómo llevar un pago de ese día a las acciones de hoy: `partes`, lo que también está descontado del precio; `todas`, además las acciones que se
 * emitieron. Son dos caminos si un cambio cayó entre el balance anterior al pago y el siguiente: ahí hay que ver cuál cierra.
 */
export function caminos({ ticker, cambios, hasta }: Pick<Entrada, "ticker" | "cambios" | "hasta">, dia: string): { partes: number; todas: number }[] {
  const conocidas = divisiones(ticker, dia, hasta), por = (v: readonly Cambio[]) => ({ partes: v.reduce((a, x) => (x.enPrecio ? a * x.veces : a), conocidas), todas: v.reduce((a, x) => a * x.veces, conocidas) });
  const despues = cambios.filter((x) => x.desde >= dia), enMedio = cambios.filter((x) => x.desde < dia && x.hasta > dia);
  return enMedio.length ? [por(despues), por([...enMedio, ...despues])] : [por(despues)];
}
/** Se cobra unos días después del corte. */
const seCobra = (corte: string, paga: string) => paga >= sumarDias(corte, -5) && paga <= sumarDias(corte, 25);

/** Lo que se pagó por acción, en pesos de ese día. El formulario trae el total y el porcentaje, y a veces uno de los dos está mal: vale el que coincide con el otro o con el control. */
export function porAccion({ f }: Pagado, dia: string, acciones: number | null, nominal: number | null, dolar: Serie, control: number | null): { pesos: number; en?: "dólares" | "especie"; /** Entre cuántas acciones se repartió, si el formulario trae el total en pesos. */ cobraron?: number } | null {
  if (!f) return null;
  const filas = f.tipo.map((tipo, i) => ({ tipo, moneda: f.moneda[i], monto: f.monto[i] ?? null, porcentaje: f.porcentaje[i] ?? null })).filter((x) => x.tipo !== TIPO.acciones), sumadas: { pesos: number; en?: "dólares" | "especie"; cobraron?: number }[] = [];
  let reconocido = -1;
  for (const x of filas) {
    const d = x.moneda === MONEDA.pesos ? 1 : x.moneda === MONEDA.dolares ? valorAl(dolar, dia) : null, margen = d === 1 ? 0.03 : 0.12;
    if (!d) return null;
    const total = x.monto !== null && acciones ? x.monto / acciones * d : null, dePorcentaje = x.porcentaje === null || !nominal ? [] : [x.porcentaje / 100 * nominal, x.porcentaje].map((v) => v * d);
    const todos = [...(total ? [total] : []), ...dePorcentaje], v = todos.find((y) => control !== null && cerca(y, control, margen)) ?? (total && dePorcentaje.some((y) => cerca(y, total, 0.03)) ? total : filas.length > 1 && total ? total : null);
    if (v === null || v === undefined) return null;
    const en = x.tipo === TIPO.especie ? "especie" : d === 1 ? undefined : "dólares";
    sumadas.push({ pesos: v, ...(en && { en }), ...(d === 1 && x.monto && { cobraron: x.monto / v }) });
    if (control !== null && cerca(v, control, margen)) reconocido = sumadas.length - 1;
  }
  if (!sumadas.length) return null;
  // Si todos los renglones valen lo mismo, se elegía en qué cobrar. Si no, son partes del mismo pago, y el control a veces trae una sola
  const uno = sumadas[reconocido];
  if (uno && sumadas.every((x) => cerca(x.pesos, uno.pesos, 0.25))) return uno;
  const pesos = sumadas.reduce((a, x) => a + x.pesos, 0), en = (sumadas.find((x) => x.en === "especie") ?? sumadas.find((x) => x.en))?.en, cobraron = sumadas.find((x) => x.cobraron)?.cobraron;
  return sumadas.length === 1 || uno || (control !== null && cerca(pesos, control, 0.12)) ? { pesos, ...(en && { en }), ...(cobraron && { cobraron }) } : null;
}

const NO_CIERRA = "la cantidad de acciones cambió después de un pago y no pudimos comprobar cuánto le toca a cada una de hoy";
const HABLA = /(AVISO|PAGO|PUESTA A DISPOSICI|DISTRIBUCI).*DIVIDENDO|DIVIDENDO.*(PAGO|DISPOSICI)/i, NO_ES = /ACCIONES|SUBSIDIARIA|COBRO|PROPUESTA|IMPUEST|RETENCI|ACLARA|COMPLEMENTA|TIPO DE CAMBIO|PROHIBI|ACTA|CONVOCA|ASAMBLEA|MORATORIA/i;
/** La lista de una empresa. Va al revés de lo común: primero se busca qué no se pudo explicar, y lo confirmado empieza después. */
export function listar(e: Entrada): Dividendos {
  const pagos: (Pago & { presentado: string })[] = [], dudas: [dia: string, motivo: string][] = [], controles = e.control.map(([corte, v]) => ({ corte, v, usado: false }));
  /** Las acciones de ese día, con los cambios que vinieron después, tienen que dar las de hoy. */
  const cierra = (n: number | null, todas: number) => !!n && !!e.hoy && igual(n * todas, e.hoy);
  for (const o of e.otros ?? []) { const { corte, parcial, ...pago } = o, v = caminos(e, pago.fecha), n = e.acciones(pago.fecha); for (const c of controles) if (c.corte === corte) c.usado = true; if (v.length > 1 || v[0]!.partes !== divisiones(e.ticker, pago.fecha, e.hasta) || !cierra(n, v[0]!.todas)) { dudas.push([pago.fecha, NO_CIERRA]); continue; } pagos.push({ ...pago, presentado: "" }); if (parcial) dudas.push([pago.fecha, "una parte de un pago se entregó en acciones de otra empresa y no está sumada"]); }
  for (const x of [...e.formularios].sort((a, b) => a.presentado.localeCompare(b.presentado) || Number(a.numero) - Number(b.numero))) {
    const paga = x.f?.paga;
    if (x.f && x.f.tipo.every((t) => t === TIPO.acciones)) continue;
    if (!x.f || !paga) { if (!pagos.some((p) => p.fecha >= sumarDias(x.presentado, -5) && p.fecha <= sumarDias(x.presentado, 40))) dudas.push([x.presentado, "un formulario de pago no trae el monto cargado: está solo en un PDF"]); continue; }
    if (paga > e.hasta) continue;
    const acciones = e.acciones(paga), nominal = e.nominal(paga), posibles = caminos(e, paga);
    // El control a veces ya cuenta las divisiones y a veces no
    const suyos = controles.filter((c) => seCobra(c.corte, paga)), escalas = [...new Set([...posibles.map((y) => y.partes), divisiones(e.ticker, paga, e.hasta), 1])], intentos = [...suyos.flatMap((c) => escalas.map((y) => c.v * y)), null], lecturas = intentos.map((v) => porAccion(x, paga, acciones, nominal, e.dolar, v)), visto = lecturas.find((v) => v), firme = !!lecturas.at(-1);
    if (!visto) { dudas.push([paga, "un formulario de pago trae un monto que no coincide con las acciones que había"]); continue; }
    // Las acciones que cobraron: las del formulario o, si no hubo cambios en esos meses, las del balance
    const camino = posibles.find((y) => cierra(visto.cobraron ?? null, y.todas) || (posibles.length === 1 && cierra(acciones, y.todas)));
    if (!camino) { dudas.push([paga, NO_CIERRA]); continue; }
    const { partes } = camino;
    const pago = { fecha: paga, pesos: visto.pesos / partes, ...(visto.en && { en: visto.en }), numero: x.numero, enlace: x.enlace, presentado: x.presentado };
    // Si el monto y el porcentaje del formulario coinciden entre sí, valen aunque el control diga otro monto para ese pago
    for (const c of suyos) if ((firme && suyos.length === 1) || (x.f.tipo.length > 1 && suyos.length === 1) || escalas.map((y) => c.v * y).some((v) => cerca(v, visto.pesos, visto.en === "dólares" ? 0.12 : 0.03))) c.usado = true;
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
const FECHA = "(January|February|March|April|May|June|July|August|September|October|November|December)\\s+(\\d{1,2})(?:\\s*(?:st|nd|rd|th))?\\s*,?\\s*(\\d{4})";
const enIso = (mes: string, dia: string, anio: string) => `${anio}-${String(INGLES.indexOf(mes.toLowerCase()) + 1).padStart(2, "0")}-${dia.padStart(2, "0")}`;
/** `parcial`: el aviso dice que otra parte se pagó de otra forma, y esa parte no está sumada. */
export interface Hallado { pesos: number; fecha: string; en?: "especie"; parcial?: true }
/**
 * Busca en un aviso ante la SEC, en inglés, cuánto se pagó y qué día. Puede estar por acción o como un total en pesos: ese se divide por las
 * acciones que dice el mismo aviso o, si no las dice, por las del balance. El control solo sirve para reconocerlo: el monto es el del aviso.
 */
export function enAviso(texto: string, c: Control, acciones: number | null = null, partes = 1): Hallado | null {
  if (!/dividend/i.test(texto)) return null;
  return deUna(texto, c) ?? delTotal(texto, c, acciones, partes);
}
/** Las mismas cifras, sin mirar dónde cae la coma: en los avisos el porcentaje viene como «541,438059261 %» o como «2,731.345050496%». */
const mismasCifras = (escrito: string, n: number) => { const s = escrito.replace(/\D/g, "").replace(/^0+/, "").slice(0, 7); return s.length >= 5 && cerca(Number(`0.${s}`), n / 10 ** (Math.floor(Math.log10(n)) + 1), 1e-4); };
function delTotal(texto: string, [corte, v]: Control, acciones: number | null, partes: number): Hallado | null {
  const fecha = [...texto.matchAll(new RegExp(`available[^.;]{0,160}?(?:as of|as from|from|since|on)\\s+${FECHA}`, "gi"))].map((m) => enIso(m[1]!, m[2]!, m[3]!)).find((x) => x >= corte && x <= sumarDias(corte, 20));
  if (!fecha) return null;
  for (const m of texto.matchAll(/(?:AR\$|ARS|Ps\.?|\$)\s?(\d{1,3}(?:,\d{3}){2,})(?!,?\d)/g)) {
    if (!/dividend/i.test(texto.slice(Math.max(0, m.index - 400), m.index + 400))) continue;
    const total = Number(m[1]!.replace(/,/g, "")), sigue = texto.slice(m.index, m.index + 900), dice = /total of (\d{1,3}(?:,\d{3}){2,}) shares/i.exec(sigue)?.[1], cuantas = dice ? Number(dice.replace(/,/g, "")) : acciones;
    if (!cuantas) continue;
    const una = total / cuantas, porcentaje = /equivalent to (\d[\d.,\s]*?)\s?%/i.exec(sigue)?.[1];
    // Con las acciones del aviso, el porcentaje tiene que dar lo mismo. El control puede estar corrido porque después la empresa entregó más acciones
    if (![v, v * partes].some((x) => cerca(una, x, dice ? 0.12 : 0.01)) || (dice && (!porcentaje || !mismasCifras(porcentaje, una)))) continue;
    if (!/dividend in kind/i.test(sigue)) return { pesos: una / partes, fecha };
    // Otra parte se entregó en acciones de otra empresa: se suma si el aviso dice cuántas, a qué precio y qué porcentaje es, y todo coincide
    const especie = /delivery of (\d{1,3}(?:,\d{3})+) shares[^%]*?price of[^%]*?(?:ARS|\$)\s?(\d+\.\d+)/i.exec(sigue), suyo = /(\d[\d.,\s]*?)\s?% for the dividend in kind/i.exec(sigue)?.[1], otra = especie && Number(especie[1]!.replace(/,/g, "")) * Number(especie[2]) / cuantas;
    return otra && suyo && mismasCifras(suyo, otra) ? { pesos: (una + otra) / partes, fecha, en: "especie" } : { pesos: una / partes, fecha, parcial: true };
  }
  return null;
}
function deUna(texto: string, [corte, v]: Control): Hallado | null {
  for (const m of texto.matchAll(/(?<![\d.,])\d{1,3}(?:,\d{3})*\.\d+(?![\d,])/g)) {
    const n = Number(m[0].replace(/,/g, "")), escala = [1, 100].find((k) => cerca(n / k, v, 0.004)), alrededor = texto.slice(Math.max(0, m.index - 2500), m.index + 2500);
    if (!escala || !/dividend/i.test(alrededor) || (escala === 100 && !/^\s*%/.test(texto.slice(m.index + m[0].length)))) continue;
    for (const [, mes, dia, anio] of alrededor.matchAll(new RegExp(FECHA, "gi"))) {
      const fecha = enIso(mes!, dia!, anio!);
      if (!(fecha > corte && fecha <= sumarDias(corte, 20))) continue;
      // A veces el control trae solo la parte que se pagó en pesos, y el aviso dice el total: la parte tiene que ser justo ese porcentaje
      const todo = [...texto.matchAll(/equivalent to \$\s?(\d+\.\d+) per share/gi)].map((x) => Number(x[1])).find((x) => x > n / escala * 1.01 && [...texto.matchAll(/(\d{1,2}\.\d+)\s?% of (?:the )?dividend/gi)].some((p) => cerca(x * Number(p[1]) / 100, n / escala, 1e-4)));
      return todo ? { pesos: todo, fecha, en: "especie" } : { pesos: n / escala, fecha };
    }
  }
  return null;
}
