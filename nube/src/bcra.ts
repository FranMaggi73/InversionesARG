/** Datos oficiales del BCRA, leídos directo de su API pública. */
import { boton, esperando, h } from "./dom.ts";
import * as f from "./formato.ts";
import { bajarJson } from "./red.ts";

export const BCRA = "https://api.bcra.gob.ar/estadisticas/v4.0/monetarias", CER = 30, DOLAR = 4;
/** Tasa promedio de los plazos fijos en pesos de personas humanas, en % nominal anual, desde el 04/01/2010. Por qué esta: README. */
export const TASA = 1190;
/** Mismos números y textos que BCRAOficialClient en modules/data_fetcher.py. */
export const VARIABLES: [id: number, descripcion: string, nombre: string, formato: (v: number) => string][] = [
  [DOLAR, "tipo de cambio minorista", "Dólar oficial (minorista)", f.pesos],
  [27, "inflación mensual", "Inflación del último mes", (v) => f.pct(v)],
  [28, "inflación interanual", "Inflación de los últimos 12 meses", (v) => f.pct(v)],
];
export interface Dato { nombre: string; texto: string; fecha: string }

/** Si el BCRA cambia el significado de un número, ese dato se descarta. */
export function interpretar(v: unknown): Dato[] {
  const filas = (v as { results?: unknown })?.results;
  if (!Array.isArray(filas)) throw new Error("respuesta desconocida");
  return VARIABLES.flatMap(([id, descripcion, nombre, formato]) => {
    const x = filas.find((r) => r?.idVariable === id);
    const sirve = typeof x?.descripcion === "string" && x.descripcion.toLowerCase().includes(descripcion)
      && Number.isFinite(x.ultValorInformado) && /^\d{4}-\d{2}-\d{2}$/.test(x.ultFechaInformada);
    return sirve ? [{ nombre, texto: formato(x.ultValorInformado), fecha: x.ultFechaInformada }] : [];
  });
}

export function vistaBcra(): HTMLElement {
  const zona = h("div", {});
  const pedir = () => {
    zona.replaceChildren(esperando("Consultando al Banco Central"));
    bajarJson(`${BCRA}?categoria=Principales%20Variables&limit=100`, 200_000).then(interpretar).then((datos) => {
      if (!datos.length) throw new Error("sin datos");
      zona.replaceChildren(h("dl", { class: "economia" }, ...datos.map((d) => h("div", {}, h("dt", {}, d.nombre, h("small", {}, `al ${f.dia(d.fecha)}`)), h("dd", {}, d.texto)))));
    }).catch(() => zona.replaceChildren(h("div", { class: "banda mal", role: "status" }, h("p", {}, "Ahora no se pudo leer el Banco Central."), boton("Probar de nuevo", pedir, "secundario"))));
  };
  pedir();
  return h("section", { id: "economia", "aria-labelledby": "t-economia" }, h("h2", { id: "t-economia" }, "La economía hoy"),
    h("p", { class: "nota" }, "Datos del Banco Central."), zona);
}
