/**
 * Lo medido una sola vez con precios reales. No depende del informe ni de la demo.
 * Cada cifra está publicada en investigacion/RESULTADOS.md; una prueba lo comprueba.
 */
import type { Direccion, Rango } from "./fiabilidad.ts";

export interface Medicion { plazo: string; ruedas: number; direccion: Direccion; rango: Rango; reservado: Rango }

const rango = (adentro: number, min: number, max: number, abajo: number, arriba: number): Rango => ({ prometido: 80, adentro, min, max, abajo, arriba });
export const MEDIDO_EL = "2026-12-24", FECHAS = 60;
export const HISTORICO: Medicion[] = [
  { plazo: "2 semanas", ruedas: 10, direccion: { modelo: 50.0, sube: 56.0, margen: null, diferencia: { pp: -5.9, min: -9.7, max: -2.2 }, demostrable: false },
    rango: rango(79.8, 77.4, 82.0, 9.4, 10.8), reservado: rango(78.4, 71.3, 84.7, 17.0, 4.6) },
  { plazo: "1 mes", ruedas: 21, direccion: { modelo: 54.2, sube: 58.9, margen: null, diferencia: { pp: -4.6, min: -9.2, max: 0.0 }, demostrable: false },
    rango: rango(79.6, 76.6, 82.4, 9.2, 11.3), reservado: rango(73.7, 63.3, 83.1, 21.5, 4.8) },
];
