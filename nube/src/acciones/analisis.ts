/** Todas las empresas juntas, en el mismo período: cuáles rindieron más y menos, contra qué, sus caídas y sus balances. */
import { BANCO_CENTRAL, cayeron, celda, celdasSenales, CODIGO, COLUMNAS_SENALES, segunValor, conCodigo, DATA912, contra, EMPRESA, enComun, enFecha, enPct, enPlata, haceAnios, nombres, rindieron, SIN_DATO, type Analisis, type Celda, type Referencia } from "../analisis.ts";
import { ANIOS, BALANCES, type Balances } from "../balances.ts";
import { CNV, type DeLaCnv } from "../cnv.ts";
import type { Contexto } from "../contexto.ts";
import type { Copia } from "../copia.ts";
import { esperar, peorCaida, plazoFijo, lugar } from "../cuentas.ts";
import { cuantoElDolar, LIMITES_DIVIDENDOS, losSuma, porAnioDe, reinvertido, seSuma, type Repartido } from "../dividendos.ts";
import { EMPRESAS, empresa } from "../empresas.ts";
import { consultado } from "../esperar.ts";
import * as f from "../formato.ts";
import { conMas, hojaAntecedentes, hojaMedidas, hojaSenales, LIMITES_ANTECEDENTES, LIMITES_SENALES, type Fichado } from "../perfiles.ts";
import { contado, inclina, REFERENCIAS, REGLAS_ACCIONES } from "../senales.ts";
import { FALTA_ACCION } from "../falta.ts";
import { cuentasViejas, LIMITES_TRIMESTRES, loQueFalta, vecesDe } from "../valor.ts";
import { conUltimo, otraVez, type Ultimos } from "../ultimos.ts";
import { enPuntaje, hojaPuntaje, hojaSectores, LIMITES_PUNTAJE, tablaPuntaje, tablaSectores } from "./puntaje.ts";
import { fichar } from "./valor.ts";

const contados = (t: string, balances: Balances) => { const a = balances[t]; return a ? { gano: a.filter((x) => x.signo === "gano").length, ciertos: a.filter((x) => x.signo !== "sin confirmar").length } : null; };

/** Cuáles ganan plata, según los años que se pudieron confirmar. */
function segunBalances(tickers: string[], balances: Balances): string {
  const con = tickers.flatMap((t) => { const b = contados(t, balances); return b?.ciertos ? [{ t, nombre: empresa(t).nombre, ...b }] : []; }), sin = tickers.length - con.length, lapso = `entre ${ANIOS[0]} y ${ANIOS.at(-1)}`;
  if (!con.length) return "De estas empresas no tenemos balances para saber si ganan plata.";
  const siempre = con.filter((x) => x.gano === x.ciertos), menos = Math.min(...con.map((x) => x.gano)), peores = con.filter((x) => x.gano === menos);
  return `Para saber quién gana siempre hacen falta varios años, y los tenemos de ${con.length}. ${siempre.length ? `Con ganancia en todos los años que pudimos confirmar ${lapso}: ${nombres(siempre.map((x) => x.nombre), 6)}.` : `Ninguna ganó plata en todos los años que pudimos confirmar ${lapso}.`}${siempre.length === con.length ? "" : ` La menor cantidad de años con ganancia es ${menos}: ${nombres(peores.map((x) => x.nombre), 6)}.`}${sin ? ` De las otras ${sin} no tenemos ese dato, y eso no dice nada malo de ellas.` : ""}`;
}

