/** Las noticias que ya leyó la página. Están aparte para que los informes las usen sin volver a pedir nada. */
export interface Nota { titulo: string; fuente: string; fecha: string; url: string; empresas: string[] }
/** `hora`: cuándo se leyeron. `faltan`: los medios que no contestaron. */
export interface Leidas { hora: number; notas: Nota[]; faltan: string[] }

let ultimas: Leidas | null = null;
const avisos: ((x: Leidas) => void)[] = [];
export const leidas = () => ultimas;
export function anotar(x: Leidas) { ultimas = x; for (const a of avisos) a(x); }
/** Avisa cuando llegan, o enseguida si ya estaban. */
export function alLeer(hacer: (x: Leidas) => void) { avisos.push(hacer); if (ultimas) hacer(ultimas); }
/** Primero las que nombran a una empresa que sigue el programa. */
export const enOrden = (notas: Nota[]) => [...notas.filter((n) => n.empresas.length), ...notas.filter((n) => !n.empresas.length)];
