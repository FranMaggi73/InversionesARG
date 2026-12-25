/**
 * De los balances que cada empresa presenta en la CNV, las cuentas de sus últimos 4 trimestres. No pide nada y no tiene ninguna cifra escrita.
 *
 * Cada balance trae lo acumulado desde que empezó su año contable, en plata de su cierre. Los 4 trimestres son lo acumulado este año, más
 * el año anterior entero, menos lo acumulado a la misma altura del año anterior; cada parte, llevada antes a la misma plata. Las empresas que
 * llevan sus cuentas en dólares no ajustan por inflación: ahí se separa cada trimestre y se pasa a dólares con el promedio de esos meses.
 */
import { lugar, sumarDias, valorAl } from "../src/cuentas.ts";
import type { Cuentas, Ejercicio, Parte, Trimestres } from "../src/informes.ts";
import { CONFIRMADOS, mediana, SALTO, type Salto, type Serie } from "../src/splits.ts";
import { finDeTrimestre, RUBROS, type Balance } from "./fichas.ts";

export interface Presentado extends Balance { presentado: string; numero: string; enlace: string }
export type Moneda = "ARS" | "USD";
const cerca = (a: number, b: number, margen: number) => Number.isFinite(a / b) && Math.abs(a / b - 1) <= margen;
/** Los balances usan el índice de precios del mes en que cierran, y el CER lo sigue con un mes y medio de atraso. */
const ATRASO_CER = 45;
export const inflacion = (cer: Serie, cierre: string) => { const d = sumarDias(cierre, ATRASO_CER); return d > cer.fechas.at(-1)! ? null : valorAl(cer, d); };
const anioAntes = (iso: string, mes: number) => finDeTrimestre(sumarDias(iso, -360), mes);

/** El promedio de los días que hay entre dos fechas, sin contar la primera. */
export function promedio(s: Serie, desde: string, hasta: string): number | null {
  const v = s.cierres.slice(lugar(s.fechas, sumarDias(desde, 1)), lugar(s.fechas, sumarDias(hasta, 1)));
  return v.length < 15 ? null : v.reduce((a, b) => a + b, 0) / v.length;
}
/** El mes en que cierra su año: el de la mayoría de sus balances anuales. */
export function mesDeCierre(b: readonly Balance[]): number | null {
  const n = new Map<number, number>();
  for (const x of b) if (x.anual) { const m = Number(x.cierre.slice(5, 7)); n.set(m, (n.get(m) ?? 0) + 1); }
  return [...n].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
}
/** Con las fechas de cierre corregidas y sin repetidos: de cada cierre vale el último que se presentó. */
export function ordenar(b: readonly Presentado[], mes: number): Presentado[] {
  const r = new Map<string, Presentado>();
  for (const x of [...b].sort((p, q) => p.presentado.localeCompare(q.presentado) || Number(p.numero) - Number(q.numero))) {
    // Alguna carga la fecha de otro día: un trimestre no puede cerrar después de presentarse ni a mitad de mes
    const cierre = finDeTrimestre(x.cierre < x.presentado ? x.cierre : sumarDias(x.presentado, -1), mes);
    r.set(`${cierre} ${x.consolidado}`, { ...x, cierre, anual: Number(cierre.slice(5, 7)) === mes });
  }
  return [...r.values()].sort((p, q) => p.cierre.localeCompare(q.cierre));
}

/** Lo que se sabe del tamaño de una empresa sin mirar sus balances. */
export interface Pistas { /** El capital en pesos que sale de cada formulario de dividendos: el monto sobre el porcentaje. */ capitales?: readonly number[]; /** Cuántas acciones se venden por día. */ negociadas?: number }
/** De cada 10.000 acciones se venden unas 3 por día: es lo del medio entre las de la página. Alcanza para distinguir pesos de miles de pesos. */
const ROTACION = 3e-4;
/**
 * En qué unidad está cada balance. La que declara a veces está mal, así que se busca el capital en pesos en el que coinciden más clases
 * de prueba: lo que declara, las acciones que informa, los formularios de dividendos y cuánto se negocia. Cada balance queda en la unidad
 * que da ese capital. Hacen falta por lo menos dos clases; si no, devuelve el motivo.
 */
