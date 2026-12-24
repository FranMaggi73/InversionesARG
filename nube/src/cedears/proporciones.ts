/**
 * Días en que un CEDEAR pasó a valer varias veces menos porque cada uno se cambió por varios, y que data912 no corrigió.
 * Quien lo tenía no perdió nada: recibió los demás. Un salto que no está acá no se adivina: ese CEDEAR queda afuera.
 * Cada multiplicación se comprobó además contra el precio de la acción en Estados Unidos, antes y después (ver README).
 */
import { SALTO, saltos, type Salto, type Series } from "../splits.ts";

export interface Cambio { ticker: string; fecha: string; /** Cuántos CEDEARs hay ahora por cada uno de antes. */ por: number; que: string; fuente: string }
const RATIOS_2022 = "https://www.bloomberglinea.com/2022/11/21/invertir-en-wall-street-desde-argentina-el-cambio-de-ratios-en-cedears-que-tenes-que-saber/";
export const CAMBIOS: readonly Cambio[] = [
  { ticker: "AMD", fecha: "2022-11-17", por: 20, que: "proporción de 1:2 a 10:1", fuente: RATIOS_2022 },
  { ticker: "MCD", fecha: "2022-11-17", por: 3, que: "proporción de 8:1 a 24:1", fuente: RATIOS_2022 },
  { ticker: "META", fecha: "2022-11-17", por: 3, que: "proporción de 8:1 a 24:1", fuente: RATIOS_2022 },
  { ticker: "MSFT", fecha: "2022-11-17", por: 3, que: "proporción de 10:1 a 30:1", fuente: RATIOS_2022 },
  { ticker: "V", fecha: "2022-11-17", por: 3, que: "proporción de 6:1 a 18:1", fuente: RATIOS_2022 },
  { ticker: "NFLX", fecha: "2025-11-17", por: 10, que: "la empresa dividió cada acción en 10", fuente: "https://www.sec.gov/Archives/edgar/data/1065280/000106528025000407/ex991_q425stocksplit.htm" },
  { ticker: "SPY", fecha: "2026-05-29", por: 3, que: "proporción de 20:1 a 60:1", fuente: "https://trading.ar/metodologia" },
];

/** Días en que data912 trae varios CEDEARs con el precio multiplicado por dos o por tres, y al siguiente vuelven. No se usan. */
export const DIAS_MALOS: readonly string[] = ["2023-11-28", "2023-11-29"];
/** Caídas enormes que sí pasaron: la acción bajó lo mismo ese día en Estados Unidos. */
export const REALES: readonly { ticker: string; fecha: string; fuente: string }[] = [
  { ticker: "NFLX", fecha: "2022-04-20", fuente: "https://www.bloomberglinea.com/2022/04/20/acciones-de-netflix-rumbo-a-perder-us40000-millones-tras-shock-de-suscriptores/" },
];

export function corregir(originales: Series, cambios = CAMBIOS): { series: Series; corregidos: Salto[]; excluidos: Salto[] } {
  const series = { ...originales }, corregidos: Salto[] = [], excluidos: Salto[] = [];
  for (const x of saltos(originales)) {
    if (REALES.some((r) => r.ticker === x.ticker && r.fecha === x.fecha)) continue;
    const s = originales[x.ticker]!, c = cambios.find((k) => k.ticker === x.ticker && x.fecha === s.fechas.find((d) => d >= k.fecha) && Math.abs(x.exceso + Math.log(k.por)) < SALTO);
    if (c) {
      const previa = series[x.ticker]!;
      series[x.ticker] = { fechas: s.fechas, cierres: previa.cierres.map((p, i) => (s.fechas[i]! < x.fecha ? p / c.por : p)) };
      corregidos.push(x);
    } else excluidos.push(x);
  }
  for (const x of excluidos) delete series[x.ticker];
  return { series, corregidos, excluidos };
}
