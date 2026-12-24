/** Una corrida del entrenamiento: descarga de Python, avance, cancelación y errores. */
import motor from "../motor.json";
import { boton, h } from "./dom.ts";
import { entero } from "./formato.ts";
import type { Bajado } from "./iol.ts";
import type { Mensaje, Pedido } from "./mensajes.ts";

const PROPIOS = 13_400_000; // Pyodide sin comprimir; por la red viajan unos 6 MB
const DEL_CDN = motor.paquetes.reduce((s, p) => s + p.bytes, 0), RUEDAS = motor.ruedas.reduce((s, p) => s + p.bytes, 0);
const TOTAL = PROPIOS + DEL_CDN + RUEDAS;
export const DESCARGA_MB = Math.round((DEL_CDN + RUEDAS + 6_200_000) / 1e6);
const PLAZO: Record<string, string> = { "2w": "2 semanas", "1m": "1 mes", "6m": "6 meses" };
const SIN_AVANCE_MS = 180_000;

export const falta = () => typeof WebAssembly === "undefined" || typeof Worker === "undefined"
  ? "Este navegador no puede correr el modelo. Probá con una versión actual de Chrome, Edge, Firefox o Safari." : null;
export const pocaMemoria = () => ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 4;

/** Elección entre el modo rápido y el completo. */
export function selectorIntentos(nombre: string, actual: number, elegir: (n: number) => void) {
  const opcion = (n: number, texto: string) => {
    const radio = h("input", { type: "radio", name: nombre, value: String(n), ...(n === actual ? { checked: "" } : {}) });
    radio.addEventListener("change", () => elegir(n));
    return h("label", {}, radio, h("span", {}, texto));
  };
  return h("fieldset", { class: "segmentos" }, h("legend", { class: "oculto" }, "Cuánto buscar"), opcion(5, "Rápido"), opcion(50, "Completo"));
}

interface Fin {
  /** Lanza si el resultado no sirve. */
  listo: (json: string, segundos: number) => void;
  falla: (motivo: string) => void;
  cancelada: () => void;
}

/** Ocupa el panel mientras entrena. Devuelve cómo cortarla sin avisar. */
export function correr(panel: HTMLElement, intentos: number, fin: Fin, real?: Bajado): () => void {
  const inicio = performance.now();
  let trabajador: Worker | null = null, reloj: ReturnType<typeof setTimeout> | undefined;
  const cortar = () => { trabajador?.terminate(); trabajador = null; clearTimeout(reloj); };
  const fallar = (t: string) => { cortar(); fin.falla(t); };
  const vigilar = () => {
    clearTimeout(reloj);
    reloj = setTimeout(() => fallar(`Pasó mucho tiempo sin avances. Puede ser la conexión o que el equipo no alcance.${real ? "" : " Los resultados de ejemplo siguen disponibles."}`), SIN_AVANCE_MS);
  };

  const barra = h("progress", { max: "100", value: "0", "aria-label": "Avance del entrenamiento" }) as HTMLProgressElement;
  const texto = h("p", { role: "status" }, "Empezando la descarga…");
  panel.replaceChildren(h("h2", {}, "Entrenando"), barra, texto,
    h("div", { class: "acciones" }, boton("Cancelar", () => { cortar(); fin.cancelada(); }, "secundario")));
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
      texto.textContent = real ? "Abriendo las librerías y leyendo el Banco Central…" : "Abriendo las librerías…";
    } else if (m.tipo === "avance") {
      // El plazo de 6 meses solo se entrena si hay historia larga, y es el que más tarda
      const larga = real?.largas !== undefined, desde = { "2w": 45, "1m": larga ? 55 : 70, "6m": larga ? 65 : 95 }[m.plazo] ?? 45;
      barra.value = desde + m.intentos / intentos * (larga ? m.plazo === "6m" ? 33 : 10 : 25);
      texto.textContent = m.plazo === "6m" && !m.intentos && !larga ? "Midiendo resultados…" : m.intentos < intentos
        ? `Plazo de ${PLAZO[m.plazo]}: configuración ${m.intentos + 1} de ${intentos}` : `Plazo de ${PLAZO[m.plazo]}: probando en fechas nuevas`;
    } else if (m.tipo === "error") {
      fallar(m.etapa === "bajar" ? "Falló la descarga o un archivo no coincidió con el esperado. Revisá la conexión y probá de nuevo."
        : /memory/i.test(m.detalle) ? "El equipo se quedó sin memoria. Probá en una computadora." : `El programa se detuvo (${m.detalle}).`);
    } else {
      cortar();
      try {
        fin.listo(m.json, Math.round((performance.now() - inicio) / 1000));
      } catch {
        fin.falla("El resultado no tiene la forma esperada.");
      }
    }
  });
  w.postMessage({ intentos, base: new URL(`motor/${motor.pyodide}/`, document.baseURI).href, ...(real && { real }) } satisfies Pedido);
  return cortar;
}
