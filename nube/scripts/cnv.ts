/**
 * Trae de la Comisión Nacional de Valores los balances de los últimos trimestres y los pagos de dividendos de las 41 empresas, y arma
 * src/copia/cnv.json. Corre solo con `npm run copia`: la única lista escrita a mano es la de los CUIT.
 *
 * Cada ficha se pide una sola vez y queda guardada en src/copia/cnv-fichas.json. Va de a un pedido, con pausas. Si un sitio rechaza los
 * pedidos no se insiste: queda lo anterior y se avisa. Uso: node scripts/cnv.ts [--forzar]
 * CARPETA=ruta lee de ahí las listas, las fichas y el control, sin pedir nada (así se prueba).
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { BCRA } from "../src/bcra.ts";
import { CIK } from "../src/balances.ts";
import { leerCopia as leerCedears } from "../src/cedears/copia.ts";
import { codificar, distancias } from "../src/codigo.ts";
import { leerCopia, sumarMas } from "../src/copia.ts";
import { sumarDias } from "../src/cuentas.ts";
import { EMPRESAS } from "../src/empresas.ts";
import { VERSION_CNV, type Cnv, type Cuentas, type Pago } from "../src/informes.ts";
import { saltos, type Salto, type Serie } from "../src/splits.ts";
import { enAviso, listar, type Control, type Hallado, type Pagado } from "./dividendos.ts";
import { cierreDe, esBalance, esDividendo, leerBalance, leerFormulario, leerLista, MONEDA, TIPO, type Aviso, type Leida } from "./fichas.ts";
import { accionesEn, armar, cambiosDeAcciones, divisiones, enPesos, mesDeCierre, nominal, ordenar, type Pistas, type Presentado } from "./trimestres.ts";

/** El CUIT de cada empresa: es su número en la CNV. Del listado oficial de emisoras. */
const CUIT: Readonly<Record<string, string>> = { AGRO: "30503087967", ALUA: "30522780606", GAMI: "30709967424", BHIP: "30500011072", BMA: "30500010084", BPAT: "30500006613", BBAR: "30500003193", BOLT: "30500179151", BYMA: "30715471953", CVH: "30715591231", CGPA2: "30657864281", CAPX: "30629827060", CARC: "30504249227", CECO2: "30652254248", CEPU: "33650305499", COME: "33526316989", CTIO: "30587480359", CRES: "30509300700", DGCU2: "33657865589", EDN: "30655116202", GGAL: "30704962807", OEST: "30663498513", HAVA: "30708544082", HARG: "30501111127", INVJ: "30640285431", IRSA: "30525322749", LEDE: "30501250305", LOMA: "30500530851", METR: "30657863676", MIRG: "30578036071", MOLA: "30715118773", MORI: "30525346389", PAMP: "30526552659", RICH: "30501152826", SUPV: "30617442937", TECO2: "30639453738", TXAR: "30516888241", TRAN: "30663148776", TGNO4: "30657863056", TGSU2: "30657862068", YPFD: "30546689979" };
/** El dólar oficial mayorista del Banco Central: es el que usan los balances. */
const MAYORISTA = 5;
const COPIA = join(import.meta.dirname, "../src/copia"), ARCHIVO = join(COPIA, "cnv.json"), GUARDADAS = join(COPIA, "cnv-fichas.json"), PAUSA_MS = 300, HORAS = 20, FALLAS = 5;
/** Los trimestres de dos años, y el cierre anterior, que hace falta para saber en qué moneda están. Los dividendos, los de diez años. */
const BALANCES_DIAS = 1200, LISTA_ANIOS = 11, FICHAS_VERSION = 1, BUSCADOR = 2;
export const LISTA = (cuit: string) => `https://www.cnv.gov.ar/SitioWeb/Empresas/Empresa/${cuit}`;
const FICHA = (id: string) => `https://aif2.cnv.gov.ar/presentations/publicview/${id}`;
interface Guardadas { version: number; fichas: Record<string, Leida | null>; /** Los avisos ante la SEC, por empresa y corte. */ avisos: Record<string, (Pago & { corte: string; parcial?: true }) | null>; /** Con qué versión del buscador se leyeron: al cambiar, se buscan otra vez. */ buscador?: number; control: Record<string, Control[]> }

