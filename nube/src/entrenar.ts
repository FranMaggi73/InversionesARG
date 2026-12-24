/** Franja «Entrenar el modelo» de la demo. */
import { correr, DESCARGA_MB, falta, pocaMemoria, selectorIntentos } from "./corrida.ts";
import { boton, h } from "./dom.ts";
import { leerResultado, type Resultado } from "./resultado.ts";

export function panelEntrenar(alTerminar: (r: Resultado, segundos: number) => void): HTMLElement {
  const panel = h("div", { class: "ancho" });
  let intentos = 5;

  function reposo(dicho?: HTMLElement) {
    const motivo = falta(), b = boton("Entrenar el modelo", empezar, "grande");
    b.disabled = motivo !== null;
    panel.replaceChildren(h("div", { class: "dice" }, h("h2", {}, "Entrenalo vos, acá mismo"), dicho ?? "",
      h("p", { class: "nota" }, motivo ?? `Corre en tu navegador y los datos no salen de tu equipo. La primera vez baja unos ${DESCARGA_MB} MB. El modo rápido tarda menos de un minuto en una computadora; en un teléfono, bastante más.`),
      !motivo && pocaMemoria() && h("p", {}, "Este equipo tiene poca memoria: puede que no alcance.")),
      ...(motivo ? [] : [selectorIntentos("intentos", intentos, (n) => { intentos = n; })]), b);
    if (dicho) b.focus({ preventScroll: true });
  }

  function empezar() {
    correr(panel, intentos, {
      listo(json, segundos) {
        const r = leerResultado(JSON.parse(json));
        reposo(h("p", { role: "status" }, h("strong", {}, "Listo. "), `Se entrenó en ${segundos} s. Los resultados de esta página ahora son de tu navegador.`));
        alTerminar(r, segundos);
      },
      falla: (t) => reposo(h("div", { class: "banda mal", role: "alert" }, h("p", {}, h("strong", {}, "No se pudo entrenar. "), t))),
      cancelada: () => reposo(h("p", { role: "status" }, "Entrenamiento cancelado.")),
    });
  }

  reposo();
  return panel;
}
