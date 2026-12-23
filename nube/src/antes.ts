/** «Antes / Después»: la misma máquina, medida mal y medida bien. */
import { h, insignia, tabla } from "./dom.ts";
import * as f from "./formato.ts";
import type { PlazoViejo, Resultado } from "./resultado.ts";

const PLAZO: Record<PlazoViejo, string> = { "2w": "2 semanas", "1m": "1 mes" };
let elegido: "antes" | "despues" = "antes";

export function vistaAntes(r: Resultado): HTMLElement {
  const zona = h("div", { "aria-live": "polite" });
  const claves = (Object.keys(PLAZO) as PlazoViejo[]).filter((k) => r.metodo_viejo[k] && r.informe.horizontes[k].evaluable);
  const pintar = () => zona.replaceChildren(...contenido(r, claves));
  const opcion = (v: typeof elegido, texto: string) => {
    const radio = h("input", { type: "radio", name: "metodo", value: v, ...(v === elegido ? { checked: "" } : {}) });
    radio.addEventListener("change", () => { elegido = v; pintar(); });
    return h("label", {}, radio, h("span", {}, texto));
  };
  pintar();
  return h("section", { id: "antes", "aria-labelledby": "t-antes" }, h("h2", { id: "t-antes" }, "El error que tenía este proyecto"),
    h("p", {}, "La primera versión le tomaba examen al modelo con las mismas preguntas que había estudiado, y las notas salían infladas. Ahora se lo examina con fechas que nunca vio, se le cobran comisiones y se lo compara con comprar y esperar. Como estos precios son inventados al azar, no hay nada que adivinar: la nota honesta es la segunda."),
    h("fieldset", { class: "segmentos" }, h("legend", { class: "oculto" }, "Forma de medir"), opcion("antes", "Antes"), opcion("despues", "Después")), zona);
}

function contenido(r: Resultado, claves: PlazoViejo[]): HTMLElement[] {
  const antes = elegido === "antes";
  return [
    h("p", { class: "estado" }, antes ? insignia("mal", "Medido con datos que ya había visto") : insignia("bien", "Medido con fechas que nunca vio")),
    h("div", { class: "grilla" }, ...claves.map((k) => {
      const v = r.metodo_viejo[k]!, z = r.informe.horizontes[k];
      return h("article", { class: "tarjeta" }, h("h3", {}, PLAZO[k]),
        h("p", { class: "cifra" }, f.pct(antes ? v.aciertos_pct : z.modelo.accuracy_pct, false)), h("p", {}, "de aciertos sobre si el precio subía o bajaba"),
        h("p", { class: "nota" }, antes ? "El informe viejo mostraba este número sin compararlo con nada."
          : `Decir siempre «sube» acertaba ${f.pct(z.siempre_sube_accuracy_pct, false)}. Con comisiones, el modelo rindió ${f.pct(z.modelo.retorno_pct)} y comprar y esperar ${f.pct(z.comprar_y_mantener.retorno_pct)}.`));
    })),
    h("details", { class: "tarjeta" }, h("summary", {}, "Ver las dos mediciones juntas"),
      tabla("Mismos precios, mismo tipo de modelo", ["Medida", "Antes", "Después"], claves.flatMap((k) => {
        const v = r.metodo_viejo[k]!, z = r.informe.horizontes[k];
        return [
          [`Aciertos, ${PLAZO[k]}`, f.pct(v.aciertos_pct, false), f.pct(z.modelo.accuracy_pct, false)],
          [`Error medio, ${PLAZO[k]}`, `${f.puntos(v.error_medio_pp, false)} puntos`, z.error_medio_pp === null ? f.SIN_DATO : `${f.puntos(z.error_medio_pp, false)} puntos`],
          [`Sharpe, ${PLAZO[k]}`, f.decimal(v.sharpe), f.decimal(z.modelo.sharpe)],
        ];
      })),
      h("p", { class: "nota" }, "El Sharpe compara ganancia con sobresaltos: más alto es mejor. El viejo contaba miles de operaciones superpuestas, sin comisiones, y por eso se disparaba. Este «antes» reproduce solo la forma de medir; la versión original tenía además otros errores en los datos.")),
  ];
}
