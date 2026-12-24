/**
 * Qué pasa si la copia envejece, recortando la de hoy. Solo imprime; no pide nada a nadie.
 * Uso: node scripts/envejecer.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leerCopia } from "../src/copia.ts";
import { calibrar, lugar, rango, sumarDias, volatilidades } from "../src/cuentas.ts";
import { HISTORICO } from "../src/historico.ts";
import type { Series } from "../src/splits.ts";

const copia = leerCopia(JSON.parse(readFileSync(join(import.meta.dirname, "../src/copia/datos.json"), "utf8"))), MESES = [1, 3, 6];
const hasta = (dia: string): Series => Object.fromEntries(Object.entries(copia.series).map(([t, s]) => { const n = lugar(s.fechas, sumarDias(dia, 1)); return [t, { fechas: s.fechas.slice(0, n), cierres: s.cierres.slice(0, n) }]; }));
const pct = (v: number) => `${(v * 100).toFixed(1)} %`;

console.log(`Copia al ${copia.hasta}. Rango con la calibración de una copia más vieja y la volatilidad de hoy:`);
for (const { ruedas, plazo } of HISTORICO) {
  const hoy = calibrar(copia.series, ruedas, sumarDias(copia.hasta, 1)), vols = Object.values(copia.series).map((s) => volatilidades(s.cierres).at(-1)!);
  const media = vols.reduce((a, b) => a + b, 0) / vols.length, r0 = rango(media, ruedas, hoy);
  console.log(`${plazo}, hoy: de ${pct(r0.abajo)} a ${pct(r0.arriba)} en una empresa de volatilidad media`);
  for (const m of MESES) {
    const dia = sumarDias(copia.hasta, -Math.round(m * 30.44)), k = calibrar(hasta(dia), ruedas, sumarDias(dia, 1)), r = rango(media, ruedas, k);
    const corrido = vols.map((v) => { const a = rango(v, ruedas, hoy), b = rango(v, ruedas, k); return Math.max(Math.abs(a.abajo - b.abajo), Math.abs(a.arriba - b.arriba)); });
    console.log(`  ${m} ${m === 1 ? "mes" : "meses"}: de ${pct(r.abajo)} a ${pct(r.arriba)}; la empresa que más cambia, ${(Math.max(...corrido) * 100).toFixed(1)} puntos`);
  }
}
