/** El Excel de una acción: las mismas cuentas y palabras que en pantalla, y toda su historia de precios. */
import { BANCO_CENTRAL, DATA912, type Analisis, type Fuente } from "../analisis.ts";
import { ANIOS, BALANCES, CIK, resumen as enPalabras } from "../balances.ts";
import { caidas } from "../caida.ts";
import type { Contexto } from "../contexto.ts";
import { perdidas } from "../cuentas.ts";
import { compra, consultado, veredicto } from "../esperar.ts";
import { comparacion, corto, cuentasDe, enNombre, eseDia, filasCaida, fuentesYLimites, historiaPropia, LIMITES_HISTORIA, lecturaDe, limitesComparacion, medidas, noticiasDe, filasPlazo, noTrae, pct, pesos, resumen, type Fila } from "../excel.ts";
import * as f from "../formato.ts";
import { ultimas } from "../leidas.ts";
import { enPlazo, montos, seNegociaPoco } from "../riesgo.ts";
import type { Dato, Hoja, Libro } from "../xlsx.ts";
import { hojaAntecedentes, hojaFrente, hojaSenales, LIMITES_ANTECEDENTES, LIMITES_SENALES } from "../perfiles.ts";
import { FALTA_ACCION } from "../falta.ts";
import { probabilidad, REFERENCIAS, REGLAS_ACCIONES } from "../senales.ts";
import { LIMITES_DIVIDENDOS, periodoDe, seSuma } from "../dividendos.ts";
import { COMO_PUNTAJE } from "../puntaje.ts";
import { decimalesDe, enQue } from "./dividendos.ts";
import { hojaPuntaje, LIMITES_PUNTAJE } from "./puntaje.ts";
import { valorDe } from "./valor.ts";

const RESULTADO = { gano: "ganó", perdio: "perdió", "sin confirmar": "sin confirmar" };

