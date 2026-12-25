/** El botón «Descargar Excel». El archivo se arma en el navegador, con un pedazo de la página que se baja recién al tocarlo. */
import { boton, h } from "./dom.ts";
import type { Libro } from "./xlsx.ts";

function guardar(nombre: string, contenido: BlobPart) {
  const url = URL.createObjectURL(new Blob([contenido], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })), a = h("a", { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  // Safari empieza a leer el archivo un rato después del toque
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
/** `de`: qué trae, para quien escucha la página y se cruza con tres botones iguales. `armar` toma lo que se ve en ese momento. */
export function descargas(de: string, armar: () => Promise<Libro>) {
  const dice = h("p", { class: "dice", role: "status" });
  const b = boton("Descargar Excel", () => {
    b.disabled = true;
    dice.replaceChildren();
    Promise.all([armar(), import("./xlsx.ts")]).then(async ([libro, { escribir }]) => {
      const nombre = `inversionesarg-${libro.nombre}.xlsx`;
      guardar(nombre, await escribir(libro));
      dice.replaceChildren(`Listo. Buscá ${nombre} en tus descargas.`);
    }).catch((e) => {
      console.error(e);
      dice.replaceChildren("No pudimos armar el archivo. Revisá la conexión y probá de nuevo.");
    }).finally(() => { b.disabled = false; });
  });
  b.append(h("span", { class: "oculto" }, ` ${de}`));
  return { nodo: h("div", { class: "descargas" }, b, h("p", { class: "nota" }, "Podés abrirlo en Excel o Google Sheets, o subirlo a la IA que uses."), dice), /** Lo bajado antes ya no es lo que se ve. */ limpiar: () => dice.replaceChildren() };
}
