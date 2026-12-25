/** Todo lo que se mide de una acción, igual para la ficha y para el análisis general: su precio contra las cuentas de la empresa, lo que repartió, lo que se negocia, sus señales y su puntaje. */
import { haceAnios } from "../analisis.ts";
import { BALANCES, type Balances } from "../balances.ts";
import { CNV, type DeLaCnv } from "../cnv.ts";
import type { Contexto } from "../contexto.ts";
import { lugar } from "../cuentas.ts";
import { repartio } from "../dividendos.ts";
import { empresa } from "../empresas.ts";
import { memoria, type Fichado } from "../perfiles.ts";
import { POCA_PLATA } from "../riesgo.ts";
import { perfil, REFERENCIAS } from "../senales.ts";
import type { Serie } from "../splits.ts";
import { conUltimo } from "../ultimos.ts";
import { deAccion, grupoDe, QUIENES, type Medio } from "../valor.ts";
import { puntajeDe } from "./puntaje.ts";

export const COMO = "Si las cuentas están en pesos, llevamos el precio de hoy a la fecha en que cerraron, descontando la inflación. Si están en dólares, usamos el dólar oficial.";
/** `desde`: el primer día del período elegido. */
export interface Mirada { ticker: string; serie: Serie; cer: Serie; dolar: Serie; desde: string; porDia: number | undefined; balances?: Balances; cnv?: DeLaCnv }
const guardado = memoria<Fichado>();
export function fichar({ ticker, serie, cer, dolar, desde, porDia, balances = BALANCES, cnv = CNV }: Mirada): Fichado {
  const dia = serie.fechas.at(-1)!, precio = serie.cierres.at(-1)!;
  const medir = (): Fichado => {
    const { nombre, rubro, grupo } = empresa(ticker), valor = deAccion(ticker, precio, dia, cer, dolar, cnv.empresas), reparto = repartio(cnv.dividendos[ticker], desde, dia, precio, cer), poco = porDia !== undefined && porDia < POCA_PLATA ? porDia : null;
    return { nombre, ticker, rubro, grupo, valor, perfil: perfil({ serie, cer, hasta: dia, valor, poco, reparto, ...(balances[ticker] && { balances: balances[ticker] }) }), propio: { reparto, porDia: porDia ?? null, puntaje: puntajeDe(valor, reparto, porDia ?? null) } };
  };
  // Se guarda solo lo de la página: una prueba puede traer otros balances u otros dividendos
  return balances === BALANCES && cnv === CNV ? guardado([ticker, dia, precio, serie.fechas.length, cer.cierres.at(-1), dolar.cierres.at(-1), desde, porDia].join(), medir) : medir();
}
/** El primer día con precio del período, o el del calendario si la empresa todavía no estaba en la bolsa. */
export function inicioDe({ fechas }: Serie, anios: number): string { const d = haceAnios(fechas.at(-1)!, anios); return fechas[0]! <= d ? fechas[lugar(fechas, d)]! : d; }
export interface DeHoy { x: Fichado; medio: Medio | null; quienes: string; dia: string; /** Por qué no están las cuentas de la empresa. */ motivo: string | undefined }
/** La empresa elegida, con el mismo precio y la misma fecha que «hoy tendrías». */
export function valorDe(c: Contexto): DeHoy {
  const { empresa: { ticker }, precios, ultimos, copia } = c, { cer, dolar } = ultimos ?? precios, nuevo = ultimos?.precios[ticker], serie = nuevo ? conUltimo(precios.serie, ultimos!.dia, nuevo) : precios.serie;
  const x = fichar({ ticker, serie, cer, dolar, desde: inicioDe(serie, c.anios), porDia: copia.plata[ticker] }), v = x.valor;
  return { x, medio: v && REFERENCIAS.medios[grupoDe(v, false)], quienes: v ? QUIENES[grupoDe(v, false)] : "", dia: serie.fechas.at(-1)!, motivo: CNV.motivos[ticker] };
}
