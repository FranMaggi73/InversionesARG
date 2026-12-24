/**
 * Lo que prometió pagar el Tesoro en cada letra de tasa fija en pesos. Cada dato sale del llamado y del resultado
 * de su primera licitación. Para sumar las nuevas: node scripts/letras.ts --condiciones (README, «Letras»).
 */
export interface Condicion {
  codigo: string; emision: string; vence: string;
  /** Tasa efectiva mensual, en %, que capitaliza desde la emisión. */
  tem: number;
  /** Dónde dice las fechas y cómo se cuentan los días. */
  llamado: string;
  /** Dónde y cuándo se publicó la tasa. */
  resultado: string; publicada: string;
}
/** Día en que se revisaron contra las páginas oficiales. */
export const REVISADAS = "2026-12-24";
export const LICITACIONES = "https://www.argentina.gob.ar/economia/finanzas/licitaciones";

const SITIO = "https://www.argentina.gob.ar/", NOTICIAS = `${SITIO}noticias/`;
const LLAMADO = `${NOTICIAS}llamado-licitacion-de-instrumentos-del-tesoro-nacional-denominados-en-pesos-y-`, RESULTADO = `${NOTICIAS}resultado-de-la-licitacion-por-efectivo-de-instrumentos-del-tesoro-nacional-denominados-`;
const fila = (codigo: string, emision: string, vence: string, tem: number, llamado: string, resultado: string, publicada: string): Condicion => ({ codigo, emision, vence, tem, llamado, resultado, publicada });
export const CONDICIONES: Condicion[] = [
  fila("T15E7", "2025-01-31", "2027-01-15", 2.05, `${SITIO}node/455629`, `${SITIO}node/455824`, "2025-01-29"),
  fila("S29E7", "2026-08-31", "2027-01-29", 2.25, `${SITIO}node/511739`, `${RESULTADO}11`, "2026-08-27"),
  fila("S16F7", "2026-11-30", "2027-02-16", 2.2, `${LLAMADO}en-dolares-17`, `${RESULTADO}18`, "2026-11-26"),
  fila("S26F7", "2026-10-30", "2027-02-26", 2.1, `${LLAMADO}en-dolares-15`, `${RESULTADO}16`, "2026-10-28"),
  fila("S16A7", "2026-12-15", "2027-04-16", 2.36, `${LLAMADO}en-dolares-18`, `${RESULTADO}19`, "2026-12-11"),
  fila("T30A7", "2025-10-31", "2027-04-30", 2.55, `${NOTICIAS}llamado-licitacion-de-lecap-boncap-y-lelink-1`, `${SITIO}node/483753`, "2025-10-29"),
  fila("T31Y7", "2025-12-15", "2027-05-31", 2.4, `${SITIO}normativa/nacional/norma-421383/texto`, `${NOTICIAS}resultado-de-licitacion-de-instrumentos-del-tesoro-nacional-denominados-en-pesos-y-0`, "2025-12-11"),
  fila("T30J7", "2026-01-16", "2027-06-30", 2.58, `${LLAMADO}dolares-1`, `${SITIO}node/489786`, "2026-01-14"),
  fila("S16L7", "2026-11-30", "2027-07-16", 2.5, `${LLAMADO}en-dolares-17`, `${RESULTADO}18`, "2026-11-26"),
  fila("S31G7", "2026-12-15", "2027-08-31", 2.6, `${LLAMADO}en-dolares-18`, `${RESULTADO}19`, "2026-12-11"),
];

const LETRA_MES = "EFMAYJLGSOND";
/** Códigos de tasa fija en pesos: S (letra) o T (bono), día, letra del mes y último número del año. */
export const ES_FIJA = /^[ST]\d{1,2}[EFMAYJLGSOND]\d$/;
/** El vencimiento que dice el código: "S26F7" → "02-26" y año terminado en 7. */
export function codigoDe(vence: string, tipo: string): string {
  return `${tipo}${Number(vence.slice(8))}${LETRA_MES[Number(vence.slice(5, 7)) - 1]}${vence[3]}`;
}
