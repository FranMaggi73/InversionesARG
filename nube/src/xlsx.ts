/** Escribe un .xlsx: un zip con XML. No sabe nada de inversiones. Se baja recién al tocar «Descargar Excel». */

/** Lo que entra en una celda. Un texto es siempre texto, nunca una fórmula, y null deja la celda vacía. `anio` va sin separador de miles; `dia` es AAAA-MM-DD; `hora`, un momento, que se escribe en hora argentina. */
export type Dato = number | string | null | { n: number; decimales: number } | { anio: number } | { dia: string } | { hora: number } | { enlace: string };
export interface Columna { titulo: string; /** En letras. Si falta, sale de lo que tiene adentro. */ ancho?: number; /** De los números de la columna. */ decimales?: number }
/** Una tabla por hoja: los encabezados van en la primera fila. */
export interface Hoja { nombre: string; columnas: Columna[]; filas: Dato[][] }
/** `nombre`: el del archivo, sin la extensión. */
export interface Libro { nombre: string; titulo: string; hojas: Hoja[] }

const DIA = 86_400_000, CERO = Date.UTC(1899, 11, 30), ARGENTINA = -3 * 3_600_000;
/** Los días desde el 30/12/1899: así guarda Excel las fechas. */
export const serial = (ms: number) => (ms - CERO) / DIA;

// ---------- Textos ----------
/** Sin espacios raros ni lo que un XML no admite. «_x0041_» sería una letra escrita en código para Excel: se escapa para que quede igual. */
const limpio = (t: string) => t.slice(0, 32_000).replace(/[\u00a0\u202f]/g, " ").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/gu, "").replace(/_(?=x[0-9a-f]{4}_)/gi, "_x005F_");
const xml = (t: string) => limpio(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Solo http y https. Excel da por roto un archivo con una dirección mal escrita: la que tenga algo raro queda como texto, sin enlace. */
export const seVisita = (u: string) => u.length <= 2000 && /^https?:\/\/[\w.-]+(:\d+)?([/?](%[0-9a-f]{2}|[\w\-.~:/?@!$&'()*+,;=])*)?(#(%[0-9a-f]{2}|[\w\-.~:/?@!$&'()*+,;=])*)?$/i.test(u);

// ---------- Formatos ----------
const NUMEROS = ["#,##0", "#,##0.0", "#,##0.00", "#,##0.000", "#,##0.0000"];
const TITULO = 1, TEXTO = 2, COMILLA = 3, ENLACE = 4, FECHA = 5, HORA = 6, ANIO = 7, NUMERO = 8;
const ESTILOS = (() => {
  const formatos = ["dd/mm/yyyy", "dd/mm/yyyy hh:mm", "0", ...NUMEROS], arriba = (parte = "") => `<alignment vertical="top"${parte}/>`, renglones = arriba(' horizontal="left" indent="1" wrapText="1"');
  const x = (letra: number, relleno: number, formato: number, alinear: string, extra = "") => `<xf numFmtId="${formato}" fontId="${letra}" fillId="${relleno}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"${extra}>${alinear}</xf>`;
  const estilos = [x(0, 0, 0, arriba()), x(1, 2, 0, renglones), x(0, 0, 49, renglones), x(0, 0, 49, renglones, ' quotePrefix="1"'), x(2, 0, 49, renglones), ...formatos.map((_, i) => x(0, 0, 164 + i, arriba()))];
  return `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${formatos.length}">${formatos.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${f}"/>`).join("")}</numFmts>`
    + `<fonts count="3"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font><font><u/><sz val="11"/><color rgb="FF0B5CAD"/><name val="Calibri"/><family val="2"/></font></fonts>`
    + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF12261F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`
    + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${estilos.length}">${estilos.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
})();

