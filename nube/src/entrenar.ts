/** Botón «Entrenar modelo» de la demo. */
import { correr, DESCARGA_MB, falta, pocaMemoria, selectorIntentos } from "./corrida.ts";
import { aviso, boton, h } from "./dom.ts";
import { leerResultado, type Resultado } from "./resultado.ts";

export function panelEntrenar(alTerminar: (r: Resultado, segundos: number) => void): HTMLElement {
  const panel = h("div", { class: "tarjeta entrenar" });
  let intentos = 5;

  function reposo(...arriba: (Node | null)[]) {
    const motivo = falta();
    const b = boton("Entrenar modelo", empezar);
    b.disabled = motivo !== null;
    panel.replaceChildren(h("h2", {}, "Entrenalo vos, en este navegador"),
      h("p", {}, "Corre el mismo código Python del proyecto en tu equipo. Los datos no salen de acá."),
      h("div", { role: "status" }, ...arriba.filter((x) => x !== null)),
      motivo ? aviso("alerta", motivo) : h("div", { class: "acciones" }, b, selectorIntentos("intentos", intentos, (n) => { intentos = n; })),
      h("p", { class: "nota" }, `La primera vez descarga unos ${DESCARGA_MB} MB; mejor con wifi. En una computadora de escritorio el rápido tardó unos 40 segundos y el completo, menos de 2 minutos; en un teléfono puede tardar bastante más.`),
      !motivo && pocaMemoria() ? aviso("alerta", "Este equipo tiene poca memoria: puede que no alcance.") : "");
  }

  function empezar() {
    correr(panel, intentos, {
      listo(json, segundos) {
        const r = leerResultado(JSON.parse(json));
        reposo(aviso("info", h("strong", {}, "Listo. "), `Se entrenó en ${segundos} s. Los resultados de abajo son de tu navegador.`));
        alTerminar(r, segundos);
      },
      falla: (t) => reposo(aviso("error", h("strong", {}, "No se pudo entrenar. "), t)),
      cancelada: () => { reposo(aviso("info", "Entrenamiento cancelado.")); panel.querySelector("button")?.focus(); },
    });
  }

  reposo();
  return panel;
}