export function enPesos(b: readonly Presentado[], { capitales = [], negociadas }: Pistas): Presentado[] | string {
  const mil = (v: number) => Math.round(Math.log(v) / Math.log(1000)), con = b.filter((x) => (x.c[RUBROS.capital] ?? 0) > 0), base = con.length ? mediana(con.slice(-6).map((x) => x.c[RUBROS.capital]!)) : 0;
  if (!base) return "sus balances no traen el capital cargado";
  const votos = new Map<number, { clases: Set<string>; n: number }>(), votar = (v: number, clase: string) => { const k = mil(v / base), x = votos.get(k) ?? { clases: new Set<string>(), n: 0 }; x.clases.add(clase); x.n++; votos.set(k, x); };
  for (const x of con) { votar(x.c[RUBROS.capital]! * x.unidad, "declarada"); if (x.acciones) votar(x.acciones, "acciones"); }
  for (const x of capitales) votar(x, "dividendos");
  if (negociadas) votar(negociadas / ROTACION, "negociadas");
  const [gana, otra] = [...votos].sort(([, x], [, y]) => y.clases.size - x.clases.size || y.n - x.n), capital = base * 1000 ** gana![0];
  if (gana![1].clases.size < 2 || (otra && otra[1].clases.size === gana![1].clases.size && otra[1].n * 2 > gana![1].n)) return "no pudimos comprobar si sus balances están en pesos, en miles o en millones";
  return con.map((x) => { const u = 1000 ** mil(capital / x.c[RUBROS.capital]!); return { ...x, unidad: u, c: Object.fromEntries(Object.entries(x.c).map(([k, v]) => [k, k === RUBROS.porAccion ? v : v * u])) }; });
}
/** Sin los que no cierran: lo que tiene tiene que ser lo que debe más lo que es suyo, y no puede cambiar por diez de un trimestre a otro. */
export const sanos = (b: readonly Presentado[]) => { const m = mediana(b.map((x) => x.c[RUBROS.activo]!)); return b.filter((x) => { const a = x.c[RUBROS.activo]!, debe = x.c[RUBROS.pasivo]; return a > m / 10 && a < m * 10 && (debe === undefined || cerca(debe + x.c[RUBROS.patrimonio]!, a, 0.01)); }); };

const NOMINALES = [0.01, 0.1, 1, 10];
/** El valor nominal de cada acción: el capital sobre las que informa, que a veces están en miles o en millones. Vale el que más se repite en los últimos balances. */
export function nominal(b: readonly Presentado[]): number | null {
  const cual = (acciones: number) => (x: Presentado) => NOMINALES.find((n) => cerca(x.c[RUBROS.capital]! / acciones, n, 0.05));
  const deUna = (x: Presentado) => [1, 1e3, 1e6].flatMap((k) => (x.acciones ? cual(x.acciones * k)(x) ?? [] : []))[0], v = b.flatMap((x) => deUna(x) ?? []);
  // Si no informa cuántas son, salen de dividir la ganancia por lo que ganó cada una
  const w = (v.length ? v : b.flatMap((x) => { const sola = b.find((y) => !y.consolidado && y.cierre === x.cierre), g = (sola ?? x).c[RUBROS.resultado], una = x.c[RUBROS.porAccion]; return g && una ? cual(g / una)(x) ?? [] : []; })).slice(-4);
  return w.length ? w.reduce((a, x) => (w.filter((y) => y === x).length > w.filter((y) => y === a).length ? x : a)) : null;
}
/** Cuántas acciones tenía en ese balance. El capital viene redondeado: si las que informa dan lo mismo, valen esas. */
export function accionesEn(x: Presentado, vn: number): number {
  const n = x.c[RUBROS.capital]! / vn, exactas = [1, 1e3, 1e6].map((k) => (x.acciones ?? 0) * k).find((a) => Math.abs(a - n) <= 0.51 * x.unidad / vn);
  return exactas ?? n;
}
/** Cuántas acciones hay hoy. Si hubo una división y el balance todavía cuenta las de antes, se multiplican. */
export function accionesHoy(ticker: string, b: readonly Presentado[], x: Presentado): number | null {
  const vn = nominal(b);
  if (!vn) return null;
  let n = accionesEn(x, vn);
  for (const s of CONFIRMADOS.filter((s) => s.ticker === ticker && s.fecha <= x.presentado)) {
    const antes = b.filter((y) => y.presentado < s.fecha), v = nominal(antes), viejas = antes.slice(-4).flatMap((y) => (y.acciones && y.acciones > n / 100 ? [y.acciones] : v ? [y.c[RUBROS.capital]! / v] : []));
    if (viejas.length && cerca(n, mediana(viejas), 0.2)) n *= s.proporcion;
  }
  return n;
}

