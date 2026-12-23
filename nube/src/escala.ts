/** Escala lineal con marcas redondas que siempre incluye el cero. Devuelve posiciones en %. */
export function escala(valores: number[], marcas = 5) {
  let min = Math.min(0, ...valores), max = Math.max(0, ...valores);
  if (min === max) max = min + 1;
  const bruto = (max - min) / marcas, potencia = 10 ** Math.floor(Math.log10(bruto));
  const paso = potencia * ([1, 2, 5].find((m) => m * potencia >= bruto) ?? 10);
  min = Math.floor(min / paso) * paso;
  max = Math.ceil(max / paso) * paso;
  const ticks = Array.from({ length: Math.round((max - min) / paso) + 1 }, (_, i) => Number((min + i * paso).toPrecision(12)));
  return { min, max, ticks, pos: (v: number) => ((v - min) / (max - min)) * 100 };
}
export type Escala = ReturnType<typeof escala>;
