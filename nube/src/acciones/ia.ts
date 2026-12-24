/** Lo que se copia de una acción: las mismas cuentas y palabras que en pantalla. */
import { BALANCES, resumen } from "../balances.ts";
import { caidas } from "../caida.ts";
import type { Contexto } from "../contexto.ts";
import { perdidas, type Caida } from "../cuentas.ts";
import { compra, consultado, veredicto } from "../esperar.ts";
import * as f from "../formato.ts";
import { EXPLICAR, RIESGOS, type Ficha } from "../ia.ts";
import { enPlazo, montos, seNegociaPoco } from "../riesgo.ts";

export function ficha(c: Contexto): Ficha {
  const { nombre, rubro, ticker } = c.empresa, { fechas } = c.precios.serie, m = montos(c), k = caidas(c.precios), e = compra(c), anios = BALANCES[ticker], poco = seNegociaPoco(c), puse = f.monto(c.monto);
  const caida = (x: Caida, donde: string) => `Peor caída desde ${f.mes(fechas[0]!)}, ${donde}: una baja de ${f.pct(-x.cambio * 100)}, de ${f.mes(fechas[x.pico]!)} a ${f.mes(fechas[x.fondo]!)}. ${puse} habrían perdido ${f.plata(-c.monto * x.cambio)}. ${x.vuelta === null ? "Todavía no se recuperó." : `Tardó ${f.lapso(fechas[x.pico]!, fechas[x.vuelta]!)} en volver.`}`;
  const p = e && perdidas(e.serie, e.cer, e.hasta);
  return {
    id: "acciones", dia: [fechas.at(-1)!, e?.x.hasta ?? fechas.at(-1)!].sort()[0]!, que: `acciones de ${nombre} (${rubro}), código ${ticker}. Pongo ${puse}`,
    datos: [
      ...(m ? [`${enPlazo(m.m)}, lo más común es tener entre ${m.desde} y ${m.hasta}: un cambio de ${f.pct(m.r.abajo * 100)} a ${f.pct(m.r.arriba * 100)}. En las pruebas de 2010 a 2024, el resultado quedó entre esos montos 8 de cada 10 veces. No es un límite ni una promesa.`,
        `En 2025 y 2026 esa cuenta falló más para abajo: de cada 100 veces, ${f.entero(m.m.reciente.abajo)} terminaron con menos que el monto más bajo. Lo esperado eran 10.`] : [`${nombre} tiene muy poca historia para saber cuánto se mueve.`]),
      ...(k.pesos ? [caida(k.pesos, "mirando solo los pesos")] : []), ...(k.real ? [caida(k.real, "contando la inflación")] : []),
      ...(e ? [`Si compraba ${puse} en ${f.mes(e.desde)}: hoy tendría ${f.plata(c.monto * e.x.accion)}. Para comprar lo mismo que entonces hacen falta ${f.plata(c.monto * e.x.inflacion)} (inflación).${e.plazo ? ` Un plazo fijo renovado cada 30 días daría ${f.plata(c.monto * e.plazo)}.` : ""}${e.x.dolar ? ` Dólares al precio oficial: ${f.plata(c.monto * e.x.dolar)}.` : ""} ${veredicto(nombre, e.x.accion / e.x.inflacion, e.plazo && e.plazo / e.x.inflacion)}`,
        `En poder de compra, esos ${puse} hoy serían ${f.plata(c.monto * e.x.accion / e.x.inflacion)}.`,
        `Probando comprar al empezar cada mes desde ${f.mes(e.inicios[0]!)}: de ${p!.total} comienzos, en ${p!.perdio} hoy estaría perdiendo contra la inflación.`] : []),
      ...(anios ? [`¿La empresa gana plata? ${resumen(anios)} Año por año: ${anios.map((a) => `${a.anio}, ${{ gano: "ganó", perdio: "perdió", "sin confirmar": "sin confirmar" }[a.signo]}`).join("; ")}.`] : []),
    ],
    advertencias: [
      ...(poco !== null ? [`Se negocia poco: en un día común, entre todos compran y venden unos ${f.plata(poco)} en acciones de ${nombre}${f.esViejo(c.copia.hasta) ? `, con datos de ${f.mes(c.copia.hasta)}` : ""}. Para vender rápido quizás haya que aceptar un precio más bajo.`] : []),
      ...(anios ?? []).filter((a) => a.signo === "sin confirmar").map((a) => `Balance de ${a.anio}, sin confirmar. ${a.motivo}`),
      ...(anios ? ["Que la empresa gane plata no significa que la acción vaya a subir."] : [`De los balances de ${nombre} no tenemos datos. Que falten no dice nada malo de la empresa.`]),
      ...(e ? ["La comparación es despareja: el plazo fijo cuenta los intereses y la acción no cuenta los dividendos."] : []), "No cuenta comisiones ni impuestos.",
      ...(e && !e.plazo ? ["Falta el plazo fijo de ese período, así que con eso no se puede comparar."] : []),
      ...(c.precios.motivo ? [`No se pudieron traer precios más nuevos: data912 ${c.precios.motivo}.`] : []),
    ],
    fuentes: [`Precios de ${nombre} al ${f.dia(fechas.at(-1)!)}, de data912.com, que no es una fuente oficial.`, ...(e ? [`La compra es del ${f.dia(e.x.desde)}, mirando ${e.propio ? consultado(c.ultimos!) : `el ${f.dia(e.x.hasta)}`}.`] : []), "Inflación (CER), dólar oficial y tasa promedio del plazo fijo: Banco Central.", ...(anios ? ["Balances: informes anuales ante la SEC, el organismo que controla la bolsa de Estados Unidos."] : [])],
    preguntas: [EXPLICAR, RIESGOS, ...(e?.plazo ? [{ rotulo: "Comparala con un plazo fijo", pedido: `Compará lo que habría pasado con ${nombre} y con un plazo fijo en el mismo período: cuánto dio cada uno, qué riesgo tenía cada uno y por qué la comparación es despareja. Es sobre lo que ya pasó.` }] : []),
      ...(anios ? [{ rotulo: "¿Qué dicen sus balances?", pedido: `¿Qué dicen los balances de ${nombre}? Contame qué significa que haya ganado o perdido plata esos años, y qué no se puede saber con eso.` }] : [])],
  };
}
