/** Botón «Entrenar modelo»: descarga, avance, cancelación y errores. */
import motor from "../motor.json";
import { aviso, boton, h } from "./dom.ts";
import { entero } from "./formato.ts";
import type { Mensaje, Pedido } from "./mensajes.ts";
import { leerResultado, type Resultado } from "./resultado.ts";

const PROPIOS = 13_400_000; // Pyodide sin comprimir; por la red viajan unos 6 MB
const DEL_CDN = motor.paquetes.reduce((s, p) => s + p.bytes, 0), RUEDAS = motor.ruedas.reduce((s, p) => s + p.bytes, 0);
const TOTAL = PROPIOS + DEL_CDN + RUEDAS;
export const DESCARGA_MB = Math.round((DEL_CDN + RUEDAS + 6_200_000) / 1e6);
const PLAZO: Record<string, string> = { "2w": "2 semanas", "1m": "1 mes", "6m": "6 meses" };
const SIN_AVANCE_MS = 180_000;

const falta = () => typeof WebAssembly === "undefined" || typeof Worker === "undefined"
  ? "Este navegador no puede correr el modelo. Probá con una versión actual de Chrome, Edge, Firefox o Safari." : null;
const pocaMemoria = () => ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 4;

export function panelEntrenar(alTerminar: (r: Resultado, segundos: number) => void): HTMLElement {
  const panel = h("div", { class: "tarjeta entrenar" });
  let trabajador: Worker | null = null, reloj: ReturnType<typeof setTimeout> | undefined;
  let intentos = 5;

  const cortar = () => { trabajador?.terminate(); trabajador = null; clearTimeout(reloj); };

  function reposo(...arriba: (Node | null)[]) {
    cortar();
    const motivo = falta();
    const opcion = (n: number, texto: string) => {
      const radio = h("input", { type: "radio", name: "intentos", value: String(n), ...(n === intentos ? { checked: "" } : {}) });
      radio.addEventListener("change", () => { intentos = n; });
      return h("label", {}, radio, h("span", {}, texto));
    };
    const b = boton("Entrenar modelo", empezar);
    b.disabled = motivo !== null;
    panel.replaceChildren(h("h2", {}, "Entrenalo vos, en este navegador"),
      h("p", {}, "Corre el mismo código Python del proyecto en tu equipo. Los datos no salen de acá."),
      h("div", { role: "status" }, ...arriba.filter((x) => x !== null)),
      motivo ? aviso("alerta", motivo) : h("div", { class: "acciones" }, b,
        h("fieldset", { class: "segmentos" }, h("legend", { class: "oculto" }, "Cuánto buscar"), opcion(5, "Rápido"), opcion(50, "Completo"))),
      h("p", { class: "nota" }, `La primera vez descarga unos ${DESCARGA_MB} MB; mejor con wifi. En una computadora de escritorio el rápido tardó unos 40 segundos y el completo, menos de 2 minutos; en un teléfono puede tardar bastante más.`),
      !motivo && pocaMemoria() ? aviso("alerta", "Este equipo tiene poca memoria: puede que no alcance.") : "");
  }

  function empezar() {
    const inicio = performance.now(), total = intentos;
    const barra = h("progress", { max: "100", value: "0", "aria-label": "Avance del entrenamiento" }) as HTMLProgressElement;
    const texto = h("p", { role: "status" }, "Empezando la descarga…");
    panel.replaceChildren(h("h2", {}, "Entrenando"), barra, texto, h("div", { class: "acciones" },
      boton("Cancelar", () => { reposo(aviso("info", "Entrenamiento cancelado.")); panel.querySelector("button")?.focus(); }, "secundario")));
    const fallar = (t: string) => reposo(aviso("error", h("strong", {}, "No se pudo entrenar. "), t));
    const vigilar = () => {
      clearTimeout(reloj);
      reloj = setTimeout(() => fallar("Pasó mucho tiempo sin avances. Puede ser la conexión o que el equipo no alcance. Los resultados de ejemplo siguen disponibles."), SIN_AVANCE_MS);
    };
    vigilar();

    const w = trabajador = new Worker(new URL("./trabajador.ts", import.meta.url), { type: "module" });
    w.addEventListener("error", (e) => { e.preventDefault(); fallar("El navegador cortó el proceso, quizá por falta de memoria. Probá en una computadora."); });
    w.addEventListener("message", ({ data: m }: MessageEvent<Mensaje>) => {
      if (w !== trabajador) return;
      vigilar();
      if (m.tipo === "bajando") {
        const parte = Math.min(1, m.bytes / TOTAL);
        barra.value = parte * 40;
        texto.textContent = `Descargando Python y las librerías: ${entero(parte * 100)} %`;
      } else if (m.tipo === "preparando") {
        barra.value = 42;
        texto.textContent = "Abriendo las librerías…";
      } else if (m.tipo === "avance") {
        barra.value = 45 + (["2w", "1m", "6m"].indexOf(m.plazo) + m.intentos / total) * 25;
        texto.textContent = m.plazo === "6m" ? "Midiendo resultados…" : m.intentos < total
          ? `Plazo de ${PLAZO[m.plazo]}: configuración ${m.intentos + 1} de ${total}` : `Plazo de ${PLAZO[m.plazo]}: probando en fechas nuevas`;
      } else if (m.tipo === "error") {
        fallar(m.etapa === "bajar" ? "Falló la descarga o un archivo no coincidió con el esperado. Revisá la conexión y probá de nuevo."
          : /memory/i.test(m.detalle) ? "El equipo se quedó sin memoria. Probá en una computadora." : `El programa se detuvo (${m.detalle}).`);
      } else {
        try {
          const r = leerResultado(JSON.parse(m.json)), segundos = Math.round((performance.now() - inicio) / 1000);
          reposo(aviso("info", h("strong", {}, "Listo. "), `Se entrenó en ${segundos} s. Los resultados de abajo son de tu navegador.`));
          alTerminar(r, segundos);
        } catch {
          fallar("El resultado no tiene la forma esperada.");
        }
      }
    });
    w.postMessage({ intentos: total, base: new URL(`motor/${motor.pyodide}/`, document.baseURI).href } satisfies Pedido);
  }

  reposo();
  return panel;
}
