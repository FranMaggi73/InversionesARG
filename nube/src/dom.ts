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
  abrir: "M6 9l6 6 6-6", ok: "M5 12.5l4.500 4.500L19 7.500", no: "M6 6l12 12M18 6L6 18", duda: "M8.500 9a3.500 3.500 0 117 0c0 2.500-3.500 2.500-3.500 5M12 18.500v.010",
  sol: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2", luna: "M20 14A8 8 0 1110 4a6.500 6.500 0 0010 10z",
} as const;
export const icono = (cual: keyof typeof TRAZOS) => svg("svg", { viewBox: "0 0 24 24", class: "icono", "aria-hidden": "true" }, svg("path", { d: TRAZOS[cual] }));

export function boton(texto: string | Node, alTocar: () => void, clase = ""): HTMLButtonElement {
  const b = h("button", { type: "button", class: clase }, texto) as HTMLButtonElement;
  b.addEventListener("click", alTocar);
  return b;
}

/** Botones de opción en fila. */
export function selector(nombre: string, rotulo: string, opciones: [valor: string, texto: string][], actual: string, elegir: (v: string) => void): HTMLElement {
  return h("fieldset", { class: "selector" }, h("legend", { class: "oculto" }, rotulo), ...opciones.map(([valor, texto]) => {
    const radio = h("input", { type: "radio", name: nombre, value: valor, ...(valor === actual && { checked: "" }) });
    radio.addEventListener("change", () => elegir(valor));
    return h("label", {}, radio, h("span", {}, texto));
  }));
}

export const plegable = (titulo: string | HTMLElement, ...hijos: Hijo[]) => h("details", {}, h("summary", {}, titulo, icono("abrir")), ...hijos);

/** Opciones de una lista, juntas por grupo. */
export const grupos = (lista: { grupo: string; opciones: [valor: string, texto: string][] }[]) => lista.map((g) => h("optgroup", { label: g.grupo }, ...g.opciones.map(([value, texto]) => h("option", { value }, texto))));

/** Una barra con su rótulo y su cifra; `parte` va de 0 a 1. */
export const barra = (clase: string, rotulo: string, cifra: string, parte: number) => h("div", { class: `barra-h ${clase}` }, h("span", {}, rotulo), h("b", {}, cifra),
  h("div", { class: "pista", "aria-hidden": "true" }, ubicar(h("i", {}), { width: `${Math.max(0.5, parte * 100)}%` })));

export function tabla(titulo: string, columnas: string[], filas: string[][]): HTMLElement {
  return h("table", {}, h("caption", { class: "oculto" }, titulo),
    h("thead", {}, h("tr", {}, ...columnas.map((c) => h("th", { scope: "col" }, c)))),
    h("tbody", {}, ...filas.map((f) => h("tr", {}, ...f.map((celda, i) => h(i ? "td" : "th", i ? {} : { scope: "row" }, celda))))));
}

export const banda = (tipo: "info" | "mal", ...hijos: Hijo[]) => h("div", { class: `banda ${tipo}` }, ...hijos);
export const esperando = (que: string, filas = 3) => h("div", { role: "status", "aria-label": que }, ...Array.from({ length: filas }, () => h("div", { class: "hueco" })));

/** Redibuja al cambiar el ancho del contenedor, para que el texto de un gráfico no se achique. */
export function alMedir(caja: HTMLElement, pintar: (ancho: number) => void) {
  let ancho = 0;
  new ResizeObserver(([e]) => {
    const w = Math.round(e!.contentRect.width);
    if (w && w !== ancho) pintar(ancho = w);
  }).observe(caja);
}