/** Entre dos balances, la cantidad de acciones se multiplicó por `veces`. `enPrecio`: no entró plata y el precio no saltó, así que la historia de precios ya la trae descontada. */
export interface Cambio { desde: string; hasta: string; veces: number; enPrecio: boolean }
/** En cuántas partes dividieron cada acción de ese día las divisiones que la fuente no descontó. */
export const divisiones = (ticker: string, dia: string, hasta: string) => CONFIRMADOS.filter((s) => s.ticker === ticker && s.fecha > dia && s.fecha <= hasta).reduce((a, s) => a * s.proporcion, 1);
/**
 * Las veces que cambió la cantidad de acciones, además de las divisiones ya conocidas. Se mira de hoy para atrás, y desde el mismo tamaño con
 * que un precio cuenta como salto: menos que eso es una emisión común. Si fue una división, la empresa vale lo mismo que antes; si vendió
 * acciones o compró otra empresa, su patrimonio creció. Lo que no se puede saber queda afuera, y el pago que dependa de eso no se usa.
 */
export function cambiosDeAcciones(ticker: string, b: readonly Presentado[], vn: (dia: string) => number | null, hoy: number, saltos: readonly Salto[], cer: Serie, hasta: string): Cambio[] {
  const v: { x: Presentado; n: number }[] = [];
  let sigue = hoy;
  for (const x of [...b].reverse()) {
    // El valor nominal pudo cambiar de un trimestre a otro, y una división, contarse antes de que cierre el balance o recién unos meses después
    const cuantas = [vn(x.cierre), x.acciones ? nominal([x]) : null].flatMap((y) => (y ? [accionesEn(x, y)] : [])).flatMap((n) => [x.cierre, x.presentado, sumarDias(x.cierre, -365)].map((d) => n * divisiones(ticker, d, hasta)));
    if (!cuantas.length) continue;
    // Entre lecturas posibles vale la que menos cambia
    const mejor = cuantas.reduce((a, n) => (Math.abs(Math.log(n / sigue)) < Math.abs(Math.log(a / sigue)) ? n : a));
    v.unshift({ x, n: sigue = mejor });
  }
  // Un solo balance distinto de los dos de al lado es un error de carga
  const w = v.filter(({ n }, i) => !(i && v[i + 1] && !igual(n, v[i - 1]!.n) && igual(v[i - 1]!.n, v[i + 1]!.n)));
  return w.slice(1).flatMap(({ x, n }, i) => {
    const antes = w[i]!, veces = n / antes.n, p = antes.x.c[RUBROS.patrimonio], q = x.c[RUBROS.patrimonio], a = inflacion(cer, antes.x.cierre), z = inflacion(cer, x.cierre);
    if (igual(n, antes.n) || !p || !q || !a || !z || p < 0 || q < 0) return [];
    const crecio = Math.log(q / z / (p / a)), salto = saltos.some((s) => s.ticker === ticker && s.fecha > antes.x.cierre && s.fecha <= x.presentado && Math.abs(s.exceso + Math.log(veces)) < SALTO);
    return [{ desde: antes.x.cierre, hasta: x.cierre, veces, enPrecio: !salto && Math.abs(crecio) < Math.abs(Math.log(veces)) / 2 }];
  });
}
/** ¿Es la misma cantidad de acciones, salvo una emisión común? */
export const igual = (a: number, b: number) => Math.abs(Math.log(a / b)) < SALTO;

