/**
 * Lo medido una sola vez con precios reales, de 2010 a 2024 y aparte en 2025-2026. Cada cifra está
 * publicada en investigacion/RESULTADOS.md y una prueba lo comprueba.
 */
export interface Reparto { abajo: number; adentro: number; arriba: number }
export interface Medicion {
  ruedas: number; plazo: string;
  /** % de veces que acertó si el precio subía o bajaba, y lo que acertaba decir siempre «sube». */
  modelo: number; sube: number; diferencia: { pp: number; min: number; max: number };
  rango: Reparto; reciente: Reparto;
}
export const FECHAS = 60, VARIANTES = 6, MEDIDO_EL = "2026-12-24";
export const HISTORICO: readonly [Medicion, Medicion] = [
  { ruedas: 10, plazo: "2 semanas", modelo: 50.0, sube: 56.0, diferencia: { pp: -5.9, min: -9.7, max: -2.2 },
    rango: { abajo: 9.4, adentro: 79.8, arriba: 10.8 }, reciente: { abajo: 17.0, adentro: 78.4, arriba: 4.6 } },
  { ruedas: 21, plazo: "1 mes", modelo: 54.2, sube: 58.9, diferencia: { pp: -4.6, min: -9.2, max: 0.0 },
    rango: { abajo: 9.2, adentro: 79.6, arriba: 11.3 }, reciente: { abajo: 21.5, adentro: 73.7, arriba: 4.8 } },
];
/** La misma prueba del rango en cada grupo de empresas, que se calibra solo con las suyas. `entre`: la empresa que menos veces quedó adentro y la que más, de 2010 a 2024. */
export interface Cobertura { ruedas: number; plazo: string; rango: Reparto; reciente: Reparto; entre: [menos: number, mas: number] }
export interface Prueba { empresas: number; coberturas: readonly [Cobertura, Cobertura] }
export const PRUEBA_PRINCIPALES: Prueba = { empresas: 16, coberturas: [{ ...HISTORICO[0], entre: [76, 82] }, { ...HISTORICO[1], entre: [73, 83] }] };
export const PRUEBA_MAS: Prueba = { empresas: 25, coberturas: [
  { ruedas: 10, plazo: "2 semanas", rango: { abajo: 9.3, adentro: 79.7, arriba: 10.9 }, reciente: { abajo: 18.3, adentro: 76.4, arriba: 5.3 }, entre: [74, 84] },
  { ruedas: 21, plazo: "1 mes", rango: { abajo: 9.4, adentro: 79.2, arriba: 11.4 }, reciente: { abajo: 22.1, adentro: 73.0, arriba: 4.9 }, entre: [72, 85] },
] };
export const RESULTADOS = "https://github.com/FranMaggi73/InversionesARG/blob/main/investigacion/RESULTADOS.md";
