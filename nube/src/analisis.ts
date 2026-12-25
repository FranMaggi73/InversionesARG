/** El análisis general de un apartado: qué forma tiene, las reglas para decirlo en palabras y cómo se dibuja. Los números los pone cada apartado. */
import { descargas } from "./descargas.ts";
import { banda, h, plegable, tabla } from "./dom.ts";
import * as f from "./formato.ts";
import type { Serie, Series } from "./splits.ts";
import type { Fichado } from "./perfiles.ts";
import type { Hoja } from "./xlsx.ts";
import { de, type Senal } from "./senales.ts";
import { cuentasViejas, enVeces, type Valor } from "./valor.ts";

export const SITIO = "https://inversiones-arg-73.web.app/";
/** `texto` es lo que se ve; `valor`, lo mismo para el Excel, con el redondeo de la pantalla. null si no hay dato. */
export interface Celda { texto: string; valor: number | string | null | { dia: string }; /** Decimales que se ven. */ decimales?: number }
/** `excel`: el título en el archivo, con la unidad, porque ahí las celdas van sin ella. `soloExcel`: no se muestra en la página. */
export interface Columna { titulo: string; excel: string; soloExcel?: true }
export type Referencia = [rotulo: string, cifra: Celda, unidad: string];
export type Fuente = [texto: string, enlace: string];
export const DATA912 = "https://data912.com", BANCO_CENTRAL = "https://www.bcra.gob.ar";
export interface Analisis {
  id: "acciones" | "bonos" | "cedears"; titulo: string; monto: number;
  /** Día de los precios, AAAA-MM-DD: va en el nombre del archivo. */
  dia: string;
  /** De cuándo son los precios, y qué se mira. */
  datos: string; periodo: string;
  /** Si la cuenta de un solo instrumento usa otra fecha. */
  ojo?: string;
  conclusiones: string[];
  /** Con qué comparar. */
  referencias: Referencia[];
  /** En qué orden están las filas. */
  orden: string; columnas: Columna[]; filas: Celda[][];
  /** Los que no entran en la comparación, y por qué. */
  aparte: string[]; limites: string[]; fuentes: Fuente[];
  /** Solo para el Excel: lo que más pesa, las hojas de más con sus aclaraciones, y lo que el archivo no trae. */
  lectura?: [dato: string, palabras: string][]; hojas?: () => Hoja[]; aclaraciones?: [tipo: string, detalle: string][]; falta?: readonly string[];
  /** Más cuadros, después de la tabla. */
  tablas?: readonly { titulo: string; nota: string; columnas: string[]; filas: string[][] }[];
  /** Todos, con las mismas medidas: para comparar a uno con los demás. */
  fichados?: readonly Fichado[];
  /** Para decir en el Excel cuánto da un plazo fijo. */
  banco?: { tasa: Serie; cer: Serie };
}

// ---------- Celdas ----------
export const SIN_DATO: Celda = { texto: "sin dato", valor: null };
export const celda = (t: string): Celda => ({ texto: t, valor: t });
export const enFecha = (iso: string): Celda => ({ texto: f.dia(iso), valor: { dia: iso } });
/** Dos celdas: «Galicia (GGAL)», o «IRSA» si el nombre ya es el código, y el código solo, para el Excel. */
export const conCodigo = (nombre: string, ticker: string): [Celda, Celda] => [{ texto: nombre === ticker ? nombre : `${nombre} (${ticker})`, valor: nombre }, celda(ticker)];
export const CODIGO: Columna = { titulo: "Código", excel: "Código", soloExcel: true };
export const enPlata = (v: number): Celda => { const r = Number(v.toPrecision(3)); return { texto: f.plata(v), valor: r < 1e6 ? r : Math.round(r / 1e5) * 1e5, decimales: r < 100 ? 2 : 0 }; };
/** Lo que se ve de una fracción en %, con un decimal. */
export const enPct = (v: number): Celda => ({ texto: f.pct(redondo(v)), valor: redondo(v), decimales: 1 });
/** El % que se ve. Se compara con esto, no con el número entero: así una frase nunca contradice a la tabla. */
export const redondo = (v: number) => Math.round(Math.abs(v) * 1000) / 10 * Math.sign(v) || 0;
/** Una comparación, como fracción: 0,12 es «12,0 % más». */
export const contra = (v: number): Celda => { const r = redondo(v); return { texto: r === 0 ? "igual" : `${f.pct(Math.abs(r))} ${r > 0 ? "más" : "menos"}`, valor: r, decimales: 1 }; };