/** Con esto no se insiste: el sitio no quiere más pedidos. */
class Rechazo extends Error {}
const carpeta = process.env.CARPETA;
async function pedir(url: string, tope = 60_000): Promise<string> {
  await new Promise((listo) => setTimeout(listo, PAUSA_MS));
  const r = await fetch(url, { headers: { "user-agent": url.includes("sec.gov") ? "node" : "pagina educativa" }, signal: AbortSignal.timeout(tope) });
  if (r.status === 403 || r.status === 429) throw new Rechazo(`${new URL(url).host} contestó ${r.status}`);
  if (!r.ok) throw new Error(`${new URL(url).host} contestó ${r.status}`);
  return r.text();
}
const local = (ruta: string) => { const r = join(carpeta!, ruta); return existsSync(r) ? readFileSync(r, "utf8") : null; };
const escribir = (ruta: string, v: unknown) => { writeFileSync(`${ruta}.nuevo`, JSON.stringify(v)); renameSync(`${ruta}.nuevo`, ruta); };

async function mayorista(desde: string, hasta: string): Promise<Serie> {
  const v = carpeta ? local("mayorista.json") : null;
  if (v) return JSON.parse(v);
  const r = JSON.parse(await pedir(`${BCRA}/${MAYORISTA}?desde=${desde}&hasta=${hasta}&limit=3000`)), filas: { fecha: string; valor: number }[] = r.results.filter((x: any) => x.idVariable === MAYORISTA).flatMap((x: any) => x.detalle);
  if (filas.length < 200 || filas.length < r.metadata.resultset.count || filas.some((x) => !(x.valor > 0))) throw new Error("el dólar mayorista del Banco Central llegó incompleto");
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return { fechas: filas.map((x) => x.fecha), cierres: filas.map((x) => x.valor) };
}
/** Los pagos que figuran en Yahoo. Es un control: no se publican. */
export function leerControl(v: any): Control[] {
  const r = v?.chart?.result?.[0];
  if (!r?.meta) throw new Error("el control de dividendos contestó algo que no se entiende");
  return Object.values<any>(r.events?.dividends ?? {}).filter((x) => x.amount > 0).map((x): Control => [new Date(x.date * 1000).toISOString().slice(0, 10), x.amount]).sort(([a], [b]) => a.localeCompare(b));
}
async function control(ticker: string): Promise<Control[]> {
  if (carpeta) return JSON.parse(local(`yahoo/${ticker}.json`) ?? '{"d":[]}').d;
  return leerControl(JSON.parse(await pedir(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}.BA?range=${LISTA_ANIOS}y&interval=3mo&events=div`, 20_000)));
}
/** De un aviso ante la SEC queda el texto, sin las imágenes ni las etiquetas. */
const enTexto = (x: string) => x.replace(/<TYPE>(GRAPHIC|PDF|ZIP|XML|EX-101)[\s\S]*?<\/DOCUMENT>/g, "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;|&#xA0;/gi, " ").replace(/&#?\w+;/g, "'").replace(/\s+/g, " ");
/** Los pagos sin formulario en la CNV, en los avisos que la misma empresa presentó ante la SEC por esos días. */
async function avisosSec(ticker: string, faltan: readonly Control[], g: Guardadas, acciones: (dia: string) => number | null, hasta: string) {
  const nuevos = faltan.filter(([corte]) => !(`${ticker} ${corte}` in g.avisos)), cik = CIK[ticker];
  if (carpeta || !cik || !nuevos.length) return;
  const { form, filingDate, accessionNumber, size } = JSON.parse(await pedir(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`)).filings.recent, textos = new Map<string, string>();
  for (const c of nuevos) {
    let hallado: (Pago & { corte: string; parcial?: true }) | null = null, juntos = "";
    const cuantas = acciones(c[0]), partes = divisiones(ticker, c[0], hasta), anotar = (x: Hallado | null, n: string, url: string) => { if (x) hallado = { corte: c[0], ...x, numero: n, enlace: url }; };
    for (let i = 0; i < form.length && !hallado; i++) {
      if (form[i] !== "6-K" || filingDate[i] < sumarDias(c[0], -25) || filingDate[i] > sumarDias(c[0], 5) || size[i] > 1_500_000) continue;
      const n: string = accessionNumber[i], url = `https://www.sec.gov/Archives/edgar/data/${cik}/${n}.txt`;
      if (!textos.has(n)) textos.set(n, enTexto(await pedir(url)));
      anotar(enAviso(textos.get(n)!, c, cuantas, partes), n, url);
      // A veces el monto está en un aviso y la fecha en otro de los mismos días
      if (!hallado && juntos) anotar(enAviso(`${juntos} ${textos.get(n)!}`, c, cuantas, partes), n, url);
      if (/dividend/i.test(textos.get(n)!)) juntos = `${juntos} ${textos.get(n)!}`;
    }
    // El aviso puede llegar después: lo reciente se vuelve a buscar
    if (hallado || c[0] < sumarDias(new Date().toISOString().slice(0, 10), -60)) g.avisos[`${ticker} ${c[0]}`] = hallado;
  }
}

