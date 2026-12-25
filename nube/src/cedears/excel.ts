/** El Excel de un CEDEAR: las mismas cuentas y palabras que en pantalla, y su historia de precios. */
import { BANCO_CENTRAL, DATA912, type Analisis } from "../analisis.ts";
import { caidas } from "../caida.ts";
import { comparacion, corto, cuentasDe, enNombre, eseDia, filasCaida, fuentesYLimites, historiaPropia, LIMITES_HISTORIA, lecturaDe, limitesComparacion, medidas, filasPlazo, noTrae, pesos, resumen, type Fila } from "../excel.ts";
import * as f from "../formato.ts";
import { conUltimo } from "../ultimos.ts";
import type { Libro } from "../xlsx.ts";
import { respuesta, separar } from "./separar.ts";
import { FALTA_EMPRESA, FALTA_FONDO } from "../falta.ts";
import { hojaAntecedentes, hojaFrente, hojaSenales, LIMITES_ANTECEDENTES, LIMITES_SENALES } from "../perfiles.ts";
import { probabilidad, REFERENCIAS, REGLAS } from "../senales.ts";
import { QUIENES } from "../valor.ts";
import { caidaEnDolares, type Vista } from "./vista.ts";

/** `motivo`: por qué no hay precios más nuevos. */
export function libro({ que, monto, copia, nuevos, x, plazo, precio, dolares, historia: serie, alDia, valor, perfil: { senales, estado } }: Vista, todos: Analisis, motivo?: string): Libro {
  const p = separar(x.accion, x.dolar!), { fechas } = serie, cer = nuevos?.cer ?? copia.cer, tasa = nuevos?.tasa ?? copia.tasa, k = caidas({ serie, cer }), d = caidaEnDolares(copia, que.ticker), puse = f.monto(monto), real = x.accion / x.inflacion, uno = que.fondo ? "una parte entera del fondo" : "una acción";
  const cuentas = que.fondo ? { filas: [], hojas: [], fuentes: [], limites: [["Dato que no corresponde", `${que.nombre} es un fondo: no tiene ventas, ganancias ni deudas propias.`] as [string, string]] } : cuentasDe(que.nombre, valor, REFERENCIAS.medios.cedears, QUIENES.cedears), antecedentes = REFERENCIAS.antecedentes.cedears;
  const propia = historiaPropia(alDia ? conUltimo(serie, x.hasta, precio) : serie, { cer, tasa, dolar: alDia ? conUltimo(copia.dolar, x.hasta, dolares[1]) : copia.dolar }, x.hasta, "dólares de la bolsa");
  const tema = "¿Cuánto tendrías hoy?", partes = `¿Subió ${que.nombre} o subió el dólar?`, es = `¿Qué es un CEDEAR?`, cambio = (v: number) => ({ n: corto(v), decimales: 2 });
  const filas: Fila[] = [
    [es, "Cuántos CEDEARs hacían falta en diciembre de 2026", que.proporcion, "CEDEARs", `Un CEDEAR es una parte de una acción de afuera, comprada en pesos. ${que.proporcion === 1 ? `Uno equivale a ${uno}.` : `Son los que hacían falta para igualar ${uno}: a veces cambia.`}${que.fondo ? ` No es una empresa: es un fondo que junta ${que.fondo}.` : ""}`],
    [es, "Cuánto cuesta uno, más o menos", pesos(precio), "pesos", ""],
    [tema, "Día de la compra", { dia: x.desde }, "fecha", `El primer día de bolsa del mes elegido, ${f.mes(x.desde)}.`],
    [tema, "Hoy tendrías", pesos(monto * x.accion), "pesos", `${puse} puestos en ${que.nombre} en ${f.mes(x.desde)}. ${Math.abs(real - 1) < 0.03 ? "Casi empata con la inflación" : real > 1 ? "Le ganó a la inflación" : "Perdió contra la inflación"}.`],
    [tema, "Inflación: para comprar lo mismo que entonces, hoy hacen falta", pesos(monto * x.inflacion), "pesos", ""],
    [tema, "Plazo fijo renovado cada 30 días: hoy tendrías", plazo ? pesos(monto * plazo) : null, "pesos", plazo ? "Cuenta los intereses. El CEDEAR no cuenta los dividendos." : "Falta la tasa del Banco Central de estos días."],
    [tema, "Dólares de la bolsa, guardados: hoy tendrías", pesos(monto * x.dolar!), "pesos", ""], [tema, "En poder de compra, hoy serían", pesos(monto * real), "pesos", `Lo que valdrían hoy esos ${puse}, en plata de ${f.mes(x.desde)}.`],
    [partes, `Si solo se movía ${que.nombre}, y el dólar no`, pesos(monto * p.empresa), "pesos", respuesta(que.nombre, p)], [partes, `Si solo se movía el dólar, y ${que.nombre} no`, pesos(monto * p.dolar), "pesos", "Las dos partes se multiplican, no se suman."],
    [partes, "Dólar de la bolsa el día de la compra", Math.round(dolares[0]), "pesos", `Pasó de ${f.monto(dolares[0])} a ${f.monto(dolares[1])}.`], [partes, "Dólar de la bolsa hoy", Math.round(dolares[1]), "pesos", ""],
    [partes, `${que.nombre}, en dólares: cuántas veces se multiplicó`, cambio(p.empresa), "veces", "1 es quedar igual, 2 es el doble y 0,5 es la mitad."], [partes, "El dólar de la bolsa: cuántas veces se multiplicó", cambio(p.dolar), "veces", ""],
    ...(k.pesos ? filasCaida(k.pesos, "en pesos", fechas, monto) : []), ...(k.real ? filasCaida(k.real, "contando la inflación", fechas.slice(0, k.n), monto) : []), ...(d ? filasCaida(d, "en dólares", copia.series[que.ticker]!.fechas, null) : []), ...cuentas.filas,
  ];
  return {
    nombre: `cedear-${enNombre(que.nombre)}-${x.hasta}`, titulo: `CEDEAR de ${que.nombre}`,
    hojas: [
      resumen(`El CEDEAR de ${que.nombre} (${que.que}), código ${que.ticker}: las cuentas de InversionesARG para ${puse}. La historia de precios está en la hoja «Precios».`, x.hasta, `${alDia ? `El último precio es el que informaba data912.com el ${f.momento(nuevos!.hora)}: puede ser de ese día o del último día de bolsa.` : `Precios al ${f.dia(x.hasta)}, de data912.com.`}${!alDia && motivo ? ` No se pudieron traer más nuevos: ${motivo}.` : ""}`, monto, filas, lecturaDe(senales, probabilidad(estado, antecedentes, "un CEDEAR"))),
      hojaSenales([{ nombre: que.nombre, ticker: que.ticker, senales }]), ...hojaFrente(que.ticker, todos.fichados ?? [], true),
      medidas([...propia.medidas, ...filasPlazo(tasa, cer, fechas.at(-1)!)]), ...propia.hojas, ...hojaAntecedentes(antecedentes, "un CEDEAR", { nombre: que.nombre, estado }), ...cuentas.hojas, ...(todos.hojas?.() ?? []).filter((y) => y.nombre === "Medidas de cada una"), ...comparacion(todos),
      { nombre: "Precios", columnas: [{ titulo: "Fecha", ancho: 12 }, { titulo: "Precio del CEDEAR, corregido por cambios de proporción (pesos)", decimales: 2, ancho: 24 }, { titulo: "Dólar de la bolsa, CCL (pesos)", decimales: 2, ancho: 18 }, { titulo: "Precio del CEDEAR en dólares (US$)", decimales: 4, ancho: 20 }, { titulo: "Inflación: índice CER", decimales: 2, ancho: 16 }, { titulo: "Tasa del plazo fijo (% por año)", decimales: 2, ancho: 18 }],
        filas: fechas.map((dia, i) => { const v = serie.cierres[i]!, ccl = eseDia(copia.dolar, dia); return [{ dia }, corto(v), ccl, ccl && corto(v / ccl), eseDia(cer, dia), eseDia(tasa, dia)]; }) },
      fuentesYLimites([["Precios: data912.com, el proyecto gratuito de una persona. No es una fuente oficial y puede tener errores.", DATA912], ["Dólar de la bolsa (CCL): no tiene un precio oficial. Lo calculamos comparando papeles que se negocian en pesos y en dólares.", ""], ["Inflación (CER) y tasa promedio del plazo fijo de personas: Banco Central.", BANCO_CENTRAL],
        ["Cuántos CEDEARs hacen una acción: Banco Comafi y, para los fondos, Caja de Valores, al 24/12/2026.", "https://www.comafi.com.ar/custodiaglobal/2483-Programas-CEDEARs.note.aspx"], ...cuentas.fuentes], `Precios del ${f.dia(fechas[0]!)} al ${f.dia(fechas.at(-1)!)}. La compra es del ${f.dia(x.desde)}.`, [
        ["Riesgo", "Puede bajar la empresa, puede bajar el dólar de la bolsa, o las dos cosas. Con pocas operaciones por día, vender rápido puede costar."],
        ...cuentas.limites, ...LIMITES_HISTORIA, ...limitesComparacion(todos), ...LIMITES_SENALES(REGLAS), ...LIMITES_ANTECEDENTES,
        ["Qué cuenta y qué no", "No cuenta dividendos, comisiones ni impuestos. El plazo fijo sí cuenta los intereses."],
        ["Qué cuenta y qué no", "Los cambios de proporción están corregidos: por eso los precios viejos no son los que se veían en ese momento."],
        ["Qué cuenta y qué no", `El dólar de la bolsa y la caída en dólares llegan hasta el ${f.dia(copia.hasta)}: después no tenemos el dólar de cada día.`],
        ["Qué cuenta y qué no", "En la hoja «Precios», si un día no hubo dólar, CER o tasa, va el último dato anterior."],
        ...(alDia ? [["Qué cuenta y qué no", "El último precio que se usa para «Hoy tendrías» no está en la hoja «Precios»: data912 no dice de qué día es."] as [string, string]] : []),
        ["Qué cuenta y qué no", "Es uno de los CEDEARs que más se negocian, y esos suelen ser los que ya subieron."], ["Qué cuenta y qué no", "Que esta haya sido la peor caída no quiere decir que no pueda haber una más grande."],
        ...noTrae(que.fondo ? FALTA_FONDO : FALTA_EMPRESA.filter((y) => !y.includes("cnv.gov.ar"))),
      ], "cedears"),
    ],
  };
}
