/**
 * Noticias, por medio de rss2json.com: los medios no permiten leer sus RSS desde otra
 * página, y ese servicio externo los convierte. Es la única función que lo usa y solo
 * acepta las direcciones públicas de esta lista: nunca datos del visitante.
 */
import EMPRESAS from "../../modules/empresas.json";
import { descargas } from "./descargas.ts";
import { boton, esperando, h, plegable } from "./dom.ts";
import * as f from "./formato.ts";
import { anotar, enOrden, type Leidas, type Nota } from "./leidas.ts";
import { bajarJson } from "./red.ts";

// Sin El Cronista: sus términos piden autorización para difundir contenido.
export const FEEDS = Object.freeze({
  "Ámbito": "https://www.ambito.com/rss/pages/finanzas.xml",
  "La Nación": "https://www.lanacion.com.ar/arc/outboundfeeds/rss/category/economia/?outputType=xml",
} as const);
export type Fuente = keyof typeof FEEDS;
const MAXIMO_POR_FUENTE = 10, UNA_HORA = 3_600_000, CLAVE = "noticias";

/** Solo http y https: nunca javascript:, data: ni direcciones relativas. */
export function enlaceSeguro(v: string): string | null {
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

export function direccion(fuente: Fuente): string {
  if (!Object.hasOwn(FEEDS, fuente)) throw new Error("fuente no permitida");
  return `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(FEEDS[fuente])}`;
}

/** Misma regla que menciona() en modules/news_searcher.py: palabra entera, y las siglas en mayúsculas. */
export function menciona(clave: string, texto: string): boolean {
  const literal = clave.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}_])${literal}(?![\\p{L}\\p{N}_])`, clave === clave.toUpperCase() ? "u" : "iu").test(texto);
}

/** Texto plano: DOMParser no ejecuta nada y solo se usa para leer entidades como &amp;. */
const plano = (v: string) => (/[<&]/.test(v) && typeof DOMParser !== "undefined" ? new DOMParser().parseFromString(v, "text/html").body.textContent ?? "" : v).replace(/\s+/g, " ").trim();

/** Una nota mal formada se saltea; una respuesta mal formada se rechaza. */
export function interpretar(v: unknown, fuente: string): Nota[] {
  const d = v as { status?: unknown; items?: unknown };
  if (d?.status !== "ok" || !Array.isArray(d.items)) throw new Error("respuesta desconocida");
  return d.items.slice(0, MAXIMO_POR_FUENTE).flatMap((n: Record<string, unknown> | null): Nota[] => {
    if (typeof n?.title !== "string" || typeof n.link !== "string" || typeof n.pubDate !== "string") return [];
    const titulo = plano(n.title.slice(0, 1000)).slice(0, 250), url = n.link.length <= 1000 ? enlaceSeguro(n.link) : null;
    const hora = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(n.pubDate); // viene en UTC
    const ms = hora ? Date.parse(`${hora[1]}T${hora[2]}Z`) : NaN;
    if (!titulo || !url || Number.isNaN(ms)) return [];
    const texto = `${titulo} ${typeof n.description === "string" ? n.description.replace(/<[^>]*>/g, " ").slice(0, 2000) : ""}`;
    return [{ titulo, fuente, url, fecha: new Date(ms).toISOString(), empresas: Object.entries(EMPRESAS).filter(([, claves]) => claves.some((c) => menciona(c, texto))).map(([t]) => t) }];
  });
}

/** Si lo guardado no sirve o tiene más de una hora, se ignora. */
function guardadas(): Leidas | null {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE) ?? "null");
    const edad = Date.now() - d.hora;
    const bien = edad >= 0 && edad < UNA_HORA && Array.isArray(d.notas) && d.notas.every((n: Nota) =>
      [n.titulo, n.fuente].every((x) => typeof x === "string") && enlaceSeguro(n.url) === n.url && !Number.isNaN(Date.parse(n.fecha)) && Array.isArray(n.empresas) && n.empresas.every((x) => typeof x === "string"));
    return bien ? { hora: d.hora, notas: d.notas, faltan: [] } : null;
  } catch {
    return null;
  }
}

export async function buscar(): Promise<Leidas> {
  const previas = guardadas();
  if (previas) return previas;
  const hora = Date.now(), medios = Object.keys(FEEDS) as Fuente[], partes = await Promise.allSettled(medios.map(async (x) => interpretar(await bajarJson(direccion(x), 500_000), x)));
  const vistas = new Set<string>();
  const notas = partes.flatMap((p) => (p.status === "fulfilled" ? p.value : []))
    .filter((n) => !vistas.has(n.url) && vistas.add(n.url)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  if (!notas.length) throw new Error("sin noticias");
  if (partes.every((p) => p.status === "fulfilled")) {
    try { localStorage.setItem(CLAVE, JSON.stringify({ hora, notas })); } catch { /* sin almacenamiento se vuelve a pedir */ }
  }
  return { hora, notas, faltan: medios.filter((_, i) => partes[i]!.status === "rejected") };
}

const A_LA_VISTA = 4;

function lista(notas: Nota[]): HTMLElement[] {
  const filas = notas.map((n) => h("li", {}, h("a", { href: n.url, target: "_blank", rel: "noopener noreferrer" }, n.titulo),
    h("small", {}, `${n.fuente}, ${f.fechaHora(n.fecha)}`, n.empresas.length > 0 && h("span", { class: "ficha" }, h("span", { class: "oculto" }, "Menciona a "), n.empresas.join(", ")))));
  const resto = filas.length - A_LA_VISTA, ul = h("ul", { class: "titulares" });
  if (resto <= 0) { ul.append(...filas); return [ul]; }
  let abierta = false;
  const b = boton("", () => { abierta = !abierta; pintar(); if (abierta) filas[A_LA_VISTA]!.querySelector("a")!.focus(); }, "secundario");
  const pintar = () => {
    ul.replaceChildren(...filas.slice(0, abierta ? undefined : A_LA_VISTA));
    b.textContent = abierta ? "Ver menos" : `Ver ${resto} más`;
    b.setAttribute("aria-expanded", String(abierta));
  };
  pintar();
  return [ul, b];
}

export function vistaNoticias(): HTMLElement {
  const zona = h("div", {});
  const pedir = () => {
    zona.replaceChildren(esperando("Buscando noticias", 4));
    buscar().then((x) => {
      const bajar = descargas("Descargar las noticias (PDF)", "Descargar la lista (CSV para Excel)", (m) => ({ nombre: `noticias-${f.hoyAca(x.hora)}`, pdf: () => m.informeNoticias(x), csv: () => m.planillaNoticias(x) }));
      zona.replaceChildren(...lista(enOrden(x.notas)), bajar.nodo);
      anotar(x);
    })
      .catch(() => zona.replaceChildren(h("div", { class: "banda mal", role: "status" }, h("p", {}, "Ahora no se pudieron leer las noticias."), boton("Probar de nuevo", pedir, "secundario"))));
  };
  pedir();
  return h("section", { id: "noticias", "aria-labelledby": "t-noticias" }, h("h2", { id: "t-noticias" }, "Noticias"),
    h("p", { class: "nota" }, "De diarios argentinos. No cambian ninguna cuenta de esta página."), zona,
    plegable("De dónde salen", h("p", {}, "Son los RSS de Ámbito y La Nación. Llegan por un servicio externo, rss2json.com, que ve tu dirección IP como cualquier página que visitás. Se piden una vez y se guardan una hora en tu navegador.")));
}
