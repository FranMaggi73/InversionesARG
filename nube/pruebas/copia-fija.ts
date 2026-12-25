/**
 * Una copia inventada para la prueba del navegador: siempre la misma, sin importar qué día es ni qué cargó data912.
 * Los precios no son reales. Tienen la forma de los de verdad: inflación, subidas y caídas largas del mercado, y una empresa
 * que empezó después.
 */
import { codificar, distancias } from "../src/codigo.ts";
import { sumarDias } from "../src/cuentas.ts";
import { VERSION } from "../src/copia.ts";
import { EMPRESAS, PRINCIPALES } from "../src/empresas.ts";

const INICIO = "2006-01-02", FIN = "2026-12-23", EMPIEZA: Record<string, string> = { SUPV: "2016-05-19", LOMA: "2018-11-12", GAMI: "2020-07-08" };
/** Números al azar, pero siempre los mismos para la misma semilla. */
function azar(semilla: number) {
  let x = semilla;
  const uno = () => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  return () => Math.sqrt(-2 * Math.log(1 - uno())) * Math.cos(2 * Math.PI * uno());
}
/** Une los puntos [año, valor] con rectas. */
const tramos = (p: [number, number][]) => (a: number) => {
  const i = Math.min(p.length - 2, Math.max(0, p.findLastIndex(([x]) => x <= a))), [x0, y0] = p[i]!, [x1, y1] = p[i + 1]!;
  return y0 + (y1 - y0) * (Math.min(a, x1) - x0) / (x1 - x0);
};

/** Lo mismo que escribe scripts/copia.ts: datos.json y mas.json. */
export function copiaFija() {
  const fechas: string[] = [];
  for (let d = INICIO; d <= FIN; d = sumarDias(d, 1)) if (![0, 6].includes(new Date(d).getUTCDay()) && !d.endsWith("-01-01")) fechas.push(d);
  const anios = fechas.map((d) => 2006 + (Date.parse(d) - Date.parse("2006-01-01")) / (365.25 * 86_400_000));
  const inflacion = tramos([[2006, 0], [2018, 2.4], [2023, 5.2], [2024.5, 6.6], [2027, 7.2]]), mercado = tramos([[2006, 0], [2008.9, -1.2], [2018.05, 1], [2020.3, -1], [2025, 0.8], [2027, 0.4]]), comun = azar(1);
  const general = fechas.map(() => 0.012 * comun());
  const precios = Object.fromEntries([...PRINCIPALES, ...EMPRESAS.filter((e) => e.mas)].map(({ ticker }, k) => {
    const propio = azar(100 + k), rumbo = (k % 5 - 2) * 0.03, fuerza = 0.7 + (k % 4) * 0.2;
    let ruido = 0;
    return [ticker, codificar(fechas.map((d, i) => {
      ruido += general[i]! + 0.016 * propio();
      return d < (EMPIEZA[ticker] ?? INICIO) ? null : (20 + k * 7) * Math.exp(inflacion(anios[i]!) + fuerza * mercado(anios[i]!) + rumbo * (anios[i]! - 2006) + ruido);
    }))];
  }));
  const parte = (mas: boolean) => Object.fromEntries(EMPRESAS.filter((e) => !!e.mas === mas).map((e) => [e.ticker, precios[e.ticker]!])), base = { version: VERSION, bajada: `${FIN}T22:00:00.000Z` };
  const mas = { ...base, precios: parte(true), plata: Object.fromEntries(EMPRESAS.filter((e) => e.mas).map((e) => [e.ticker, e.ticker === "BMA" ? 3.9e9 : 1.2e7])) };
  return { mas, datos: {
    ...base, mas: Object.keys(mas.precios), inicio: fechas[0]!, dias: distancias(fechas), precios: parte(false), plata: Object.fromEntries(EMPRESAS.filter((e) => !e.mas).map((e) => [e.ticker, 2e9])), plataDesde: fechas.at(-63)!,
    cer: codificar(anios.map((a) => 2 * Math.exp(inflacion(a)))), dolar: codificar(anios.map((a, i) => (fechas[i]! < "2010-06-01" ? null : 2.5 * Math.exp(0.9 * inflacion(a))))),
    tasa: codificar(anios.map((a, i) => (fechas[i]! < "2010-01-04" ? null : tramos([[2010, 10], [2018, 24], [2023, 75], [2023.95, 120], [2024.5, 35], [2027, 24]])(a)))),
  } };
}
