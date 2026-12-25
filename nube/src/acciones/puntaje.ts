/** El puntaje de cada empresa y la vista por sector, con los mismos datos que el resto de la página. */
import { mayuscula, SIN_DATO, type Celda } from "../analisis.ts";
import { h, plegable } from "../dom.ts";
import { porAnioDe, seSuma, type Repartido } from "../dividendos.ts";
import { GRUPOS } from "../empresas.ts";
import * as f from "../formato.ts";
import type { Fichado } from "../perfiles.ts";
import { COMO_PUNTAJE, FACTORES, notaDividendos, PUNTAJE_PISO, puntuar, type Factor, type Puntaje } from "../puntaje.ts";
import { mediana } from "../splits.ts";
import { enVeces, vecesDe, type Valor } from "../valor.ts";
import type { Columna, Dato, Hoja } from "../xlsx.ts";

/** Sin las cuentas de la empresa quedan solo lo que se negocia y los dividendos: no alcanza para un total. */
export function puntajeDe(v: Valor | null, reparto: Repartido, porDia: number | null): Puntaje {
  const comparable = !!v?.c.control?.pasa;
  return puntuar({ veces: v?.veces ?? null, perdio: v?.perdio ?? false, sobrePatrimonio: v?.sobrePatrimonio ?? null, ganancia: comparable ? v!.ultimo.ganancia : null, antes: comparable ? v!.previo?.ganancia ?? null : null, deudas: v?.deudas ?? null, banco: v?.c.banco ?? false, porDia, dividendo: reparto.confirmado || (reparto.piso && notaDividendos(reparto.porAnio) === 5) ? reparto.porAnio : null });
}
const n1 = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }), nota = (v: number | null): Celda => (v === null ? SIN_DATO : { texto: n1.format(v), valor: v, decimales: 1 });
export const enPuntaje = (p: Puntaje): Celda => (p.total === null ? { texto: "sin total", valor: null } : nota(p.total));
/** De dónde sale la nota de un factor, en una línea. */
function dato(id: Factor, x: Fichado): string {
  const { valor: v, propio } = x, p = propio!;
  if (id === "valuacion") return v ? `${vecesDe(v).texto === "sin dato" ? "sin dato de la ganancia" : v.perdio ? "perdió plata" : `${vecesDe(v).texto} lo que gana`} y ${v.sobrePatrimonio === null ? "sin dato de lo que tiene" : `${enVeces(v.sobrePatrimonio).texto} lo que tiene`}` : "no tenemos sus cuentas";
  if (id === "tendencia") return !v?.c.control?.pasa ? v?.c.trimestres?.faltan.variacion ?? "no se puede comparar con los 4 trimestres anteriores" : v.ultimo.ganancia! < 0 ? "perdió plata" : v.ganancia === null ? "pasó de perder a ganar" : `ganó ${f.pct(Math.abs(v.ganancia) * 100)} ${v.ganancia < 0 ? "menos" : "más"}`;
  if (id === "deuda") return v?.c.banco ? "no se aplica a los bancos ni a la bolsa" : v?.deudas ? `debe ${f.pct(v.deudas * 100)} de lo que tiene` : "sin dato";
  if (id === "liquidez") return p.porDia === null ? "sin dato" : `${f.plata(p.porDia)} por día`;
  if (p.reparto.piso) return `${porAnioDe(p.reparto).texto} por año${p.puntaje.factores.dividendos === null ? ": puede faltar algún pago, y la nota podría ser más alta" : ""}`;
  return p.reparto.confirmado ? (p.reparto.pagos.length ? `${porAnioDe(p.reparto).texto} por año` : "no pagó en el período") : `sin confirmar: ${p.reparto.motivo}`;
}