/** El precio con los dividendos reinvertidos. Si puede faltar algún pago es un piso, y si no hay ninguno, el precio solo: se dice al lado. Perder «al menos» 30 % sería al revés: es «como mucho». */
const conSolo = (x: Celda, r: Repartido): Celda => (r.confirmado ? x : { ...x, texto: r.piso ? `${/ menos$/.test(x.texto) ? "como mucho" : "al menos"} ${x.texto}` : `${x.texto} (solo precio)` });
/** `copia` puede tener más empresas que la de la ficha. */
export function analizar(c: Contexto, copia: Copia, anios: number, balances: Balances = BALANCES, cnv: DeLaCnv = CNV): Analisis {
  let u: Ultimos | null = c.ultimos;
  if (u && copia !== c.copia) try { u = otraVez(u, copia); } catch { u = null; }
  const { monto } = c, hasta = u?.dia ?? copia.hasta, { cer, dolar, tasa } = u ?? copia, nombre = (t: string) => empresa(t).nombre, tickers = EMPRESAS.map((e) => e.ticker).filter((t) => copia.series[t]);
  const conPrecio = tickers.filter((t) => !u || u.precios[t]), series = Object.fromEntries(conPrecio.map((t) => [t, u ? conUltimo(copia.series[t]!, u.dia, u.precios[t]!) : copia.series[t]!]));
  const { inicio, entran, aparte } = enComun(series, haceAnios(hasta, anios), hasta, nombre), plazo = inicio && plazoFijo(tasa, inicio, hasta);
  for (const t of tickers) if (u && !u.precios[t]) aparte.push(`${nombre(t)}: ${u.afuera[t] === "salto" ? "su último precio cambió mucho más que el de las demás y no sabemos por qué" : "su último precio no llegó bien"}.`);
  // Todas las que tienen precio, aunque no lleguen a este período
  const fichados = conPrecio.map((ticker): Fichado => fichar({ ticker, serie: series[ticker]!, cer, dolar, desde: inicio ?? haceAnios(hasta, anios), porDia: copia.plata[ticker], balances, cnv })), fichado = (t: string) => fichados.find((x) => x.ticker === t)!, conSenales = fichados.map((x) => ({ nombre: x.nombre, ticker: x.ticker, senales: x.perfil.senales })), antecedentes = REFERENCIAS.antecedentes.acciones, enContra = conMas(conSenales, "en contra"), aFavor = conMas(conSenales, "a favor");
  const ccl = inicio && cuantoElDolar(cnv.ccl, inicio, hasta);
  const filas = entran.flatMap((t) => {
    const x = esperar(series[t]!, cer, dolar, inicio!, hasta), s = copia.series[t]!, { reparto } = fichado(t).propio!;
    if (!x) return [];
    // `con`: cuántas veces se multiplicó, contando los dividendos que encontramos
    const con = x.accion * (seSuma(reparto) ? reinvertido(reparto.pagos, series[t]!) : 1);
    return x ? [{ ticker: t, nombre: nombre(t), x, reparto, total: { hoy: monto * con, real: con / x.inflacion - 1, plazo: plazo ? con / plazo - 1 : null, dolares: ccl ? con / ccl - 1 : null }, hoy: monto * x.accion, real: x.accion / x.inflacion - 1, plazo: plazo ? x.accion / plazo - 1 : null, caida: -(peorCaida(s.cierres.slice(lugar(s.fechas, inicio!)))?.cambio ?? 0), balance: contados(t, balances), valor: fichado(t).valor }] : [];
  }), x = filas[0]?.x, dudas = filas.filter((y) => y.balance && y.balance.ciertos < ANIOS.length).map((y) => y.nombre), ficha = c.precios.serie.fechas.at(-1)!;
  const real = new Map(filas.map((y) => [y.ticker, y.total.real])), solas = filas.filter((y) => !seSuma(y.reparto)), pisos = filas.filter((y) => y.reparto.piso), confirmadas = filas.length - solas.length - pisos.length, viejas = filas.filter((y) => y.valor && cuentasViejas(y.valor)).map((y) => y.nombre), sinCuentas = fichados.filter((y) => !y.valor), notas = fichados.filter((y) => y.propio!.puntaje.total !== null).sort((a, b) => b.propio!.puntaje.total! - a.propio!.puntaje.total!);
  const sumados = solas.length === filas.length ? "Esas cuentas son solo del precio, porque no pudimos confirmar los dividendos: el resultado real puede ser mejor."
    : `Esas cuentas suman los dividendos, como si se hubieran usado para comprar más acciones. ${!solas.length && !pisos.length ? "Están todos." : [confirmadas ? `Están todos en ${confirmadas} de las ${filas.length}` : "", pisos.length ? `en ${pisos.length} es «al menos», porque puede faltar algún pago` : "", solas.length ? `en ${solas.length} va solo el precio, porque no encontramos ninguno` : ""].filter(Boolean).join("; ").replace(/^e/, "E") + "."}`;
  // Las que quedan en las puntas se nombran con su monto: si es un piso, hay que decirlo ahí
  const puntas = filas.length ? [Math.max(...filas.map((y) => y.total.hoy)), Math.min(...filas.map((y) => y.total.hoy))].flatMap((v) => filas.filter((y) => y.total.hoy === v)) : [], enPunta = [...new Set(puntas)].filter((y) => !y.reparto.confirmado).map((y) => `Lo de ${y.nombre} es ${y.reparto.piso ? "«al menos»" : "solo el precio"}.`).join(" ");
  const de = (y: Fichado) => `${y.nombre} (${enPuntaje(y.propio!.puntaje).texto})`;
  return {
    id: "acciones", titulo: "Las acciones, todas juntas", monto, dia: hasta,
    periodo: x ? `Del ${f.dia(x.desde)} al ${f.dia(x.hasta)}, las mismas fechas para todas.` : `Buscamos ${anios === 1 ? "1 año" : `${anios} años`} de precios.`, datos: u ? `El final es ${consultado(u)}.` : `Precios al ${f.dia(hasta)}, de data912.com.`,
    ...(!u && ficha !== hasta && { ojo: `Este análisis usa precios del ${f.dia(hasta)}, y la cuenta de ${c.empresa.nombre} sola, en la página, del ${f.dia(ficha)}. Pedir la historia nueva de cada empresa cargaría demasiado a data912, que es un proyecto chico.` }),
    conclusiones: x ? [...(enContra || aFavor ? [`${enContra ? `Cuidado con las que tienen más señales en contra: ${enContra}. ` : ""}${aFavor ? `Con más señales a favor: ${aFavor}. ` : ""}Abajo está cuántas tiene cada una.`] : []), ...rindieron(filas.map((y) => ({ nombre: y.nombre, ...y.total })), monto, EMPRESA).map((y, i) => (i ? `${y} ${enPunta ? `${enPunta} ` : ""}${sumados}` : y)),
      cayeron(filas, EMPRESA), ...segunValor(filas, "en los últimos 4 trimestres"), segunBalances(filas.map((y) => y.ticker), balances)] : ["En este período no hay ninguna empresa con precios suficientes para comparar. Probá con uno más corto."],
    referencias: x ? [[`Inflación: para comprar lo mismo que con ${f.monto(monto)} de entonces, hoy hacen falta`, enPlata(monto * x.inflacion), "pesos"], ...(plazo ? [["Plazo fijo renovado cada 30 días: hoy tendrías", enPlata(monto * plazo), "pesos"] as Referencia] : []), ...(x.dolar ? [["Dólares al precio oficial: hoy tendrías", enPlata(monto * x.dolar), "pesos"] as Referencia] : [])] : [],
    orden: "Por orden alfabético.",
    columnas: [{ titulo: "Empresa", excel: "Empresa" }, CODIGO,
      { titulo: `Con ${f.monto(monto)} y los dividendos, hoy tendrías`, excel: `Con ${f.monto(monto)} y los dividendos, hoy tendrías (pesos)` }, { titulo: "Con dividendos, contra la inflación", excel: "Con dividendos, contra la inflación (%)" }, { titulo: "Con dividendos, en dólares de la bolsa", excel: "Con dividendos, en dólares de la bolsa (%)" }, { titulo: "¿Suma los dividendos?", excel: "¿Las columnas «con dividendos» los suman?", soloExcel: true },
      { titulo: "Peor caída, en pesos", excel: "Peor caída, en pesos (%)" },
      { titulo: "Precio contra la ganancia", excel: "Precio contra la ganancia de los últimos 4 trimestres (veces)" }, { titulo: "Balances hasta", excel: "Balances hasta (fecha)" }, { titulo: "Dividendos por año", excel: "Dividendos por año, contra el precio de hoy (%)" }, { titulo: "¿Están todos?", excel: "¿Están todos los pagos de esa cifra?", soloExcel: true }, { titulo: "Puntaje, de 1 a 5", excel: "Puntaje, de 1 a 5" }, { titulo: `Solo el precio: con ${f.monto(monto)}, hoy tendrías`, excel: `Solo el precio: con ${f.monto(monto)}, hoy tendrías (pesos)` }, { titulo: "Solo el precio, contra la inflación", excel: "Solo el precio, contra la inflación (%)" }, { titulo: "Solo el precio, contra el plazo fijo", excel: "Solo el precio, contra el plazo fijo (%)" }, ...COLUMNAS_SENALES, { titulo: "Años con ganancia", excel: "Años con ganancia" }, { titulo: "Años confirmados", excel: `Años que se pudieron confirmar, de ${ANIOS.length}`, soloExcel: true }],
    filas: filas.map((y) => [...conCodigo(y.nombre, y.ticker), conSolo(enPlata(y.total.hoy), y.reparto), conSolo(contra(y.total.real), y.reparto), y.total.dolares === null ? SIN_DATO : conSolo(enPct(y.total.dolares), y.reparto), celda(losSuma(y.reparto)), enPct(y.caida), vecesDe(y.valor), y.valor ? enFecha(y.valor.c.cierre) : SIN_DATO, porAnioDe(y.reparto), celda(seSuma(y.reparto) ? losSuma(y.reparto) : "no encontramos ninguno"), enPuntaje(fichado(y.ticker).propio!.puntaje), enPlata(y.hoy), contra(y.real), y.plazo === null ? SIN_DATO : contra(y.plazo), ...celdasSenales(fichado(y.ticker).perfil.senales), ...(y.balance?.ciertos ? [{ texto: `${y.balance.gano} de ${y.balance.ciertos}`, valor: y.balance.gano }, { texto: String(y.balance.ciertos), valor: y.balance.ciertos }] : [SIN_DATO, SIN_DATO])]),
    aparte, fichados, banco: { tasa, cer }, falta: FALTA_ACCION, tablas: x ? [tablaPuntaje(fichados), tablaSectores(fichados, real)] : [],
    lectura: [...(notas.length > 6 ? [["Puntaje, de 1 a 5", `Las tres primeras son ${nombres(notas.slice(0, 3).map(de))}; las tres últimas, ${nombres(notas.slice(-3).map(de))}. Resume datos que ya están en este archivo: no es una predicción.`] as [string, string]] : []), ...(enContra ? [["Con más señales en contra (cuántas)", `Cuidado con ${enContra}.`] as [string, string]] : []), ...(aFavor ? [["Con más señales a favor (cuántas)", `${aFavor}.`] as [string, string]] : []), ...antecedentes.map((y): [string, string] => [`Las que venían ${y.estado}, ${y.meses} meses después`, `${contado(y, "una acción")} ${inclina(y)}`])],
    hojas: () => [hojaPuntaje(fichados), hojaSectores(fichados, real), hojaMedidas(fichados, false, copia.plataDesde ? { desde: copia.plataDesde, hasta: copia.hasta } : undefined), hojaSenales(conSenales), ...hojaAntecedentes(antecedentes, "una acción")],
    aclaraciones: [["Hoja «Medidas de cada una»", "Están todas las que tienen precio, también las que no llegan al período de la hoja «Comparación». Las cuentas de precio terminan en la fecha de los precios, y las de balance tienen su fecha en la columna de al lado."], ["Hoja «Medidas de cada una»", "Lo que se negocia por día es el promedio de los últimos 63 días de bolsa de la copia, sumando precio de cierre por cantidad. Un día sin operaciones cuenta como cero."], ["Hoja «Por sector»", "«La del medio» es la que deja la mitad de las empresas arriba y la mitad abajo. Va solo con tres o más; con una o dos, están la más baja y la más alta."],
      ...LIMITES_PUNTAJE, ...LIMITES_SENALES(REGLAS_ACCIONES), ...LIMITES_ANTECEDENTES, ...fichados.flatMap((y): [string, string][] => (y.propio!.reparto.confirmado ? [] : [[y.propio!.reparto.piso ? "Dividendos: puede faltar algún pago" : "Dividendos sin confirmar", `${y.nombre}: ${y.propio!.reparto.motivo}.`]])), ...fichados.flatMap((y): [string, string][] => (y.valor ? loQueFalta(y.valor.c) : [])
        .map((t): [string, string] => ["Cifra que quedó vacía", `${y.nombre}. ${t}`]))],
    limites: [
      "«Contra la inflación» y «contra el plazo fijo» dicen cuánta más o menos plata tendrías hoy que si solo hubieras empatado con ellos.",
      `La peor caída es la mayor baja desde un precio alto hasta uno más bajo, dentro del período${u ? ` y hasta el ${f.dia(copia.hasta)}, la última fecha de la copia` : ""}. Por eso puede ser distinta de la de cada empresa, que mira toda su historia. En pesos se ve menos de lo que fue, porque mientras tanto todo aumentó.`,
      `Los años con ganancia salen de los balances de ${ANIOS[0]} a ${ANIOS.at(-1)}, y se cuentan solo los que pudimos confirmar.${dudas.length ? ` A ${nombres(dudas, 8)} les falta confirmar alguno.` : ""} «Sin dato» no quiere decir que la empresa pierda.`,
      `«Precio contra la ganancia» es cuántas veces se paga hoy lo que la empresa ganó en sus últimos 4 trimestres. No todas cierran sus trimestres el mismo mes: la fecha está al lado.${viejas.length ? ` Hay cuentas viejas, porque cuando se publicó la página no había un balance más nuevo: ${nombres(viejas, 8)}.` : ""}`,
      ...LIMITES_TRIMESTRES.slice(1), ...sinCuentas.map((y) => `De ${y.nombre} no mostramos sus cuentas: ${cnv.motivos[y.ticker] ?? "no pudimos traer sus balances"}.`), ...LIMITES_DIVIDENDOS,
      "Las columnas de solo el precio no cuentan dividendos. Ninguna cuenta comisiones ni impuestos. El plazo fijo sí cuenta los intereses.",
      ...LIMITES_PUNTAJE.map(([a, b]) => `${a}: ${b}`),
      "Son empresas que hoy siguen en la bolsa. Las que quebraron o se fueron no están, y eso hace ver la historia mejor de lo que fue.",
      "Con otro período, el resultado puede ser muy distinto.",
    ],
    fuentes: [["Precios: data912.com, el proyecto gratuito de una persona. No es una fuente oficial y puede tener errores.", DATA912], ["Inflación (CER), dólar oficial y tasa promedio del plazo fijo: Banco Central.", BANCO_CENTRAL], ["Cuentas de los últimos 4 trimestres y dividendos: lo que cada empresa presenta ante la Comisión Nacional de Valores (CNV).", "https://www.cnv.gov.ar"], ["Dólar de la bolsa (CCL): no tiene un precio oficial. Lo calculamos comparando papeles que se negocian en pesos y en dólares.", ""], ["Años con ganancia: informes anuales que presentan las empresas ante la SEC, el organismo que controla la bolsa de Estados Unidos. También los usamos para controlar los balances de la CNV y para algunos pagos de dividendos.", "https://www.sec.gov"]],
  };
}
