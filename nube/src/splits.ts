/**
 * Divisiones de acciones (splits) que la fuente no ajustó. Es la misma regla que modules/splits.py:
 * tests/casos_splits.json prueba que las dos den lo mismo.
 */
/** Fechas AAAA-MM-DD en orden, con un cierre por fecha. */
export interface Serie { fechas: string[]; cierres: number[] }
export type Series = Record<string, Serie>;
export interface Split { ticker: string; fecha: string; proporcion: number; fuente: string }
export interface Salto { ticker: string; fecha: string; cambio: number; exceso: number }

export const CONFIRMADOS: readonly Split[] = [
  { ticker: "YPFD", fecha: "2026-08-03", proporcion: 10, fuente: "https://www.cronista.com/economia-politica/que-es-un-split-y-por-que-ypf-hizo-uno/" },
  { ticker: "BYMA", fecha: "2025-05-26", proporcion: 2, fuente: "https://www.byma.com.ar/newsroom/byma-anuncia-pago-en-acciones" },
  { ticker: "COME", fecha: "2025-08-13", proporcion: 2.2443, fuente: "https://scp.com.ar/pdf/HR%20-%20AGO%20-%20Dividendos%20en%20Efectivo%20y%20en%20Acciones..pdf" },
  { ticker: "MIRG", fecha: "2026-08-03", proporcion: 10, fuente: "https://www.byma.com.ar/en/comunicados/opciones-split-mirgor-cambio-de-valor-nominal" },
  { ticker: "MORI", fecha: "2025-09-05", proporcion: 7.0947, fuente: "https://www.cnv.gov.ar/SitioWeb/Empresas/Empresa/30525346389" },
];
export const SALTO = Math.log(1.5);
const MINIMO_OTRAS = 3;

export const mediana = (v: number[]) => {
  const o = [...v].sort((a, b) => a - b), m = o.length >> 1;
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
};

/** Saltos que el resto del panel no acompaña. El 12/08/2019 cayó casi todo, y eso no es un split. */
export function saltos(series: Series): Salto[] {
  const tickers = Object.keys(series), r: Salto[] = [];
  let ruedas: string[] | null = null;
  const puesto = new Map<string, Map<string, number>>();
  /** Cambio del último cierre conocido entre una rueda del panel y la anterior. */
  const diario = (t: string, i: number): number | null => {
    const { fechas, cierres } = series[t]!, mapa = puesto.get(t)!;
    const hoy = mapa.get(ruedas![i]!);
    if (hoy === undefined) return fechas.length && fechas[0]! < ruedas![i]! ? 0 : null;
    return hoy === 0 ? null : Math.log(cierres[hoy]! / cierres[hoy - 1]!);
  };
  for (const ticker of tickers) {
    const { fechas, cierres } = series[ticker]!;
    for (let i = 1; i < fechas.length; i++) {
      const cambio = Math.log(cierres[i]! / cierres[i - 1]!);
      if (Math.abs(cambio) < SALTO) continue;
      if (!ruedas) {
        ruedas = [...new Set(tickers.flatMap((t) => series[t]!.fechas))].sort();
        for (const t of tickers) puesto.set(t, new Map(series[t]!.fechas.map((f, j) => [f, j])));
      }
      let mercado = 0;
      for (let j = ruedas.indexOf(fechas[i - 1]!) + 1; ruedas[j]! <= fechas[i]!; j++) {
        const otras = tickers.filter((t) => t !== ticker).flatMap((t) => diario(t, j) ?? []);
        if (otras.length >= MINIMO_OTRAS) mercado += mediana(otras);
      }
      const exceso = cambio - mercado;
      if (Math.abs(exceso) >= SALTO) r.push({ ticker, fecha: fechas[i]!, cambio, exceso });
    }
  }
  return r;
}

const es = (s: Split, series: Series, x: Salto) => x.ticker === s.ticker
  && x.fecha === series[x.ticker]!.fechas.find((f) => f >= s.fecha) && Math.abs(x.exceso + Math.log(s.proporcion)) < SALTO;

/**
 * Corrige los splits confirmados, solo si el salto está en la serie. Un salto que no está en la tabla
 * no se adivina: la empresa queda afuera. No modifica lo que recibe.
 */
export function corregirSplits(originales: Series): { series: Series; corregidos: Salto[]; excluidas: Salto[] } {
  const series = { ...originales }, corregidos: Salto[] = [], excluidas: Salto[] = [];
  for (const x of saltos(originales)) {
    const split = CONFIRMADOS.find((s) => es(s, originales, x));
    if (split) {
      const { fechas, cierres } = series[x.ticker]!;
      series[x.ticker] = { fechas, cierres: cierres.map((c, i) => (fechas[i]! < x.fecha ? c / split.proporcion : c)) };
      corregidos.push(x);
    } else if (!excluidas.some((e) => e.ticker === x.ticker)) excluidas.push(x);
  }
  for (const x of excluidas) delete series[x.ticker];
  return { series, corregidos, excluidas };
}