// ---------- Palabras ----------
const lista = new Intl.ListFormat("es-AR");
export const nombres = (x: readonly string[], max = 4) => lista.format(x.length > max ? [...x.slice(0, max - 1), `${x.length - max + 1} más`] : x);
export interface Genero { la: string; las: string; ninguna: string; empatadas: string; /** El nombre, en singular y en plural. */ uno: string; varios: string }
export const EMPRESA: Genero = { la: "La", las: "Las", ninguna: "ninguna", empatadas: "empatadas", uno: "empresa", varios: "empresas" };
export const BONO: Genero = { la: "El", las: "Los", ninguna: "ninguno", empatadas: "empatados", uno: "bono", varios: "bonos" };
export const CEDEAR: Genero = { ...BONO, uno: "CEDEAR", varios: "CEDEARs" };
/** «Le ganaron 12 de las 41 empresas», «no le ganó ninguna de las 41 empresas»: el verbo va en singular y en plural. */
export function cuantas(n: number, total: number, g: Genero, uno: string, varios: string): string {
  const las = g.las.toLowerCase();
  if (total === 1) return `${n ? "" : "no "}${uno} ${g.la === "La" ? "la única" : "el único"} ${g.uno} que se puede comparar`;
  return n === 0 ? `no ${uno} ${g.ninguna} de ${las} ${total} ${g.varios}` : n === total ? `${varios} ${las} ${total} ${g.varios}` : n === 1 ? `${uno} 1 de ${las} ${total} ${g.varios}` : `${varios} ${n} de ${las} ${total} ${g.varios}`;
}
/** «12 de las 41 empresas dan», «ninguna de las 41 empresas da»: como `cuantas`, con el verbo después. */
export function parte(n: number, total: number, g: Genero, uno: string, varios: string): string {
  const las = g.las.toLowerCase();
  if (total === 1) return `${g.la.toLowerCase()} ${g.la === "La" ? "única" : "único"} ${g.uno} que se puede comparar ${n ? "" : "no "}${uno}`;
  return n === 0 ? `${g.ninguna} de ${las} ${total} ${g.varios} ${uno}` : n === total ? `${las} ${total} ${g.varios} ${varios}` : `${n} de ${las} ${total} ${g.varios} ${n === 1 ? uno : varios}`;
}
export const mayuscula = (t: string) => t.slice(0, 1).toUpperCase() + t.slice(1);
/** Los de arriba y los de abajo. Empata lo que en pantalla se lee igual. */
export function extremos<T>(filas: readonly T[], valor: (x: T) => number, texto: (x: T) => string) {
  const o = [...filas].sort((a, b) => valor(b) - valor(a)), como = (x: T) => filas.filter((y) => texto(y) === texto(x));
  return { mas: como(o[0]!), menos: como(o.at(-1)!), iguales: texto(o[0]!) === texto(o.at(-1)!) };
}
/** «La que más rindió fue Galicia» o «Las que más rindieron fueron Galicia y YPF, empatadas». */
export const laQue = (quienes: readonly string[], g: Genero, uno: string, varios: string, ahora = false) => (quienes.length === 1 ? `${g.la} que ${uno} ${ahora ? "es" : "fue"} ${quienes[0]}` : `${g.las} que ${varios} ${ahora ? "son" : "fueron"} ${nombres(quienes)}, ${g.empatadas}`);
/** Las dos primeras conclusiones de Acciones y CEDEARs: cuántos ganaron, y el que más y el que menos rindió. */
export function rindieron(filas: readonly { nombre: string; hoy: number; real: number; plazo: number | null }[], monto: number, g: Genero): string[] {
  const gano = (v: readonly number[]) => { const n = v.filter((x) => redondo(x) > 0).length, igual = v.filter((x) => redondo(x) === 0).length; return `${cuantas(n, v.length, g, "le ganó", "le ganaron")}${igual ? `, y ${igual} ${igual === 1 ? "empató" : "empataron"}` : ""}.`; };
  const plazos = filas.flatMap((x) => x.plazo ?? []), e = extremos(filas, (x) => x.hoy, (x) => f.plata(x.hoy)), quienes = (x: typeof filas) => x.map((y) => y.nombre), puse = f.monto(monto);
  return [`A la inflación ${gano(filas.map((x) => x.real))} ${plazos.length === filas.length ? `A un plazo fijo renovado cada 30 días ${gano(plazos)}` : "Con el plazo fijo no pudimos comparar: falta la tasa del Banco Central."}`,
    filas.length === 1 ? `Con ${filas[0]!.nombre}, ${puse} pasaron a ser ${f.plata(filas[0]!.hoy)}.` : e.iguales ? `En todos los casos fue igual: ${puse} pasaron a ser ${f.plata(filas[0]!.hoy)}.`
      : `${laQue(quienes(e.mas), g, "más rindió", "más rindieron")}: ${puse} pasaron a ser ${f.plata(e.mas[0]!.hoy)}. ${laQue(quienes(e.menos), g, "menos rindió", "menos rindieron")}: ${f.plata(e.menos[0]!.hoy)}. Es lo que ya pasó, y no dice qué va a pasar.`];
}
/** La peor baja y la más chica. `caida` es una fracción de 0 a 1. */
export function cayeron(filas: readonly { nombre: string; caida: number }[], g: Genero, donde = ""): string {
  const e = extremos(filas, (x) => x.caida, (x) => f.pct(x.caida * 100)), peor = redondo(e.mas[0]!.caida), menor = redondo(e.menos[0]!.caida), quienes = (x: typeof filas) => x.map((y) => y.nombre);
  if (!peor) return `En ese tiempo no bajó ${g.ninguna}${donde}. Eso no quiere decir que no puedan bajar.`;
  return `La peor caída${donde} fue la de ${nombres(quienes(e.mas))}: en el medio llegó a bajar ${f.pct(peor)}.${e.iguales ? "" : !menor ? ` ${nombres(quienes(e.menos))} no ${e.menos.length === 1 ? "bajó" : "bajaron"}.` : ` Hasta ${g.la.toLowerCase()} que menos cayó, ${nombres(quienes(e.menos))}, bajó ${f.pct(menor)}.`}`;
}

