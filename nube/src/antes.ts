/** La misma máquina, medida mal y medida bien. */
import { h, plegable, tabla } from "./dom.ts";
import * as f from "./formato.ts";
import { pendiente } from "./grafico.ts";
import { nombrePlazo, plazosMedidos } from "./informe.ts";
import type { PlazoViejo, Resultado } from "./resultado.ts";

export function vistaAntes(r: Resultado): HTMLElement | null {
  const filas = plazosMedidos(r.informe).flatMap((k) => {
    const v = r.metodo_viejo[k as PlazoViejo], z = r.informe.horizontes[k];
    return v && z.modelo.accuracy_pct !== null ? [{ nombre: nombrePlazo(z), antes: v.aciertos_pct, ahora: z.modelo.accuracy_pct, v, z }] : [];
  });
  if (!filas.length) return null;
  const bajo = filas.every((x) => x.ahora < x.antes);
  return h("section", { class: "seccion correccion", id: "correccion", "aria-labelledby": "t-correccion" },
    h("div", {}, h("h2", { id: "t-correccion" }, bajo ? "Antes sacaba mejor nota. Hacía trampa." : "La nota de antes no valía. Hacía trampa."),
      h("p", {}, "La primera versión de este proyecto se tomaba examen con las mismas fechas que había estudiado. Ahora se mide en fechas nuevas."),
      h("p", {}, "Estos precios se inventaron al azar, así que no hay nada que adivinar: la nota honesta es la de la derecha."),
      plegable("Ver las dos mediciones", tabla("Mismos precios y mismo tipo de modelo", ["Medida", "Antes", "Ahora"], filas.flatMap(({ nombre, v, z }) => [
        [`Aciertos, ${nombre}`, f.pct(v.aciertos_pct, false), f.pct(z.modelo.accuracy_pct, false)],
        [`Diciendo siempre «sube», ${nombre}`, "no se comparaba", f.pct(z.siempre_sube_accuracy_pct, false)],
        [`Error medio, ${nombre}`, `${f.puntos(v.error_medio_pp, false)} puntos`, z.error_medio_pp === null ? f.SIN_DATO : `${f.puntos(z.error_medio_pp, false)} puntos`],
        [`Sharpe, ${nombre}`, f.decimal(v.sharpe), f.decimal(z.modelo.sharpe)],
      ])), h("p", { class: "nota" }, "El Sharpe compara ganancia con sobresaltos: más alto es mejor. El viejo contaba miles de operaciones superpuestas, sin comisiones. Este «antes» reproduce solo la forma de medir; la versión original tenía además otros errores en los datos."))),
    h("figure", {}, h("figcaption", {}, "Veces que acertó si el precio subía o bajaba"), pendiente(filas, ["Antes", "Ahora"])));
}