// ---------- Hojas ----------
const letra = (i: number): string => (i < 26 ? "" : letra(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + i % 26);
/** Cuánto ocupa lo que se ve, para el ancho de la columna. */
const largo = (d: Dato): number => (d === null ? 0 : typeof d === "string" ? d.length : typeof d === "number" ? Math.round(d).toLocaleString("en-US").length + 3 : "n" in d ? Math.round(d.n).toLocaleString("en-US").length + 3 : "anio" in d ? 5 : "dia" in d ? 11 : "hora" in d ? 17 : 45);
const anchoDe = (c: Columna, i: number, filas: Dato[][]) => c.ancho ?? Math.min(45, Math.max(...c.titulo.split(" ").map((p) => p.length + 2), Math.min(16, c.titulo.length + 2), filas.reduce((a, f) => Math.max(a, largo(f[i] ?? null) + 1), 0)));

function hojaXml({ columnas, filas }: Hoja, textos: Map<string, number>): { hoja: string; enlaces: string } {
  const enlaces: string[] = [], direcciones: string[] = [], texto = (t: string) => { const y = xml(t); if (!textos.has(y)) textos.set(y, textos.size); return textos.get(y)!; };
  const celda = (d: Dato, donde: string, c: Columna): string => {
    if (d === null || d === "") return "";
    if (typeof d === "string") return `<c r="${donde}" s="${/^[=+\-@\t\r＝＋－＠]/.test(d) ? COMILLA : TEXTO}" t="s"><v>${texto(d)}</v></c>`;
    if (typeof d === "object" && "enlace" in d) {
      if (!seVisita(d.enlace)) return celda(d.enlace, donde, c);
      direcciones.push(d.enlace);
      enlaces.push(`<hyperlink ref="${donde}" r:id="rId${direcciones.length}"/>`);
      return `<c r="${donde}" s="${ENLACE}" t="s"><v>${texto(d.enlace)}</v></c>`;
    }
    const [v, s] = typeof d === "number" ? [d, NUMERO + (c.decimales ?? 0)] : "n" in d ? [d.n, NUMERO + d.decimales] : "anio" in d ? [d.anio, ANIO] : "dia" in d ? [serial(Date.parse(d.dia)), FECHA] : [Math.round(serial(d.hora + ARGENTINA) * 1440) / 1440, HORA];
    if (!Number.isFinite(v)) throw new Error(`un número que no es un número en ${donde}`);
    return `<c r="${donde}" s="${s}"><v>${v}</v></c>`;
  };
  const cuerpo = filas.map((f, i) => `<row r="${i + 2}">${f.map((d, j) => celda(d, `${letra(j)}${i + 2}`, columnas[j]!)).join("")}</row>`).join("");
  return {
    hoja: `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="A1:${letra(columnas.length - 1)}${filas.length + 1}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>`
      + `<cols>${columnas.map((c, j) => `<col min="${j + 1}" max="${j + 1}" width="${anchoDe(c, j, filas)}" customWidth="1"/>`).join("")}</cols><sheetData><row r="1">${columnas.map((c, j) => `<c r="${letra(j)}1" s="${TITULO}" t="s"><v>${texto(c.titulo)}</v></c>`).join("")}</row>${cuerpo}</sheetData>${enlaces.length ? `<hyperlinks>${enlaces.join("")}</hyperlinks>` : ""}</worksheet>`,
    enlaces: direcciones.map((u, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${xml(u)}" TargetMode="External"/>`).join(""),
  };
}

// ---------- Zip ----------
const TABLA = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = TABLA[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** null en un navegador de antes de 2023, que no sabe comprimir: el archivo sale igual, más grande. */
async function comprimir(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
  try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer()); } catch { return null; }
}
async function zip(archivos: [nombre: string, texto: string][]): Promise<Uint8Array<ArrayBuffer>> {
  const partes: Uint8Array[] = [], indice: Uint8Array[] = [], bytes = new TextEncoder();
  let lugar = 0;
  /** Los campos de un encabezado, cada uno de 2 o 4 bytes. */
  const campos = (...x: [valor: number, largo: 2 | 4][]) => { const b = new Uint8Array(x.reduce((a, y) => a + y[1], 0)), v = new DataView(b.buffer); let i = 0; for (const [n, l] of x) { if (l === 2) v.setUint16(i, n, true); else v.setUint32(i, n, true); i += l; } return b; };
  for (const [nombre, texto] of archivos) {
    const crudo = bytes.encode(texto), chico = await comprimir(crudo), datos = chico ?? crudo, n = bytes.encode(nombre);
    // Versión 2.0, sin marcas, comprimido o no, y una fecha fija (01/01/1980): el mismo contenido da siempre el mismo archivo
    const comun = [[20, 2], [0, 2], [chico ? 8 : 0, 2], [0, 2], [33, 2], [crc(crudo), 4], [datos.length, 4], [crudo.length, 4], [n.length, 2], [0, 2]] as [number, 2 | 4][];
    const cabeza = campos([0x04034b50, 4], ...comun);
    partes.push(cabeza, n, datos);
    indice.push(campos([0x02014b50, 4], [20, 2], ...comun, [0, 2], [0, 2], [0, 2], [0, 4], [lugar, 4]), n);
    lugar += cabeza.length + n.length + datos.length;
  }
  const tam = indice.reduce((a, x) => a + x.length, 0), todo = [...partes, ...indice, campos([0x06054b50, 4], [0, 2], [0, 2], [archivos.length, 2], [archivos.length, 2], [tam, 4], [lugar, 4], [0, 2])], r = new Uint8Array(todo.reduce((a, x) => a + x.length, 0));
  let i = 0;
  for (const x of todo) { r.set(x, i); i += x.length; }
  return r;
}

export async function escribir({ titulo, hojas }: Libro): Promise<Uint8Array<ArrayBuffer>> {
  const textos = new Map<string, number>(), armadas = hojas.map((x) => hojaXml(x, textos)), OFICINA = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PAQUETE = "http://schemas.openxmlformats.org/package/2006", CONTENIDO = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const relaciones = (x: string) => `<Relationships xmlns="${PAQUETE}/relationships">${x}</Relationships>`, una = (id: string, tipo: string, a: string) => `<Relationship Id="${id}" Type="${tipo}" Target="${a}"/>`;
  const archivos: [string, string][] = [
    ["[Content_Types].xml", `<Types xmlns="${PAQUETE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CONTENIDO}.sheet.main+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CONTENIDO}.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="${CONTENIDO}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${CONTENIDO}.sharedStrings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
    ["_rels/.rels", relaciones(una("rId1", `${OFICINA}/officeDocument`, "xl/workbook.xml") + una("rId2", `${PAQUETE}/relationships/metadata/core-properties`, "docProps/core.xml"))],
    ["docProps/core.xml", `<cp:coreProperties xmlns:cp="${PAQUETE}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(titulo)}</dc:title><dc:creator>InversionesARG</dc:creator></cp:coreProperties>`],
    ["xl/workbook.xml", `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFICINA}"><sheets>${hojas.map((x, i) => `<sheet name="${xml(x.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", relaciones(hojas.map((_, i) => una(`rId${i + 1}`, `${OFICINA}/worksheet`, `worksheets/sheet${i + 1}.xml`)).join("") + una(`rId${hojas.length + 1}`, `${OFICINA}/styles`, "styles.xml") + una(`rId${hojas.length + 2}`, `${OFICINA}/sharedStrings`, "sharedStrings.xml"))],
    ["xl/styles.xml", ESTILOS],
    ["xl/sharedStrings.xml", `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" uniqueCount="${textos.size}">${[...textos.keys()].map((t) => `<si><t xml:space="preserve">${t}</t></si>`).join("")}</sst>`],
    ...armadas.flatMap(({ hoja, enlaces }, i): [string, string][] => [[`xl/worksheets/sheet${i + 1}.xml`, hoja], ...(enlaces ? [[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, relaciones(enlaces)] as [string, string]] : [])]),
  ];
  return zip(archivos.map(([n, t]) => [n, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${t}`]));
}
