/** 3. ¿Y si hubiera comprado y esperado? Contra la inflación, un plazo fijo y el dólar oficial, para todas las empresas. */
import { comienzos, esperar, perdidas, plazoFijo, sumarDias } from "./cuentas.ts";
import { redondo } from "./analisis.ts";
import { CNV } from "./cnv.ts";
import type { Contexto, Seccion } from "./contexto.ts";
import { cuantoElDolar, reinvertido, repartio, seSuma } from "./dividendos.ts";
import { barra, boton, h, icono, plegable, ubicar } from "./dom.ts";
import { empresa } from "./empresas.ts";
import * as f from "./formato.ts";
import { conUltimo, type Ultimos } from "./ultimos.ts";

/** Quién le ganó a la inflación: la empresa y, si hay dato, el plazo fijo. 1 es empatar. */
export function veredicto(nombre: string, accion: number, plazo: number | null): string {
  const poco = (v: number) => (v >= 0.95 && v < 1.05 ? " por poco" : ""), solo = accion < 1 ? `${nombre} perdió${poco(accion)} contra la inflación.` : `${nombre} le ganó${poco(accion)} a la inflación.`;
  if (plazo === null) return solo;
  if (accion < 1 === plazo < 1 && poco(accion) === poco(plazo)) return `${nombre} y el plazo fijo ${accion < 1 ? "perdieron" : "le ganaron"}${poco(accion)} ${accion < 1 ? "contra" : "a"} la inflación.`;
  return `${solo} El plazo fijo ${plazo < 1 ? "perdió" : "ganó"}${poco(plazo)}.`;
}

/** De mayor a menor, para ver de un vistazo quién quedó arriba de la inflación. */
function barras(filas: { clase: string; rotulo: string; valor: number }[]): HTMLElement {
  const orden = [...filas].sort((a, b) => b.valor - a.valor);
  return h("div", { class: "barras" }, ...orden.map((x) => barra(x.clase, x.rotulo, f.plata(x.valor), x.valor / orden[0]!.valor)));
}

/** Todas las empresas desde el mismo día, de la peor a la mejor. */
function todas(filas: { ticker: string; valor: number }[], monto: number, actual: string): HTMLElement {
  const max = Math.max(monto, ...filas.map((x) => x.valor));
  return h("ol", { class: "todas" }, ...filas.map((x) => {
    const perdio = x.valor < monto;
    return h("li", { class: `${perdio ? "perdio" : "gano"}${x.ticker === actual ? " actual" : ""}` }, icono(perdio ? "no" : "ok"), h("span", { class: "quien" }, empresa(x.ticker).nombre),
      h("b", {}, f.plata(x.valor)), h("span", { class: "oculto" }, perdio ? "perdió contra la inflación" : "le ganó a la inflación"),
      h("div", { class: "pista", "aria-hidden": "true" }, ubicar(h("i", {}), { width: `${x.valor / max * 100}%` }), ubicar(h("em", {}), { left: `${monto / max * 100}%` })));
  }));
}

/** Cambia las opciones solo si son otras, para no cerrarle la lista a quien la tiene abierta. */
function opciones(s: HTMLSelectElement, lista: [valor: string, texto: string][], elegida: string) {
  if (lista.map((x) => x[0]).join() !== [...s.options].map((o) => o.value).join()) s.replaceChildren(...lista.map(([v, t]) => new Option(t, v)));
  s.value = elegida;
}
const juntas = new Intl.ListFormat("es-AR");