export function libro(c: Contexto, todas: Analisis): Libro {
  const { nombre, rubro, ticker } = c.empresa, { serie, motivo } = c.precios, { fechas } = serie, ultimo = fechas.at(-1)!, m = montos(c), k = caidas(c.precios), e = compra(c), balances = BALANCES[ticker], poco = seNegociaPoco(c), puse = f.monto(c.monto);
  const { cer, dolar, tasa } = c.ultimos ?? c.precios, dia = e && e.x.hasta < ultimo ? e.x.hasta : ultimo, dudas = (balances ?? []).filter((a) => a.signo === "sin confirmar");
  const { x: fichado, medio, quienes, motivo: sinCuentas } = valorDe(c), { senales, estado } = fichado.perfil, { reparto, puntaje, porDia } = fichado.propio!, antecedentes = REFERENCIAS.antecedentes.acciones, cuentas = cuentasDe(nombre, fichado.valor, medio, quienes, sinCuentas), propia = historiaPropia(e?.serie ?? serie, { cer, dolar, tasa }, dia, "dólares al precio oficial");
  const filas: Fila[] = [];
  if (m) {
    const tema = `¿Qué puede pasar? ${enPlazo(m.m)}`, fallo = `En 2025 y 2026 esa cuenta falló más para abajo: de cada 100 veces, ${f.entero(m.m.reciente.abajo)} terminaron con menos que el monto más bajo. Lo esperado eran 10.`;
    filas.push([tema, "Lo más común: desde", pesos(c.monto * (1 + m.r.abajo)), "pesos", `${enPlazo(m.m)}, lo más común es tener entre ${m.desde} y ${m.hasta} si ponés ${puse}. En las pruebas de 2010 a 2024, el resultado quedó entre esos montos 8 de cada 10 veces. No es un límite ni una promesa.`],
      [tema, "Lo más común: hasta", pesos(c.monto * (1 + m.r.arriba)), "pesos", ""], [tema, "Cambio del precio: desde", pct(m.r.abajo), "%", ""], [tema, "Cambio del precio: hasta", pct(m.r.arriba), "%", ""], [tema, "Veces que terminó por debajo, en 2025 y 2026", Math.round(m.m.reciente.abajo), "de cada 100", fallo]);
  } else filas.push(["¿Qué puede pasar?", "Rango de montos", null, "pesos", `${nombre} tiene muy poca historia para saber cuánto se mueve.`]);
  if (porDia !== null) filas.push(["¿Qué puede pasar?", "Lo que se negocia por día, en promedio", pesos(porDia), "pesos", `${c.copia.plataDesde ? `Del ${f.dia(c.copia.plataDesde)} al ${f.dia(c.copia.hasta)}.` : `Hasta el ${f.dia(c.copia.hasta)}.`}${poco !== null ? " Se negocia poco: para vender rápido quizás haya que aceptar un precio más bajo." : ""}`]);
  if (k.pesos) filas.push(...filasCaida(k.pesos, "en pesos", fechas, c.monto));
  if (k.real) filas.push(...filasCaida(k.real, "contando la inflación", fechas.slice(0, k.n), c.monto));
  if (e) {
    const { x, plazo } = e, tema = "Si comprabas y esperabas", ahora = e.serie.cierres.at(-1)!, p = perdidas(e.serie, e.cer, e.hasta);
    filas.push([tema, "Día de la compra", { dia: x.desde }, "fecha", `El primer día de bolsa del mes elegido, ${f.mes(x.desde)}.`], [tema, "Precio ese día", { n: corto(ahora / x.accion), decimales: 2 }, "pesos", "Corregido por divisiones de acciones."],
      [tema, "Último precio", { n: corto(ahora), decimales: 2 }, "pesos", e.propio ? `Es ${consultado(c.ultimos!)}.` : `Es el del ${f.dia(x.hasta)}.`],
      [tema, "Hoy tendrías", pesos(c.monto * x.accion), "pesos", `${puse} puestos en ${nombre} en ${f.mes(x.desde)}. ${veredicto(nombre, x.accion / x.inflacion, plazo && plazo / x.inflacion)}`],
      [tema, "Inflación: para comprar lo mismo que entonces, hoy hacen falta", pesos(c.monto * x.inflacion), "pesos", ""],
      [tema, "Plazo fijo renovado cada 30 días: hoy tendrías", plazo ? pesos(c.monto * plazo) : null, "pesos", plazo ? "Cuenta los intereses. «Hoy tendrías» no cuenta los dividendos: para comparar parejo, mirá el renglón que los suma." : "Falta la tasa de ese período."],
      [tema, "Dólares al precio oficial: hoy tendrías", x.dolar ? pesos(c.monto * x.dolar) : null, "pesos", x.dolar ? "" : "El Banco Central publica ese dato desde junio de 2010."],
      [tema, "En poder de compra, hoy serían", pesos(c.monto * x.accion / x.inflacion), "pesos", `Lo que valdrían hoy esos ${puse}, en plata de ${f.mes(x.desde)}.`],
      [tema, "Con los dividendos reinvertidos: hoy tendrías", e.con === null ? null : pesos(c.monto * e.con), "pesos", e.con === null ? `Sin confirmar: ${e.reparto.motivo}. No es un cero.` : e.reparto.pagos.length ? `${e.reparto.piso ? `Al menos: puede faltar algún pago (${e.reparto.motivo}). ` : ""}Como si con cada pago se hubieran comprado más acciones, al precio de ese día.` : "En ese tiempo no pagó dividendos en plata."],
      [tema, "Con los dividendos reinvertidos: contra la inflación", e.con === null ? null : pct(e.con / x.inflacion - 1), "%", e.reparto.piso ? "Al menos: puede faltar algún pago." : ""], [tema, "Con los dividendos reinvertidos: cambio en dólares de la bolsa", e.enDolares === null ? null : pct(e.enDolares), "%", e.reparto.piso ? "Al menos: puede faltar algún pago." : ""],
      ["El momento cambia todo", "Meses de compra que probamos", p.total, "meses", `Comprando al empezar cada mes desde ${f.mes(e.inicios[0]!)}, hasta hace un año.`], ["El momento cambia todo", "En cuántos hoy perderías contra la inflación", p.perdio, "meses", `De ${p.total} comienzos, en ${p.perdio} hoy estarías perdiendo contra la inflación.`]);
  } else filas.push(["Si comprabas y esperabas", "Hoy tendrías", null, "pesos", `${nombre} lleva muy poco tiempo en la bolsa para saberlo.`]);
  const ciertos = (balances ?? []).filter((a) => a.signo !== "sin confirmar").length;
  filas.push(...(balances ? [["¿La empresa gana plata?", "Años con ganancia", balances.filter((a) => a.signo === "gano").length, "años", `${enPalabras(balances)} El detalle está en la hoja «Balances». Que la empresa gane plata no significa que la acción vaya a subir.`], ["¿La empresa gana plata?", "Años que se pudieron confirmar", ciertos, "años", ""]] as Fila[]
    : [["¿La empresa gana plata?", "Años con ganancia", null, "años", `De ${nombre} no tenemos ese dato. Que falte no dice nada malo de la empresa.`]] as Fila[]));

  filas.push(...cuentas.filas);
  const n = reparto.pagos.length;
  filas.push(["¿Reparte dividendos?", "Lo que pagó por año, contra el precio de hoy", seSuma(reparto) ? pct(reparto.porAnio) : null, "%", `${periodoDe(reparto)}, el período del análisis general. ${reparto.confirmado ? (n ? `Fueron ${n} ${n === 1 ? "pago" : "pagos"}: están en la hoja «Dividendos».` : "No pagó dividendos en plata.") : reparto.piso ? `Al menos: encontramos ${n} ${n === 1 ? "pago" : "pagos"}, en la hoja «Dividendos», y puede faltar alguno. El motivo: ${reparto.motivo}.` : `Sin confirmar: ${reparto.motivo}. No es un cero.`}`],
    ["¿Reparte dividendos?", "Lo que pagó en el período, por acción y en plata de hoy", seSuma(reparto) ? { n: corto(reparto.total), decimales: decimalesDe(reparto.total) } : null, "pesos", reparto.piso ? "Al menos: puede faltar algún pago." : ""],
    ["Puntaje", "Total", puntaje.total === null ? null : { n: puntaje.total, decimales: 1 }, "de 1 a 5", `${COMO_PUNTAJE} El detalle está en la hoja «Puntaje».`], ["Puntaje", "Cuánto del puntaje tiene datos", puntaje.conDatos, "%", ""]);

  const hojas: Hoja[] = [
    resumen(`Acciones de ${nombre} (${rubro}), código ${ticker}: las cuentas de InversionesARG para ${puse}. La historia de precios está en la hoja «Precios».`, dia, `Precios de ${nombre} al ${f.dia(ultimo)}, de data912.com.${motivo ? ` No se pudieron traer más nuevos: data912 ${motivo}.` : ""}`, c.monto, filas, lecturaDe(senales, probabilidad(estado, antecedentes, "una acción"))),
    hojaSenales([{ nombre, ticker, senales }]), ...hojaFrente(ticker, todas.fichados ?? [], false),
    medidas([...propia.medidas, ...filasPlazo(tasa, cer, ultimo)]), ...propia.hojas, ...hojaAntecedentes(antecedentes, "una acción", { nombre, estado }), ...cuentas.hojas, ...(n ? [{ nombre: "Dividendos", columnas: [{ titulo: "Día de pago (fecha)", ancho: 14 }, { titulo: "Por acción (pesos de ese día)", decimales: 4, ancho: 18 }, { titulo: "Cómo se pagó", ancho: 34 }, { titulo: "Número del documento", ancho: 24 }, { titulo: "Enlace", ancho: 80 }], filas: reparto.pagos.map((p): Dato[] => [{ dia: p.fecha }, corto(p.pesos), enQue(p), p.numero, { enlace: p.enlace }]) }] : []),
    ...(todas.fichados?.length ? [] : [hojaPuntaje([fichado])]), ...(todas.hojas?.() ?? []).filter((x) => ["Puntaje", "Por sector", "Medidas de cada una"].includes(x.nombre)), ...comparacion(todas), ...noticiasDe(ticker, ultimas.leidas),
    { nombre: "Precios", columnas: [{ titulo: "Fecha", ancho: 12 }, { titulo: "Precio de la acción, corregido por divisiones (pesos)", decimales: 2, ancho: 22 }, { titulo: "Inflación: índice CER", decimales: 2, ancho: 16 }, { titulo: "Dólar oficial, al público (pesos)", decimales: 2, ancho: 18 }, { titulo: "Tasa del plazo fijo (% por año)", decimales: 2, ancho: 18 }],
      filas: fechas.map((d, i) => [{ dia: d }, corto(serie.cierres[i]!), eseDia(cer, d), eseDia(dolar, d), eseDia(tasa, d)]) },
    ...(balances ? [{ nombre: "Balances", columnas: [{ titulo: "Año", ancho: 8 }, { titulo: "Resultado", ancho: 15 }, { titulo: "Cierre del año contable (fecha)", ancho: 17 }, { titulo: "Informe presentado (fecha)", ancho: 17 }, { titulo: "Número de informe en la SEC", ancho: 24 }, { titulo: "Aclaración", ancho: 70 }, { titulo: "Otro documento que usamos", ancho: 55 }],
      filas: balances.map((a) => [{ anio: a.anio }, RESULTADO[a.signo], a.cierre ? { dia: a.cierre } : null, a.presentado ? { dia: a.presentado } : null, a.informe ?? null, a.motivo ?? null, a.fuente ? { enlace: a.fuente } : null]) }] : []),
  ];
  const fuentes: Fuente[] = [["Precios: data912.com, el proyecto gratuito de una persona. No es una fuente oficial y puede tener errores.", DATA912], ["Inflación (CER), dólar oficial y tasa promedio del plazo fijo de personas: Banco Central.", BANCO_CENTRAL],
    ...(balances ? [[`Años con ganancia: informes anuales de ${nombre} ante la SEC, el organismo que controla la bolsa de Estados Unidos.`, `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${CIK[ticker]}&type=20-F`] as Fuente] : []), ...cuentas.fuentes, ["Dividendos: formularios y avisos de la empresa ante la Comisión Nacional de Valores.", "https://www.cnv.gov.ar"], ["Dólar de la bolsa (CCL): no tiene un precio oficial. Lo calculamos comparando papeles que se negocian en pesos y en dólares.", ""]];
  hojas.push(fuentesYLimites(fuentes, `Precios del ${f.dia(fechas[0]!)} al ${f.dia(ultimo)}.${e ? ` La compra es del ${f.dia(e.x.desde)}.` : ""}`, [
    ...dudas.map((a): [string, string] => ["Dato sin confirmar", `Balance de ${a.anio}. ${a.motivo}`]), ...(balances ? [] : [["Dato que falta", `Los balances de ${nombre}. Son públicos y se pueden leer en la Comisión Nacional de Valores.`, "https://www.cnv.gov.ar"] as [string, string, string]]),
    ...cuentas.limites, ...LIMITES_HISTORIA, ...limitesComparacion(todas), ...LIMITES_PUNTAJE, ...LIMITES_DIVIDENDOS.map((x): [string, string] => ["Dividendos", x]), ...LIMITES_SENALES(REGLAS_ACCIONES), ...LIMITES_ANTECEDENTES,
    ["Qué cuenta y qué no", "Donde no dice que suma los dividendos, es solo el precio. Nada cuenta comisiones ni impuestos. El plazo fijo sí cuenta los intereses."],
    ["Qué cuenta y qué no", "Las divisiones de acciones están corregidas: por eso los precios viejos no son los que se veían en ese momento."],
    ["Qué cuenta y qué no", "El CER sigue a los precios con un mes y medio de atraso. Entre 2007 y 2015 la inflación oficial fue muy cuestionada por marcar menos que otras mediciones."],
    ["Qué cuenta y qué no", "En la hoja «Precios», si un día no hubo CER, dólar o tasa, va el último dato anterior. La tasa se publica desde 2010 y el dólar, desde junio de 2010."],
    ...(e?.propio ? [["Qué cuenta y qué no", "El último precio que se usa para «Hoy tendrías» no está en la hoja «Precios»: data912 no dice de qué día es."] as [string, string]] : []),
    ["Qué cuenta y qué no", "Que esta haya sido la peor caída no quiere decir que no pueda haber una más grande."],
    ...(balances ? [["Qué cuenta y qué no", `Los balances van de ${ANIOS[0]} a ${ANIOS.at(-1)}, los mismos años para todas las empresas. La mayoría descuenta la inflación.`] as [string, string]] : []),
    ...noTrae(FALTA_ACCION),
  ], "esperar"));
  return { nombre: `${enNombre(nombre)}-${dia}`, titulo: `Acciones de ${nombre}`, hojas };
}