/** Cuál cuesta más y cuál menos, contra lo que gana. Vacío si no hay con qué comparar. */
export function segunValor(filas: readonly { nombre: string; valor: Valor | null }[], cuando = "en su último año"): string[] {
  const con = filas.flatMap((x) => (x.valor?.veces ? [{ nombre: x.nombre, veces: x.valor.veces }] : [])), perdieron = filas.filter((x) => x.valor?.perdio).map((x) => x.nombre);
  if (con.length < 2) return [];
  const e = extremos(con, (x) => x.veces, (x) => enVeces(x.veces).texto), quien = (x: typeof con) => nombres(x.map((y) => y.nombre));
  return [`Contra lo que ganó ${cuando}, ${e.menos.length === 1 ? "la empresa más barata es" : "las empresas más baratas son"} ${quien(e.menos)}: ${e.menos.length === 1 ? "cuesta" : "cuestan"} ${enVeces(e.menos[0]!.veces).texto} esa ganancia. ${e.mas.length === 1 ? "La más cara es" : "Las más caras son"} ${quien(e.mas)}: ${enVeces(e.mas[0]!.veces).texto}.${perdieron.length ? ` ${perdieron.length === 1 ? "Perdió" : "Perdieron"} plata: ${nombres(perdieron, 6)}.` : ""} Barata no quiere decir buena.`];
}
export const COLUMNA_VALOR: Columna = { titulo: "Precio contra la ganancia", excel: "Precio contra la ganancia de un año (veces)" };
/** Cuántas señales tiene cada uno. Cuáles son va solo en el Excel, para filtrar. */
export const COLUMNAS_SENALES: Columna[] = [{ titulo: "Señales en contra", excel: "Señales en contra" }, { titulo: "Señales a favor", excel: "Señales a favor" }];
export const celdasSenales = (s: readonly Senal[]): Celda[] => (["en contra", "a favor"] as const).map((l) => { const n = de(s, l).length; return { texto: String(n), valor: n }; });
export const limiteValor = (filas: readonly { nombre: string; valor: Valor | null }[]) => { const viejas = filas.filter((x) => x.valor && cuentasViejas(x.valor)).map((x) => x.nombre); return `«Precio contra la ganancia» es cuántas veces se paga hoy lo que la empresa ganó en su último año, según su informe ante la SEC. No todas cierran el año el mismo mes.${viejas.length ? ` Hay cuentas viejas, porque esta página no tiene un informe más nuevo: ${nombres(viejas, 8)}.` : ""}`; };

// ---------- El mismo período para todos ----------
const VENTANA = 7 * 86_400_000;
/**
 * El primer día desde `desde` con precio de casi todos, buscando una semana. Entran los que tienen precio justo ese día y el
 * último; los demás quedan aparte, con el motivo. Nadie se compara con otras fechas.
 */
