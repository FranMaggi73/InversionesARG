/** «¿Está cara o barata?», para una acción o para la empresa de un CEDEAR. */
import { h, plegable } from "./dom.ts";
import * as f from "./formato.ts";
import { cerraron, contraElMedio, cuentasViejas, LIMITES_VALOR, renglones, respuestaValor, type Medio, type Valor } from "./valor.ts";

export function seccionValor(id: string) {
  const t = `t-${id}`, titular = h("h2", { id: t }), cuerpo = h("div", {}), nodo = h("section", { class: "seccion ancho", id, "aria-labelledby": t }, titular, cuerpo);
  return {
    nodo,
    /** `como`: con qué se calculó el precio. */
    pintar(nombre: string, v: Valor | null, medio: Medio | null, quienes: string, como: string) {
      const pregunta = h("span", { class: "pregunta" }, "¿Está cara o barata?");
      if (!v) {
        titular.replaceChildren(pregunta, ` De ${nombre} no tenemos sus cuentas.`);
        cuerpo.replaceChildren(h("p", { class: "bajada" }, "Para saberlo hay que comparar el precio con lo que la empresa gana y debe. Usamos los informes que algunas empresas presentan en Estados Unidos, y de esta no hay uno que podamos usar. Eso no dice nada malo de ella."));
        return;
      }
      titular.replaceChildren(pregunta, ` ${respuestaValor(v)}`);
      cuerpo.replaceChildren(
        h("p", { class: "bajada" }, `${contraElMedio(v, medio, quienes)} ${cerraron(v)}`.trim()),
        ...(cuentasViejas(v) ? [h("p", { class: "aviso" }, h("strong", {}, "Son cuentas viejas. "), "Ya tendría que haber un informe más nuevo, y esta página todavía no lo tiene.")] : []),
        h("dl", { class: "referencias valor" }, ...renglones(v).map((r) => h("div", {}, h("dt", {}, r.rotulo, r.palabras ? h("small", {}, r.palabras) : null), h("dd", {}, r.cifra.texto)))),
        h("p", { class: "aviso" }, h("strong", {}, "Barata no quiere decir buena. "), "Muchas veces el precio está bajo porque la gente espera que la empresa gane menos."),
        h("div", { class: "detalles" }, plegable("De dónde sale esto", h("ul", { class: "puntos" },
          h("li", {}, "Del ", h("a", { href: v.c.enlace, target: "_blank", rel: "noopener noreferrer" }, `informe anual de ${nombre}`), ` ante la SEC, el organismo que controla la bolsa de Estados Unidos. Lo presentó el ${f.dia(v.c.presentado)} y está en inglés.`),
          h("li", {}, como), ...LIMITES_VALOR.slice(1).map((x) => h("li", {}, x)), h("li", {}, "Lo que el informe no trae, o no coincide con otro dato del mismo informe, no se muestra.")))));
    },
  };
}
