/** 5. ¿Entonces qué hago? Ideas generales: no nombra acciones para comprar, productos ni momentos. */
import { peorCaida } from "./cuentas.ts";
import type { Contexto, Seccion } from "./contexto.ts";
import { h } from "./dom.ts";
import * as f from "./formato.ts";

/** El supuesto de EvaluationConfig en config.py: 0,6 % en cada compra y en cada venta. */
export const COMISION = 0.006;
export function seccionIdeas(): Seccion {
  const urgente = h("p", {}), comision = h("p", {});
  const idea = (titulo: string, ...texto: (string | HTMLElement)[]) => h("li", {}, h("h3", {}, titulo), ...texto.map((t) => (typeof t === "string" ? h("p", {}, t) : t)));
  const nodo = h("section", { class: "seccion ancho", id: "ideas", "aria-labelledby": "t-ideas" },
    h("h2", { id: "t-ideas" }, h("span", { class: "pregunta" }, "¿Entonces qué hago?"), " Cuidate de lo que sí depende de vos."),
    h("ul", { class: "ideas" },
      idea("No pongas plata que vas a necesitar pronto", urgente),
      idea("No pongas todo en una sola empresa", "Si a esa le va mal, te va mal a vos. Repartir ayuda con eso, pero no con las caídas de todo el mercado: el 12 de agosto de 2019 bajaron las 16 empresas el mismo día."),
      idea("Pensá en años, no en semanas", "En pocas semanas el resultado depende mucho de la suerte. Esperar años tampoco asegura nada: también así se puede perder contra la inflación."),
      idea("Fijate cuánto te cobran", comision),
      idea("Desconfiá de quien te asegura una ganancia", "Si alguien supiera qué va a subir, no necesitaría tu plata.")),
    h("p", { class: "nota" }, "Son ideas generales, no un consejo para tu caso. Esta página no recomienda comprar ni vender nada."));
  function pintar(c: Contexto) {
    const { fechas, cierres } = c.precios.serie, x = peorCaida(cierres);
    urgente.replaceChildren(x ? `Si la necesitás justo después de una caída, vendés perdiendo. Quien compró ${c.empresa.nombre} justo antes de su peor caída ${x.vuelta === null ? "todavía no recuperó lo que puso" : `tardó ${f.lapso(fechas[x.pico]!, fechas[x.vuelta]!)} en recuperar los pesos que puso`}.` : "Si la necesitás justo después de una caída, vendés perdiendo.");
    comision.replaceChildren(`Se paga al comprar y al vender. Por ejemplo, con ${f.pct(COMISION * 100)} cada vez, entrar y salir una vez por mes durante un año deja ${f.monto(c.monto)} en ${f.plata(c.monto * (1 - COMISION) ** 24)}, aunque el precio no se mueva.`);
  }
  return { nodo, pintar };
}
