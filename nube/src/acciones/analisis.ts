/** Todas las empresas juntas, en el mismo período: cuáles rindieron más y menos, contra qué, sus caídas y sus balances. */
import { BANCO_CENTRAL, cayeron, celdasSenales, CODIGO, COLUMNA_VALOR, COLUMNAS_SENALES, limiteValor, segunValor, conCodigo, DATA912, contra, EMPRESA, enComun, enPct, enPlata, haceAnios, nombres, rindieron, SIN_DATO, type Analisis, type Referencia } from "../analisis.ts";
import { ANIOS, BALANCES, type Balances } from "../balances.ts";
import type { Contexto } from "../contexto.ts";
import type { Copia } from "../copia.ts";
import { esperar, peorCaida, plazoFijo, lugar } from "../cuentas.ts";
import { EMPRESAS, empresa } from "../empresas.ts";
import { consultado } from "../esperar.ts";
import * as f from "../formato.ts";
import { conMas, hojaAntecedentes, hojaMedidas, hojaSenales, LIMITES_ANTECEDENTES, LIMITES_SENALES, memoria, type Fichado } from "../perfiles.ts";
import { POCA_PLATA } from "../riesgo.ts";
import { contado, inclina, perfil, REFERENCIAS, REGLAS } from "../senales.ts";
import { FALTA_EMPRESA } from "../falta.ts";
import { deAccion, vecesDe } from "../valor.ts";
import { conUltimo, otraVez, type Ultimos } from "../ultimos.ts";

const contados = (t: string, balances: Balances) => { const a = balances[t]; return a ? { gano: a.filter((x) => x.signo === "gano").length, ciertos: a.filter((x) => x.signo !== "sin confirmar").length } : null; };

/** Cuáles ganan plata, según los años que se pudieron confirmar. */
function segunBalances(tickers: string[], balances: Balances): string {
  const con = tickers.flatMap((t) => { const b = contados(t, balances); return b?.ciertos ? [{ t, nombre: empresa(t).nombre, ...b }] : []; }), sin = tickers.length - con.length, lapso = `entre ${ANIOS[0]} y ${ANIOS.at(-1)}`;
  if (!con.length) return "De estas empresas no tenemos balances para saber si ganan plata.";
  const siempre = con.filter((x) => x.gano === x.ciertos), menos = Math.min(...con.map((x) => x.gano)), peores = con.filter((x) => x.gano === menos);
  return `Tenemos los balances de ${con.length}. ${siempre.length ? `Con ganancia en todos los años que pudimos confirmar ${lapso}: ${nombres(siempre.map((x) => x.nombre), 6)}.` : `Ninguna ganó plata en todos los años que pudimos confirmar ${lapso}.`}${siempre.length === con.length ? "" : ` La menor cantidad de años con ganancia es ${menos}: ${nombres(peores.map((x) => x.nombre), 6)}.`}${sin ? ` De las otras ${sin} no tenemos ese dato, y eso no dice nada malo de ellas.` : ""}`;
}

