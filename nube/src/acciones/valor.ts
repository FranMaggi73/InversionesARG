/** El precio de la acción elegida contra lo que gana la empresa, con el mismo precio y la misma fecha que «hoy tendrías». */
import { BALANCES } from "../balances.ts";
import type { Contexto } from "../contexto.ts";
import { memoria } from "../perfiles.ts";
import { seNegociaPoco } from "../riesgo.ts";
import { perfil, REFERENCIAS, type Perfil } from "../senales.ts";
import { conUltimo } from "../ultimos.ts";
import { deAccion, grupoDe, QUIENES, type Medio, type Valor } from "../valor.ts";

export const COMO = "Si las cuentas están en pesos, llevamos el precio de hoy a la fecha en que cerraron, descontando la inflación. Si están en dólares, usamos el dólar oficial.";
export interface DeHoy { v: Valor | null; medio: Medio | null; quienes: string; perfil: Perfil; dia: string }
const guardado = memoria<Perfil>();
export function valorDe(c: Contexto): DeHoy {
  const { empresa: { ticker }, precios, ultimos } = c, { cer, dolar } = ultimos ?? precios, nuevo = ultimos?.precios[ticker], serie = nuevo ? conUltimo(precios.serie, ultimos!.dia, nuevo) : precios.serie, dia = serie.fechas.at(-1)!, precio = serie.cierres.at(-1)!, v = deAccion(ticker, precio, dia, cer, dolar), poco = seNegociaPoco(c);
  return { v, medio: v && REFERENCIAS.medios[grupoDe(v, false)], quienes: v ? QUIENES[grupoDe(v, false)] : "", dia, perfil: guardado([ticker, dia, precio, serie.fechas.length, cer.cierres.at(-1), dolar.cierres.at(-1), poco].join(), () => perfil({ serie, cer, hasta: dia, valor: v, poco, ...(BALANCES[ticker] && { balances: BALANCES[ticker] }) })) };
}
