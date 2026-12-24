/**
 * El dólar que mueve a un CEDEAR: el de la bolsa (CCL). No hay una serie oficial. Hasta HASTA sale de comparar 12 CEDEARs con
 * sus acciones (dolar.json, hecho por scripts/cedears-dolar.ts); después, de dos bonos que se negocian en pesos y en dólares.
 */
import { lugar } from "../cuentas.ts";
import { mediana, type Serie } from "../splits.ts";

/** Los dos bonos tienen que coincidir: si se separan más que esto, ese día no se usa. */
export const ACUERDO = 0.04;
/** `pesos` y `dolares`: el mismo bono, en cada moneda. */
export function dolarDeBonos(bonos: { pesos: Serie; dolares: Serie }[], desde: string): Serie {
  const porDia = new Map<string, number[]>();
  for (const { pesos, dolares } of bonos) pesos.fechas.forEach((d, i) => {
    const j = lugar(dolares.fechas, d);
    if (d > desde && dolares.fechas[j] === d) porDia.set(d, [...(porDia.get(d) ?? []), pesos.cierres[i]! / dolares.cierres[j]!]);
  });
  const dias = [...porDia].filter(([, v]) => v.length === bonos.length && Math.log(Math.max(...v) / Math.min(...v)) <= ACUERDO).sort(([a], [b]) => (a < b ? -1 : 1));
  return { fechas: dias.map(([d]) => d), cierres: dias.map(([, v]) => mediana(v)) };
}

const CON_VENTAS = 10, SIN_VENTAS = 50;
/**
 * El de ahora: muchos CEDEARs se negocian también en dólares, con una C al final (AAPL y AAPLC). Pesos sobre dólares, y el del medio.
 * Se usan los que se vendieron hoy en las dos monedas; si son pocos, como antes de abrir la bolsa, todos.
 */
export function dolarDeLista(v: unknown): number {
  if (!Array.isArray(v)) throw new Error("mandó una respuesta desconocida");
  const sano = (x: any) => typeof x?.symbol === "string" && typeof x.c === "number" && Number.isFinite(x.c) && x.c > 0;
  const mapa = new Map<string, any>(v.filter(sano).map((x: any) => [x.symbol, x]));
  const pares = [...mapa.values()].flatMap((x) => { const y = mapa.get(`${x.symbol}C`); return y ? [{ d: x.c / y.c, ventas: x.v > 0 && y.v > 0 }] : []; }), vendidos = pares.filter((p) => p.ventas);
  if (vendidos.length < CON_VENTAS && pares.length < SIN_VENTAS) throw new Error("no mandó precios en dólares suficientes");
  return mediana((vendidos.length >= CON_VENTAS ? vendidos : pares).map((p) => p.d));
}