export function enComun(series: Series, desde: string, hasta: string, nombre: (t: string) => string): { inicio: string | null; entran: string[]; aparte: string[] } {
  const tope = new Date(Date.parse(desde) + VENTANA).toISOString().slice(0, 10), cuantos = new Map<string, number>(), todos = Object.keys(series);
  for (const t of todos) for (const d of series[t]!.fechas) if (d >= desde && d <= tope && d < hasta) cuantos.set(d, (cuantos.get(d) ?? 0) + 1);
  const inicio = [...cuantos].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))[0]?.[0] ?? null;
  if (!inicio) return { inicio, entran: [], aparte: todos.map((t) => `${nombre(t)}: no tenemos precios desde ${f.mes(desde)}.`) };
  const entran: string[] = [], aparte: string[] = [];
  for (const t of todos) {
    const { fechas } = series[t]!;
    if (fechas[0]! > inicio) aparte.push(`${nombre(t)}: no tenemos precios anteriores al ${f.dia(fechas[0]!)}.`);
    else if (!fechas.includes(inicio)) aparte.push(`${nombre(t)}: le falta el precio del ${f.dia(inicio)}, el día en que empieza la comparación.`);
    else if (fechas.at(-1) !== hasta) aparte.push(`${nombre(t)}: su último precio es del ${f.dia(fechas.at(-1)!)}, anterior al de los demás.`);
    else entran.push(t);
  }
  return { inicio, entran, aparte };
}
export const PERIODOS: [string, string][] = [["1", "1 año"], ["3", "3 años"], ["5", "5 años"], ["10", "10 años"]];
export const haceAnios = (iso: string, n: number) => { const d = `${Number(iso.slice(0, 4)) - n}${iso.slice(4)}`; return d.endsWith("02-29") && Number(d.slice(0, 4)) % 4 ? `${d.slice(0, 5)}02-28` : d; };

// ---------- Pantalla ----------
const aLaVista = <T>(a: Analisis, x: T[]) => x.filter((_, i) => !a.columnas[i]!.soloExcel);
/** `controles`: para elegir el período. */
export function vistaAnalisis(id: Analisis["id"], titulo: string, controles?: HTMLElement) {
  let actual: Analisis | null = null;
  const t = `t-${id}-analisis`, cuando = h("p", { class: "bajada" }), ojo = h("p", { class: "aviso" }), frases = h("ol", { class: "conclusiones" }), cifras = h("dl", { class: "referencias" }), cuadro = h("div", {}), aparte = h("div", {}), otras = h("div", {}), mas = h("div", {}), falta = h("div", {});
  const bajar = descargas("con todos juntos", () => { const a = actual!; return import("./excel.ts").then((m) => m.general(a)); });
  const cuerpo = h("div", {}, cuando, ojo, frases, cifras, bajar.nodo, cuadro, aparte, otras, h("div", { class: "detalles" }, plegable("Cómo hicimos este análisis", mas)));
  const nodo = h("section", { class: "seccion ancho analisis", id: `${id}-analisis`, "aria-labelledby": t }, h("h2", { id: t }, h("span", { class: "pregunta" }, "Análisis general"), ` ${titulo}`), controles, falta, cuerpo);
  cuerpo.hidden = true;
  return {
    nodo,
    /** Mientras falta algo, o si no llegó: va arriba de lo que haya. */
    avisar(...hijos: (Node | string)[]) { falta.replaceChildren(...hijos); },
    pintar(nuevo: Analisis) {
      const viejo = f.avisoViejo(nuevo.dia), a: Analisis = viejo ? { ...nuevo, ojo: nuevo.ojo ? `${viejo} ${nuevo.ojo}` : viejo } : nuevo;
      actual = a;
      cuerpo.hidden = false;
      bajar.limpiar();
      cuando.replaceChildren(`${a.periodo} ${a.datos}`);
      ojo.hidden = !a.ojo;
      ojo.replaceChildren(a.ojo ?? "");
      frases.replaceChildren(...a.conclusiones.map((x) => h("li", {}, x)));
      cifras.hidden = !a.referencias.length;
      cifras.replaceChildren(...a.referencias.map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v.texto))));
      cuadro.replaceChildren(...(a.filas.length ? [h("p", { class: "guia" }, `${a.orden} No es un orden de preferencia.`), h("div", { class: "cuadro principal", role: "region", tabindex: 0, "aria-label": `${a.titulo}: la tabla` }, tabla(a.titulo, aLaVista(a, a.columnas).map((c) => c.titulo), a.filas.map((x) => aLaVista(a, x).map((c) => c.texto)))), h("p", { class: "nota corrida" }, "La tabla sigue hacia la derecha: deslizala con el dedo.")] : []));
      aparte.replaceChildren(...(a.aparte.length ? [banda("info", h("p", {}, h("strong", {}, "Quedan aparte, porque no se pueden comparar en igualdad:")), h("ul", { class: "puntos" }, ...a.aparte.map((x) => h("li", {}, x))))] : []));
      otras.replaceChildren(...(a.tablas ?? []).flatMap((x) => [h("h3", {}, x.titulo), h("p", { class: "guia" }, x.nota), h("div", { class: "cuadro", role: "region", tabindex: 0, "aria-label": `${x.titulo}: la tabla` }, tabla(x.titulo, x.columnas, x.filas))]));
      mas.replaceChildren(h("ul", { class: "puntos" }, ...[...a.limites, ...a.fuentes.map((x) => x[0])].map((x) => h("li", {}, x))));
    },
  };
}
/** Del instrumento elegido al análisis de todos. */
export const irAlAnalisis = (id: Analisis["id"], texto: string) => h("p", { class: "al-analisis" }, h("a", { href: `#${id}-analisis` }, texto));
