/** Todas las letras de monto fijo juntas: cuánto devuelve cada una, contra otros plazos y contra un plazo fijo. */
import { celda, enPct, extremos, LETRA, laQue, mayuscula, nombres, parte, redondo, SIN_DATO, type Analisis } from "../analisis.ts";
import * as f from "../formato.ts";
import { REVISADAS } from "./condiciones.ts";
import { comparar, cuenta, dias, empate, enPesos, largo, tasaTexto, vigentes } from "./cuentas.ts";
import type { Datos } from "./precios.ts";

export function analizar(datos: Datos, monto: number, comision: number, hoy: string): Analisis {
  const filas = vigentes(datos, hoy).map((c) => { const x = cuenta(c, datos, monto, comision), e = empate(monto, x.cobra, x.d); return { c, x, total: redondo(e.total), mes: redondo(e.mensual), contraPlazo: x.plazo ? comparar(monto, x.plazo, x.cobra) : null }; });
  const puse = f.monto(monto), con = comision > 0 ? `con una comisión de ${tasaTexto(comision)}` : "sin comisión", conclusiones: string[] = [], n = filas.length, codigos = (x: typeof filas) => x.map((y) => y.c.codigo);
  if (n) {
    const corta = filas[0]!, larga = filas.at(-1)!, ganan = filas.filter((y) => y.total > 0).length, u = datos.ultimaInflacion;
    conclusiones.push(n === 1 ? `Hay una sola letra con precio, ${corta.c.codigo}: si ponés ${puse}, cobrás ${enPesos(corta.x.cobra)} el ${largo(corta.c.vence)}.`
      : `Si ponés ${puse}, cobrás ${enPesos(corta.x.cobra)} en ${dias(corta.x.d)} con la que vence primero (${corta.c.codigo}), y ${enPesos(larga.x.cobra)} en ${dias(larga.x.d)} con la que vence última (${larga.c.codigo}). ${larga.x.cobra > corta.x.cobra ? "La más larga suma más pesos, pero la plata queda puesta más tiempo." : "Esta vez, esperar más no suma más pesos."}`);
    conclusiones.push(`Si el Estado cumple, ${parte(ganan, n, LETRA, "devuelve", "devuelven")} más de lo que ponés, ${con}.${ganan < n && comision > 0 ? " En las otras, la comisión y el precio se comen el interés." : ""}`);
    if (n > 1) {
      const e = extremos(filas, (y) => y.mes, (y) => f.pct(y.mes));
      conclusiones.push(`Para comparar letras de distinta duración hay que mirarlas por mes. ${e.iguales ? `Todas dan lo mismo: ${f.pct(e.mas[0]!.mes)} por mes.` : `${laQue(codigos(e.mas), LETRA, "más da por mes", "más dan por mes", true)}: ${f.pct(e.mas[0]!.mes)}. ${laQue(codigos(e.menos), LETRA, "menos da", "menos dan", true)}: ${f.pct(e.menos[0]!.mes)}.`}${comision > 0 ? " La comisión se paga una sola vez, así que pesa más en las cortas." : ""}`);
    }
    if (datos.tasa) {
      const mas = filas.filter((y) => y.contraPlazo!.endsWith("más")).length, igual = filas.filter((y) => y.contraPlazo === "casi lo mismo").length;
      conclusiones.push(`${mayuscula(parte(mas, n, LETRA, "da", "dan"))} más que un plazo fijo por los mismos días${igual ? `, y ${igual} ${igual === 1 ? "da" : "dan"} casi lo mismo` : ""}. Es con la tasa del ${f.dia(datos.tasa.fecha)}: ${tasaTexto(datos.tasa.valor)} anual.`);
    } else conclusiones.push("Con el plazo fijo no pudimos comparar: falta la tasa del Banco Central.");
    if (u) { const ganan = filas.filter((y) => y.mes > redondo(u.valor / 100)).length; conclusiones.push(`La última inflación mensual fue ${f.pct(u.valor)}, la de ${f.mes(u.fecha)}. Por mes, ${parte(ganan, n, LETRA, "da", "dan")} más que eso. Pero esa inflación ya pasó, y la de los próximos meses no la sabe nadie.`); }
  } else conclusiones.push("No tenemos precios de letras que sigan en venta.");
  const quietas = filas.filter((y) => !y.x.negociada).map((y) => y.c.codigo);
  return {
    id: "letras", titulo: "Las letras, todas juntas", dia: datos.dia, conclusiones, referencias: [],
    periodo: `Si ponés ${puse} ${con} y esperás hasta que venzan.`, datos: `Precios que informaba data912.com el ${f.momento(datos.hora)}: pueden ser de ese día o del último día de bolsa. Son los mismos que usa la cuenta de cada letra en la página.`,
    orden: "Por fecha de vencimiento.",
    columnas: [["Letra", "Letra"], ["Vence", "Vence"], ["Dura (días)", "Dura (días)"], ["Cobrás", "Cobrás (pesos)"], ["En total suma", "En total suma (%)"], ["Por mes", "Por mes (%)"], ["Contra un plazo fijo", "Contra un plazo fijo (pesos)"]].map(([titulo, planilla]) => ({ titulo: titulo!, planilla: planilla! })),
    filas: filas.map(({ c, x, total, mes, contraPlazo }) => [celda(c.codigo), celda(f.dia(c.vence)), { texto: String(x.d), valor: x.d }, { texto: enPesos(x.cobra), valor: Math.round(x.cobra) }, enPct(total / 100), enPct(mes / 100), x.plazo ? { texto: contraPlazo!, valor: Math.round(x.cobra - x.plazo) } : SIN_DATO]),
    aparte: [...datos.nuevas.map((t) => `${t}: todavía no cargamos sus condiciones oficiales, así que no sabemos cuánto paga.`), ...datos.sinPrecio.map((t) => `${t}: no tiene un precio en el que podamos confiar.`),
      ...([["por la inflación", datos.inflacion], ["por el dólar oficial", datos.dolar], ["por una tasa que cambia todos los días", datos.variable]] as const).flatMap(([que, l]) => (l.length ? [`${nombres(l, 30)}: lo que se cobra cambia ${que}. Hoy nadie puede decir cuántos pesos van a ser.`] : []))],
    limites: [
      "Todo vale si el Estado paga y en fecha. En agosto de 2019 postergó los pagos de sus letras.",
      "«Por mes» reparte la ganancia entre los meses que dura cada una, con la comisión ya descontada. Sirve para comparar entre ellas.",
      "«Contra un plazo fijo» es cuántos pesos más o menos cobrás que con un solo plazo fijo por los mismos días. Menos de $ 1 cada $ 1.000 es casi lo mismo. No hay plazos fijos comunes de menos de 30 días: en ese caso es solo para comparar.",
      ...(comision > 0 ? [`La comisión de ${tasaTexto(comision)} es la que está puesta en la página. Es un ejemplo: poné la tuya.`] : []), "No cuenta impuestos. Si vendés antes de que venza, te toca el precio de ese día, y puede ser menos de lo que pusiste.",
      ...(quietas.length ? [`Sin operaciones informadas: ${nombres(quietas, 20)}. Su precio puede ser más viejo.`] : []),
    ],
    fuentes: ["Precios: data912.com, el proyecto gratuito de una persona. No es una fuente oficial.", `Cuánto paga cada letra: condiciones oficiales del Tesoro, revisadas el ${f.dia(REVISADAS)}.`, "Tasa promedio del plazo fijo e inflación: Banco Central."],
  };
}
