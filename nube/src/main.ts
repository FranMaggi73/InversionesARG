import "./estilo.css";
import { vistaBcra } from "./bcra.ts";
import { $, banda, boton, esperando, h, icono } from "./dom.ts";
import { INSTRUMENTOS, type Instrumento } from "./instrumentos.ts";
import { vistaNoticias } from "./noticias.ts";
import { apartadoDe, INICIO, irA } from "./rutas.ts";

// ---------- Tema ----------
const oscuro = () => (document.documentElement.dataset.tema ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro")) === "oscuro";
function pintarTema() {
  $("tema").replaceChildren(icono(oscuro() ? "sol" : "luna"));
  $("tema").setAttribute("aria-label", oscuro() ? "Usar modo claro" : "Usar modo oscuro");
}
pintarTema();
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", pintarTema);
$("tema").addEventListener("click", () => {
  const nuevo = oscuro() ? "claro" : "oscuro";
  document.documentElement.dataset.tema = nuevo;
  try { localStorage.setItem("tema", nuevo); } catch { /* sin almacenamiento, dura lo que dure la página */ }
  pintarTema();
});

// Quien había entrado a «Mi cuenta» tenía su sesión de Google guardada en este navegador. Ya no se usa.
try { indexedDB.deleteDatabase("firebaseLocalStorageDb"); } catch { /* no había */ }

// ---------- Apartados ----------
const TITULO = document.title, IDS = INSTRUMENTOS.map((x) => x.id), menu = $("menu");
/** Cada apartado se arma una sola vez: al volver, está como se lo dejó. */
const armados = new Map<string, HTMLElement>();
let abierto: Instrumento | undefined;

async function mostrar(x: Instrumento) {
  abierto = x;
  document.title = x.id === "acciones" ? TITULO : `${x.nombre}: InversionesARG`;
  for (const a of menu.querySelectorAll("a")) {
    if (a.hash === `#${x.id}`) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (!armados.has(x.id)) {
    $("principal").replaceChildren(h("div", { class: "portada ancho" }, esperando(`Abriendo ${x.nombre}`, 4)));
    try {
      const { crear } = await x.cargar();
      if (!armados.has(x.id)) armados.set(x.id, crear());
    } catch (e) {
      console.error(e);
      if (abierto === x) $("principal").replaceChildren(h("div", { class: "portada ancho" }, h("h1", {}, "No pudimos abrir esta parte."), banda("mal", h("p", {}, "Revisá la conexión a internet."), boton("Probar de nuevo", () => void mostrar(x)))));
      return;
    }
  }
  // Mientras cargaba se pudo haber elegido otro
  if (abierto === x) $("principal").replaceChildren(armados.get(x.id)!);
}

/** Abre lo que dice la dirección. A una sección del apartado que ya está abierto llega solo el navegador. */
async function seguir() {
  const id = location.hash.slice(1), x = INSTRUMENTOS.find((i) => i.id === apartadoDe(id, IDS, abierto?.id))!, primera = !abierto, cambia = abierto !== x;
  // «#inicio» es el nombre de la página; «#cuenta» y «#demo», direcciones de una versión anterior
  if (INICIO.test(id)) history.replaceState(null, "", location.pathname + location.search);
  if (cambia) await mostrar(x);
  if (abierto !== x || !(cambia || !id || id === x.id || INICIO.test(id))) return;
  if (!irA($("principal"))) scrollTo({ top: 0, behavior: "instant" });
  // Quien usa el teclado o un lector de pantalla sigue desde el comienzo de lo que abrió
  if (cambia && !primera) $("contenido").focus({ preventScroll: true });
}
// Con un solo apartado no hay nada que elegir
menu.hidden = INSTRUMENTOS.length < 2;
menu.append(...INSTRUMENTOS.map((x) => {
  const a = h("a", { href: `#${x.id}` }, x.nombre) as HTMLAnchorElement;
  a.addEventListener("click", () => { if (a.hash === location.hash) scrollTo(0, 0); });
  return a;
}));
addEventListener("hashchange", () => void seguir());
void seguir();
$("hoy").append(vistaNoticias(), vistaBcra());
