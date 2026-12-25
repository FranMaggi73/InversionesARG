/** Lee los .xlsx que arma la página, para compararlos con la pantalla. No usa nada de src/xlsx.ts: abre el zip y el XML por su cuenta. */
import { crc32, inflateRawSync } from "node:zlib";

/** Una fecha llega como AAAA-MM-DD, o con la hora; un número, como número; lo demás es texto. null: vacía. */
export type Celda = number | string | null | { fecha: string };
export interface HojaLeida { encabezados: string[]; filas: Celda[][]; /** Celda → dirección. */ enlaces: Record<string, string>; formatos: Record<string, string>; xml: string }
const sacar = (t: string) => t.replace(/&(amp|lt|gt|quot);/g, (_, x: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"' })[x]!).replace(/_x005F_/g, "_");
const todas = (t: string, r: RegExp) => [...t.matchAll(r)];
const columna = (ref: string) => [.../^[A-Z]+/.exec(ref)![0]].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1;

export function abrirZip(b: Buffer): Record<string, string> {
  const fin = b.length - 22, r: Record<string, string> = {};
  if (b.readUInt32LE(fin) !== 0x06054b50) throw new Error("no termina como un zip");
  let i = b.readUInt32LE(fin + 16);
  for (let k = b.readUInt16LE(fin + 10); k; k--) {
    if (b.readUInt32LE(i) !== 0x02014b50) throw new Error("índice roto");
    const metodo = b.readUInt16LE(i + 10), suma = b.readUInt32LE(i + 16), chico = b.readUInt32LE(i + 20), crudo = b.readUInt32LE(i + 24), n = b.readUInt16LE(i + 28), donde = b.readUInt32LE(i + 42), nombre = b.toString("utf8", i + 46, i + 46 + n);
    if (b.readUInt32LE(donde) !== 0x04034b50 || b.toString("utf8", donde + 30, donde + 30 + n) !== nombre) throw new Error(`${nombre} no está donde dice`);
    const datos = b.subarray(donde + 30 + n, donde + 30 + n + chico), entero = metodo === 8 ? inflateRawSync(datos) : datos;
    if (entero.length !== crudo || crc32(entero) !== suma) throw new Error(`${nombre} está roto`);
    r[nombre] = entero.toString("utf8");
    i += 46 + n;
  }
  return r;
}
export function leerExcel(bytes: Uint8Array): Record<string, HojaLeida> {
  const z = abrirZip(Buffer.from(bytes)), textos = todas(z["xl/sharedStrings.xml"]!, /<si><t[^>]*>([^<]*)<\/t><\/si>/g).map((m) => sacar(m[1]!));
  const codigos = Object.fromEntries(todas(z["xl/styles.xml"]!, /<numFmt numFmtId="(\d+)" formatCode="([^"]*)"/g).map((m) => [m[1]!, m[2]!])), estilos = todas(/<cellXfs[\s\S]*<\/cellXfs>/.exec(z["xl/styles.xml"]!)![0], /<xf numFmtId="(\d+)"/g).map((m) => codigos[m[1]!] ?? m[1]!);
  const donde = (rels: string) => Object.fromEntries(todas(rels, /<Relationship Id="(\w+)" Type="[^"]*" Target="([^"]*)"/g).map((m) => [m[1]!, sacar(m[2]!)])), partes = donde(z["xl/_rels/workbook.xml.rels"]!);
  return Object.fromEntries(todas(z["xl/workbook.xml"]!, /<sheet name="([^"]*)" sheetId="\d+" r:id="(\w+)"\/>/g).map(([, nombre, id]) => {
    const archivo = partes[id!]!, xml = z[`xl/${archivo}`]!, rels = donde(z[`xl/${archivo.replace("/", "/_rels/")}.rels`] ?? ""), formatos: Record<string, string> = {};
    const filas = todas(xml, /<row r="(\d+)">(.*?)<\/row>/g).map((f) => {
      const r: Celda[] = [];
      for (const [, ref, s, tipo, v] of todas(f[2]!, /<c r="([A-Z]+\d+)" s="(\d+)"( t="s")?><v>([^<]*)<\/v><\/c>/g)) {
        const formato = estilos[Number(s)]!;
        formatos[ref!] = formato;
        r[columna(ref!)] = tipo ? textos[Number(v)]! : /yyyy/.test(formato) ? { fecha: new Date(Date.UTC(1899, 11, 30) + Math.round(Number(v) * 1440) * 60_000).toISOString().slice(0, /hh/.test(formato) ? 16 : 10) } : Number(v);
      }
      return r;
    });
    const encabezados = filas.shift()! as string[];
    return [sacar(nombre!), { encabezados, xml, formatos, filas: filas.map((f) => encabezados.map((_, i) => f[i] ?? null)), enlaces: Object.fromEntries(todas(xml, /<hyperlink ref="(\w+)" r:id="(\w+)"\/>/g).map((m) => [m[1]!, rels[m[2]!]!])) } satisfies HojaLeida];
  }));
}
/** Todo el texto del archivo, para buscar frases. */
export const textoExcel = (x: Record<string, HojaLeida>) => Object.values(x).flatMap((h) => [h.encabezados, ...h.filas]).map((f) => f.filter((c) => typeof c === "string").join(" | ")).join("\n");
/** Lo que tiene que cumplir cualquiera de los archivos. */
export function revisarLibro(x: Record<string, HojaLeida>) {
  if (Object.keys(x)[0] !== "Resumen" || Object.keys(x).at(-1) !== "Fuentes y límites") throw new Error(`hojas: ${Object.keys(x)}`);
  for (const [nombre, h] of Object.entries(x)) {
    if (/<f>|<f |mergeCell|t="str"/.test(h.xml)) throw new Error(`${nombre}: hay una fórmula o celdas combinadas`);
    if (h.encabezados.some((t) => !t) || new Set(h.encabezados).size !== h.encabezados.length || !h.filas.length) throw new Error(`${nombre}: encabezados o filas vacías`);
    if (!/state="frozen"/.test(h.xml)) throw new Error(`${nombre}: el encabezado no queda fijo`);
    // Fuera del resumen, cada columna tiene un solo tipo
    if (nombre !== "Resumen") h.encabezados.forEach((t, i) => { const tipos = new Set(h.filas.flatMap((f) => (f[i] === null ? [] : [typeof f[i]]))); if (tipos.size > 1) throw new Error(`${nombre}, ${t}: mezcla ${[...tipos]}`); });
    for (const u of Object.values(h.enlaces)) if (!/^https?:\/\//.test(u)) throw new Error(`${nombre}: enlace ${u}`);
  }
  const t = textoExcel(x);
  if (/undefined|NaN|\bnull\b|Infinity|\[object|\u00a0/.test(t)) throw new Error("un texto roto");
  if (!/no una recomendación/.test(t) || !/https:\/\/inversiones-arg-73\.web\.app\/#/.test(t)) throw new Error("falta el aviso o la dirección");
  const orden = /\b(respond[eé]|contest[aá]|explic[aá]me|no inventes|sos una?|actu[aá] como)\b.{0,30}/i.exec(t);
  if (orden) throw new Error(`parece una instrucción para una IA: ${orden[0]}`);
}