/** ¿El balance ajusta por inflación, o la empresa lleva sus cuentas en dólares? Se ve en cuánto cambió el patrimonio del año anterior de un informe al otro. */
export function monedaDe(x: Presentado, b: readonly Presentado[], cer: Serie, dolar: Serie): { moneda: Moneda; antes: number; ahora: number; esperado: number } | null {
  const previo = b.filter((y) => y.anual && y.cierre < x.cierre).findLast((y, _, l) => y.consolidado === x.consolidado || (y.cierre === l.at(-1)!.cierre && !l.some((w) => w.cierre === y.cierre && w.consolidado === x.consolidado))), ahora = x.c[RUBROS.anterior], a = previo && inflacion(cer, previo.cierre), z = inflacion(cer, x.cierre);
  if (!previo || !ahora || !a || !z) return null;
  const antes = previo.c[RUBROS.patrimonio]!, esperado = z / a;
  return cerca(ahora, antes * esperado, 0.03) && esperado > 1.02 ? { moneda: "ARS", antes, ahora, esperado } : (cerca(ahora, antes, 0.005) || (convierteAlCierre(x, b, dolar) && cerca(ahora, antes * valorAl(dolar, x.cierre)! / valorAl(dolar, previo.cierre)!, 0.005))) && esperado > 1.02 ? { moneda: "USD", antes, ahora, esperado: 1 } : null;
}

/** ¿El balance siguiente parte del patrimonio de este? Entonces los dos hablan de lo mismo. */
function enlaza(z: Presentado, b: readonly Presentado[], cer: Serie): boolean {
  const y = b.find((x) => x.cierre > z.cierre), i = inflacion(cer, z.cierre), j = y && inflacion(cer, y.cierre), ahora = y?.c[RUBROS.anterior];
  return !z.anual || (!!i && !!j && !!ahora && cerca(ahora, z.c[RUBROS.patrimonio]! * j / i, 0.02));
}
/** Lo vendido en los últimos meses del año anterior sale de restar. Si no guarda relación con lo que vende por mes en los otros balances, algo cambió en el medio y la resta no sirve. */
export function parejas(de: (cierre: string) => number | null, hasta: string, mes: number): boolean {
  if (Number(hasta.slice(5, 7)) === mes) return true;
  const antes = anioAntes(hasta, mes), entero = de(ultimoCierre(hasta, mes)), a = de(hasta), b = de(antes), meses = (Number(hasta.slice(5, 7)) - mes + 12) % 12;
  if (entero === null || a === null || b === null) return false;
  const resto = (entero - b) / (12 - meses), otros = [a / meses, b / meses];
  return resto > Math.min(...otros) / 3 && resto < Math.max(...otros) * 2;
}
type Cual = "ganancia" | "ventas";
/** El balance de la empresa sola ya trae nada más que lo de sus dueños. Sirve si su patrimonio es el mismo que la parte de los dueños en el que suma a sus controladas. */
const iguales = (x: Presentado, sola: Presentado) => cerca(sola.c[RUBROS.patrimonio]!, x.c[RUBROS.patrimonio]! - (x.c[RUBROS.otros] ?? 0), 0.002);
/** Cuántas acciones hubo en promedio desde que empezó el año, según el capital de cada cierre. */
function enPromedio(x: Presentado, b: readonly Presentado[], vn: number, mes: number): number {
  const inicio = ultimoCierre(x.cierre, mes), v = b.filter((y) => y.consolidado === x.consolidado && y.cierre >= inicio && y.cierre <= x.cierre).map((y) => y.c[RUBROS.capital]! / vn);
  return v.length < 2 ? v[0]! : (v.reduce((p, q) => p + q, 0) - (v[0]! + v.at(-1)!) / 2) / (v.length - 1);
}
/** Lo que es de los dueños de la empresa que cotiza, sin la parte de los otros dueños de sus controladas. */
export function deLosDuenios(x: Presentado, b: readonly Presentado[], vn: number | null, mes: number): { ganancia: number | null; patrimonio: number } {
  const total = x.c[RUBROS.patrimonio]!, otros = x.c[RUBROS.otros] ?? 0, patrimonio = total - otros, resultado = x.c[RUBROS.resultado];
  if (!x.consolidado || resultado === undefined) return { ganancia: resultado ?? null, patrimonio };
  const sola = b.find((y) => !y.consolidado && y.cierre === x.cierre);
  if (sola && sola.c[RUBROS.resultado] !== undefined && iguales(x, sola)) return { ganancia: sola.c[RUBROS.resultado]!, patrimonio };
  if (Math.abs(otros / total) < 0.005) return { ganancia: resultado, patrimonio };
  // Si no coincide, vale lo que informa que ganó cada acción
  const g = vn ? (x.c[RUBROS.porAccion] ?? 0) * enPromedio(x, b, vn, mes) : 0;
  return { ganancia: g && Math.abs(g - resultado) <= Math.max(Math.abs(resultado) * 0.9, Math.abs(patrimonio) * 0.03) ? g : null, patrimonio };
}