/** Qué habría pasado comprando el mes elegido. `propio`: se usó el último precio de la lista, que no trae fecha. null si lleva muy poco en la bolsa. */
export function compra(c: Contexto) {
  const u = c.ultimos, { cer, dolar, tasa } = u ?? c.precios, propio = u?.precios[c.empresa.ticker], serie = u && propio ? conUltimo(c.precios.serie, u.dia, propio) : c.precios.serie;
  const hasta = u && propio ? u.dia : [serie, cer, dolar].map((s) => s.fechas.at(-1)!).sort()[0]!, inicios = comienzos(serie.fechas, hasta).filter((d) => d <= c.copia.hasta);
  if (!inicios.length) return null;
  const desde = inicios.find((d) => d.slice(0, 7) >= c.desde) ?? inicios.at(-1)!, x = esperar(serie, cer, dolar, desde, hasta)!;
  // Cuántas veces se multiplicó sumando los dividendos. null si no encontramos ninguno y tampoco sabemos que no haya pagado
  const reparto = repartio(CNV.dividendos[c.empresa.ticker], x.desde, x.hasta, serie.cierres.at(-1)!, cer), con = seSuma(reparto) ? x.accion * reinvertido(reparto.pagos, serie) : null, ccl = cuantoElDolar(CNV.ccl, x.desde, x.hasta);
  return { propio: !!propio, serie, cer, dolar, tasa, hasta, inicios, desde, x, plazo: plazoFijo(tasa, x.desde, x.hasta), reparto, con, enDolares: con && ccl ? con / ccl - 1 : null };
}
/** Cuándo se consultó la lista de últimos precios, y qué quiere decir. */
export const consultado = (u: Ultimos) => `el último precio que informaba data912 el ${f.momento(u.hora)}, que puede ser de ese día o del último día de bolsa`;

