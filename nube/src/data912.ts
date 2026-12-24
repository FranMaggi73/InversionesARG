/** Precios de data912.com, el proyecto personal de alguien: se pide una empresa por vez y se revisa todo lo que llega. */
import { CONFIRMADOS, corregirSplits, type Serie, type Series } from "./splits.ts";

export const DESDE = "2006-01-01", MAXIMO = 2_000_000;
export interface Fila { date: string; o: number; h: number; l: number; c: number; v: number }

/** Días con datos corruptos o sin mercado en la fuente: ver investigacion/limpiar.py. */
export const FECHAS_MALAS = ["2001-03-10", "2015-12-04", "2022-01-01", "2023-08-03", "2025-11-20"];

/** `panel`: el tipo de instrumento, como lo llama data912. */
export function direccion(ticker: string, panel: "stocks" | "cedears" | "bonds" = "stocks"): string {
  if (!/^[A-Z0-9]{2,6}$/.test(ticker)) throw new Error("empresa no permitida");
  return `https://data912.com/historical/${panel}/${ticker}`;
}

const esFecha = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.slice(0, 10) === v;

/** Exige la forma esperada y saca lo que no sirve. Con muchas filas malas, rechaza todo. */
export function interpretar(v: unknown, hoy: string): Fila[] {
  if (!Array.isArray(v) || !v.length) throw new Error("respuesta desconocida");
  const buenas = v.filter((x): x is Fila => esFecha(x?.date) && [x.o, x.h, x.l, x.c].every((n) => typeof n === "number" && Number.isFinite(n) && n > 0) && Number.isFinite(x.v));
  if (buenas.length < v.length * 0.98) throw new Error("demasiadas filas sin precio");
  if (buenas.some((x, i) => i > 0 && x.date <= buenas[i - 1]!.date)) throw new Error("fechas desordenadas o repetidas");
  if (buenas.at(-1)!.date > hoy) throw new Error("fechas del futuro");
  const f = buenas.filter((x) => x.date >= DESDE && !FECHAS_MALAS.includes(x.date));
  // Un salto de más de 30 % que se deshace al día siguiente es un error de carga
  const r = f.filter((x, i) => {
    const antes = f[i - 1]?.c, despues = f[i + 1]?.c;
    return !(antes && despues && Math.abs(x.c / antes - 1) > 0.3 && Math.abs(despues / antes - 1) < 0.1);
  });
  if (r.length < 64) throw new Error("muy poca historia");
  return r;
}
export const aSerie = (filas: Fila[]): Serie => ({ fechas: filas.map((x) => x.date), cierres: filas.map((x) => x.c) });

/** Deja lista la serie recién bajada de una empresa, usando las demás de la copia para saber qué hizo el mercado. */
export function revisar(ticker: string, nueva: Serie, copia: Series, corregir: (s: Series) => { series: Series } = corregirSplits): Serie {
  const previa = copia[ticker];
  if (previa && nueva.fechas.at(-1)! < previa.fechas.at(-1)!) throw new Error("más vieja que la copia");
  const { series } = corregir({ ...copia, [ticker]: nueva }), lista = series[ticker];
  if (!lista) throw new Error("un salto de precio sin explicación");
  if (previa) {
    // Los cambios diarios tienen que coincidir con la copia, aunque la fuente haya ajustado los precios
    const mapa = new Map(previa.fechas.map((f, i) => [f, previa.cierres[i]!]));
    let iguales = 0, total = 0;
    for (let i = 1; i < lista.fechas.length; i++) {
      const a = mapa.get(lista.fechas[i - 1]!), b = mapa.get(lista.fechas[i]!);
      if (a && b) { total++; if (Math.abs(lista.cierres[i]! / lista.cierres[i - 1]! / (b / a) - 1) < 0.02) iguales++; }
    }
    if (total < previa.fechas.length / 2 || iguales < total * 0.95) throw new Error("no coincide con la copia");
  }
  return lista;
}
export const splitDe = (ticker: string) => CONFIRMADOS.find((s) => s.ticker === ticker);