/** Un año, terminado en `hasta`, sumado de a partes. null si falta algún balance. `de`: lo acumulado hasta un cierre. */
interface Suma { valor: number; usados: string[] }
export function sumarEnPesos(hasta: string, mes: number, cer: Serie, de: (cierre: string) => number | null): Suma | null {
  const aca = inflacion(cer, hasta), parte = (c: string, signo: number) => { const v = de(c), i = inflacion(cer, c); return v === null || !i || !aca ? null : v * signo * aca / i; };
  if (Number(hasta.slice(5, 7)) === mes) { const v = de(hasta); return v === null ? null : { valor: v, usados: [hasta] }; }
  const antes = anioAntes(hasta, mes), cierre = ultimoCierre(hasta, mes), partes = [parte(hasta, 1), parte(cierre, 1), parte(antes, -1)];
  return partes.some((x) => x === null) ? null : { valor: partes.reduce<number>((a, b) => a + b!, 0), usados: [hasta, cierre, antes] };
}
/** El último cierre de año anterior a esa fecha. */
export function ultimoCierre(iso: string, mes: number): string { let d = finDeTrimestre(sumarDias(iso, -1), mes); while (Number(d.slice(5, 7)) !== mes) d = finDeTrimestre(sumarDias(d, -1), mes); return d; }
/**
 * Lo acumulado desde que empezó el año hasta un cierre, en dólares. Lo común es que el balance pase cada mes con su dólar: ahí se separa
 * cada trimestre y se usa el promedio de sus días (si falta uno del medio, el del tramo entero).
 * `entero`: la empresa pasa su patrimonio con el dólar del cierre. Sus ganancias van con el de cada operación, pero en los primeros balances
 * algunas las pasaron también con el del cierre y en el siguiente lo corrigieron: restar uno de otro mezclaría las dos cuentas.
 */
export function acumuladoEnDolares(hasta: string, mes: number, dolar: Serie, cierres: readonly string[], entero: (cierre: string) => boolean, de: (cierre: string) => number | null): Suma | null {
  const v = de(hasta), inicio = ultimoCierre(hasta, mes);
  if (v === null) return null;
  if (entero(hasta)) { const d = promedio(dolar, inicio, hasta); return d ? { valor: v / d, usados: [hasta] } : null; }
  const previo = cierres.filter((c) => c < hasta && c > inicio && de(c) !== null && !entero(c)).at(-1), antes = previo ? acumuladoEnDolares(previo, mes, dolar, cierres, entero, de) : { valor: 0, usados: [] }, d = promedio(dolar, previo ?? inicio, hasta);
  return antes && d ? { valor: antes.valor + (v - (previo ? de(previo)! : 0)) / d, usados: [...antes.usados, hasta] } : null;
}
/** Un año terminado en `hasta`: lo acumulado, más el año anterior, menos lo acumulado a la misma altura. */
export function sumarEnDolares(hasta: string, mes: number, acumulado: (cierre: string) => Suma | null): Suma | null {
  const a = acumulado(hasta);
  if (!a || Number(hasta.slice(5, 7)) === mes) return a;
  const b = acumulado(ultimoCierre(hasta, mes)), c = acumulado(anioAntes(hasta, mes));
  return b && c ? { valor: a.valor + b.valor - c.valor, usados: [...a.usados, ...b.usados, ...c.usados] } : null;
}
/** ¿Pasa su patrimonio con el dólar del cierre? Se ve en el capital ajustado, que entonces cambia igual que el dólar. */
export function convierteAlCierre(x: Presentado, b: readonly Presentado[], dolar: Serie): boolean {
  const previo = b.filter((y) => y.anual && y.consolidado === x.consolidado && y.cierre < x.cierre).at(-1), suma = (y: Presentado) => y.c[RUBROS.capital]! + (y.c[RUBROS.ajuste] ?? 0), a = previo && valorAl(dolar, previo.cierre), z = valorAl(dolar, x.cierre);
  if (!previo || !a || !z) return false;
  const cambio = suma(x) / suma(previo);
  return cerca(cambio, z / a, 0.01) && Math.abs(cambio * a / z - 1) < Math.abs(cambio - 1);
}

