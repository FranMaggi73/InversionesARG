/** «¿Reparte dividendos?», en la ficha: lo que pagó en el período del análisis general, y lo que habría sumado reinvertirlo. */
import { h, plegable, tabla } from "../dom.ts";
import { LIMITES_DIVIDENDOS, periodoDe, porAnioDe, seSuma } from "../dividendos.ts";
import * as f from "../formato.ts";
import type { Fichado } from "../perfiles.ts";
import type { Pago } from "../informes.ts";

/** Con más decimales si es menos de un peso. */
export const decimalesDe = (v: number) => (v < 1 ? 4 : 2);
export const enPesos = (v: number) => `$\u00a0${new Intl.NumberFormat("es-AR", { minimumFractionDigits: decimalesDe(v), maximumFractionDigits: decimalesDe(v) }).format(v)}`;
export const enQue = (p: Pago) => (p.en === "dólares" ? "en dólares, pasado a pesos" : p.en === "especie" ? "en bonos u otros papeles, pasado a pesos" : "en pesos");
export function seccionDividendos() {
  const titular = h("h2", { id: "t-dividendos" }), cuerpo = h("div", {}), nodo = h("section", { class: "seccion ancho", id: "dividendos", "aria-labelledby": "t-dividendos" }, titular, cuerpo, h("div", { class: "detalles" }, plegable("Qué contamos como dividendo", h("ul", { class: "puntos" }, ...LIMITES_DIVIDENDOS.map((x) => h("li", {}, x))))));
  return {
    nodo,
    pintar({ nombre, propio }: Fichado, anios: number) {
      const r = propio!.reparto, lapso = anios === 1 ? "el último año" : `los últimos ${anios} años`, n = r.pagos.length;
      titular.replaceChildren(h("span", { class: "pregunta" }, "¿Reparte dividendos?"), !seSuma(r) ? ` No pudimos confirmar lo que pagó en ${lapso}.` : n ? ` En ${lapso} pagó ${porAnioDe(r).texto} por año de lo que cuesta hoy.` : ` En ${lapso} no pagó dividendos en plata.`);
      cuerpo.replaceChildren(h("p", { class: "bajada" }, "Los dividendos son la parte de la ganancia que una empresa les paga a sus dueños. Se cobran sin vender la acción."),
        ...(r.confirmado ? [] : [h("p", { class: "aviso" }, h("strong", {}, r.piso ? "Es al menos eso: puede faltar algún pago. " : "Sin confirmar no es cero. "), `El motivo: ${r.motivo}.${r.piso ? " Abajo están los que sí encontramos." : ""}`)]),
        ...(n ? [h("p", { class: "guia" }, `${periodoDe(r)}. ${seSuma(r) ? `Sumados y en plata de hoy, son ${r.piso ? "al menos " : ""}${enPesos(r.total)} por acción. ` : ""}El período es el mismo del análisis general: si lo cambiás ahí, cambia acá.`), h("div", { class: "cuadro pagos", role: "region", tabindex: 0, "aria-label": "Los pagos: la tabla" }, tabla(`Los dividendos de ${nombre}`, ["Día de pago", "Por acción, en pesos de ese día", "Cómo se pagó"], r.pagos.map((p) => [f.dia(p.fecha), enPesos(p.pesos), enQue(p)])))]
          : [h("p", { class: "guia" }, `${periodoDe(r)}. El período es el mismo del análisis general: si lo cambiás ahí, cambia acá.`)]));
    },
  };
}