// ---------- En la ficha ----------
export function seccionPuntaje() {
  const titular = h("h2", { id: "t-puntaje" }), cuerpo = h("div", {}), nodo = h("section", { class: "seccion ancho", id: "puntaje", "aria-labelledby": "t-puntaje" }, titular, cuerpo,
    h("div", { class: "detalles" }, plegable("Con qué reglas se arma el puntaje", h("ul", { class: "puntos" }, ...FACTORES.map((x) => h("li", {}, h("strong", {}, `${x.nombre} (pesa ${x.peso} de 100). `), x.regla)), h("li", {}, PUNTAJE_PISO), h("li", {}, COMO_PUNTAJE)))));
  return {
    nodo,
    pintar(x: Fichado) {
      const p = x.propio!.puntaje;
      titular.replaceChildren(h("span", { class: "pregunta" }, "¿Qué puntaje tiene?"), p.total === null ? ` ${x.nombre} no llega a tener un total: faltan datos.` : ` ${x.nombre} suma ${n1.format(p.total)} de 5.`);
      cuerpo.replaceChildren(h("p", { class: "bajada" }, `Es un resumen de datos, no una predicción. Tiene datos para ${p.conDatos} de los 100 puntos de peso.`),
        h("dl", { class: "referencias valor" }, ...FACTORES.map((y) => { const v = p.factores[y.id]; return h("div", {}, h("dt", {}, y.nombre, h("small", {}, `Pesa ${y.peso} de 100. ${mayuscula(dato(y.id, x))}.`)), h("dd", {}, v === null ? "—" : `${n1.format(v)} de 5`)); })));
    },
  };
}

// ---------- Todas juntas ----------
export interface Tabla { titulo: string; nota: string; columnas: string[]; filas: string[][] }
const conPuntaje = (l: readonly Fichado[]) => l.filter((x) => x.propio);
export const tablaPuntaje = (todos: readonly Fichado[]): Tabla => ({
  titulo: "El puntaje de cada una", nota: `${COMO_PUNTAJE} Cuánto pesa cada factor: ${FACTORES.map((x) => `${x.nombre.toLowerCase()}, ${x.peso}`).join("; ")}. Las reglas completas están en «Cómo hicimos este análisis».`,
  columnas: ["Empresa", "Total", ...FACTORES.map((x) => x.nombre), "Con datos, de 100"],
  filas: conPuntaje(todos).map((x) => { const p = x.propio!.puntaje; return [`${x.nombre}${x.nombre === x.ticker ? "" : ` (${x.ticker})`}`, enPuntaje(p).texto, ...FACTORES.map((y) => (y.id === "deuda" && x.valor?.c.banco ? "no va" : nota(p.factores[y.id]).texto)), String(p.conDatos)]; }),
});
export function hojaPuntaje(todos: readonly Fichado[]): Hoja {
  const t = (titulo: string, ancho: number): Columna => ({ titulo, ancho }), n = (titulo: string, decimales = 1): Columna => ({ titulo, decimales, ancho: 16 });
  return { nombre: "Puntaje", columnas: [t("Empresa", 24), t("Código", 9), t("Sector", 26), n("Puntaje total (de 1 a 5)"), n("Cuánto del puntaje tiene datos (%)", 0), ...FACTORES.flatMap((x) => [n(`${x.nombre}: nota (de 1 a 5)`), t(`${x.nombre}: de dónde sale`, 40)]), t("Balances hasta (fecha)", 14)],
    filas: conPuntaje(todos).map((x): Dato[] => { const p = x.propio!.puntaje; return [x.nombre, x.ticker, x.grupo, p.total, p.conDatos, ...FACTORES.flatMap((y): Dato[] => [p.factores[y.id], mayuscula(dato(y.id, x))]), x.valor ? { dia: x.valor.c.cierre } : null]; }) };
}
export const LIMITES_PUNTAJE: readonly [string, string][] = [["Puntaje", PUNTAJE_PISO], ...FACTORES.map((x): [string, string] => ["Regla del puntaje", `${x.nombre} (pesa ${x.peso} de 100). ${x.regla}`]), ["Puntaje", `${COMO_PUNTAJE} Las reglas se escribieron antes de calcular el puntaje de ninguna empresa, y son iguales para todas.`]];

