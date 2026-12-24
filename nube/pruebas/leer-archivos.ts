/** Lee los archivos que arma la página, para compararlos con la pantalla. No usa nada de src/informe.ts ni de src/pdf.ts. */
const DE_WINDOWS = new TextDecoder("windows-1252");
/** El texto de un PDF hecho por la página, renglón por renglón. De paso revisa que la tabla de objetos apunte bien. */
export function textoPdf(bytes: Uint8Array): string {
  const crudo = Buffer.from(bytes).toString("latin1"), inicio = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(crudo)?.[1]);
  if (!crudo.startsWith("%PDF-1.4") || !crudo.startsWith("xref", inicio)) throw new Error("no es un PDF sano");
  [...crudo.slice(inicio).matchAll(/^(\d{10}) 00000 n $/gm)].forEach((m, i) => { if (!crudo.startsWith(`${i + 1} 0 obj`, Number(m[1]))) throw new Error(`el objeto ${i + 1} no está donde dice`); });
  for (const m of crudo.matchAll(/<<\/Length (\d+)>>\nstream\n/g)) if (!crudo.startsWith("\nendstream", m.index + m[0].length + Number(m[1]))) throw new Error("un dibujo mide otra cosa");
  // El pie de cada hoja va al final de su dibujo: se saca para que no corte las frases que siguen en la hoja siguiente
  return [...crudo.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map(([, d]) => [...d!.matchAll(/\/[NB] ([\d.]+) Tf [\d.]+ ([\d.]+) Td \(((?:\\.|[^\\)])*)\) Tj/g)].filter((m) => Number(m[2]) > 40).map((m) => DE_WINDOWS.decode(Buffer.from(m[3]!.replace(/\\(.)/g, "$1"), "latin1")).replaceAll("\u00a0", " ")).join(" ")).join(" ");
}
/** Una planilla separada por punto y coma, con comillas. */
export function celdasCsv(t: string): string[][] {
  const filas: string[][] = [[""]];
  let entre = false;
  for (let i = 1; i < t.length; i++) {
    const x = t[i]!, fila = filas.at(-1)!;
    if (entre) { if (x !== '"') fila[fila.length - 1] += x; else if (t[i + 1] === '"') { fila[fila.length - 1] += x; i++; } else entre = false; }
    else if (x === '"') entre = true; else if (x === ";") fila.push(""); else if (x === "\r") { filas.push([""]); i++; } else fila[fila.length - 1] += x;
  }
  return filas;
}
