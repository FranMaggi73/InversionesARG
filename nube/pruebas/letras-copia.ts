/** Precios fijos de letras (24/12/2026) para las pruebas del navegador: no dependen del día ni de data912. */
import { VERSION, type Crudo } from "../src/letras/precios.ts";

const PRECIOS = { T15E7: 159.18, S29E7: 109.33, S16F7: 102.3, S26F7: 104.08, S16A7: 101.85, T30A7: 144.021, T31Y7: 135.85, T30J7: 137.299, S16L7: 104.1, S31G7: 102.83, X29E7: 108.9, D15E7: 163000, M30A7: 103.39, BAS27: 96.9 };
export const filasLetras = Object.entries(PRECIOS).map(([symbol, c]) => ({ symbol, c, v: symbol === "S16L7" ? 0 : 5 }));
export const COPIA_LETRAS: Crudo = { version: VERSION, bajada: "2026-12-24T20:00:00.000Z", filas: filasLetras, tasa: { fecha: "2026-12-23", valor: 21.37 }, inflacion: { fecha: "2026-11-30", valor: 1.5 } };
