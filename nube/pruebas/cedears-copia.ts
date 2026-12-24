/** Precios inventados y fijos de CEDEARs para las pruebas del navegador: no dependen del día ni de data912. */
import { VERSION } from "../src/cedears/copia.ts";
import { CEDEARS } from "../src/cedears/lista.ts";
import { codificar, distancias } from "../src/codigo.ts";
import { sumarDias } from "../src/cuentas.ts";

/** El dólar por una acción que sube, cae a la mitad y se recupera a su ritmo. SPY empieza en 2023. */
export function copiaCedears() {
  const fechas: string[] = [];
  for (let d = "2015-01-05"; d <= "2026-12-23"; d = sumarDias(d, 1)) if (![0, 6].includes(new Date(d).getUTCDay())) fechas.push(d);
  const anios = fechas.map((d) => (Date.parse(d) - Date.parse("2015-01-05")) / (365.25 * 86_400_000)), dolar = anios.map((a) => 12 * Math.exp(0.42 * a + 0.15 * Math.sin(a * 2)));
  return {
    version: VERSION, bajada: "2026-12-23T22:00:00.000Z", inicio: fechas[0]!, dias: distancias(fechas), cer: codificar(anios.map((a) => 4 * Math.exp(0.45 * a))), dolar: codificar(dolar), tasa: codificar(anios.map((a) => 40 + 20 * Math.sin(a))),
    precios: Object.fromEntries(CEDEARS.map(({ ticker }, k) => [ticker, codificar(anios.map((a, i) => (ticker === "SPY" && fechas[i]! < "2023-01-31" ? null : (5 + k) * dolar[i]! * Math.exp((k % 6 - 2) * 0.06 * a + 0.4 * Math.sin(a * 1.3 + k) + 0.03 * Math.sin(i * 2.7 + k)))))])),
  };
}