async function traer(ticker: string, g: Guardadas, base: { cer: Serie; dolar: Serie; ccl: Serie; hasta: string; precio: number; plata: number | undefined; sec: Cuentas | undefined; saltos: readonly Salto[] }): Promise<{ cuentas: Cuentas | string; dividendos: ReturnType<typeof listar> | null }> {
  const { hasta, cer, dolar, ccl } = base, cuit = CUIT[ticker]!, desde = `1/1/${Number(hasta.slice(0, 4)) - LISTA_ANIOS + 1}`;
  const html = carpeta ? local(`listas/${ticker}.html`) ?? "" : await pedir(`${LISTA(cuit)}?fdesde=${encodeURIComponent(desde)}`, 120_000), lista = leerLista(html).filter((a) => a.fecha <= hasta);
  if (!lista.length) throw new Error("la lista de la CNV llegó vacía o cambió de forma");
  /** De cada cierre, solo el último que se presentó. */
  const ultimos = new Map<string, Aviso>();
  for (const a of lista) if (esBalance(a) && a.ficha && (cierreDe(a) ?? "") >= sumarDias(hasta, -BALANCES_DIAS)) { const k = `${cierreDe(a)} ${/ CONSOLIDADO/.test(a.que)}`, x = ultimos.get(k); if (!x || a.fecha > x.fecha || (a.fecha === x.fecha && Number(a.numero) > Number(x.numero))) ultimos.set(k, a); }
  const balances = [...ultimos.values()], formularios = lista.filter((a) => esDividendo(a) && a.ficha);
  /** Para saber cuántas acciones había cuando pagó: el anual de cada año, desde el anterior a su primer formulario. No se usan en las cuentas. */
  const viejos = new Map<string, Aviso>(), primero = formularios.reduce((a, x) => (x.fecha < a ? x.fecha : a), hasta);
  for (const a of lista) if (esBalance(a) && a.ficha && / ANUAL/.test(a.que) && !balances.includes(a)) { const k = cierreDe(a) ?? "", x = viejos.get(k); if (k >= sumarDias(primero, -400) && k < sumarDias(hasta, -BALANCES_DIAS) && (!x || (/ CONSOLIDADO/.test(a.que) && !/ CONSOLIDADO/.test(x.que)))) viejos.set(k, a); }
  let fallas = 0;
  for (const a of [...balances, ...formularios, ...viejos.values()]) if (!(a.ficha! in g.fichas)) try {
    const h = carpeta ? local(`pub/${a.ficha}.html`) : await pedir(FICHA(a.ficha!));
    if (h === null) continue;
    const b = esBalance(a) ? leerBalance(h, a) : null, d = b ? null : leerFormulario(h);
    g.fichas[a.ficha!] = b ? { b } : d ? { d } : null;
  } catch (e) { if (e instanceof Rechazo || ++fallas >= FALLAS) throw e; }
  const leidos = (v: readonly Aviso[]) => v.flatMap((a): Presentado[] => { const x = g.fichas[a.ficha!]; return x && "b" in x ? [{ ...x.b, presentado: a.fecha, numero: a.numero, enlace: FICHA(a.ficha!) }] : []; }), hechos = leidos(balances);
  const pagados = formularios.filter((a) => a.ficha! in g.fichas).map((a): Pagado => { const x = g.fichas[a.ficha!]; return { presentado: a.fecha, numero: a.numero, enlace: FICHA(a.ficha!), f: x && "d" in x ? x.d : null }; });
  const pistas: Pistas = { capitales: pagados.flatMap(({ presentado, f }) => (f && presentado > sumarDias(hasta, -1500) && f.tipo.length === 1 && f.tipo[0] !== TIPO.acciones && f.moneda[0] === MONEDA.pesos && f.monto[0] && f.porcentaje[0] ? [f.monto[0] / f.porcentaje[0] * 100] : [])), ...(base.plata && { negociadas: base.plata / base.precio }) };
  const cuentas = armar(ticker, hechos, { cer, dolar, pistas, sec: base.sec, banco: EMPRESAS.find((e) => e.ticker === ticker)!.grupo === "Bancos y bolsa" });

  // Los dividendos: sin el control de esta vez, sirve el último que se haya podido traer
  try { g.control[ticker] = await control(ticker); } catch (e) { console.error(`ATENCIÓN: ${ticker}: ${(e as Error).message}. ${g.control[ticker] ? "Los dividendos se controlan con lo que había." : "Sus dividendos quedan sin confirmar."}`); }
  const suyo = g.control[ticker], todos = [...leidos([...viejos.values()]), ...hechos], mes = mesDeCierre(hechos), enPlata = mes ? enPesos(ordenar(todos, mes), pistas) : "";
  if (!suyo) return { cuentas, dividendos: null };
  const b = typeof enPlata === "string" ? [] : enPlata, delDia = (dia: string) => b.filter((x) => x.cierre <= dia).at(-1) ?? b[0], vn = (dia: string) => { const y = b.filter((x) => x.cierre <= sumarDias(dia, 90)); return nominal(y.length ? y : b.slice(0, 4)); };
  const cuantas = (dia: string) => { const x = delDia(dia), n = vn(dia); return x && n ? accionesEn(x, n) : null; }, hoy = typeof cuentas === "string" ? null : cuentas.acciones;
  const entrada = { ticker, hoy, cambios: hoy ? cambiosDeAcciones(ticker, b, vn, hoy, base.saltos, cer, hasta) : [], formularios: pagados, avisos: lista.filter((a) => /DIVIDENDO/i.test(a.que) && !esDividendo(a)), control: suyo.filter(([d]) => d >= sumarDias(hasta, -3700)), acciones: cuantas, nominal: vn, dolar: ccl, hasta };
  const solos = listar(entrada), sueltos = entrada.control.filter(([corte]) => corte < solos.desde && corte > sumarDias(hasta, -1900) && !solos.pagos.some((p) => p.fecha >= sumarDias(corte, -5) && p.fecha <= sumarDias(corte, 25)));
  try { await avisosSec(ticker, sueltos, g, entrada.acciones, hasta); } catch (e) { console.error(`ATENCIÓN: ${ticker}: ${(e as Error).message}, al buscar sus avisos de dividendos.`); }
  const otros = Object.entries(g.avisos).flatMap(([k, x]) => (x && k.startsWith(`${ticker} `) ? [x] : []));
  return { cuentas, dividendos: otros.length ? listar({ ...entrada, otros }) : solos };
}

