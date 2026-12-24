/** 4. ¿Se puede adivinar? Fija: lo que se midió una sola vez. Explica por qué la página no predice. */
import { h, plegable, tabla, ubicar } from "./dom.ts";
import * as f from "./formato.ts";
import { FECHAS, HISTORICO, MEDIDO_EL, RESULTADOS, VARIANTES, type Medicion } from "./historico.ts";

const fila = (clase: string, quien: string, v: number) => h("div", { class: `barra-h ${clase}` }, h("span", {}, quien), h("b", {}, f.entero(v)),
  h("div", { class: "pista", "aria-hidden": "true" }, ubicar(h("i", {}), { width: `${v}%` })));
const grupo = (m: Medicion) => h("div", { class: "grupo" }, h("h3", {}, m.ruedas === 21 ? "A un mes" : "A dos semanas"), fila("programa", "El programa", m.modelo), fila("sube", "Decir siempre «sube»", m.sube));

export function seccionAdivinar(): HTMLElement {
  const [corto, mes] = HISTORICO;
  return h("section", { class: "seccion ancho adivinar", id: "adivinar", "aria-labelledby": "t-adivinar" },
    h("h2", { id: "t-adivinar" }, h("span", { class: "pregunta" }, "¿Se puede adivinar?"), " Lo probamos y no."),
    h("div", { class: "pares" },
      h("div", {}, h("p", { class: "bajada" }, "Hicimos un programa que estudia los precios viejos para decir si una acción va a subir o bajar. Acertó menos que alguien que dice siempre «sube» sin mirar nada."),
        h("p", {}, `Lo pusimos a prueba ${FECHAS} veces, con precios reales de 2010 a 2024. También intentamos ${VARIANTES} formas de mejorarlo y ninguna alcanzó. Por eso esta página no te dice qué va a pasar.`)),
      h("figure", {}, h("figcaption", {}, "De cada 100 veces, cuántas acertó"), grupo(corto), grupo(mes))),
    h("div", { class: "detalles" }, plegable("Ver los números de la prueba",
      h("p", {}, "El programa usa XGBoost, un método que aprende de ejemplos. Se lo probó solo en fechas que no había visto."),
      tabla("Aciertos del programa", ["", ...HISTORICO.map((m) => `A ${m.plazo}`)], [
        ["El programa acertó", ...HISTORICO.map((m) => f.pct(m.modelo))], ["Decir siempre «sube» acertó", ...HISTORICO.map((m) => f.pct(m.sube))],
        ["Diferencia, en puntos", ...HISTORICO.map((m) => f.puntos(m.diferencia.pp))], ["Margen de error", ...HISTORICO.map((m) => `de ${f.puntos(m.diferencia.min)} a ${f.puntos(m.diferencia.max)}`)]]),
      h("p", {}, "A dos semanas el programa quedó claramente abajo. A un mes, el margen llega justo a cero: esa diferencia podría ser casualidad. En ningún caso ganó."),
      h("p", { class: "nota" }, `Medido el ${f.dia(MEDIDO_EL)}. `, h("a", { href: RESULTADOS, target: "_blank", rel: "noopener noreferrer" }, "Leer el estudio completo")))));
}
