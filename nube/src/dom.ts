type Hijo = Node | string | null | false | undefined;
type Atributos = Record<string, string | number>;

function armar<E extends Element>(e: E, atributos: Atributos, hijos: Hijo[]): E {
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, String(v));
  for (const x of hijos) if (x) e.append(x);
  return e;
}
/** Crea un elemento. Los textos siempre entran como texto, nunca como HTML. */
export const h = (etiqueta: string, atributos: Atributos = {}, ...hijos: Hijo[]): HTMLElement => armar(document.createElement(etiqueta), atributos, hijos);
export const svg = (etiqueta: string, atributos: Atributos = {}, ...hijos: Hijo[]): SVGElement => armar(document.createElementNS("http://www.w3.org/2000/svg", etiqueta), atributos, hijos);

export function $(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Falta #${id}`);
  return e;
}

/** La CSP no admite el atributo style; las propiedades puestas desde acá sí. */
export function ubicar(e: HTMLElement, propiedades: Record<string, string>): HTMLElement {
  for (const [k, v] of Object.entries(propiedades)) e.style.setProperty(k, v);
  return e;
}

const TRAZOS = {
  abrir: "M6 9l6 6 6-6", copiar: "M9 9h10v11H9zM5 15V4h10", ir: "M5 12h14M13 6l6 6-6 6", ok: "M5 12.5l4.500 4.500L19 7.500", no: "M6 6l12 12M18 6L6 18", duda: "M6 12h12",
  sol: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2", luna: "M20 14A8 8 0 1110 4a6.500 6.500 0 0010 10z",
  candado: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 017 0v3", borrar: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
} as const;
export const icono = (cual: keyof typeof TRAZOS) => svg("svg", { viewBox: "0 0 24 24", class: "icono", "aria-hidden": "true" }, svg("path", { d: TRAZOS[cual] }));

export function boton(texto: string | Node, alTocar: () => void, clase = ""): HTMLButtonElement {
  const b = h("button", { type: "button", class: clase }, texto) as HTMLButtonElement;
  b.addEventListener("click", alTocar);
  return b;
}

/** Botones de opción en fila. Con una sola opción no hay nada que elegir y queda el texto. */
export function selector(nombre: string, rotulo: string, opciones: [valor: string, texto: string][], actual: string, elegir: (v: string) => void): HTMLElement {
  if (opciones.length === 1) return h("p", { class: "unica" }, `${rotulo}: ${opciones[0]![1]}`);
  return h("fieldset", { class: "selector" }, h("legend", { class: "oculto" }, rotulo), ...opciones.map(([valor, texto]) => {
    const radio = h("input", { type: "radio", name: nombre, value: valor, ...(valor === actual && { checked: "" }) });
    radio.addEventListener("change", () => elegir(valor));
    return h("label", {}, radio, h("span", {}, texto));
  }));
}

export const plegable = (titulo: string, ...hijos: Hijo[]) => h("details", {}, h("summary", {}, titulo, icono("abrir")), ...hijos);

export function tabla(titulo: string, columnas: string[], filas: string[][]): HTMLElement {
  return h("table", {}, h("caption", { class: "oculto" }, titulo),
    h("thead", {}, h("tr", {}, ...columnas.map((c) => h("th", { scope: "col" }, c)))),
    h("tbody", {}, ...filas.map((f) => h("tr", {}, ...f.map((celda, i) => h(i ? "td" : "th", i ? {} : { scope: "row" }, celda))))));
}

export const banda = (tipo: "info" | "mal", ...hijos: Hijo[]) => h("div", { class: `banda ${tipo}` }, ...hijos);
export const esperando = (que: string, filas = 3) => h("div", { role: "status", "aria-label": que }, ...Array.from({ length: filas }, () => h("div", { class: "hueco" })));

/** Guarda un texto como archivo en el equipo, sin pasar por la red. */
export function descargar(nombre: string, partes: string[]) {
  const url = URL.createObjectURL(new Blob(partes, { type: "application/json" })), a = h("a", { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Botón que copia un texto y lo confirma al lado, también para lectores de pantalla. */
export function copiar(texto: string, rotulo: string): HTMLElement[] {
  const dicho = h("span", { role: "status" }), b = boton(icono("copiar"), () => {
    navigator.clipboard.writeText(texto).then(() => dicho.replaceChildren("Copiado."), () => dicho.replaceChildren("No se pudo copiar: seleccionalo a mano."));
  }, "secundario");
  b.append(rotulo);
  return [b, dicho];
}
