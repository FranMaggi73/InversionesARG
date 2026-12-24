/** Apartado CEDEARs: cuánto tendría hoy quien compró, y qué parte la hizo la empresa y qué parte el dólar. */
import "./estilo.css";
import { irAlAnalisis, PERIODOS, vistaAnalisis } from "../analisis.ts";
import { seccionCaida } from "../caida.ts";
import type { Contexto } from "../contexto.ts";
import { comienzos, esperar, peorCaida, plazoFijo, sumarDias, valorAl } from "../cuentas.ts";
import { banda, barra, boton, esperando, h, plegable, selector } from "../dom.ts";
import * as f from "../formato.ts";
import { bloqueIA } from "../ia.ts";
import { irA } from "../rutas.ts";
import { conUltimo } from "../ultimos.ts";
import { analizar } from "./analisis.ts";
import { bajarCopia, copiaVieja, type Copia } from "./copia.ts";
import URL_COPIA from "./copia/cedears.json?url";
import { caidaEnDolares, ficha, type Vista } from "./ia.ts";
import { CEDEARS, cedear, type Cedear } from "./lista.ts";
import { guardados, pedirNuevos } from "./precios.ts";
import { respuesta, separar } from "./separar.ts";

const COMIENZO = "AAPL", ANIOS = 5;
const enlace = (texto: string, href: string) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, texto);
const veces = (v: number) => (v >= 1.995 ? `se multiplicó por ${v.toLocaleString("es-AR", { maximumFractionDigits: 1 })}` : Math.abs(v - 1) < 0.0005 ? "quedó igual" : `${v > 1 ? "subió" : "bajó"} ${f.pct(Math.abs(v - 1) * 100)}`);
const barras = (filas: [clase: string, rotulo: string, valor: number][]) => {
  const max = Math.max(...filas.map((x) => x[2]));
  return h("div", { class: "barras" }, ...filas.map(([clase, rotulo, v]) => barra(clase, rotulo, f.plata(v), v / max)));
};
function opciones(s: HTMLSelectElement, lista: [string, string][], elegida: string) {
  if (lista.map((x) => x[0]).join() !== [...s.options].map((o) => o.value).join()) s.replaceChildren(...lista.map(([v, t]) => new Option(t, v)));
  s.value = elegida;
}

function seccionSeparar() {
  const titular = h("h2", { id: "t-cedears-separar", "aria-live": "polite" }), cuerpo = h("div", {});
  const nodo = h("section", { class: "seccion ancho", id: "cedears-separar", "aria-labelledby": "t-cedears-separar" }, titular, cuerpo, h("div", { class: "detalles" }, plegable("Cómo separamos las dos partes", h("ul", { class: "puntos" },
    h("li", {}, "El precio de un CEDEAR en pesos es el de la acción en dólares, por el valor del dólar. Dividimos lo que cambió en pesos por lo que cambió el dólar, y lo que queda es lo que hizo la empresa."),
    h("li", {}, "Usamos el dólar de la bolsa, al que también llaman «contado con liquidación» o CCL. No tiene un precio oficial. Lo calculamos comparando 12 CEDEARs con el precio de sus acciones en Estados Unidos, y tomamos el del medio. El de los últimos días sale de comparar los mismos papeles en pesos y en dólares."),
    h("li", {}, "Lo comprobamos contra el precio de cada acción en Estados Unidos: la parte de la empresa suele dar igual, con una diferencia de alrededor de 1 %. En días muy movidos puede ser mayor.")))));
  function pintar({ que, monto, x, dolares }: Vista) {
    const p = separar(x.accion, x.dolar!), real = x.dolar! / x.inflacion;
    titular.replaceChildren(h("span", { class: "pregunta" }, `¿Subió ${que.nombre} o subió el dólar?`), ` ${respuesta(que.nombre, p)}`);
    cuerpo.replaceChildren(
      h("p", { class: "bajada" }, `Desde ${f.mes(x.desde)}, ${que.nombre} ${veces(p.empresa)} en dólares. El dólar de la bolsa pasó de ${f.monto(dolares[0])} a ${f.monto(dolares[1])}: ${veces(p.dolar)}.`),
      h("p", { class: "guia" }, `Qué habría pasado con tus ${f.monto(monto)}:`),
      barras([["accion", `Si solo se movía ${que.nombre}, y el dólar no`, monto * p.empresa], ["dolar", `Si solo se movía el dólar, y ${que.nombre} no`, monto * p.dolar], ["varias", "Lo que pasó: se movieron los dos", monto * p.total]]),
      h("p", {}, "Las dos partes no se suman: se multiplican."),
      h("p", { class: "aviso" }, h("strong", {}, "Que suba el dólar no siempre es ganar. "), Math.abs(Math.log(real)) < 0.03 ? "En ese tiempo el dólar de la bolsa subió casi lo mismo que los precios de acá." : real < 1 ? `En ese tiempo subió menos que los precios de acá: quien guardó esos dólares hoy compra ${f.pct((1 - real) * 100)} menos cosas.` : `En ese tiempo subió más que los precios de acá: quien guardó esos dólares hoy compra ${f.pct((real - 1) * 100)} más cosas.`));
  }
  return { nodo, pintar };
}

