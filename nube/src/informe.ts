/** Los archivos para descargar: el análisis general y las noticias, en PDF y como tabla para una planilla. Se baja recién al tocar «Descargar». */
import { nombres, SITIO, type Analisis, type Celda } from "./analisis.ts";
import { EMPRESAS } from "./empresas.ts";
import { fechaHora, momento } from "./formato.ts";
import { enOrden, type Leidas, type Nota } from "./leidas.ts";
import { HOJA, medir, Pdf, renglones, type Color, type Letra } from "./pdf.ts";

const MARGEN = 40, ANCHO = HOJA.ancho - MARGEN * 2, FIN = HOJA.alto - 62;
const TINTA: Color = [18, 38, 31], TENUE: Color = [75, 96, 87], OCRE: Color = [168, 104, 0], TIZA: Color = [244, 201, 59], CLARO: Color = [239, 243, 236], BLANCO: Color = [255, 255, 255];
const direccion = (a: Analisis) => `${SITIO}#${a.id}-analisis`;

// ---------- PDF ----------
/** Letra grande y una sola columna, para leerlo en un teléfono sin agrandar tanto. */
class Documento {
  readonly pdf = new Pdf();
  y = 66;
  readonly nombre: string;
  constructor(nombre: string) {
    this.nombre = nombre;
    this.pdf.hoja();
    this.pdf.caja(0, 0, HOJA.ancho, 46, TINTA);
    this.pdf.texto(MARGEN, 30, "Inversiones", "negrita", 17, BLANCO);
    this.pdf.texto(MARGEN + medir("Inversiones", "negrita", 17), 30, "ARG", "negrita", 17, TIZA);
    this.parrafo(nombre, { tam: 25, letra: "negrita", despues: 6 });
  }
  /** Pasa a otra hoja si no entra. */
  lugar(alto: number) {
    if (this.y + alto <= FIN) return false;
    this.pdf.hoja();
    this.y = MARGEN;
    return true;
  }
  parrafo(t: string, { tam = 13.5, letra = "normal" as Letra, color = TINTA, sangria = 0, despues = 8, marca = "", url = "" } = {}) {
    const paso = tam * 1.36, x = MARGEN + sangria;
    renglones(t, letra, tam, ANCHO - sangria).forEach((r, i, todos) => {
      // Ni el primero ni el último renglón quedan solos en una hoja
      this.lugar(todos.length > 1 && (i === 0 || i === todos.length - 2) ? paso * 2 : paso);
      if (!i && marca) this.pdf.texto(MARGEN, this.y + tam, marca, "negrita", tam, OCRE);
      this.pdf.texto(x, this.y + tam, r, letra, tam, color);
      if (/^https?:\/\//.test(url)) this.pdf.enlace(x, this.y, medir(r, letra, tam), paso, url);
      this.y += paso;
    });
    this.y += despues;
  }
  /** `acompana`: cuánto de lo que sigue tiene que quedar en la misma hoja. */
  titulo(t: string, acompana = 60) {
    this.y += 10;
    this.lugar(36 + acompana);
    this.pdf.caja(MARGEN, this.y, 34, 3, OCRE);
    this.y += 9;
    this.parrafo(t, { tam: 17, letra: "negrita", despues: 6 });
  }
  puntos(l: readonly string[]) { for (const x of l) this.parrafo(x, { tam: 12.5, sangria: 14, marca: "•", despues: 5 }); }
  /** El nombre va en su propio renglón y los números abajo: así entran con letra grande. */
  tabla(a: Analisis) {
    const [, ...columnas] = a.columnas, cada = (ANCHO - 6) / columnas.length, x = (i: number) => MARGEN + 6 + cada * i, TITULO = 10.5, VALOR = 11.5;
    const rotulos = columnas.map((c) => renglones(c.titulo, "negrita", TITULO, cada - 6)), alto = Math.max(...rotulos.map((r) => r.length)) * 13 + 10;
    const cabeza = () => {
      this.pdf.caja(MARGEN, this.y, ANCHO, alto, TINTA);
      rotulos.forEach((r, i) => r.forEach((t, j) => this.pdf.texto(x(i), this.y + 15 + j * 13, t, "negrita", TITULO, BLANCO)));
      this.y += alto;
    };
    cabeza();
    a.filas.forEach((f, k) => {
      const valores = f.slice(1).map((c) => renglones(c.texto, "normal", VALOR, cada - 6)), de = 24 + Math.max(...valores.map((v) => v.length)) * 14;
      if (this.lugar(de)) cabeza();
      if (k % 2 === 0) this.pdf.caja(MARGEN, this.y, ANCHO, de, CLARO);
      this.pdf.texto(MARGEN + 6, this.y + 15, f[0]!.texto, "negrita", 12.5, TINTA);
      valores.forEach((v, i) => v.forEach((t, j) => this.pdf.texto(x(i), this.y + 30 + j * 14, t, "normal", VALOR, TINTA)));
      this.y += de;
    });
    this.y += 8;
  }
  notas(notas: readonly Nota[]) {
    for (const x of notas) {
      this.lugar(renglones(x.titulo, "negrita", 13, ANCHO).length * 18 + 40);
      this.parrafo(x.titulo, { tam: 13, letra: "negrita", despues: 1, url: x.url });
      this.parrafo(`${x.fuente} · ${fechaHora(x.fecha)}${x.empresas.length ? ` · Menciona a ${menciona(x)}` : ""}`, { tam: 11.5, color: TENUE, despues: 1 });
      this.parrafo(x.url, { tam: 10, color: TENUE, despues: 12, url: x.url });
    }
  }
  enlace(url: string) { this.parrafo(url, { tam: 12.5, letra: "negrita", url }); }
  terminar(pie: string) {
    const { pdf } = this;
    for (let i = 0; i < pdf.cuantas; i++) {
      const numero = `${i + 1} de ${pdf.cuantas}`;
      pdf.texto(MARGEN, HOJA.alto - 28, `InversionesARG · ${this.nombre} · ${pie}`, "normal", 10, TENUE, i);
      pdf.texto(HOJA.ancho - MARGEN - medir(numero, "normal", 10), HOJA.alto - 28, numero, "normal", 10, TENUE, i);
    }
    return pdf.terminar(`${this.nombre}: InversionesARG`);
  }
}
const AVISO = "Es información, no una recomendación. Lo que pasó antes no dice qué va a pasar. Podés perder parte o toda la plata.";

/** `noticias`: solo si se pidió incluirlas. */
export function informe(a: Analisis, noticias: Leidas | null = null): Uint8Array<ArrayBuffer> {
  const d = new Documento(a.titulo);
  d.parrafo(`${a.periodo} ${a.datos}`, { color: TENUE });
  if (a.ojo) d.parrafo(a.ojo, { letra: "negrita" });
  d.parrafo(AVISO, { letra: "negrita" });
  d.titulo("Lo que muestran los números");
  a.conclusiones.forEach((x, i) => d.parrafo(x, { sangria: 22, marca: `${i + 1}.` }));
  if (a.referencias.length) { d.titulo("Para comparar"); d.puntos(a.referencias.map(([k, v]) => `${k}: ${v}.`)); }
  if (a.filas.length) {
    d.titulo("La tabla con todos", 140);
    d.parrafo(`${a.orden} No es un orden de preferencia.`, { tam: 12.5, color: TENUE });
    d.tabla(a);
  }
  if (a.aparte.length) { d.titulo("Quedan aparte"); d.parrafo("No se pueden comparar en igualdad con los demás:", { tam: 12.5, despues: 5 }); d.puntos(a.aparte); }
  d.titulo("Qué cuenta y qué no");
  d.puntos(a.limites);
  d.titulo("De dónde salen los datos");
  d.puntos(a.fuentes);
  d.parrafo("El análisis al día está en:", { tam: 12.5, despues: 0 });
  d.enlace(direccion(a));
  if (noticias?.notas.length) {
    d.titulo("Aparte: titulares de esos días", 120);
    d.parrafo(`Son solo contexto. No explican los precios de este informe ni cambian ninguna cuenta. ${deQuien(noticias)}`, { tam: 12.5 });
    d.notas(enOrden(noticias.notas));
  }
  return d.terminar("No es una recomendación");
}

const medios = (x: Leidas) => [...new Set(x.notas.map((n) => n.fuente))].sort((a, b) => a.localeCompare(b, "es"));
const deQuien = (x: Leidas) => `La página los leyó el ${momento(x.hora)}, de los RSS de ${nombres(medios(x))}.${x.faltan.length ? ` No se pudo leer ${nombres(x.faltan)}.` : ""} El contenido de cada nota es del medio que la publicó.`;
const menciona = (x: Nota) => nombres(x.empresas.map((t) => { const e = EMPRESAS.find((y) => y.ticker === t); return e ? `${e.nombre} (${t})` : t; }), 20);
const cuantas = (x: Leidas) => (x.notas.length === 1 ? "Es 1 titular" : `Son ${x.notas.length} titulares`);
const ORDEN = "Primero, los que nombran a una empresa que sigue esta página; después, los demás. En cada grupo, del más nuevo al más viejo.";

export function informeNoticias(x: Leidas): Uint8Array<ArrayBuffer> {
  const d = new Documento("Noticias de economía y finanzas");
  d.parrafo(`${cuantas(x)}. ${deQuien(x)}`, { color: TENUE });
  d.parrafo("Acá van el título y el enlace, no el texto de la nota. Que una noticia nombre a una empresa no quiere decir que explique su precio.", { letra: "negrita" });
  d.parrafo(ORDEN, { tam: 12.5, color: TENUE, despues: 14 });
  d.notas(enOrden(x.notas));
  d.parrafo("Las noticias de hoy están en:", { tam: 12.5, despues: 0 });
  d.enlace(`${SITIO}#noticias`);
  return d.terminar("El contenido es de cada medio");
}

// ---------- Planilla ----------
const numero = (c: Celda) => (typeof c.valor === "number" ? c.valor.toFixed(c.decimales ?? 0).replace(".", ",") : campo(c.valor ?? c.texto));
/**
 * Un texto. Los espacios que no se cortan pasan a comunes, para que buscar en la planilla funcione. Uno que empieza como una
 * fórmula lleva un apóstrofo adelante, para que Excel no la ejecute: los títulos de las noticias vienen de afuera.
 */
const campo = (t: string) => { const x = t.replace(/[\s\u00a0\u202f]+/g, " ").trim(), y = /^[=+\-@＝＋－＠]/.test(x) ? `'${x}` : x; return /[;"',]/.test(y) ? `"${y.replaceAll('"', '""')}"` : y; };
/** Punto y coma, coma decimal y la marca de UTF-8 al comienzo: así lo abre bien un Excel en español, sin importar nada. */
const csv = (filas: string[][]) => `\ufeff${filas.map((x) => x.join(";")).join("\r\n")}\r\n`;

export function planilla(a: Analisis): string {
  return csv([a.columnas.map((c) => campo(c.planilla)), ...a.filas.map((f) => f.map(numero)), [], ...[["Qué es", a.titulo], ["Período", a.periodo], ["Precios", a.datos], ...a.referencias.map(([k, v]) => ["Para comparar", `${k}: ${v}`]),
    ...a.aparte.map((x) => ["Queda aparte", x]), ...(a.ojo ? [["Ojo", a.ojo]] : []), ...a.limites.map((x) => ["Qué cuenta y qué no", x]), ...a.fuentes.map((x) => ["Fuente", x]), ["Página", direccion(a)], ["Aviso", AVISO]].map((x) => x.map(campo))]);
}
export function planillaNoticias(x: Leidas): string {
  return csv([["Título", "Medio", "Fecha", "Hora", "Menciona a", "Enlace"], ...enOrden(x.notas).map((n) => { const [dia, hora] = fechaHora(n.fecha).split(", ") as [string, string]; return [n.titulo, n.fuente, dia, hora, n.empresas.length ? menciona(n) : "", n.url]; }),
    [], ["Qué es", `${cuantas(x)}. ${deQuien(x)}`], ["Orden", ORDEN], ["Aviso", "Acá van el título y el enlace, no el texto de la nota."], ["Página", `${SITIO}#noticias`]].map((f) => f.map(campo)));
}
