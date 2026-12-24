/** Los botones para bajar un informe en PDF y su tabla. Los archivos se arman en el navegador, con un pedazo de la página que se baja recién ahí. */
import { boton, h } from "./dom.ts";

function guardar(nombre: string, contenido: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type })), a = h("a", { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  // Safari empieza a leer el archivo un rato después del toque
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
/** `nombre` va sin la extensión. */
export interface Archivos { nombre: string; pdf: () => Uint8Array<ArrayBuffer>; csv: () => string }
export function descargas(pdf: string, csv: string, armar: (m: typeof import("./informe.ts")) => Archivos, ...opciones: HTMLElement[]) {
  const dice = h("p", { class: "dice", role: "status" });
  async function bajar(b: HTMLButtonElement, que: "pdf" | "csv") {
    b.disabled = true;
    try {
      const x = armar(await import("./informe.ts")), nombre = `inversionesarg-${x.nombre}.${que}`;
      if (que === "pdf") guardar(nombre, x.pdf(), "application/pdf"); else guardar(nombre, x.csv(), "text/csv;charset=utf-8");
      dice.replaceChildren(`Listo. Buscá ${nombre} en tus descargas.`);
    } catch (e) {
      console.error(e);
      dice.replaceChildren("No pudimos armar el archivo. Revisá la conexión y probá de nuevo.");
    } finally {
      b.disabled = false;
    }
  }
  const uno = boton(pdf, () => void bajar(uno, "pdf")), otro = boton(csv, () => void bajar(otro, "csv"), "secundario");
  return { nodo: h("div", { class: "descargas" }, h("div", { class: "botones" }, uno, otro), ...opciones, dice), limpiar: () => dice.replaceChildren() };
}
