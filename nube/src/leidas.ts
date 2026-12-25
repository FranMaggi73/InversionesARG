/** Las noticias que leyó la página. */
export interface Nota { titulo: string; fuente: string; fecha: string; url: string; empresas: string[] }
/** `hora`: cuándo se leyeron. `faltan`: los medios que no contestaron. */
export interface Leidas { hora: number; notas: Nota[]; faltan: string[] }
/** Primero las que nombran a una empresa que sigue el programa. */
export const enOrden = (notas: Nota[]) => [...notas.filter((n) => n.empresas.length), ...notas.filter((n) => !n.empresas.length)];
