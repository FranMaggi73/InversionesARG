/** Los CEDEARs juntos, en el mismo período: en pesos, en dólares, sus caídas y cuánto puso el dólar. */
import { BANCO_CENTRAL, CEDEAR, cayeron, CODIGO, conCodigo, DATA912, contra, enComun, enPct, enPlata, haceAnios, parte, mayuscula, redondo, rindieron, SIN_DATO, type Analisis, type Referencia } from "../analisis.ts";
import { esperar, lugar, peorCaida, plazoFijo, valorAl } from "../cuentas.ts";
import * as f from "../formato.ts";
import { conUltimo } from "../ultimos.ts";
import type { Copia } from "./copia.ts";
import { CEDEARS, cedear } from "./lista.ts";
import type { Nuevos } from "./precios.ts";
import { peso, separar } from "./separar.ts";

export function analizar(copia: Copia, n: Nuevos | null, monto: number, anios: number): Analisis {
  const hasta = n?.dia ?? copia.hasta, cer = n?.cer ?? copia.cer, tasa = n?.tasa ?? copia.tasa, dolar = n ? conUltimo(copia.dolar, n.dia, n.dolar) : copia.dolar, nombre = (t: string) => cedear(t).nombre, tickers = CEDEARS.map((c) => c.ticker).filter((t) => copia.series[t]);
  const series = Object.fromEntries(tickers.filter((t) => !n || n.precios[t]).map((t) => [t, n ? conUltimo(copia.series[t]!, n.dia, n.precios[t]!) : copia.series[t]!]));
  const { inicio, entran, aparte } = enComun(series, haceAnios(hasta, anios), hasta, nombre), plazo = inicio && plazoFijo(tasa, inicio, hasta);
  for (const t of tickers) if (n && !n.precios[t]) aparte.push(`${nombre(t)}: ${n.afuera[t] === "salto" ? "su último precio cambió mucho más que el de los demás y no sabemos por qué" : "su último precio no llegó bien"}.`);
  const filas = entran.flatMap((t) => {
    const x = esperar(series[t]!, cer, dolar, inicio!, hasta), s = copia.series[t]!, i = lugar(s.fechas, inicio!), cierres = s.cierres.slice(i);
    if (!x?.dolar) return [];
    const p = separar(x.accion, x.dolar);
    return [{ ticker: t, nombre: nombre(t), x, p, hoy: monto * x.accion, real: x.accion / x.inflacion - 1, plazo: plazo ? x.accion / plazo - 1 : null, caida: -(peorCaida(cierres)?.cambio ?? 0), enDolares: -(peorCaida(cierres.map((c, k) => c / valorAl(copia.dolar, s.fechas[i + k]!)!))?.cambio ?? 0) }];
  }), x = filas[0]?.x, puse = f.monto(monto), total = filas.length;
  const subio = filas.filter((y) => redondo(y.p.empresa - 1) > 0).length, masDolar = filas.filter((y) => peso(y.p) < 0).length;
  return {
    id: "cedears", titulo: "Los CEDEARs, todos juntos", monto, dia: hasta,
    periodo: x ? `Del ${f.dia(x.desde)} al ${f.dia(x.hasta)}, las mismas fechas para todos.` : `Buscamos ${anios === 1 ? "1 año" : `${anios} años`} de precios.`,
    datos: n ? `El final es el último precio que informaba data912 el ${f.momento(n.hora)}, que puede ser de ese día o del último día de bolsa.` : `Precios al ${f.dia(hasta)}, de data912.com.`,
    conclusiones: x ? [...rindieron(filas, monto, CEDEAR),
      `El dólar de la bolsa pasó de ${f.monto(valorAl(dolar, x.desde)!)} a ${f.monto(valorAl(dolar, x.hasta)!)}. Solo por ese cambio, ${puse} puestos en cualquiera de ellos pasaban a ser ${f.plata(monto * x.dolar!)}.`,
      `Medidos en dólares, ${parte(subio, total, CEDEAR, "subió", "subieron")}. ${mayuscula(parte(masDolar, total, CEDEAR, "cambió", "cambiaron"))} en pesos más por el dólar que por la empresa.`,
      cayeron(filas.map((y) => ({ nombre: y.nombre, caida: y.enDolares })), CEDEAR, " en dólares")] : ["En este período no hay ningún CEDEAR con precios suficientes para comparar. Probá con uno más corto."],
    referencias: x ? [[`Inflación: para comprar lo mismo que con ${puse} de entonces, hoy hacen falta`, enPlata(monto * x.inflacion), "pesos"], ...(plazo ? [["Plazo fijo renovado cada 30 días: hoy tendrías", enPlata(monto * plazo), "pesos"] as Referencia] : []), ["Dólares de la bolsa, guardados: hoy tendrías", enPlata(monto * x.dolar!), "pesos"]] : [],
    orden: "Por orden alfabético, y al final los fondos.",
    columnas: [{ titulo: "CEDEAR", excel: "CEDEAR" }, CODIGO, ...[[`Con ${puse}, hoy tendrías`, `Con ${puse}, hoy tendrías (pesos)`], ["Contra la inflación", "Contra la inflación (%)"], ["Contra el plazo fijo", "Contra el plazo fijo (%)"], ["Cambio en dólares", "Cambio en dólares (%)"], ["Peor caída, en pesos", "Peor caída, en pesos (%)"], ["Peor caída, en dólares", "Peor caída, en dólares (%)"]].map(([titulo, excel]) => ({ titulo: titulo!, excel: excel! }))],
    filas: filas.map((y) => [...conCodigo(y.nombre, y.ticker), enPlata(y.hoy), contra(y.real), y.plazo === null ? SIN_DATO : contra(y.plazo), enPct(y.p.empresa - 1), enPct(y.caida), enPct(y.enDolares)]),
    aparte,
    limites: [
      "«Contra la inflación» y «contra el plazo fijo» dicen cuánta más o menos plata tendrías hoy que si solo hubieras empatado con ellos.",
      "«Cambio en dólares» es lo que hizo la empresa o el fondo, sin el dólar. En pesos, las dos partes se multiplican.",
      `Las caídas son la mayor baja desde un precio alto hasta uno más bajo, dentro del período${n ? ` y hasta el ${f.dia(copia.hasta)}, la última fecha de la copia` : ""}. Por eso pueden ser distintas de la de cada CEDEAR, que mira toda su historia.`,
      "Este período es el mismo para todos. La cuenta de un solo CEDEAR, en la página, usa el mes que elegiste ahí.",
      "Son los 20 que más plata movieron entre diciembre de 2025 y diciembre de 2026, de los que tienen al menos tres años de precios. Los más negociados suelen ser los que ya subieron: con otros, la historia podría verse peor.",
      "No cuenta dividendos, comisiones ni impuestos. El plazo fijo sí cuenta los intereses.", "Con otro período, el resultado puede ser muy distinto.",
    ],
    fuentes: [["Precios: data912.com, el proyecto gratuito de una persona. No es una fuente oficial y puede tener errores.", DATA912], ["Dólar de la bolsa (CCL): no tiene un precio oficial. Lo calculamos comparando papeles que se negocian en pesos y en dólares.", ""], ["Inflación (CER) y tasa promedio del plazo fijo: Banco Central.", BANCO_CENTRAL]],
  };
}
