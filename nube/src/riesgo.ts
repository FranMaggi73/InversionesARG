/** 1. ¿Qué puede pasar si invierto en esta acción? El formulario y la respuesta. */
import { rango, repartir, volatilidades } from "./cuentas.ts";
import { FUENTE, type Contexto, type Seccion } from "./contexto.ts";
import { h, plegable, tabla } from "./dom.ts";
import * as f from "./formato.ts";
import { FECHAS, RESULTADOS, type Cobertura, type Reparto } from "./historico.ts";

export const enPlazo = (m: Cobertura) => (m.ruedas === 21 ? "En un mes" : "En dos semanas");
const cuantas = (que: string, p: Reparto) => [que, ...[p.abajo, p.adentro, p.arriba].map(f.puntos)];
/** Con menos de esto por día, una venta mediana ya puede mover el precio. Las 16 principales mueven más. */
export const POCA_PLATA = 100_000_000;
const veces = (n: number) => (n === 1 ? "1 vez" : `${n} veces`);

export const seNegociaPoco = (c: Contexto) => { const x = c.copia.plata[c.empresa.ticker]; return x !== undefined && x < POCA_PLATA ? x : null; };
/** Entre qué montos queda la mayoría de las veces. null si hay muy poca historia. */
export function montos(c: Contexto) {
  const vol = volatilidades(c.precios.serie.cierres).at(-1), m = c.prueba.coberturas.find((x) => x.ruedas === c.medicion.ruedas)!;
  if (!vol) return null;
  const r = rango(vol, m.ruedas, c.cuantiles);
  return { m, r, desde: f.plata(c.monto * (1 + r.abajo)), hasta: f.plata(c.monto * (1 + r.arriba)) };
}

/** Diez casilleros: los de los costados son las veces que el precio se salió. */
function diez(m: Cobertura, desde: string, hasta: string): HTMLElement {
  const [abajo, adentro, arriba] = repartir([m.rango.abajo, m.rango.adentro, m.rango.arriba], 10) as [number, number, number];
  const casillas = (n: number, clase: string) => Array.from({ length: n }, () => h("i", { class: clase }));
  return h("div", { class: "diez", role: "img", "aria-label": `De cada 10 veces, ${abajo} terminó con menos de ${desde}, ${adentro} terminaron entre ${desde} y ${hasta}, y ${arriba} terminó con más de ${hasta}.` },
    h("div", { class: "casillas" }, ...casillas(abajo, "abajo"), ...casillas(adentro, "adentro"), ...casillas(arriba, "arriba")),
    h("div", { class: "lados" }, h("span", {}, h("b", {}, veces(abajo)), `menos de ${desde}`), h("span", {}, h("b", {}, veces(adentro)), "entre los dos montos"), h("span", {}, h("b", {}, veces(arriba)), `más de ${hasta}`)));
}

