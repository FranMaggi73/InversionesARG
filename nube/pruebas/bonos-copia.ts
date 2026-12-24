/** Precios inventados y fijos para probar el apartado de bonos: no dependen del día ni de data912. */
import { BONOS } from "../src/bonos/condiciones.ts";
import { VERSION } from "../src/bonos/datos.ts";
import { codificar, distancias } from "../src/codigo.ts";
import { sumarDias } from "../src/cuentas.ts";

export const HASTA = "2026-06-12", DOLAR = 1500;
const NIVEL: Record<string, number> = { "2029": 65, "2030": 64, "2035": 80, "2038": 84, "2041": 78 };
/** Sube de a poco, con una caída a la mitad en 2022 y la vuelta en 2023. */
const forma = (d: string) => (d < "2022-01-01" ? 0.6 : d < "2022-07-22" ? 0.45 : d < "2022-08-10" ? 0.3 : d < "2023-08-01" ? 0.4 : d < "2025-01-01" ? 0.7 : 1);
export function copiaBonos(bajada = `${HASTA}T21:00:00Z`, hasta = HASTA) {
  const fechas: string[] = [];
  for (let d = "2021-09-16"; d <= hasta; d = sumarDias(d, 1)) if (![0, 6].includes(new Date(d).getUTCDay())) fechas.push(d);
  return {
    version: VERSION, bajada, inicio: fechas[0], dias: distancias(fechas), oficial: { fecha: hasta, valor: 1480 },
    pesos: Object.fromEntries(BONOS.map((b) => [b.ticker, NIVEL[b.vence]! * DOLAR])),
    dolares: Object.fromEntries(BONOS.map((b) => [b.ticker, codificar(fechas.map((d) => NIVEL[b.vence]! * forma(d)))])),
  };
}
/** Lo que contestaría data912, con los precios multiplicados por `k`. */
export const listaBonos = (k: number) => BONOS.flatMap((b) => [["", DOLAR], ["D", 1], ["C", 0.95]].map(([x, d]) => ({ symbol: `${b.ticker}${x}`, c: NIVEL[b.vence]! * (d as number) * k, v: 0 })));
