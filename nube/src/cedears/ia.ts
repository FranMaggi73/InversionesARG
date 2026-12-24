/** Lo que se copia de un CEDEAR: las mismas cuentas y palabras que en pantalla. */
import { caidas } from "../caida.ts";
import { peorCaida, valorAl, type Caida, type Espera } from "../cuentas.ts";
import * as f from "../formato.ts";
import { EXPLICAR, RIESGOS, type Ficha } from "../ia.ts";
import type { Copia } from "./copia.ts";
import type { Serie } from "../splits.ts";
import type { Cedear } from "./lista.ts";
import type { Nuevos } from "./precios.ts";
import { respuesta, separar } from "./separar.ts";

/** Todo lo que cambia con lo elegido. */
export interface Vista { que: Cedear; monto: number; copia: Copia; nuevos: Nuevos | null; x: Espera; plazo: number | null; /** Lo que cuesta uno, en pesos. */ precio: number; /** Los precios para buscar la peor caída. */ historia: Serie; /** Hay un precio de ahora. */ alDia: boolean; dolares: [antes: number, ahora: number] }
/** La peor caída con el precio en dólares. */
export const caidaEnDolares = (copia: Copia, ticker: string) => { const s = copia.series[ticker]!; return peorCaida(s.cierres.map((c, i) => c / valorAl(copia.dolar, s.fechas[i]!)!)); };

export function ficha({ que, monto, copia, nuevos, x, plazo, precio, dolares, historia: serie, alDia }: Vista, motivo?: string): Ficha {
  const p = separar(x.accion, x.dolar!), { fechas } = serie, k = caidas({ serie, cer: nuevos?.cer ?? copia.cer }), d = caidaEnDolares(copia, que.ticker), puse = f.monto(monto), real = x.accion / x.inflacion, final = (dia: string) => (f.esViejo(dia) ? ` hasta ${f.mes(dia)}` : "");
  const caida = (y: Caida, donde: string) => `Peor caída desde ${f.mes(fechas[0]!)}${final(donde === "en dólares" ? copia.hasta : fechas.at(-1)!)}, ${donde}: una baja de ${f.pct(-y.cambio * 100)}, de ${f.mes(fechas[y.pico]!)} a ${f.mes(fechas[y.fondo]!)}.`;
  return {
    id: "cedears", dia: x.hasta, que: `el CEDEAR de ${que.nombre}, código ${que.ticker} (${que.que}). Un CEDEAR es una parte de una acción de afuera que se compra acá, en pesos. Si hubiera puesto ${puse}`,
    datos: [
      `Comprando en ${f.mes(x.desde)}, hoy tendría ${f.plata(monto * x.accion)}. Para comprar lo mismo que entonces hacen falta ${f.plata(monto * x.inflacion)} (inflación).${plazo ? ` Un plazo fijo renovado cada 30 días daría ${f.plata(monto * plazo)}.` : ""} Dólares de la bolsa guardados: ${f.plata(monto * x.dolar!)}.`,
      `En poder de compra, esos ${puse} hoy serían ${f.plata(monto * real)}. ${Math.abs(real - 1) < 0.03 ? "Casi empata con la inflación" : real > 1 ? "Le ganó a la inflación" : "Perdió contra la inflación"}.`,
      `¿Subió ${que.nombre} o subió el dólar? ${respuesta(que.nombre, p)} Si solo se movía ${que.nombre}, tendría ${f.plata(monto * p.empresa)}. Si solo se movía el dólar, ${f.plata(monto * p.dolar)}. Las dos partes se multiplican, no se suman.`,
      `El dólar de la bolsa pasó de ${f.monto(dolares[0])} a ${f.monto(dolares[1])}.`,
      ...(k.pesos ? [`${caida(k.pesos, "en pesos")} ${puse} habrían perdido ${f.plata(-monto * k.pesos.cambio)}. ${k.pesos.vuelta === null ? "Todavía no se recuperó." : `Tardó ${f.lapso(fechas[k.pesos.pico]!, fechas[k.pesos.vuelta]!)} en volver.`}`] : []),
      ...(k.real ? [caida(k.real, "contando la inflación")] : []), ...(d ? [caida(d, "en dólares")] : []),
      `${que.proporcion === 1 ? `Un CEDEAR equivale a ${que.fondo ? "una parte entera del fondo" : "una acción"}` : `Hacen falta ${que.proporcion} CEDEARs para igualar ${que.fondo ? "una parte entera del fondo" : "una acción"}`}. Cada uno cuesta alrededor de ${f.plata(precio)}.`,
      ...(que.fondo ? [`No es una empresa: es un fondo que junta ${que.fondo}.`] : []),
    ],
    advertencias: [
      "Puede bajar la empresa, puede bajar el dólar de la bolsa, o las dos cosas.", "Con pocas operaciones por día, vender rápido puede costar.", "No cuenta dividendos, comisiones ni impuestos. El plazo fijo sí cuenta los intereses.",
      "Es uno de los CEDEARs que más se negocian, y esos suelen ser los que ya subieron.", ...(plazo ? [] : ["Falta la tasa del plazo fijo, así que con eso no se puede comparar."]), ...(motivo ? [`No se pudieron traer precios más nuevos: ${motivo}.`] : []),
    ],
    fuentes: [alDia ? `Precio que informaba data912.com el ${f.momento(nuevos!.hora)}: puede ser de ese día o del último día de bolsa. No es una fuente oficial.` : `Precios al ${f.dia(x.hasta)}, de data912.com, que no es una fuente oficial.`,
      "El dólar de la bolsa (CCL) no tiene un precio oficial: sale de comparar papeles que se negocian en pesos y en dólares.", "Inflación (CER) y tasa promedio del plazo fijo: Banco Central."],
    preguntas: [EXPLICAR, RIESGOS, { rotulo: "¿Subió por la empresa o por el dólar?", pedido: `¿Cuánto del cambio vino de ${que.nombre} y cuánto del dólar? Explicame por qué las dos partes se multiplican y qué pasaría en pesos si una de las dos baja.` },
      ...(plazo ? [{ rotulo: "Compará con un plazo fijo", pedido: `Compará lo que habría pasado con este CEDEAR y con un plazo fijo en el mismo período: cuánto dio cada uno y qué riesgo tenía cada uno. Es sobre lo que ya pasó.` }] : [])],
  };
}