export function seccionRiesgo(formulario: HTMLElement, estado: HTMLElement): Seccion {
  const titular = h("h1", { id: "t-riesgo", "aria-live": "polite" }), respuesta = h("div", { class: "respuesta" }), viejo = h("p", { class: "viejo" }), aviso = h("p", { class: "aviso" }), poco = h("p", { class: "aviso" }), detalle = h("div", {});
  const nodo = h("section", { class: "portada ancho", id: "riesgo", "aria-labelledby": "t-riesgo" },
    h("p", { class: "entrada" }, "Una acción es una parte chiquita de una empresa, y su precio cambia todos los días. Adivinar si va a subir no funciona: ", h("a", { href: "#adivinar" }, "lo probamos"), ". Lo que sí se puede ver es cuánto riesgo tiene. Probá:"),
    formulario, titular, viejo, respuesta, aviso, poco, estado, h("div", { class: "detalles" }, plegable("De dónde salen estos montos", detalle)));

  function pintar(c: Contexto) {
    const x = montos(c), plata = seNegociaPoco(c);
    viejo.replaceChildren(f.avisoViejo(c.precios.serie.fechas.at(-1)!));
    viejo.hidden = !viejo.textContent;
    poco.hidden = plata === null;
    if (plata !== null) poco.replaceChildren(h("strong", {}, "Se negocia poco. "), `Por día, en promedio, entre todos compran y venden unos ${f.plata(plata)} en acciones de ${c.empresa.nombre}${f.esViejo(c.copia.hasta) ? `, con datos de ${f.mes(c.copia.hasta)}` : ""}. Si querés vender rápido o mucho, quizás tengas que aceptar un precio más bajo.`);
    if (!x) {
      titular.replaceChildren(h("span", {}, `${c.empresa.nombre} tiene muy poca historia.`));
      respuesta.replaceChildren(h("p", {}, "Hacen falta unos dos meses de precios para saber cuánto se mueve. Elegí otra empresa."));
      aviso.replaceChildren();
      return;
    }
    const { m, r, desde, hasta } = x;
    titular.replaceChildren(h("span", {}, `${enPlazo(m)}, lo más común es tener`), " ", h("span", { class: "b" }, `entre ${desde} y ${hasta}.`));
    respuesta.replaceChildren(h("p", {}, `Eso si ponés ${f.monto(c.monto)} en ${c.empresa.nombre}. En las pruebas de 2010 a 2024, el resultado quedó entre los dos montos 8 de cada 10 veces. Las otras 2 fue peor o mejor, y nadie sabe cuándo te toca.`), diez(m, desde, hasta));
    aviso.replaceChildren(h("strong", {}, "Ojo: en 2025 y 2026 falló más para abajo. "), `De cada 100 veces, ${f.entero(m.reciente.abajo)} terminaron con menos que el monto más bajo. Lo esperado eran 10.`);
    detalle.replaceChildren(
      h("p", {}, `Miramos cuánto se movió el precio de esta empresa en los últimos tres meses que tenemos. Con eso, y con lo que pasó en los tres años anteriores a ${f.mes(c.copia.hasta)} con ${c.prueba.empresas} empresas, calculamos entre qué montos queda 8 de cada 10 veces. No es un límite ni una promesa.`),
      h("p", {}, `Para ${c.empresa.nombre}, a ${m.plazo} (${m.ruedas} días de bolsa), el cambio va de ${f.pct(r.abajo * 100)} a ${f.pct(r.arriba * 100)}. No cuenta comisiones.`),
      h("p", {}, `Para saber si funciona, lo probamos ${FECHAS} veces con precios de 2010 a 2024, y aparte en 2025 y 2026. Esto pasó:`),
      tabla("Cuántas veces el precio terminó adentro", ["De cada 100 veces", "Por debajo", "Adentro", "Por encima"], [["Lo buscado", "10", "80", "10"],
        ...c.prueba.coberturas.flatMap((x) => [cuantas(`${x.plazo}, 2010 a 2024`, x.rango), cuantas(`${x.plazo}, 2025 y 2026`, x.reciente)])]),
      h("ul", { class: "puntos" },
        h("li", {}, `La prueba junta a ${c.prueba.empresas} empresas. No a todas les fue igual: de 2010 a 2024, a ${m.plazo}, la que menos acertó quedó adentro ${m.entre[0]} de cada 100 veces, y la que más, ${m.entre[1]}.`),
        h("li", {}, "Son empresas que hoy siguen en la bolsa. Las que quebraron o se fueron no están, y eso hace ver la historia mejor de lo que fue."),
        h("li", {}, "No hay plazos más largos porque todavía no pudimos comprobar que el cálculo sirva: hay muy pocos casos."),
        h("li", {}, "Los precios son de ", h("a", { href: FUENTE, target: "_blank", rel: "noopener noreferrer" }, "data912.com"), ", el proyecto gratuito de una persona. No es una fuente oficial y puede tener errores. Sacamos los días con datos rotos y corregimos las divisiones de acciones, como la de YPF en agosto de 2026: cada acción pasó a ser diez y el precio se dividió por diez, sin que nadie perdiera plata."),
        h("li", {}, h("a", { href: RESULTADOS, target: "_blank", rel: "noopener noreferrer" }, "Leer el estudio completo"))));
  }
  return { nodo, pintar };
}
