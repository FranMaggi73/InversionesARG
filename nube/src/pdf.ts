/**
 * Un PDF hecho a mano: hojas A4 con texto, rectángulos y enlaces. Usa Helvetica, que todos los lectores ya tienen, así no
 * hace falta ninguna librería ni guardar la letra adentro. Se baja recién al tocar «Descargar».
 */
export const HOJA = { ancho: 595.28, alto: 841.89 };
export type Letra = "normal" | "negrita";
export type Color = readonly [number, number, number];
/** Cuánto ocupa cada letra, en milésimas de su tamaño, del carácter 32 al 255. Son las medidas oficiales de Adobe (AFM). */
const ANCHOS: Record<Letra, number[]> = {
  normal: "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 0 556 0 222 556 333 1000 556 556 333 1000 667 333 1000 0 611 0 0 222 222 333 333 350 556 1000 333 1000 500 333 944 0 500 500 278 333 556 556 556 556 260 556 333 737 370 556 584 333 737 333 400 584 333 333 333 556 537 278 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500 556 500".split(" ").map(Number),
  negrita: "278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 0 556 0 278 556 500 1000 556 556 333 1000 667 333 1000 0 611 0 0 278 278 500 500 350 556 1000 333 1000 556 333 944 0 500 556 278 333 556 556 556 556 280 556 333 737 370 556 584 333 737 333 400 584 333 333 333 611 556 278 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556 611 556".split(" ").map(Number),
};
/** Los que en la tabla de Windows (WinAnsi) no están en el mismo lugar que en Unicode. El signo menos pasa a ser un guion medio: no toda Helvetica lo trae. */
const ESPECIALES: Record<string, number> = { "€": 0x80, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "−": 0x96, "\u202f": 0xa0, "\u2009": 0xa0 };
/** Un byte por letra. Lo que no existe en la tabla sale como «?». */
export const aBytes = (t: string): number[] => [...t].map((x) => { const c = x.codePointAt(0)!; return ESPECIALES[x] ?? ((c >= 32 && c < 127) || (c >= 160 && c < 256) ? c : 63); });
export const medir = (t: string, letra: Letra, tam: number) => aBytes(t).reduce((a, c) => a + ANCHOS[letra][c - 32]!, 0) * tam / 1000;

/** Corta en renglones por los espacios. Uno que no se puede cortar va entero al siguiente; si ni así entra, se parte. */
export function renglones(t: string, letra: Letra, tam: number, max: number): string[] {
  const r: string[] = [];
  let actual = "";
  const entra = (x: string) => medir(x, letra, tam) <= max;
  for (const palabra of t.split(" ").flatMap((p) => (entra(p) ? [p] : p.split("\u00a0")))) {
    const junto = actual ? `${actual} ${palabra}` : palabra;
    if (entra(junto)) { actual = junto; continue; }
    if (actual) r.push(actual);
    actual = palabra;
    while (!entra(actual)) {
      let n = actual.length - 1;
      while (n > 1 && !entra(actual.slice(0, n))) n--;
      r.push(actual.slice(0, n));
      actual = actual.slice(n);
    }
  }
  return actual ? [...r, actual] : r;
}

const n = (v: number) => String(Math.round(v * 100) / 100), rgb = (c: Color) => c.map((x) => n(x / 255)).join(" ");
/** Texto entre paréntesis, como lo pide el formato: un carácter por byte. */
const cadena = (t: string) => `(${aBytes(t).map((c) => (c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : String.fromCharCode(c))).join("")})`;

/** Las posiciones se cuentan desde arriba a la izquierda, en puntos (72 por pulgada). */
export class Pdf {
  private readonly hojas: { dibujo: string[]; enlaces: string[] }[] = [];
  get cuantas() { return this.hojas.length; }
  hoja() { this.hojas.push({ dibujo: [], enlaces: [] }); }
  /** `en`: en qué hoja, desde 0; si no se dice, en la última. */
  texto(x: number, y: number, t: string, letra: Letra, tam: number, color: Color, en = this.hojas.length - 1) {
    this.hojas[en]!.dibujo.push(`BT ${rgb(color)} rg /${letra === "normal" ? "N" : "B"} ${n(tam)} Tf ${n(x)} ${n(HOJA.alto - y)} Td ${cadena(t)} Tj ET`);
  }
  caja(x: number, y: number, ancho: number, alto: number, color: Color) {
    this.hojas.at(-1)!.dibujo.push(`${rgb(color)} rg ${n(x)} ${n(HOJA.alto - y - alto)} ${n(ancho)} ${n(alto)} re f`);
  }
  enlace(x: number, y: number, ancho: number, alto: number, url: string) {
    this.hojas.at(-1)!.enlaces.push(`<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${n(x)} ${n(HOJA.alto - y - alto)} ${n(x + ancho)} ${n(HOJA.alto - y)}]/A<</S/URI/URI${cadena(url)}>>>>`);
  }
  terminar(titulo: string): Uint8Array<ArrayBuffer> {
    // 1 catálogo, 2 hojas, 3 y 4 letras, 5 datos del archivo; después, dos objetos por hoja: la hoja y su dibujo
    const fuente = (nombre: string) => `<</Type/Font/Subtype/Type1/BaseFont/${nombre}/Encoding/WinAnsiEncoding>>`;
    const objetos = [`<</Type/Catalog/Pages 2 0 R/Lang(es-AR)/ViewerPreferences<</DisplayDocTitle true>>>>`, `<</Type/Pages/Count ${this.hojas.length}/Kids[${this.hojas.map((_, i) => `${6 + i * 2} 0 R`).join(" ")}]>>`,
      fuente("Helvetica"), fuente("Helvetica-Bold"), `<</Title${cadena(titulo)}/Creator(InversionesARG)>>`,
      ...this.hojas.flatMap((h, i) => { const d = h.dibujo.join("\n"); return [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${HOJA.ancho} ${HOJA.alto}]/Resources<</Font<</N 3 0 R/B 4 0 R>>>>/Contents ${7 + i * 2} 0 R/Annots[${h.enlaces.join("")}]>>`, `<</Length ${d.length}>>\nstream\n${d}\nendstream`]; })];
    let r = "%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n";
    const lugares = objetos.map((o, i) => { const lugar = r.length; r += `${i + 1} 0 obj\n${o}\nendobj\n`; return lugar; }), tabla = r.length;
    r += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${lugares.map((l) => `${String(l).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${objetos.length + 1}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${tabla}\n%%EOF\n`;
    return Uint8Array.from(r, (c) => c.charCodeAt(0));
  }
}