function seccionQueEs() {
  const cuerpo = h("div", {});
  const nodo = h("section", { class: "seccion ancho", id: "cedears-que-es", "aria-labelledby": "t-cedears-que-es" },
    h("h2", { id: "t-cedears-que-es" }, h("span", { class: "pregunta" }, "¿Qué es un CEDEAR?"), " Una parte de una acción de afuera, comprada en pesos."), cuerpo,
    h("ul", { class: "cedears-riesgos" },
      h("li", {}, h("h3", {}, "Puede bajar la empresa"), h("p", {}, "Si le va mal, el CEDEAR baja aunque el dólar no se mueva.")),
      h("li", {}, h("h3", {}, "Puede bajar el dólar"), h("p", {}, "Si baja el dólar de la bolsa, perdés pesos aunque la empresa esté igual.")),
      h("li", {}, h("h3", {}, "Puede costar vender"), h("p", {}, "Hay CEDEARs con pocas operaciones por día. Para salir rápido, quizás tengas que aceptar menos plata."))),
    h("div", { class: "detalles" }, plegable("Qué cuenta y qué no", h("ul", { class: "puntos" },
      h("li", {}, "No cuenta dividendos, que son la parte de la ganancia que algunas empresas reparten. Con ellos, a quien compró le habría ido algo mejor. Tampoco cuenta comisiones, impuestos ni las partes que una empresa separó y repartió, como hizo IBM en 2021."),
      h("li", {}, "Compara el primer día de bolsa del mes elegido con el último precio que tenemos."),
      h("li", {}, "Elegimos los 20 que más plata movieron entre diciembre de 2025 y diciembre de 2026, de los que tienen al menos tres años de precios. No miramos cómo les fue, pero los más negociados suelen ser los que ya subieron: con otros, la historia podría verse peor."),
      h("li", {}, "A veces cambia cuántos CEDEARs hacen una acción. El precio baja de golpe y quien los tiene recibe más papeles, sin perder nada. Esos cambios están corregidos."),
      h("li", {}, "El plazo fijo usa la tasa promedio que los bancos les pagaron a las personas, renovado cada 30 días con los intereses. La inflación sale del CER, un índice oficial. Los dos son datos del Banco Central. Hasta 2015 la inflación oficial fue muy cuestionada por baja."))),
    plegable("De dónde salen los datos", h("ul", { class: "puntos" },
      h("li", {}, "Precios: ", enlace("data912.com", "https://data912.com"), ", el proyecto gratuito de una persona. No es una fuente oficial."),
      h("li", {}, "Qué es un CEDEAR: ", enlace("BYMA, la bolsa argentina", "https://www.byma.com.ar/productos/productos-financieros/cedears"), ", al 24/12/2026."),
      h("li", {}, "Cuántos hacen una acción: ", enlace("Banco Comafi", "https://www.comafi.com.ar/custodiaglobal/2483-Programas-CEDEARs.note.aspx"), " y, para los fondos, ", enlace("Caja de Valores", "https://cajadevalores.com.ar/Servicios/Cedears"), ", al 24/12/2026.")))));
  function pintar({ que, precio }: Vista) {
    const uno = que.fondo ? "una parte entera del fondo" : `una acción de ${que.nombre}`;
    cuerpo.replaceChildren(
      h("p", { class: "bajada" }, que.proporcion === 1 ? `Un CEDEAR de ${que.nombre} equivale a ${uno}. Cuesta alrededor de ${f.plata(precio)}.` : `Hacen falta ${que.proporcion} CEDEARs de ${que.nombre} para igualar ${uno}. Por eso cada uno cuesta mucho menos: alrededor de ${f.plata(precio)}.`),
      ...(que.fondo ? [h("p", {}, `${que.nombre} no es una empresa. Es un fondo que junta ${que.fondo}. Con un solo papel, la plata queda repartida entre todas.`)] : []),
      h("p", {}, "Se compra y se vende en la bolsa argentina. La acción de verdad queda guardada como respaldo."));
  }
  return { nodo, pintar };
}

