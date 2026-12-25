/** «¿Qué dicen los datos?»: las señales de lo elegido, la lectura directa y los antecedentes. */
import { h, icono, plegable } from "./dom.ts";
import * as f from "./formato.ts";
import { de, REGLAS, titularSenales, type Senal } from "./senales.ts";

const VISTA = { "en contra": ["contra", "no", "En contra"], "a favor": ["favor", "ok", "A favor"], neutra: ["neutra", "duda", "Ni a favor ni en contra"] } as const;
const lista = (s: readonly Senal[], lado: Senal["lado"]) => { const [clase, dibujo, dicho] = VISTA[lado]; return h("ul", { class: `senales ${clase}`, "aria-label": dicho }, ...s.map((x) => h("li", {}, icono(dibujo), h("div", {}, h("strong", {}, `${x.senal}. `), `${x.dato.slice(0, 1).toUpperCase()}${x.dato.slice(1)}.`, h("small", {}, `${x.periodo}. ${x.porque}`))))); };
export function seccionSenales(id: string, reglas: readonly [string, string][] = REGLAS) {
  const t = `t-${id}`, titular = h("h2", { id: t }), cuerpo = h("div", {}), nodo = h("section", { class: "seccion ancho", id, "aria-labelledby": t }, titular, cuerpo, h("div", { class: "detalles" }, plegable("Con qué reglas se arman las señales", h("ul", { class: "puntos" },
    ...reglas.map(([a, b]) => h("li", {}, h("strong", {}, `${a}. `), b)), h("li", {}, "Son las mismas reglas para todos. Varias miran el precio de distinta forma, así que contarlas no es ponerle una nota.")))));
  return {
    nodo,
    /** `antecedentes`: qué pasó las otras veces, en palabras; vacío si no corresponde. */
    pintar(senales: readonly Senal[], antecedentes: readonly string[]) {
      titular.replaceChildren(h("span", { class: "pregunta" }, "¿Qué dicen los datos?"), ` ${titularSenales(senales)}`);
      const c = de(senales, "en contra"), a = de(senales, "a favor"), n = de(senales, "neutra");
      cuerpo.replaceChildren(...(c.length ? [h("h3", {}, "En contra"), lista(c, "en contra")] : []), ...(a.length ? [h("h3", {}, "A favor"), lista(a, "a favor")] : []), ...(n.length ? [plegable(`Lo que no inclina para ningún lado (${f.entero(n.length)})`, lista(n, "neutra"))] : []),
        ...(antecedentes.length ? [h("h3", {}, "¿Va a subir o a bajar?"), ...antecedentes.map((x) => h("p", {}, x)), h("p", { class: "nota" }, "Son veces contadas en el pasado, no un pronóstico. Solo están las empresas que siguen en la bolsa: con las que quebraron, daría peor.")] : []),
        h("p", { class: "aviso" }, h("strong", {}, "La página no te dice qué hacer. "), "Junta los datos que más pesan, también los malos. Lo que conviene depende de para qué es la plata y de cuándo la vas a necesitar."));
    },
  };
}
