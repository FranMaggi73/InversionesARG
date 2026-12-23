/** Datos oficiales del BCRA, leídos directo de su API pública. */
import { aviso, h, insignia } from "./dom.ts";
import * as f from "./formato.ts";
import { bajarJson } from "./red.ts";

const URL_BCRA = "https://api.bcra.gob.ar/estadisticas/v4.0/monetarias?categoria=Principales%20Variables&limit=100";
/** Mismos números y textos que BCRAOficialClient en modules/data_fetcher.py. */
export const VARIABLES: [id: number, descripcion: string, nombre: string, formato: (v: number) => string][] = [
  [4, "tipo de cambio minorista", "Dólar oficial (minorista)", f.pesos],
  [27, "inflación mensual", "Inflación mensual", (v) => f.pct(v, false)],
  [28, "inflación interanual", "Inflación interanual", (v) => f.pct(v, false)],
  [7, "badlar de bancos privados", "Tasa BADLAR", (v) => f.pct(v, false)],
  [1, "reservas internacionales", "Reservas", (v) => `USD ${f.entero(v)} millones`],
  [30, "coeficiente de estabilización de referencia", "CER", f.decimal],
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
  const zona = h("div", { role: "status" }, h("p", {}, "Consultando al Banco Central…"));
  bajarJson(URL_BCRA, 200_000).then(interpretar).then((datos) => {
    if (!datos.length) throw new Error("sin datos");
    zona.replaceChildren(h("dl", { class: "grilla cifras" }, ...datos.map((d) => h("div", { class: "tarjeta" },
      h("dt", {}, d.nombre), h("dd", {}, d.texto, h("small", {}, `al ${f.dia(d.fecha)}`))))));
  }).catch(() => zona.replaceChildren(aviso("info", "Ahora no se pudo leer el Banco Central. El resto de la página funciona igual.")));
  return h("section", { id: "economia", "aria-labelledby": "t-economia" }, h("h2", { id: "t-economia" }, "Economía hoy"),
    h("p", {}, insignia("bien", "Datos reales"), " Leídos ahora de la API pública del Banco Central. No entran en el entrenamiento de esta demo."), zona);
}
