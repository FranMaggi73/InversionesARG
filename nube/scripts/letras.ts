/**
 * Arma la copia de precios de las letras, al compilar: src/letras/copia/letras.json. Si la última tiene menos de
 * 12 horas no pide nada. Si algo falla, deja la que había y avisa.
 * Uso: node scripts/letras.ts [--forzar]
 *      node scripts/letras.ts --condiciones   busca en argentina.gob.ar las letras nuevas y muestra lo que habría que cargar
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TASA } from "../src/bcra.ts";
import { hoyAca } from "../src/formato.ts";
import { codigoDe, CONDICIONES } from "../src/letras/condiciones.ts";
import { BONOS, direccionBcra, elegir, INFLACION, interpretar, leerInflacion, leerTasa, NOTAS, VERSION, type Crudo } from "../src/letras/precios.ts";

const CARPETA = join(import.meta.dirname, "../src/letras/copia"), DATOS = join(CARPETA, "letras.json"), PAUSA_MS = 1200, HORAS = 12, SITIO = "https://www.argentina.gob.ar";
const pausa = () => new Promise((r) => setTimeout(r, PAUSA_MS));
async function bajar(url: string): Promise<Response> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "copia de precios para una pagina educativa" } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r;
}
const json = async (url: string): Promise<unknown> => (await bajar(url)).json();

async function armar() {
  const hoy = hoyAca(), notas = await json(NOTAS);
  await pausa();
  const bonos = await json(BONOS), tasa = leerTasa(await json(direccionBcra(TASA, hoy, 20))), inflacion = leerInflacion(await json(direccionBcra(INFLACION, hoy, 100)));
  if (!tasa || !inflacion) throw new Error("el Banco Central no mandó la tasa o la inflación");
  const crudo: Crudo = { version: VERSION, bajada: new Date().toISOString(), filas: elegir(notas, bonos), tasa, inflacion }, d = interpretar(crudo);
  mkdirSync(CARPETA, { recursive: true });
  writeFileSync(`${DATOS}.nuevo`, JSON.stringify(crudo));
  renameSync(`${DATOS}.nuevo`, DATOS);
  console.log(`letras: ${Object.keys(d.precios).length} con precio, consultadas el ${d.dia}`);
  if (d.sinPrecio.length) console.warn(`ATENCIÓN: sin un precio que sirva: ${d.sinPrecio.join(", ")}.`);
  if (d.nuevas.length) console.warn(`ATENCIÓN: letras sin condiciones cargadas: ${d.nuevas.join(", ")}. Buscalas con: node scripts/letras.ts --condiciones`);
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fecha = (d: string, m: string, a: string) => { const n = MESES.indexOf(m.toLowerCase()) + 1; return n ? `${a}-${String(n).padStart(2, "0")}-${d.padStart(2, "0")}` : null; };
/** El texto de una página oficial, un renglón por celda o párrafo. */
export const renglones = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<br\s*\/?>|<\/(p|tr|td|th|li|h\d|div)>/g, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
const TITULO = /^(?:[a-z]\. )?(LETRA|BONO) DEL TESORO NACIONAL CAPITALIZABLE EN PESOS CON VENCIMIENTO (\d{1,2}) DE ([A-ZÁÉÍÓÚ]+) DE (\d{4}) \((?:[A-Z0-9]+ ?[-–] ?)?nuev[ao]\)/i;
export interface Hallada { codigo: string; vence: string; tem?: number; emision?: string }
/** Las capitalizables nuevas de un llamado (trae la emisión) o de un resultado (trae la tasa). */
export function nuevasEn(html: string): Hallada[] {
  const r = renglones(html), halladas = new Map<string, Hallada>();
  r.forEach((x, i) => {
    const t = TITULO.exec(x), vence = t && fecha(t[2]!, t[3]!, t[4]!);
    if (!t || !vence) return;
    const codigo = codigoDe(vence, t[1]!.toUpperCase() === "BONO" ? "T" : "S"), h = halladas.get(codigo) ?? { codigo, vence }, fin = r.findIndex((y, j) => j > i && /TESORO NACIONAL/.test(y)), celdas = r.slice(i + 1, Math.min(i + 9, fin < 0 ? r.length : fin));
    const tem = celdas.map((y) => /^(\d,\d{2}) ?%/.exec(y)?.[1]).find(Boolean), e = celdas[0] === "Fecha de emisión" ? /^(\d{1,2}) de (\p{L}+) de (\d{4})$/u.exec(celdas[1] ?? "") : null, emision = e && fecha(e[1]!, e[2]!, e[3]!);
    halladas.set(codigo, { ...h, ...(tem && { tem: Number(tem.replace(",", ".")) }), ...(emision && { emision }) });
  });
  return [...halladas.values()];
}

async function condiciones() {
  const lista = await (await bajar(`${SITIO}/economia/finanzas/noticias`)).text();
  const enlaces = [...new Set([...lista.matchAll(/href="(\/noticias\/(?:llamado-licitacion|resultado-de-la-licitacion-por-efectivo)-[^"]+)"/g)].map((m) => m[1]!))].slice(0, 8), todas = new Map<string, Hallada & { paginas: string[] }>();
  for (const e of enlaces) {
    await pausa();
    for (const h of nuevasEn(await (await bajar(SITIO + e)).text())) todas.set(h.codigo, { ...todas.get(h.codigo), ...h, paginas: [...(todas.get(h.codigo)?.paginas ?? []), SITIO + e] });
  }
  console.log(`${enlaces.length} páginas revisadas.`);
  let mal = 0;
  for (const h of todas.values()) {
    const c = CONDICIONES.find((x) => x.codigo === h.codigo), igual = c && c.vence === h.vence && (h.tem ?? c.tem) === c.tem && (h.emision ?? c.emision) === c.emision;
    if (!igual) mal++;
    console.log(`${igual ? "igual  " : c ? "DISTINTA" : "NUEVA  "} ${h.codigo}: emisión ${h.emision ?? "sin confirmar"}, vence ${h.vence}, tasa mensual ${h.tem ?? "sin confirmar"} %\n        ${h.paginas.join("\n        ")}`);
  }
  if (!todas.size) console.log("No apareció ninguna letra de tasa fija nueva. Puede haber cambiado la página: mirala a mano.");
  if (mal) { console.log("Revisá los enlaces antes de cargar algo en src/letras/condiciones.ts."); process.exitCode = 1; }
}

if (import.meta.main) {
  if (process.argv.includes("--condiciones")) await condiciones();
  else {
    const previa: Crudo | null = existsSync(DATOS) ? JSON.parse(readFileSync(DATOS, "utf8")) : null, hora = previa?.version === VERSION ? Date.parse(previa.bajada) : null;
    if (hora === null || process.argv.includes("--forzar") || Date.now() - hora > HORAS * 3_600_000) {
      try { await armar(); } catch (e) {
        if (hora === null) throw e;
        console.warn(`ATENCIÓN: no se pudo renovar la copia de las letras (${e instanceof Error ? e.message : e}). Queda la del ${new Date(hora).toISOString().slice(0, 10)}.`);
      }
    }
  }
}
