/**
 * Un puntaje de 1 a 5 por factor, y el total con pesos. Resume datos que ya están en la página: no dice qué va a pasar.
 * Las reglas son fijas e iguales para todas, y se escribieron antes de calcular el puntaje de ninguna empresa.
 */
export type Factor = "valuacion" | "tendencia" | "deuda" | "liquidez" | "dividendos";
/** Los pesos suman 100. */
export const FACTORES: readonly { id: Factor; nombre: string; peso: number; regla: string }[] = [
  { id: "valuacion", nombre: "Precio contra lo que gana y tiene", peso: 30, regla: "El promedio de dos notas. Contra la ganancia de los últimos 4 trimestres: 5 si cuesta hasta 6 veces, 4 hasta 10, 3 hasta 16, 2 hasta 25, y 1 si cuesta más o si perdió plata. Contra lo que tiene, sin sus deudas: 5 hasta 0,7 veces, 4 hasta 1, 3 hasta 1,5, 2 hasta 2,5 y 1 si cuesta más." },
  { id: "tendencia", nombre: "Cómo viene la ganancia", peso: 25, regla: "Los últimos 4 trimestres contra los 4 anteriores, sin contar la inflación: 5 si ganó al menos 25 % más o pasó de perder a ganar, 4 con 5 % más, 3 si cambió menos que eso, 2 con hasta 25 % menos y 1 si cayó más. Si perdió plata, 1; o 2, si perdió menos que antes." },
  { id: "deuda", nombre: "Deudas", peso: 20, regla: "Cuánto debe de todo lo que tiene: 5 hasta 30 %, 4 hasta 45 %, 3 hasta 60 %, 2 hasta 75 % y 1 si debe más. Los bancos y la bolsa quedan afuera de este factor: la plata de sus clientes figura como deuda." },
  { id: "liquidez", nombre: "Cuánto se negocia", peso: 15, regla: "El promedio por día de los últimos 3 meses: 5 desde $ 5.000 millones, 4 desde $ 1.000 millones, 3 desde $ 300 millones, 2 desde $ 100 millones y 1 si es menos." },
  { id: "dividendos", nombre: "Dividendos", peso: 10, regla: "Lo que pagó por año en el período elegido, contra el precio de hoy: 5 desde 6 %, 4 desde 4 %, 3 desde 2 %, 2 si pagó menos y 1 si no pagó. No cuenta la recompra de acciones propias, porque no tenemos ese dato." },
];
/** Con menos que esto, sobre 100, no hay total. */
export const MINIMO = 70;
export interface Medido {
  veces: number | null; perdio: boolean; sobrePatrimonio: number | null;
  /** Lo que ganaron los dueños en los últimos 4 trimestres y en los 4 anteriores, en la misma plata. */
  ganancia: number | null; antes: number | null;
  deudas: number | null; banco: boolean; /** Pesos por día. */ porDia: number | null; /** Fracción por año. null si no se pudo confirmar. */ dividendo: number | null;
}
export interface Puntaje { factores: Record<Factor, number | null>; /** null si faltan demasiados datos. */ total: number | null; /** Cuánto del puntaje tiene datos, de 0 a 100. */ conDatos: number }

/** La nota según hasta dónde llega: `cortes` van de mejor a peor. */
const hasta = (v: number, cortes: readonly [number, number, number, number]) => { const i = cortes.findIndex((c) => v <= c); return i < 0 ? 1 : 5 - i; };
const desde = (v: number, cortes: readonly [number, number, number, number]) => { const i = cortes.findIndex((c) => v >= c); return i < 0 ? 1 : 5 - i; };

export const notaDividendos = (v: number) => (v <= 0 ? 1 : Math.max(2, desde(v, [0.06, 0.04, 0.02, 0])));
export function puntuar(m: Medido): Puntaje {
  const ganancia = m.perdio ? 1 : m.veces === null ? null : hasta(m.veces, [6, 10, 16, 25]), patrimonio = m.sobrePatrimonio === null ? null : hasta(m.sobrePatrimonio, [0.7, 1, 1.5, 2.5]);
  const factores: Record<Factor, number | null> = {
    valuacion: ganancia === null || patrimonio === null ? null : (ganancia + patrimonio) / 2,
    tendencia: m.ganancia === null || m.antes === null ? null : m.ganancia < 0 ? (m.ganancia > m.antes ? 2 : 1) : m.antes <= 0 ? 5 : desde(m.ganancia / m.antes - 1, [0.25, 0.05, -0.05, -0.25]),
    deuda: m.banco || m.deudas === null ? null : hasta(m.deudas, [0.3, 0.45, 0.6, 0.75]),
    liquidez: m.porDia === null ? null : desde(m.porDia, [5e9, 1e9, 3e8, 1e8]),
    dividendos: m.dividendo === null ? null : notaDividendos(m.dividendo),
  };
  const con = FACTORES.filter((f) => factores[f.id] !== null), conDatos = con.reduce((a, f) => a + f.peso, 0);
  return { factores, conDatos, total: conDatos < MINIMO ? null : Math.round(con.reduce((a, f) => a + f.peso * factores[f.id]!, 0) / conDatos * 10) / 10 };
}
/** Qué se hace cuando puede faltar un pago. No cambia ninguna regla: dice cuándo se puede aplicar. */
export const PUNTAJE_PISO = "Si puede faltar algún dividendo, ese factor tiene nota solo si lo que encontramos ya alcanza el 5: con otro pago no podría cambiar. Si no, queda sin dato.";
export const COMO_PUNTAJE = `Va de 1 a 5. Si falta un factor, su peso se reparte entre los demás; si los que hay no llegan a ${MINIMO} de 100, no hay total. Resume estos datos y nada más: no dice qué va a hacer el precio.`;
