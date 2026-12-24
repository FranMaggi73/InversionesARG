/** Los bonos juntos: cuánto promete cada uno y cuándo, cuánto rinde al precio de hoy y qué pasa si el Estado no paga. */
import { BONO, celda, enPct, extremos, laQue, mayuscula, nombres, parte, redondo, SIN_DATO, type Analisis } from "../analisis.ts";
import { sumarDias } from "../cuentas.ts";
import * as f from "../formato.ts";
import { BONOS, type Bono, type Momento } from "./condiciones.ts";
import { cuenta, dolares, recupera, rendimiento } from "./cuentas.ts";
import { deLaCopia, REFERENCIA, sinComprobar, type Copia, type Precios } from "./datos.ts";

const enDolares = (v: number) => ({ texto: dolares(v), valor: v < 20 ? Number(v.toFixed(2)) : v < 1e6 ? Math.round(v) : Math.round(v / 1e5) * 1e5, decimales: v < 20 ? 2 : 0 });
/** Los que empezaron a tener precios más tarde que esto no comparten la historia de los demás. */
const CASI = 45 * 86_400_000;

/** `momento`: la peor caída de un bono, que ya calculó la ficha. */
export function analizar(copia: Copia, precios: Precios | null, monto: number, momento: (b: Bono) => Momento | null): Analisis {
  const p = precios ?? deLaCopia(copia), lista = BONOS.filter((b) => copia.dolares[b.ticker]), aparte: string[] = [], desde = lista.map((b) => copia.dolares[b.ticker]!.fechas[0]!).sort()[0]!;
  const filas = lista.flatMap((b) => {
    if (!p.pesos[b.ticker]) { aparte.push(`${b.ticker}: su precio nuevo no llegó o cambió mucho más que el de los otros, y no sabemos por qué.`); return []; }
    const c = cuenta(b, monto, p), primero = c.pagos[0], r = rendimiento(c, p.dia);
    if (!primero || r === null) { aparte.push(`${b.ticker}: ya terminó de pagar.`); return []; }
    const corta = Date.parse(copia.dolares[b.ticker]!.fechas[0]!) - Date.parse(desde) > CASI, m = corta ? null : momento(b);
    if (corta) aparte.push(`${b.ticker}, solo en la peor caída: tenemos sus precios desde más tarde que los de los otros.`);
    return [{ b, c, primero, rinde: redondo(r), vuelve: recupera(c), caida: corta ? null : m ? 1 - m.queda : 0 }];
  });
  const puse = f.monto(monto), n = filas.length, tickers = (x: typeof filas) => x.map((y) => y.b.ticker), conclusiones: string[] = [], uno = filas[0];
  if (uno) {
    const fechas = [...new Set(filas.map((y) => y.primero.fecha))], t = extremos(filas, (y) => y.c.total, (y) => dolares(y.c.total)), g = extremos(filas, (y) => y.rinde, (y) => f.pct(y.rinde)), cuando = fechas.length === 1 ? ` El próximo pago es en ${f.mes(fechas[0]!)}${n > 1 ? " para todos" : ""}.` : "";
    conclusiones.push((n === 1 || t.iguales ? `Por ${puse} de hoy, que son ${dolares(uno.c.hoy)}, ${n === 1 ? `el ${uno.b.ticker} promete` : "todos prometen"} ${dolares(uno.c.total)} si paga todo.`
      : `Por ${puse} de hoy, que son ${dolares(uno.c.hoy)}, prometen entre ${dolares(t.menos[0]!.c.total)} (${nombres(tickers(t.menos))}) y ${dolares(t.mas[0]!.c.total)} (${nombres(tickers(t.mas))}), sumando todos los pagos hasta el final.`) + cuando);
    conclusiones.push(`Al precio de hoy, y solo si el Estado paga todo y en fecha, ${n === 1 ? `rinde ${f.pct(uno.rinde)}` : g.iguales ? `todos rinden ${f.pct(uno.rinde)}` : `rinden entre ${f.pct(g.menos[0]!.rinde)} (${nombres(tickers(g.menos))}) y ${f.pct(g.mas[0]!.rinde)} (${nombres(tickers(g.mas))})`} por año, en dólares. Que un bono rinda más no es un regalo: suele ser lo que pide la gente por más riesgo o más espera.`);
    const pares = filas.filter((y) => y.b.ley === "argentina").flatMap((a) => { const ny = filas.find((y) => y.b.vence === a.b.vence && y.b.ley === "Nueva York"); return ny ? [{ a, ny }] : []; }), baratos = pares.filter(({ a, ny }) => p.pesos[a.b.ticker]! < p.pesos[ny.b.ticker]!).length, k = pares.length;
    if (k) conclusiones.push(`Los que terminan el mismo año pagan lo mismo, con ley argentina o de Nueva York. ${baratos === 0 ? `El de ley argentina no está más barato en ${k === 1 ? "el único par" : `ninguno de los ${k} pares`}.` : `El de ley argentina está más barato en ${k === 1 ? "el único par" : baratos === k ? `los ${k} pares` : `${baratos} de los ${k} pares`}: cambia ante qué tribunales se reclama si no pagan.`}`);
    const vuelven = filas.filter((y) => y.vuelve), v = vuelven.length ? [...vuelven].sort((a, b) => (a.vuelve! < b.vuelve! ? -1 : 1)) : [], antes = v.filter((y) => y.vuelve === v[0]?.vuelve), despues = v.filter((y) => y.vuelve === v.at(-1)?.vuelve), nunca = n - v.length;
    conclusiones.push(`¿Y si no pagan? Recién juntás los dólares que pusiste después de varios pagos: ${!v.length ? "a estos precios, ni cobrando todo" : antes.length === v.length ? `en ${f.mes(v[0]!.vuelve!)}` : `en ${f.mes(v[0]!.vuelve!)} con ${nombres(tickers(antes))}, y en ${f.mes(v.at(-1)!.vuelve!)} con ${nombres(tickers(despues))}`}.${v.length && nunca ? ` ${nunca === 1 ? "Con 1" : `Con ${nunca}`} no los juntás ni cobrando todo.` : ""} Si el Estado deja de pagar antes y no paga más, perdés una parte. En 2020 dejó de pagar y cambió los bonos por otros.`);
    const caidas = filas.flatMap((y) => (y.caida === null ? [] : [{ ...y, caida: y.caida }]));
    if (caidas.length) { const e = extremos(caidas, (y) => y.caida, (y) => f.pct(y.caida * 100)), que = f.pct(e.mas[0]!.caida * 100); const cuando = p.dia > sumarDias(copia.hasta, 7) ? `entre ${f.mes(desde)} y ${f.mes(copia.hasta)}` : `desde ${f.mes(desde)}`; conclusiones.push(redondo(e.mas[0]!.caida) ? `Vender antes puede doler. ${e.iguales && caidas.length > 1 ? `En el peor momento todos bajaron ${que}` : `${laQue(tickers(e.mas), BONO, "más bajó", "más bajaron")}: ${que} en el peor momento`} ${cuando}, medido en dólares y contando lo cobrado.` : `${mayuscula(cuando)}, ${parte(0, caidas.length, BONO, "bajó", "bajaron")}. Eso no quiere decir que no puedan bajar.`); }
  } else conclusiones.push("No tenemos precios de bonos a los que les queden pagos.");
  return {
    id: "bonos", titulo: "Los bonos, todos juntos", dia: p.dia, conclusiones, aparte,
    periodo: `Si ponés ${puse} en cada uno y esperás hasta el final.`, datos: `${p.hora ? `Precios que informaba data912.com el ${f.momento(p.hora)}: pueden ser de ese día o del último día de bolsa.` : `Precios al ${f.dia(p.dia)}, de data912.com.`} Las caídas, con precios del ${f.dia(desde)} al ${f.dia(copia.hasta)}.`,
    referencias: uno ? [[`${puse} al dólar de la bolsa de hoy (${f.pesos(p.dolar)})`, dolares(uno.c.hoy)]] : [],
    orden: "Por año en que terminan.",
    columnas: [["Bono", "Bono"], ["Último pago", "Último pago"], ["Próximo pago", "Próximo pago"], ["Cobrás ese día", "Cobrás ese día (US$)"], ["Cobrás en total", "Cobrás en total (US$)"], ["Rinde por año, si pagan", "Rinde por año, si pagan todo (%)"], ["Juntás lo que pusiste", "Juntás lo que pusiste"], ["Peor caída, en dólares", "Peor caída, en dólares (%)"]].map(([titulo, planilla]) => ({ titulo: titulo!, planilla: planilla! })),
    filas: filas.map(({ b, c, primero, rinde, vuelve, caida }) => [celda(`${b.ticker} (ley ${b.ley})`), celda(f.dia(c.pagos.at(-1)!.fecha)), celda(f.dia(primero.fecha)), enDolares(primero.interes + primero.capital), enDolares(c.total), enPct(rinde / 100), vuelve ? celda(f.dia(vuelve)) : celda("ni cobrando todo"), caida === null ? SIN_DATO : enPct(caida)]),
    limites: [
      ...(uno && sinComprobar(uno.b, copia.hasta, p.dia) ? [sinComprobar(uno.b, copia.hasta, p.dia)] : []),
      "Todo es una promesa: vale si el Estado paga todo y en fecha, y ya incumplió varias veces.",
      "«Rinde por año» es la tasa anual, en dólares, que sale de comparar lo que cuesta el bono hoy con cada pago en su fecha (se la llama TIR). Cambia todos los días con el precio, y si vendés antes, no es lo que ganás.",
      "«Juntás lo que pusiste» es el pago con el que los cobros suman los dólares que ponés hoy, sin contar inflación.",
      "La peor caída es el peor par de días para comprar y vender, en dólares y sumando los pagos cobrados. Falta el primer año de estos bonos, porque no tenemos esos precios. Llega hasta la última fecha de la copia: la de cada bono, en la página, puede ser más nueva.",
      `Los pesos se pasan a dólares con el dólar de la bolsa (MEP) que sale del ${REFERENCIA}.`, "No cuenta comisiones ni impuestos.",
    ],
    fuentes: ["Precios: data912.com, el proyecto gratuito de una persona. No es una fuente oficial y puede tener errores.", "Pagos: las condiciones que publicó el Estado en el Decreto 676/2020."],
  };
}
