/** ¿Subió la empresa o subió el dólar? Un CEDEAR en pesos es el precio en dólares por el dólar: las dos partes se multiplican. */
export interface Partes { /** Cuántas veces se multiplicó cada cosa. */ total: number; dolar: number; empresa: number }
export const separar = (total: number, dolar: number): Partes => ({ total, dolar, empresa: total / dolar });

/** Menos que esto no se distingue del error de la cuenta. */
const POCO = Math.log(1.03);
const rumbo = (v: number) => (Math.abs(Math.log(v)) < POCO ? 0 : Math.sign(v - 1));
export function respuesta(nombre: string, p: Partes): string {
  const e = rumbo(p.empresa), d = rumbo(p.dolar), dif = Math.log(p.empresa / p.dolar);
  if (e > 0 && d > 0) return `Las dos cosas, ${Math.abs(dif) < POCO ? "casi por igual" : `y más ${dif > 0 ? nombre : "el dólar"}`}.`;
  if (e < 0 && d < 0) return `Ninguna de las dos: bajaron ${nombre} y el dólar.`;
  const de = (r: number) => (r > 0 ? "Subió" : r < 0 ? "Bajó" : "Casi no cambió");
  if (!e && !d) return `Ninguna de las dos: ${nombre} y el dólar casi no cambiaron.`;
  return e > d ? `${de(e)} ${nombre}. El dólar ${d < 0 ? "bajó" : "casi no cambió"}.` : `${de(d)} el dólar. ${nombre} ${e < 0 ? "bajó" : "casi no cambió"}.`;
}
/** Qué pesó más en el cambio en pesos: 1 la empresa, −1 el dólar, 0 los dos parecido. */
export function peso(p: Partes): -1 | 0 | 1 {
  const dif = Math.abs(Math.log(p.empresa)) - Math.abs(Math.log(p.dolar));
  return Math.abs(dif) < POCO ? 0 : dif > 0 ? 1 : -1;
}
