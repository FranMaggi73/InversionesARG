/**
 * ¿Qué pasó después, las otras veces que un precio venía así? Es una cuenta de casos, no un pronóstico. Las reglas se fijaron antes
 * de medir y son las mismas para todos. Se calcula al publicar (scripts/referencias.ts), con los precios de la copia.
 */
import { haceAnios } from "./analisis.ts";
import { lugar, sumarDias, valorAl } from "./cuentas.ts";
import { mediana, type Serie, type Series } from "./splits.ts";

export type Estado = "perdiendo" | "ganando";
export const ESTADOS: readonly Estado[] = ["perdiendo", "ganando"];
/** Cambio, contra la inflación, que separa los casos: en 12 meses, y con los últimos 3 para el mismo lado. */
export const LIMITE = 0.25;
/** El cambio contra la inflación, comprando el primer día de bolsa desde `desde`, igual que en el resto de la página. null si no hay precios de entonces. */
export function contraInflacion(s: Serie, cer: Serie, desde: string, hasta: string): number | null {
  const i = lugar(s.fechas, desde), dia = s.fechas[i];
  if (!dia || dia >= hasta || s.fechas[0]! > desde) return null;
  const a = s.cierres[i]!, b = valorAl(s, hasta), x = valorAl(cer, dia), y = valorAl(cer, hasta);
  return a && b && x && y ? b / a / (y / x) - 1 : null;
}
export const TRES_MESES = 91;
export function comoViene(s: Serie, cer: Serie, dia: string): { doce: number; tres: number; estado: Estado | null } | null {
  const doce = contraInflacion(s, cer, haceAnios(dia, 1), dia), tres = contraInflacion(s, cer, sumarDias(dia, -TRES_MESES), dia);
  return doce === null || tres === null ? null : { doce, tres, estado: doce < -LIMITE && tres < 0 ? "perdiendo" : doce > LIMITE && tres > 0 ? "ganando" : null };
}

/** `de100`: de cada 100 casos, en cuántos terminó por debajo de la inflación. `margen`: entre qué valores puede estar la diferencia, 95 de cada 100 veces. */
export interface Antecedente {
  estado: Estado; meses: 3 | 12; casos: number; otros: number; de100: number; otras100: number; medio: number; medioOtras: number;
  diferencia: number; margen: [number, number]; /** La diferencia en cada mitad de la historia. */ tramos: { desde: string; hasta: string; casos: number; diferencia: number | null }[];
  /** El margen no incluye el cero y las dos mitades dicen lo mismo. */
  claro: boolean; desde: string; hasta: string;
}
interface Caso { mes: number; estado: Estado | null; despues: number }
const BLOQUE = 24, SORTEOS = 2000, MINIMO = 100;
/** Azar repetible: con los mismos precios da siempre lo mismo. */
function azar(semilla: number) { let a = semilla; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cuenta = (c: Caso[]) => (c.length ? c.filter((x) => x.despues < 0).length / c.length * 100 : NaN);

/**
 * Mira cada papel al empezar cada mes desde `inicio`. El margen sale de volver a sortear la historia en bloques de dos años enteros,
 * con todos los papeles juntos: así no se cuentan como independientes los meses que se pisan ni las empresas que se mueven a la par.
 */
export function medir(series: Series, cer: Serie, inicio: string, hasta: string, corte?: string): Antecedente[] {
  const meses: string[] = [];
  for (let [a, m] = [Number(inicio.slice(0, 4)), Number(inicio.slice(5, 7))]; ; m === 12 ? (a++, m = 1) : m++) { const d = `${a}-${String(m).padStart(2, "0")}-01`; if (d > hasta) break; meses.push(d); }
  return ([3, 12] as const).flatMap((plazo) => {
    const casos: Caso[] = [];
    for (const s of Object.values(series)) meses.forEach((mes, k) => {
      const i = lugar(s.fechas, mes), dia = s.fechas[i], fin = dia && (plazo === 12 ? sumarDias(dia, 365) : sumarDias(dia, TRES_MESES));
      if (!dia || !fin || dia.slice(0, 7) !== mes.slice(0, 7) || fin > hasta || fin > s.fechas.at(-1)!) return;
      const viene = comoViene(s, cer, dia), despues = contraInflacion(s, cer, dia, fin);
      if (viene && despues !== null) casos.push({ mes: k, estado: viene.estado, despues });
    });
    if (!casos.length) return [];
    const con = [...new Set(casos.map((c) => c.mes))].sort((a, b) => a - b), n = con.length, mitad = corte ?? meses[con[n >> 1]!]!;
    return ESTADOS.flatMap((estado): Antecedente[] => {
      const es = casos.filter((c) => c.estado === estado), no = casos.filter((c) => c.estado !== estado);
      if (es.length < MINIMO || no.length < MINIMO) return [];
      const porMes = con.map((m) => { const r = [0, 0, 0, 0]; for (const c of casos) if (c.mes === m) { const k = c.estado === estado ? 0 : 2; r[k]!++; if (c.despues < 0) r[k + 1]!++; } return r; }), sorteo = azar(2026), diferencias: number[] = [];
      for (let v = 0; v < SORTEOS; v++) {
        const t = [0, 0, 0, 0];
        for (let k = 0; k < n; k += BLOQUE) { const a = Math.floor(sorteo() * n); for (let j = 0; j < BLOQUE && k + j < n; j++) porMes[(a + j) % n]!.forEach((x, q) => { t[q]! += x; }); }
        if (t[0] && t[2]) diferencias.push((t[1]! / t[0] - t[3]! / t[2]) * 100);
      }
      diferencias.sort((a, b) => a - b);
      const diferencia = cuenta(es) - cuenta(no), margen: [number, number] = [diferencias[Math.floor(diferencias.length * 0.025)]!, diferencias[Math.floor(diferencias.length * 0.975)]!];
      const tramo = (dentro: (d: string) => boolean) => { const f = (c: Caso) => dentro(meses[c.mes]!), a = es.filter(f), dias = con.map((m) => meses[m]!).filter(dentro), d = cuenta(a) - cuenta(no.filter(f)); return { desde: dias[0] ?? mitad, hasta: dias.at(-1) ?? mitad, casos: a.length, diferencia: Number.isNaN(d) ? null : d }; };
      const tramos = [tramo((d) => d < mitad), tramo((d) => d >= mitad)];
      return [{ estado, meses: plazo, casos: es.length, otros: no.length, de100: cuenta(es), otras100: cuenta(no), medio: mediana(es.map((c) => c.despues)), medioOtras: mediana(no.map((c) => c.despues)), diferencia, margen, tramos,
        claro: (margen[0] > 0 || margen[1] < 0) && tramos.every((t) => t.diferencia !== null && Math.sign(t.diferencia) === Math.sign(diferencia)), desde: meses[con[0]!]!, hasta: meses[con.at(-1)!]! }];
    });
  });
}