const guardado = memoria<Fichado>();
/** `copia` puede tener más empresas que la de la ficha. */
export function analizar(c: Contexto, copia: Copia, anios: number, balances: Balances = BALANCES): Analisis {
  let u: Ultimos | null = c.ultimos;
  if (u && copia !== c.copia) try { u = otraVez(u, copia); } catch { u = null; }
  const { monto } = c, hasta = u?.dia ?? copia.hasta, { cer, dolar, tasa } = u ?? copia, nombre = (t: string) => empresa(t).nombre, tickers = EMPRESAS.map((e) => e.ticker).filter((t) => copia.series[t]);
  const conPrecio = tickers.filter((t) => !u || u.precios[t]), series = Object.fromEntries(conPrecio.map((t) => [t, u ? conUltimo(copia.series[t]!, u.dia, u.precios[t]!) : copia.series[t]!]));
  const { inicio, entran, aparte } = enComun(series, haceAnios(hasta, anios), hasta, nombre), plazo = inicio && plazoFijo(tasa, inicio, hasta);
  for (const t of tickers) if (u && !u.precios[t]) aparte.push(`${nombre(t)}: ${u.afuera[t] === "salto" ? "su último precio cambió mucho más que el de las demás y no sabemos por qué" : "su último precio no llegó bien"}.`);
  // Todas las que tienen precio, aunque no lleguen a este período
  const fichados = conPrecio.map((t): Fichado => {
    const s = series[t]!, valor = deAccion(t, s.cierres.at(-1)!, s.fechas.at(-1)!, cer, dolar), plata = copia.plata[t], poco = plata !== undefined && plata < POCA_PLATA ? plata : null, e = empresa(t);
    return guardado([t, s.fechas.at(-1), s.cierres.at(-1), s.fechas.length, cer.cierres.at(-1), dolar.cierres.at(-1), poco, balances === BALANCES].join(), () => ({ nombre: e.nombre, ticker: t, rubro: e.rubro, grupo: e.grupo, valor, perfil: perfil({ serie: s, cer, hasta: s.fechas.at(-1)!, valor, poco, ...(balances[t] && { balances: balances[t] }) }) }));
  }), fichado = (t: string) => fichados.find((x) => x.ticker === t)!, conSenales = fichados.map((x) => ({ nombre: x.nombre, ticker: x.ticker, senales: x.perfil.senales })), antecedentes = REFERENCIAS.antecedentes.acciones, enContra = conMas(conSenales, "en contra"), aFavor = conMas(conSenales, "a favor");
  const filas = entran.flatMap((t) => {
    const x = esperar(series[t]!, cer, dolar, inicio!, hasta), s = copia.series[t]!;
    return x ? [{ ticker: t, nombre: nombre(t), x, hoy: monto * x.accion, real: x.accion / x.inflacion - 1, plazo: plazo ? x.accion / plazo - 1 : null, caida: -(peorCaida(s.cierres.slice(lugar(s.fechas, inicio!)))?.cambio ?? 0), balance: contados(t, balances), valor: fichado(t).valor }] : [];
  }), x = filas[0]?.x, dudas = filas.filter((y) => y.balance && y.balance.ciertos < ANIOS.length).map((y) => y.nombre), ficha = c.precios.serie.fechas.at(-1)!;
  return {
    id: "acciones", titulo: "Las acciones, todas juntas", monto, dia: hasta,
    periodo: x ? `Del ${f.dia(x.desde)} al ${f.dia(x.hasta)}, las mismas fechas para todas.` : `Buscamos ${anios === 1 ? "1 año" : `${anios} años`} de precios.`, datos: u ? `El final es ${consultado(u)}.` : `Precios al ${f.dia(hasta)}, de data912.com.`,
    ...(!u && ficha !== hasta && { ojo: `Este análisis usa precios del ${f.dia(hasta)}, y la cuenta de ${c.empresa.nombre} sola, en la página, del ${f.dia(ficha)}. Pedir la historia nueva de cada empresa cargaría demasiado a data912, que es un proyecto chico.` }),
    conclusiones: x ? [...(enContra || aFavor ? [`${enContra ? `Cuidado con las que tienen más señales en contra: ${enContra}. ` : ""}${aFavor ? `Con más señales a favor: ${aFavor}. ` : ""}Abajo está cuántas tiene cada una.`] : []), ...rindieron(filas, monto, EMPRESA), cayeron(filas, EMPRESA), ...segunValor(filas), segunBalances(filas.map((y) => y.ticker), balances)] : ["En este período no hay ninguna empresa con precios suficientes para comparar. Probá con uno más corto."],
    referencias: x ? [[`Inflación: para comprar lo mismo que con ${f.monto(monto)} de entonces, hoy hacen falta`, enPlata(monto * x.inflacion), "pesos"], ...(plazo ? [["Plazo fijo renovado cada 30 días: hoy tendrías", enPlata(monto * plazo), "pesos"] as Referencia] : []), ...(x.dolar ? [["Dólares al precio oficial: hoy tendrías", enPlata(monto * x.dolar), "pesos"] as Referencia] : [])] : [],
    orden: "Por orden alfabético.",
    columnas: [{ titulo: "Empresa", excel: "Empresa" }, CODIGO, { titulo: `Con ${f.monto(monto)}, hoy tendrías`, excel: `Con ${f.monto(monto)}, hoy tendrías (pesos)` }, { titulo: "Contra la inflación", excel: "Contra la inflación (%)" }, { titulo: "Contra el plazo fijo", excel: "Contra el plazo fijo (%)" }, { titulo: "Peor caída, en pesos", excel: "Peor caída, en pesos (%)" }, COLUMNA_VALOR, ...COLUMNAS_SENALES, { titulo: "Años con ganancia", excel: "Años con ganancia" }, { titulo: "Años confirmados", excel: `Años que se pudieron confirmar, de ${ANIOS.length}`, soloExcel: true }],
    filas: filas.map((y) => [...conCodigo(y.nombre, y.ticker), enPlata(y.hoy), contra(y.real), y.plazo === null ? SIN_DATO : contra(y.plazo), enPct(y.caida), vecesDe(y.valor), ...celdasSenales(fichado(y.ticker).perfil.senales), ...(y.balance?.ciertos ? [{ texto: `${y.balance.gano} de ${y.balance.ciertos}`, valor: y.balance.gano }, { texto: String(y.balance.ciertos), valor: y.balance.ciertos }] : [SIN_DATO, SIN_DATO])]),
    aparte, fichados, banco: { tasa, cer }, falta: FALTA_EMPRESA,
    lectura: [...(enContra ? [["Con más señales en contra (cuántas)", `Cuidado con ${enContra}.`] as [string, string]] : []), ...(aFavor ? [["Con más señales a favor (cuántas)", `${aFavor}.`] as [string, string]] : []), ...antecedentes.map((y): [string, string] => [`Las que venían ${y.estado}, ${y.meses} meses después`, `${contado(y, "una acción")} ${inclina(y)}`])],
    hojas: () => [hojaMedidas(fichados, false), hojaSenales(conSenales), ...hojaAntecedentes(antecedentes, "una acción")],
    aclaraciones: [["Hoja «Medidas de cada una»", "Están todas las que tienen precio, también las que no llegan al período de la hoja «Comparación». Las cuentas de precio terminan en la fecha de los precios."], ...LIMITES_SENALES(REGLAS), ...LIMITES_ANTECEDENTES],
    limites: [
      "«Contra la inflación» y «contra el plazo fijo» dicen cuánta más o menos plata tendrías hoy que si solo hubieras empatado con ellos.",
      `La peor caída es la mayor baja desde un precio alto hasta uno más bajo, dentro del período${u ? ` y hasta el ${f.dia(copia.hasta)}, la última fecha de la copia` : ""}. Por eso puede ser distinta de la de cada empresa, que mira toda su historia. En pesos se ve menos de lo que fue, porque mientras tanto todo aumentó.`,
      `Los años con ganancia salen de los balances de ${ANIOS[0]} a ${ANIOS.at(-1)}, y se cuentan solo los que pudimos confirmar.${dudas.length ? ` A ${nombres(dudas, 8)} les falta confirmar alguno.` : ""} «Sin dato» no quiere decir que la empresa pierda.`,
      limiteValor(filas),
      "No cuenta dividendos, comisiones ni impuestos. El plazo fijo sí cuenta los intereses.",
      "Son empresas que hoy siguen en la bolsa. Las que quebraron o se fueron no están, y eso hace ver la historia mejor de lo que fue.",
      "Con otro período, el resultado puede ser muy distinto.",
    ],
    fuentes: [["Precios: data912.com, el proyecto gratuito de una persona. No es una fuente oficial y puede tener errores.", DATA912], ["Inflación (CER), dólar oficial y tasa promedio del plazo fijo: Banco Central.", BANCO_CENTRAL], ["Balances: informes anuales que presentan las empresas ante la SEC, el organismo que controla la bolsa de Estados Unidos.", "https://www.sec.gov"]],
  };
}