function armar(copia: Copia, raiz: HTMLElement) {
  const hay = CEDEARS.filter((c) => copia.series[c.ticker]);
  let ticker = (hay.find((c) => c.ticker === COMIENZO) ?? hay[0]!).ticker, monto = f.MONTO_INICIAL, desde = sumarDias(copia.hasta, -365.25 * ANIOS).slice(0, 7), nuevos = guardados(copia), motivo: string | undefined, buscando = false;

  const campo = h("input", { id: "cedears-monto", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: 20, value: f.entero(monto), "aria-describedby": "cedears-error" }) as HTMLInputElement;
  const error = h("p", { id: "cedears-error", class: "error", role: "status" }), grupo = (rotulo: string, lista: Cedear[]) => h("optgroup", { label: rotulo }, ...lista.map((c) => h("option", { value: c.ticker }, c.fondo ? `${c.nombre} (${c.que.replace("fondo: ", "")})` : `${c.nombre} (${c.que})`)));
  const lista = h("select", { id: "cedears-cual" }, grupo("Empresas", hay.filter((c) => !c.fondo)), grupo("Fondos: muchas empresas en un papel", hay.filter((c) => c.fondo))) as HTMLSelectElement;
  const selMes = h("select", { id: "cedears-mes", "aria-label": "Mes de la compra" }) as HTMLSelectElement, selAnio = h("select", { id: "cedears-anio", "aria-label": "Año de la compra" }) as HTMLSelectElement;
  lista.value = ticker;
  const formulario = h("form", { class: "cedears-elegir", autocomplete: "off" },
    h("div", { class: "campo" }, h("label", { for: "cedears-monto" }, "Si hubiera puesto"), h("div", { class: "con-signo" }, h("span", { "aria-hidden": "true" }, "$"), campo)),
    h("div", { class: "campo cedears-ancho" }, h("label", { for: "cedears-cual" }, "en el CEDEAR de"), lista),
    h("div", { class: "campo" }, h("span", { "aria-hidden": "true" }, "en"), h("div", { class: "cedears-fecha" }, selMes, selAnio)), error);
  const titular = h("h1", { "aria-live": "polite" }), cuerpo = h("div", {}), estado = h("p", { class: "nota estado", role: "status" });
  const partes = seccionSeparar(), caida = seccionCaida(), queEs = seccionQueEs(), enDolares = h("p", { class: "aviso" }), ia = bloqueIA("cedears");
  let anios = "3"; // el período más largo con precios de todos: es la regla para estar en la lista
  const general = vistaAnalisis("cedears", "Todos los CEDEARs, en las mismas fechas.", h("div", { class: "periodo" }, h("span", { "aria-hidden": "true" }, "Mirando"), selector("cedears-periodo", "Cuánto tiempo mirar", PERIODOS, anios, (v) => { anios = v; pintarGeneral(); })));
  const pintarGeneral = () => general.pintar(analizar(copia, nuevos, monto, Number(anios)));
  // Es la misma sección de las acciones, con los nombres de este apartado
  caida.nodo.id = "cedears-caida";
  caida.nodo.setAttribute("aria-labelledby", "t-cedears-caida");
  caida.nodo.querySelector("h2")!.id = "t-cedears-caida";
  caida.nodo.lastElementChild!.before(enDolares);

  function decirEstado(v: Vista) {
    const n = v.nuevos, propio = n?.precios[ticker];
    estado.replaceChildren(propio ? `Precio que informaba data912.com el ${f.momento(n!.hora)}: puede ser de ese día o del último día de bolsa. No es una fuente oficial.`
      : `Precios al ${f.dia(v.x.hasta)}, de data912.com, que no es una fuente oficial.`,
    ...(buscando ? [" Buscando si hay más nuevos…"] : motivo ? [h("strong", {}, ` No pudimos traer los más nuevos: ${motivo}. Esta es la copia que guarda la página. `), boton("Probar de nuevo", traer, "enlace")]
      : n && !propio ? [h("strong", {}, n.afuera[ticker] === "salto" ? ` El más nuevo cambió mucho más que el de los demás y no sabemos por qué, así que no lo usamos.` : " El más nuevo no llegó bien.")] : []));
  }
  function pintar() {
    const que = cedear(ticker), n = nuevos, propio = n?.precios[ticker], serie = n && propio ? conUltimo(copia.series[ticker]!, n.dia, propio) : copia.series[ticker]!;
    const cer = n?.cer ?? copia.cer, tasa = n?.tasa ?? copia.tasa, dolar = n && propio ? conUltimo(copia.dolar, n.dia, n.dolar) : copia.dolar, hasta = n && propio ? n.dia : copia.hasta;
    const inicios = comienzos(serie.fechas, hasta), compra = inicios.find((d) => d.slice(0, 7) >= desde) ?? inicios.at(-1)!, anio = compra.slice(0, 4), x = esperar(serie, cer, dolar, compra, hasta)!;
    opciones(selAnio, [...new Set(inicios.map((d) => d.slice(0, 4)))].map((a) => [a, a]), anio);
    opciones(selMes, inicios.filter((d) => d.startsWith(anio)).map((d) => [d.slice(5, 7), f.nombreMes(Number(d.slice(5, 7)))]), compra.slice(5, 7));
    const vista: Vista = { que, monto, copia, nuevos: n, x, plazo: plazoFijo(tasa, x.desde, x.hasta), precio: serie.cierres.at(-1)!, dolares: [valorAl(dolar, x.desde)!, valorAl(dolar, x.hasta)!] }, real = x.accion / x.inflacion;
    titular.replaceChildren(h("span", { class: "pregunta" }, "¿Cuánto tendría hoy?"), " ", h("span", { class: "b" }, `${f.plata(monto * x.accion)}.`), ` ${Math.abs(real - 1) < 0.03 ? "Casi empata con la inflación" : real > 1 ? "Le ganó a la inflación" : "Perdió contra la inflación"}.`);
    cuerpo.replaceChildren(
      barras(([["accion", `${que.nombre}: hoy tendrías`, monto * x.accion], ["inflacion", "Inflación: para comprar lo mismo que entonces, hoy hacen falta", monto * x.inflacion],
        ...(vista.plazo ? [["plazo", "Plazo fijo renovado cada 30 días: hoy tendrías", monto * vista.plazo]] : []), ["dolar", "Dólares de la bolsa, guardados: hoy tendrías", monto * x.dolar!]] as [string, string, number][]).sort((a, b) => b[2] - a[2])),
      h("p", { class: "bajada" }, `Todo aumentó, así que tener más pesos no alcanza. En poder de compra, tus ${f.monto(monto)} de ${f.mes(x.desde)} hoy serían ${f.plata(monto * real)}.`),
      ...(vista.plazo ? [] : [h("p", { class: "nota" }, "El plazo fijo no aparece porque no pudimos traer la tasa de estos días del Banco Central.")]));
    decirEstado(vista);
    partes.pintar(vista);
    queEs.pintar(vista);
    ia.pintar(ficha(vista, motivo));
    pintarGeneral();
    // La peor caída sale solo de la historia, que tiene fechas
    const historia = copia.series[ticker]!, enPesos = peorCaida(historia.cierres)?.cambio ?? 0, d = caidaEnDolares(copia, ticker);
    caida.pintar({ empresa: { ticker, nombre: que.nombre, rubro: que.que }, monto, precios: { serie: historia, cer: copia.cer, dolar: copia.dolar, tasa: copia.tasa, alDia: true } } as Contexto);
    enDolares.replaceChildren(...(d ? [...(d.cambio < enPesos - 0.01 ? [h("strong", {}, "En pesos no se ve todo. ")] : []), `Medido en dólares, ${que.nombre} llegó a bajar ${f.pct(-d.cambio * 100)}, entre ${f.mes(historia.fechas[d.pico]!)} y ${f.mes(historia.fechas[d.fondo]!)}.`] : []));
  }
  function traer() {
    buscando = true;
    motivo = undefined;
    pintar();
    void pedirNuevos(copia).then((r) => {
      buscando = false;
      if ("motivo" in r) motivo = r.motivo;
      else nuevos = r;
      pintar();
    });
  }

  formulario.addEventListener("submit", (e) => { e.preventDefault(); campo.blur(); });
  lista.addEventListener("change", () => { ticker = lista.value; pintar(); });
  for (const s of [selMes, selAnio]) s.addEventListener("change", () => { desde = `${selAnio.value}-${selMes.value}`; pintar(); });
  campo.addEventListener("input", () => {
    const v = f.leerMonto(campo.value), malo = v === null || v < f.MONTO_MINIMO || v > f.MONTO_MAXIMO;
    monto = v === null || v < f.MONTO_MINIMO ? f.MONTO_INICIAL : Math.min(v, f.MONTO_MAXIMO);
    error.replaceChildren(!malo ? "" : v !== null && v > f.MONTO_MAXIMO ? `El máximo es ${f.monto(f.MONTO_MAXIMO)}. Hacemos la cuenta con eso.`
      : `${v === null ? "Escribí un monto en pesos, solo con números." : `El mínimo es ${f.monto(f.MONTO_MINIMO)}.`} Mientras tanto, la cuenta usa ${f.monto(f.MONTO_INICIAL)}.`);
    campo.setAttribute("aria-invalid", String(malo));
    pintar();
  });
  campo.addEventListener("blur", () => { const v = f.leerMonto(campo.value); if (v !== null) campo.value = f.entero(v); });

  raiz.replaceChildren(h("section", { class: "portada ancho", id: "cedears-hoy" },
    h("p", { class: "entrada" }, "Un CEDEAR es una parte de una acción de afuera, como Apple o Coca-Cola, que se compra acá y en pesos. Elegí uno y mirá cómo le habría ido a tu plata."),
    formulario, titular, cuerpo, estado, ia.nodo, irAlAnalisis("cedears", "Ver todos los CEDEARs juntos: el análisis general")), partes.nodo, caida.nodo, queEs.nodo, general.nodo);
  if (!nuevos && copiaVieja(copia)) traer();
  else pintar();
}

export function crear(): HTMLElement {
  const raiz = h("div", { class: "cedears" });
  const empezar = () => {
    raiz.replaceChildren(h("div", { class: "portada ancho" }, esperando("Abriendo los precios", 4)));
    bajarCopia(new URL(URL_COPIA, document.baseURI).href).then((c) => { armar(c, raiz); irA(raiz); }).catch((e) => {
      console.error(e);
      raiz.replaceChildren(h("div", { class: "portada ancho" }, h("h1", {}, "No pudimos abrir los precios."), banda("mal", h("p", {}, "Revisá la conexión a internet."), boton("Probar de nuevo", empezar))));
    });
  };
  empezar();
  return raiz;
}