/** Lo mismo que «hoy tendrías», con los dividendos. Falta si no encontramos ninguno. */
function conDividendos({ x, reparto, con, enDolares }: NonNullable<ReturnType<typeof compra>>, monto: number): string {
  if (con === null) return `La acción no cuenta los dividendos, la parte de la ganancia que algunas empresas reparten. No los sumamos porque no pudimos confirmar los de ese tiempo: ${reparto.motivo}. Si pagó, le habría ido algo mejor.`;
  if (!reparto.pagos.length) return "La acción no pagó dividendos en plata en ese tiempo, así que no falta sumar nada.";
  const real = con / x.inflacion - 1, piso = reparto.piso ? "al menos " : "";
  return `La acción no cuenta los dividendos, la parte de la ganancia que algunas empresas reparten. Si los usabas para comprar más acciones, hoy tendrías ${piso}${f.plata(monto * con)}. Contra la inflación, es un cambio de ${piso}${f.pct(redondo(real))}${enDolares === null ? "" : `; en dólares de la bolsa, de ${piso}${f.pct(redondo(enDolares))}`}.${piso ? ` Puede faltar algún pago: ${reparto.motivo}.` : ""}`;
}
export function seccionEsperar(alElegir: (mes: string) => void): Seccion {
  const titular = h("h2", { id: "t-esperar", "aria-live": "polite" }), cuerpo = h("div", {}), cuantas = h("h3", {}), lista = h("div", {}), faltaron = h("p", { class: "error", role: "status" }), panel = plegable(cuantas, lista, faltaron), nota = h("p", { class: "nota" });
  let traer: Contexto["completar"] | null = null;
  const sumar = boton("", () => {
    sumar.disabled = true;
    faltaron.replaceChildren();
    // El botón se va al terminar: el foco vuelve al título de la lista
    traer!().then(() => panel.querySelector("summary")!.focus(), () => faltaron.replaceChildren("No pudimos traer las otras empresas. Probá de nuevo.")).finally(() => { sumar.disabled = false; });
  }, "secundario");
  panel.append(sumar);
  const selMes = h("select", { id: "desde-mes", "aria-label": "Mes de la compra" }) as HTMLSelectElement, selAnio = h("select", { id: "desde-anio", "aria-label": "Año de la compra" }) as HTMLSelectElement;
  for (const s of [selMes, selAnio]) s.addEventListener("change", () => alElegir(`${selAnio.value}-${selMes.value}`));
  const nodo = h("section", { class: "seccion ancho", id: "esperar", "aria-labelledby": "t-esperar" }, titular,
    h("div", { class: "desde" }, h("span", {}, "Si compraba en"), selMes, selAnio), cuerpo,
    h("div", { class: "detalles" }, panel, plegable("Qué cuenta y qué no", h("ul", { class: "puntos" },
      h("li", {}, "Compara el primer día de bolsa del mes elegido con el último precio que tenemos. No cuenta comisiones ni impuestos."),
      h("li", {}, "El plazo fijo usa la tasa promedio que los bancos les pagaron a las personas, según el Banco Central. Cada 30 días se renueva todo, con los intereses, a la tasa de ese día. El último se cuenta por los días que pasaron. La tasa junta plazos fijos de distinta duración."),
      h("li", {}, "La inflación sale del CER, un índice oficial que publica el Banco Central. Entre 2007 y 2015 la inflación oficial fue muy cuestionada por marcar menos que otras mediciones: en compras de esos años, ganarle era más fácil de lo que parece."),
      h("li", {}, "El dólar es el oficial para el público que informa el Banco Central, desde junio de 2010. No suma lo que esos dólares podrían haber rendido."),
      h("li", {}, "Son empresas que hoy siguen en la bolsa. Las que quebraron o se fueron no están, y eso hace ver la historia mejor de lo que fue.")))), nota);

  function pintar(c: Contexto) {
    const u = c.ultimos, hecha = compra(c);
    if (!hecha) {
      titular.replaceChildren(h("span", { class: "pregunta" }, "¿Y si hubiera comprado y esperado?"), ` ${c.empresa.nombre} lleva muy poco tiempo en la bolsa para saberlo.`);
      for (const x of [cuerpo, cuantas, lista, nota]) x.replaceChildren();
      panel.hidden = true;
      return;
    }
    const { propio, serie, cer, dolar, tasa, hasta, inicios, desde, x, plazo } = hecha;
    panel.hidden = false;
    const anios = [...new Set(inicios.map((d) => d.slice(0, 4)))];
    opciones(selAnio, anios.map((a) => [a, a]), desde.slice(0, 4));
    opciones(selMes, inicios.filter((d) => d.startsWith(desde.slice(0, 4))).map((d) => [d.slice(5, 7), f.nombreMes(Number(d.slice(5, 7)))]), desde.slice(5, 7));

    titular.replaceChildren(h("span", { class: "pregunta" }, "¿Y si hubiera comprado y esperado?"), ` ${veredicto(c.empresa.nombre, x.accion / x.inflacion, plazo && plazo / x.inflacion)}`);
    const p = perdidas(serie, cer, hasta);
    const viejo = f.avisoViejo(x.hasta);
    cuerpo.replaceChildren(...(viejo ? [h("p", { class: "aviso" }, viejo)] : []),
      h("p", { class: "guia" }, "De mayor a menor. Lo que quedó debajo de la inflación, perdió contra ella."),
      barras([{ clase: "accion", rotulo: `${c.empresa.nombre}: hoy tendrías`, valor: c.monto * x.accion }, { clase: "inflacion", rotulo: "Inflación: para comprar lo mismo que entonces, hoy hacen falta", valor: c.monto * x.inflacion },
        ...(plazo ? [{ clase: "plazo", rotulo: "Plazo fijo renovado cada 30 días: hoy tendrías", valor: c.monto * plazo }] : []),
        ...(x.dolar ? [{ clase: "dolar", rotulo: "Dólares al precio oficial: hoy tendrías", valor: c.monto * x.dolar }] : [])]),
      h("p", { class: "bajada" }, `Tener muchos más pesos no alcanza, porque todo aumentó. En poder de compra, los ${f.monto(c.monto)} que ponías en ${c.empresa.nombre} en ${f.mes(desde)} hoy serían ${f.plata(c.monto * x.accion / x.inflacion)}.`),
      h("p", { class: "aviso" }, h("strong", {}, "Ojo: la comparación es despareja. "), `El plazo fijo cuenta los intereses. ${conDividendos(hecha, c.monto)}`),
      h("p", {}, plazo ? "La tasa del plazo fijo es un promedio: cada banco paga distinto. " : x.desde < tasa.fechas[0]! ? "El plazo fijo no aparece porque el Banco Central publica esa tasa para personas desde enero de 2010. " : "El plazo fijo no aparece porque no pudimos traer la tasa de estos días del Banco Central. ",
        x.dolar ? "Durante el cepo, cuando comprar dólares estaba limitado, no cualquiera conseguía el dólar oficial." : "El dólar oficial no aparece porque el Banco Central publica ese dato desde junio de 2010."),
      h("p", { class: "aviso" }, h("strong", {}, "El momento cambia todo. "), `Probamos comprar ${c.empresa.nombre} al empezar cada mes desde ${f.mes(inicios[0]!)}. De ${p.total} comienzos, en ${p.perdio} hoy estarías perdiendo contra la inflación.`));

    const otrasMas = c.copia.mas.filter((t) => !c.copia.series[t]).length;
    traer = c.completar;
    sumar.hidden = !otrasMas;
    sumar.replaceChildren(`Sumar las otras ${otrasMas} empresas`);
    // Las demás salen de la copia, con el último precio si llegó y se pudo comprobar
    // Si la copia quedó muy atrás, la elegida también se mira hasta ese día: así todas tienen las mismas fechas
    const juntasHasta = u || c.copia.hasta >= sumarDias(x.hasta, -7) ? null : c.copia.hasta;
    const otras = Object.entries(c.copia.series).flatMap(([t, s]) => {
      const propia = t === c.empresa.ticker, p = u?.precios[t], y = s.fechas[0]!.slice(0, 7) > desde.slice(0, 7) ? null : propia && !juntasHasta ? x : u && p ? esperar(conUltimo(s, u.dia, p), cer, dolar, desde, u.dia) : esperar(s, c.copia.cer, c.copia.dolar, desde, c.copia.hasta);
      return y ? [{ ticker: t, valor: c.monto * y.accion / y.inflacion }] : [];
    }).sort((a, b) => a.valor - b.valor), perdieron = otras.filter((o) => o.valor < c.monto).length, faltan = Object.keys(c.copia.series).length - otras.length;
    cuantas.replaceChildren(`De ${otras.length} empresas, ${perdieron === 0 ? "ninguna perdió" : perdieron === 1 ? "1 perdió" : `${perdieron} perdieron`} contra la inflación${juntasHasta ? ` hasta ${f.mes(juntasHasta)}` : ""}. Ver cada una`);
    lista.replaceChildren(h("p", {}, `Así quedaría el poder de compra de ${f.monto(c.monto)} puestos en cada una en ${f.mes(desde)}${juntasHasta ? `, al ${f.dia(juntasHasta)}` : ""}. La línea marca ${f.monto(c.monto)}: a la izquierda, se perdió.`), todas(otras, c.monto, c.empresa.ticker));
    const consulta = u && consultado(u);
    const quedan = (que: string, porque: string) => {
      const t = otras.filter((o) => u?.afuera[o.ticker] === que).map((o) => `${empresa(o.ticker).nombre} (${f.dia(o.ticker === c.empresa.ticker ? x.hasta : c.copia.hasta)})`);
      return t.length ? ` Con un precio anterior: ${juntas.format(t)}, porque ${porque}.` : "";
    };
    nota.replaceChildren(`Comprando el ${f.dia(x.desde)} y mirando ${propio ? consulta : `el ${f.dia(x.hasta)}`}.`,
      u ? `${propio ? "" : ` Las otras empresas, con ${consulta}.`}${quedan("sin precio", "el nuevo no llegó bien")}${quedan("salto", "el nuevo cambió mucho más que el de las demás y no sabemos por qué")}`
        : `${c.copia.hasta < hasta && otras.length > 1 ? ` Las otras empresas, con precios al ${f.dia(c.copia.hasta)}.` : ""}${c.motivo ? ` No usamos los últimos precios de todas: ${c.motivo}.` : ""}`,
      faltan ? ` ${faltan === 1 ? "Falta 1 empresa que todavía no estaba" : `Faltan ${faltan} empresas que todavía no estaban`} en la bolsa.` : "");
  }
  return { nodo, pintar };
}
