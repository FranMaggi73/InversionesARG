type Hijo = Node | string | null | false | undefined;

/** Crea un elemento. Los textos siempre entran como texto, nunca como HTML. */
export function h(etiqueta: string, atributos: Record<string, string> = {}, ...hijos: Hijo[]): HTMLElement {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  for (const x of hijos) if (x) e.append(x);
  return e;
}

export function $(id: string): HTMLElement {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Falta #${id}`);
  return e;
}

export function boton(texto: string, alTocar: () => void, clase = ""): HTMLButtonElement {
  const b = h("button", { type: "button", class: clase }, texto) as HTMLButtonElement;
  b.addEventListener("click", alTocar);
  return b;
}

/** Tabla que en pantallas angostas se apila (por eso los roles explícitos). */
export function tabla(titulo: string, columnas: string[], filas: Hijo[][], clase = ""): HTMLElement {
  return h("table", { role: "table", class: clase },
    h("caption", {}, titulo),
    h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, ...columnas.map((c) => h("th", { role: "columnheader", scope: "col" }, c)))),
    h("tbody", { role: "rowgroup" }, ...filas.map((f) => h("tr", { role: "row" }, ...f.map((celda, i) =>
      h(i ? "td" : "th", { role: i ? "cell" : "rowheader", "data-col": columnas[i] ?? "", ...(i ? {} : { scope: "row" }) }, h("div", {}, celda)))))));
}

export const aviso = (tipo: "info" | "alerta" | "error", ...hijos: Hijo[]) => h("div", { class: `aviso ${tipo}` }, ...hijos);
export const insignia = (tipo: "bien" | "mal" | "neutra", texto: string) =>
  h("span", { class: `insignia ${tipo}` }, h("span", { "aria-hidden": "true" }, { bien: "✓ ", mal: "✕ ", neutra: "– " }[tipo]), texto);