export interface Datos { cer: Serie; /** El oficial mayorista: el que usan los balances. */ dolar: Serie; pistas?: Pistas; /** El informe anual ante la SEC, para comprobar. */ sec?: Cuentas | undefined; banco: boolean }
/** Las cuentas de una empresa, o el motivo por el que no se pueden usar. */
export function armar(ticker: string, crudos: readonly Presentado[], { cer, dolar, pistas = {}, sec, banco }: Datos): Cuentas | string {
  const mes = mesDeCierre(crudos);
  if (!mes) return "no hay un balance anual suyo que se pueda leer";
  const pesos = enPesos(ordenar(crudos, mes), pistas);
  if (typeof pesos === "string") return pesos;
  const b = sanos(pesos), faltan: Trimestres["faltan"] = {};
  let motivo = "le falta algún balance de los últimos 4 trimestres";
  // Primero, el que suma a sus controladas; si no están todos los que hacen falta, el de la empresa sola
  for (const consolidado of [true, false]) {
    const suyos = b.filter((x) => x.consolidado === consolidado && inflacion(cer, x.cierre)), x = suyos.at(-1), nuevo = b.findLast((y) => inflacion(cer, y.cierre))?.cierre;
    if (!x || !nuevo || x.cierre < nuevo) continue;
    const monedas = new Map<string, Moneda>(), hasta = x.cierre, antes = anioAntes(hasta, mes), todas = new Map(suyos.map((y) => [y.cierre, y]));
    // Si falta el de un trimestre, sirve el de la empresa sola, siempre que en los demás trimestres coincidan
    if (consolidado) {
      const pares = suyos.flatMap((y) => { const z = b.find((w) => !w.consolidado && w.cierre === y.cierre); return z ? [[y, z] as const] : []; }).slice(-6), seguido = !pares.some(([y]) => y.cierre > sumarDias(hasta, -800)) && suyos.every((y) => !y.c[RUBROS.otros]), mismas = pares.length > 2 && pares.every(([y, z]) => iguales(y, z)), venden = mismas && pares.every(([y, z]) => cerca(y.c[RUBROS.ventas] ?? NaN, z.c[RUBROS.ventas] ?? NaN, 0.005));
      for (const z of b) if (!z.consolidado && !todas.has(z.cierre) && z.cierre < hasta && (mismas || (seguido && enlaza(z, suyos, cer)))) { const { [RUBROS.ventas]: ventas, [RUBROS.pasivo]: _, [RUBROS.activo]: __, ...c } = z.c; todas.set(z.cierre, { ...z, c: venden || seguido ? z.c : c }); }
    }
    const cierres = [...todas.keys()].sort(), de = (c: string) => todas.get(c);
    // La moneda es una sola en cada año contable
    for (const y of todas.values()) { const m = monedaDe(y, b, cer, dolar), anio = y.anual ? y.cierre : finDeAnio(y.cierre, mes); if (m) monedas.set(anio, m.moneda); }
    const moneda = (c: string): Moneda | null => { const m = monedas.get(Number(c.slice(5, 7)) === mes ? c : finDeAnio(c, mes)); return m ?? (de(c)?.c[RUBROS.inflacion] ? "ARS" : null); };
    const alCierre = (c: string) => { const y = de(c); return !!y && convierteAlCierre(y, b, dolar); }, enDolares = (k: Cual) => (c: string) => acumuladoEnDolares(c, mes, dolar, cierres, alCierre, sumas[k]);
    const actual = moneda(hasta);
    if (!actual) { motivo = "no pudimos comprobar si sus balances ajustan por inflación"; continue; }
    const acciones = accionesHoy(ticker, b, x), vn = nominal(b), sumas: Record<Cual, (c: string) => number | null> = {
      ganancia: (c) => { const y = de(c); return y ? deLosDuenios(y, b, vn, mes).ganancia : null; },
      ventas: (c) => de(c)?.c[RUBROS.ventas] ?? null,
    };
    /** El año que termina ahí, en la moneda de hoy. `mezcla`: una parte estaba en pesos ajustados y se pasó a dólares. */
    const anio = (k: Cual, fin: string): (Suma & { mezcla: boolean }) | null => {
      if (actual === "ARS") { const s = moneda(fin) === "ARS" ? sumarEnPesos(fin, mes, cer, sumas[k]) : null; return s && { ...s, mezcla: false }; }
      const inicio = anioAntes(fin, mes), corte = Number(fin.slice(5, 7)) === mes ? inicio : ultimoCierre(fin, mes);
      if (moneda(fin) === "USD" && (corte === inicio || moneda(corte) === "USD")) { const s = sumarEnDolares(fin, mes, enDolares(k)); return s && { ...s, mezcla: false }; }
      const cambio = (c: string) => valorAl(dolar, c);
      if (moneda(fin) === "ARS") { const s = sumarEnPesos(fin, mes, cer, sumas[k]), d = cambio(fin); return s && d ? { valor: s.valor / d, usados: s.usados, mezcla: true } : null; }
      if (moneda(corte) !== "ARS") return null;
      // Pasó a dólares este año: lo de antes está en pesos de su último cierre, y se convierte con el dólar de ese día
      const este = enDolares(k)(fin), entero = sumas[k](corte), hasta = sumas[k](inicio), i = inflacion(cer, corte), j = inflacion(cer, inicio), d = cambio(corte);
      return este && entero !== null && hasta !== null && i && j && d ? { valor: este.valor + (entero - hasta * i / j) / d, usados: [...este.usados, corte, inicio], mezcla: true } : null;
    };
    const g = anio("ganancia", hasta), vende = banco ? null : anio("ventas", hasta), v = vende && parejas(sumas.ventas, hasta, mes) ? vende : null;
    if (!g && !vende) { motivo = "le falta algún balance de los últimos 4 trimestres, o no se puede separar lo que ganaron sus dueños"; continue; }
    const g0 = anio("ganancia", antes), v0 = v && parejas(sumas.ventas, antes, mes) ? anio("ventas", antes) : null, viejo = de(antes), dia = actual === "USD" ? valorAl(dolar, hasta)! : 1, mezcla = !!g?.mezcla || !!g0?.mezcla || !!v0?.mezcla;
    /** Lo del año anterior, en la misma plata que lo de este. */
    const lleva = actual === "ARS" ? inflacion(cer, hasta)! / inflacion(cer, antes)! : 1, llevaSaldo = actual === "ARS" ? lleva : 1 / (valorAl(dolar, antes) ?? NaN);
    const saldo = (y: Presentado | undefined, k: keyof typeof RUBROS, por: number) => (y?.c[RUBROS[k]] === undefined ? null : y.c[RUBROS[k]]! * por);
    const ejercicio = (cierre: string, y: Presentado | undefined, por: number, ganancia: number | null, ventas: number | null): Ejercicio => { const activos = saldo(y, "activo", por), todo = saldo(y, "patrimonio", por); return { cierre, ventas, ganancia, patrimonio: y ? deLosDuenios(y, b, null, mes).patrimonio * por : null, activos, debe: activos === null || todo === null ? null : activos - todo, deudaLarga: banco ? null : saldo(y, "larga", por), caja: saldo(y, "caja", por), dividendos: null }; };
    const ultimo = ejercicio(hasta, x, 1 / dia, g?.valor ?? null, v?.valor ?? null), previo = ejercicio(antes, viejo, llevaSaldo, g0 && g0.valor * lleva, v0 && v0.valor * lleva);
    if (!g) faltan.ganancia = "el balance no separa lo que ganaron los dueños de las acciones";
    if (banco) faltan.ventas = "un banco no vende productos: vive de los intereses y las comisiones, y no se compara con las ventas de otras empresas";
    else if (!v) faltan.ventas = vende ? "lo que vendió en un trimestre no guarda relación con los demás: puede haber cambiado qué cuenta como ventas" : "le falta el dato en algún trimestre";
    if (!acciones) faltan.acciones = "no coinciden las acciones que informa con su capital";
    // El mismo año, contra el informe ante la SEC. A los bancos el Banco Central les pide medir algunas cosas distinto, y eso cambia la ganancia
    const otro = sec?.ejercicios.at(-1), mismo = otro && de(otro.cierre), suyo = mismo && deLosDuenios(mismo, b, vn, mes);
    if (otro && suyo && sec!.moneda === (moneda(otro.cierre) ?? "")) {
      const d = sec!.moneda === "USD" ? valorAl(dolar, otro.cierre)! : 1, gana = sec!.moneda === "USD" ? enDolares("ganancia")(otro.cierre)?.valor ?? null : suyo.ganancia;
      if (otro.patrimonio && !cerca(suyo.patrimonio / d, otro.patrimonio, 0.05)) { faltan.patrimonio = "no coincide con su informe anual ante la SEC"; ultimo.patrimonio = previo.patrimonio = null; }
      if (!banco && otro.ganancia && gana !== null && Math.abs(gana - otro.ganancia) > Math.max(Math.abs(otro.ganancia) * 0.07, (otro.patrimonio ?? otro.activos! - otro.debe!) * 0.01)) { faltan.ganancia = "no coincide con su informe anual ante la SEC"; ultimo.ganancia = previo.ganancia = null; }
    }
    const control = monedaDe(x, b, cer, dolar), usados = [...new Set([...(g?.usados ?? []), ...(v?.usados ?? []), ...(g0?.usados ?? []), hasta, antes])].sort(), partes = usados.flatMap((c): Parte[] => { const y = de(c); return y ? [{ cierre: c, presentado: y.presentado, numero: y.numero, enlace: y.enlace }] : []; });
    const comparable = !mezcla && !!(g0 ?? v0);
    if (mezcla) faltan.variacion = "en ese tiempo pasó de llevar sus cuentas en pesos a llevarlas en dólares, y un año no se puede comparar con el otro";
    else if (!comparable) faltan.variacion = "le falta algún balance del año anterior";
    const cambio = mezcla ? sumarDias(ultimoCierre(hasta, mes), 1) : null;
    return { informe: x.numero, presentado: x.presentado, enlace: x.enlace, cierre: hasta, moneda: actual, control: { antes: control?.antes ?? 0, ahora: control?.ahora ?? 0, esperado: control?.esperado ?? (actual === "ARS" ? lleva : 1), pasa: comparable },
      porAccion: acciones && ultimo.ganancia !== null ? ultimo.ganancia / acciones : null, acciones, banco, ejercicios: [previo, ultimo], trimestres: { desde: sumarDias(antes, 1), sola: !consolidado, partes, faltan, ...(cambio && { cambio }) } };
  }
  return motivo;
}
/** El cierre del año contable al que pertenece un día. */
export function finDeAnio(iso: string, mes: number): string { const a = Number(iso.slice(0, 4)) + (Number(iso.slice(5, 7)) > mes ? 1 : 0); return finDeTrimestre(sumarDias(`${mes === 12 ? a + 1 : a}-${String(mes === 12 ? 1 : mes + 1).padStart(2, "0")}-01`, -1), mes); }
