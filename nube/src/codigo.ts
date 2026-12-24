/**
 * Cómo viaja la copia: en lugar de cada precio va cuánto cambió desde el anterior, en pasos de 0,05 %.
 * Así pesa bastante menos, y el redondeo no se acumula.
 */
const PASO = 2000;
export type Codigo = (number | null)[];
export function codificar(valores: (number | null)[]): Codigo {
  let previo = 0;
  return valores.map((v) => {
    if (v === null) return null;
    const x = Math.round(Math.log(v) * PASO), d = x - previo;
    previo = x;
    return d;
  });
}
export function decodificar(codigo: Codigo): (number | null)[] {
  let x = 0;
  return codigo.map((d) => (d === null ? null : Math.exp((x += d) / PASO)));
}

/** Las fechas viajan como los días que pasaron desde la anterior. */
export const distancias = (fechas: string[]) => fechas.map((f, i) => (i ? (Date.parse(f) - Date.parse(fechas[i - 1]!)) / 86_400_000 : 0));
export function fechasDe(inicio: string, dias: number[]): string[] {
  let x = Date.parse(inicio);
  return dias.map((d) => new Date((x += d * 86_400_000)).toISOString().slice(0, 10));
}