if (import.meta.main) {
  const abrir = (ruta: string) => { try { return JSON.parse(readFileSync(ruta, "utf8")); } catch { return {}; } };
  let vieja: Partial<Cnv> = abrir(ARCHIVO), g: Guardadas = abrir(GUARDADAS);
  if (vieja.version !== VERSION_CNV) vieja = {};
  if (g.version !== FICHAS_VERSION) g = { version: FICHAS_VERSION, fichas: {}, avisos: {}, control: {} };
  if (g.buscador !== BUSCADOR) { g.avisos = {}; g.buscador = BUSCADOR; }
  if (!process.argv.includes("--forzar") && vieja.bajada && Date.now() - Date.parse(vieja.bajada) < HORAS * 3_600_000) { console.log(`Balances y dividendos de la CNV: se bajaron hace menos de ${HORAS} horas.`); process.exit(); }
  const c = leerCopia(abrir(join(COPIA, "datos.json"))), mas = abrir(join(COPIA, "mas.json")), sec: Record<string, Cuentas> = abrir(join(COPIA, "valor.json")).empresas ?? {};
  sumarMas(c, mas);
  // El de la bolsa sale de la copia de los CEDEARs. Sin él, los pagos en dólares quedan sin confirmar
  let ccl: Serie = { fechas: [], cierres: [] };
  try { ccl = leerCedears(abrir(join(COPIA, "../cedears/copia/cedears.json"))).dolar; } catch { console.error("ATENCIÓN: sin el dólar de la bolsa: no se calcula el rendimiento en dólares."); }
  const r: Cnv = { version: VERSION_CNV, empresas: {}, motivos: {}, dividendos: {}, ...(ccl.fechas.length && { ccl: { inicio: ccl.fechas[0]!, dias: distancias(ccl.fechas), valores: codificar(ccl.cierres) } }) }, dolar = await mayorista(sumarDias(c.hasta, -BALANCES_DIAS - 400), c.hasta);
  const losSaltos = saltos(c.series);
  let fallas = 0, seguir = true;
  mkdirSync(dirname(ARCHIVO), { recursive: true });
  for (const { ticker: t } of EMPRESAS) {
    if (!seguir || !c.series[t]) { fallas += seguir ? 0 : 1; continue; }
    try {
      const x = await traer(t, g, { cer: c.cer, dolar, ccl, hasta: c.hasta, precio: c.series[t].cierres.at(-1)!, plata: c.plata[t], sec: sec[t], saltos: losSaltos });
      if (typeof x.cuentas === "string") { r.motivos[t] = x.cuentas; console.error(`ATENCIÓN: ${t}: sin cuentas: ${x.cuentas}.`); } else r.empresas[t] = x.cuentas;
      if (x.dividendos) r.dividendos[t] = x.dividendos;
      escribir(GUARDADAS, g);
    } catch (e) {
      fallas++;
      console.error(`ATENCIÓN: ${t}: ${(e as Error).message}. ${vieja.empresas?.[t] ? "Queda lo que había." : "Queda sin estos datos."}`);
      if (e instanceof Rechazo) { seguir = false; console.error("La CNV no quiere más pedidos por ahora: no se insiste."); }
    }
  }
  // Lo que hoy no se pudo traer sigue con lo anterior
  for (const k of ["empresas", "dividendos"] as const) for (const [t, x] of Object.entries(vieja[k] ?? {})) if (!r.motivos[t]) (r[k] as Record<string, unknown>)[t] ??= x;
  if (!Object.keys(r.empresas).length) process.exit(1);
  escribir(ARCHIVO, { ...r, ...(!fallas && { bajada: new Date().toISOString() }) });
  console.log(`Cuentas de ${Object.keys(r.empresas).length} empresas y dividendos de ${Object.keys(r.dividendos).length}, de la CNV.`);
}