/** Las que salen de los dividendos: ahí se dice cuántas son «al menos». */
const DE_DIVIDENDOS = ["Con dividendos, contra la inflación", "Dividendos por año"];
/** Las medidas que se miran por sector. `real`: el rendimiento con dividendos contra la inflación, de las que entran en el período. */
type PorSector = [titulo: string, unidad: string, saca: (x: Fichado) => number | null, texto: (v: number) => string];
const redondeado = (v: number | null | undefined) => (typeof v === "number" ? Math.round(v * 10) / 10 : null), signo = (v: number) => (v === 0 ? "igual" : `${f.pct(Math.abs(v))} ${v > 0 ? "más" : "menos"}`);
const medidasSector = (real: ReadonlyMap<string, number>): PorSector[] => [
  ["Con dividendos, contra la inflación", "%", (x) => { const v = real.get(x.ticker); return v === undefined ? null : redondeado(v * 100); }, signo],
  ["Precio contra la ganancia", "veces", (x) => redondeado(x.valor?.veces), (v) => enVeces(v).texto],
  ["Cambio de la ganancia", "%", (x) => redondeado(typeof x.valor?.ganancia === "number" && !x.valor.perdio ? x.valor.ganancia * 100 : null), signo],
  ["De lo que tiene, cuánto debe", "%", (x) => redondeado(typeof x.valor?.deudas === "number" ? x.valor.deudas * 100 : null), (v) => f.pct(v)],
  ["Dividendos por año", "%", (x) => (x.propio && seSuma(x.propio.reparto) ? redondeado(x.propio.reparto.porAnio * 100) : null), (v) => f.pct(v)],
  ["Puntaje", "de 1 a 5", (x) => x.propio?.puntaje.total ?? null, (v) => n1.format(v)],
];
/** Con uno o dos datos no hay un «del medio»: van las cifras de cada una. */
const MINIMO_SECTOR = 3;
export function sectores(todos: readonly Fichado[], real: ReadonlyMap<string, number>) {
  return GRUPOS.flatMap((grupo) => {
    const suyos = todos.filter((x) => x.grupo === grupo);
    return suyos.length ? [{ grupo, cuantas: suyos.length, medidas: medidasSector(real).map(([titulo, unidad, saca, texto]) => { const con = suyos.flatMap((x) => { const v = saca(x); return v === null ? [] : [{ nombre: x.nombre, v, ...(DE_DIVIDENDOS.includes(titulo) && x.propio && !x.propio.reparto.confirmado && { como: x.propio.reparto.piso ? "al menos" as const : "solo precio" as const }) }]; }).sort((a, b) => a.v - b.v); return { titulo, unidad, texto, con, medio: con.length >= MINIMO_SECTOR ? redondeado(mediana(con.map((x) => x.v))) : null }; }) }] : [];
  });
}
/** «; 3 al menos, 1 solo precio». */
const salvedades = (con: readonly { como?: string }[]) => { const t = ["al menos", "solo precio"].flatMap((c) => { const n = con.filter((y) => y.como === c).length; return n ? [`${n} ${c}`] : []; }).join(", "); return t && `; ${t}`; };
export const tablaSectores = (todos: readonly Fichado[], real: ReadonlyMap<string, number>): Tabla => { const s = sectores(todos, real); return {
  titulo: "Por sector", nota: `Es la empresa del medio de cada sector: la mitad tiene más y la mitad, menos. Entre paréntesis, con cuántas se sacó. Con una o dos no hay un medio, y va la cifra de cada una. «Al menos»: en esas puede faltar algún dividendo.`,
  columnas: ["Sector", "Empresas", ...(s[0]?.medidas.map((m) => m.titulo) ?? [])],
  filas: s.map((x) => [x.grupo, String(x.cuantas), ...x.medidas.map((m) => (m.medio !== null ? `${m.texto(m.medio)} (${m.con.length}${salvedades(m.con)})` : m.con.length ? m.con.map((y) => `${y.nombre}: ${m.texto(y.v)}${y.como ? ` (${y.como})` : ""}`).join("; ") : "sin dato"))]),
}; };
export function hojaSectores(todos: readonly Fichado[], real: ReadonlyMap<string, number>): Hoja {
  const t = (titulo: string, ancho: number): Columna => ({ titulo, ancho }), n = (titulo: string, decimales = 1): Columna => ({ titulo, decimales, ancho: 16 });
  return { nombre: "Por sector", columnas: [t("Sector", 28), n("Empresas del sector", 0), t("Medida", 36), t("Unidad", 10), n("Cuántas tienen el dato", 0), n("De esas, cuántas son «al menos»: puede faltar algún dividendo", 0), n("De esas, cuántas son solo el precio", 0), n("La del medio (con 3 o más)"), n("La más baja"), t("Cuál es la más baja", 26), n("La más alta"), t("Cuál es la más alta", 26)],
    filas: sectores(todos, real).flatMap((x) => x.medidas.map((m): Dato[] => { const a = m.con[0], b = m.con.at(-1); return [x.grupo, x.cuantas, m.titulo, m.unidad, m.con.length, ...["al menos", "solo precio"].map((c) => (DE_DIVIDENDOS.includes(m.titulo) ? m.con.filter((y) => y.como === c).length : null)), m.medio, a?.v ?? null, a?.nombre ?? null, b?.v ?? null, b?.nombre ?? null]; })) };
}
