/** Lo que se puede saber de un precio mirando su propia historia. Sale de lo que ya está cargado: no pide nada. */
import { haceAnios } from "./analisis.ts";
import { comienzos, esperar, lugar, peorCaida, plazoFijo, sumarDias, valorAl, volatilidades, type Espera } from "./cuentas.ts";
import { mediana, type Serie } from "./splits.ts";

/** Los precios divididos por otra serie: en dólares, o en plata de hoy si es la inflación. */
export function medidoEn(s: Serie, otra: Serie, deHoy = false): Serie {
  const por = deHoy ? otra.cierres.at(-1)! : 1, i = lugar(s.fechas, otra.fechas[0]!);
  return { fechas: s.fechas.slice(i), cierres: s.cierres.slice(i).map((c, k) => c / valorAl(otra, s.fechas[i + k]!)! * por) };
}
export interface Lugar { hoy: number; maximo: number; cuando: string; /** Cuánto falta desde el máximo, como fracción negativa. */ bajo: number; /** De cada 100 días de la historia, en cuántos estuvo más barata que hoy. */ masBarata: number }
export function lugarDeHoy({ fechas, cierres }: Serie): Lugar {
  const hoy = cierres.at(-1)!, maximo = cierres.reduce((a, b) => Math.max(a, b)), previos = cierres.slice(0, -1);
  return { hoy, maximo, cuando: fechas[cierres.indexOf(maximo)]!, bajo: hoy / maximo - 1, masBarata: previos.length ? previos.filter((c) => c < hoy).length / previos.length * 100 : 0 };
}
/** Cuánto se mueve en un año, según las últimas 63 ruedas. */
export const movimiento = (cierres: number[]) => { const v = volatilidades(cierres).at(-1); return v ? v * Math.sqrt(250) : null; };

export interface PorAnio { anio: number; hasta: string; cambio: number; inflacion: number | null; dolar: number | null; caida: number }
/** Año por año, desde el último precio del anterior. El primero con precios no entra, porque está incompleto. */
export function anioPorAnio({ fechas, cierres }: Serie, cer: Serie, dolar: Serie): PorAnio[] {
  const cierre = fechas.flatMap((d, i) => (d.slice(0, 4) !== fechas[i + 1]?.slice(0, 4) ? [i] : []));
  return cierre.slice(1).map((b, k) => {
    const a = cierre[k]!, veces = (s: Serie) => { const x = valorAl(s, fechas[a]!), y = valorAl(s, fechas[b]!); return x && y ? y / x - 1 : null; };
    return { anio: Number(fechas[b]!.slice(0, 4)), hasta: fechas[b]!, cambio: cierres[b]! / cierres[a]! - 1, inflacion: veces(cer), dolar: veces(dolar), caida: -(peorCaida(cierres.slice(a, b + 1))?.cambio ?? 0) };
  });
}
/** Comprar hace 1, 3, 5 y 10 años y tener hasta hoy. Falta el que empieza antes que los precios. */
export function hastaHoy(s: Serie, cer: Serie, dolar: Serie, tasa: Serie, hasta: string): { anios: number; x: Espera; plazo: number | null }[] {
  return [1, 3, 5, 10].flatMap((anios) => {
    const desde = haceAnios(hasta, anios), x = s.fechas[0]! <= desde ? esperar(s, cer, dolar, desde, hasta) : null;
    return x ? [{ anios, x, plazo: plazoFijo(tasa, x.desde, x.hasta) }] : [];
  });
}
export interface Tramo { anios: number; veces: number; gano: number; /** Cuántas veces se multiplicó el poder de compra. */ peor: number; medio: number; mejor: number }
/** Todas las veces que se pudo comprar a principio de mes y esperar esos años: en cuántas le ganó a la inflación. */
export function esperando(s: Serie, cer: Serie, hasta: string): Tramo[] {
  const inicios = comienzos(s.fechas, hasta);
  return [0.5, 1, 3, 5, 10].flatMap((anios) => {
    const v = inicios.flatMap((d) => {
      const fin = sumarDias(d, Math.round(anios * 365.25)), x = fin <= hasta ? esperar(s, cer, cer, d, fin) : null;
      return x ? [x.accion / x.inflacion] : [];
    });
    return v.length >= 12 ? [{ anios, veces: v.length, gano: v.filter((x) => x > 1).length, peor: Math.min(...v), medio: mediana(v), mejor: Math.max(...v) }] : [];
  });
}
export interface Plazo { tasa: number; dia: string; /** Desde cuándo se probó. */ desde: string; /** Lo que daría en 6 meses, si la tasa no cambia. */ seis: number; inflacion: [seis: number, doce: number]; tramos: { anios: number; veces: number; gano: number; peor: number }[] }
/** Un plazo fijo renovado cada 30 días: cuánto da hoy y cómo le fue contra la inflación, para comparar con lo mismo de cada papel. null si falta la tasa. */
export function elPlazoFijo(tasa: Serie, cer: Serie, hasta: string): Plazo | null {
  const dia = tasa.fechas.at(-1), t = tasa.cierres.at(-1), medio = sumarDias(hasta, -182), ahora = valorAl(cer, hasta), a = valorAl(cer, medio), b = valorAl(cer, haceAnios(hasta, 1));
  if (!dia || !t || !ahora || !a || !b || plazoFijo(tasa, medio, hasta) === null) return null;
  const inicios = comienzos(tasa.fechas, hasta);
  return {
    tasa: t, dia, desde: inicios[0] ?? hasta, seis: (1 + t / 100 * 30 / 365) ** (182 / 30) - 1, inflacion: [ahora / a - 1, ahora / b - 1],
    tramos: [0.5, 1, 5].flatMap((anios) => {
      const v = inicios.flatMap((d) => { const fin = sumarDias(d, Math.round(anios * 365.25)), x = fin <= hasta ? plazoFijo(tasa, d, fin) : null, p = valorAl(cer, d), q = valorAl(cer, fin); return x && p && q ? [x / (q / p)] : []; });
      return v.length >= 12 ? [{ anios, veces: v.length, gano: v.filter((x) => x > 1).length, peor: Math.min(...v) }] : [];
    }),
  };
}
/** Lo mismo que se multiplicó, repartido por año. */
export const porAnio = (veces: number, desde: string, hasta: string) => veces ** (365.25 * 86_400_000 / (Date.parse(hasta) - Date.parse(desde))) - 1;
