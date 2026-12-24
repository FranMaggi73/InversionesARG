import "./estilo.css";
import ejemplo from "./ejemplo/resultado.json";
import { vistaAntes } from "./antes.ts";
import { vistaBcra } from "./bcra.ts";
import { $, banda, h, icono } from "./dom.ts";
import { panelEntrenar } from "./entrenar.ts";
import { vistaHistorica } from "./fiabilidad.ts";
import { vistaNoticias } from "./noticias.ts";
import { leerResultado, type Resultado } from "./resultado.ts";
import { vistaInforme } from "./vista.ts";

function mostrar(r: Resultado, segundos: number | null) {
  const { portada, fiabilidad, cuerpo } = vistaInforme(r.informe, {
    prefijo: "", sello: "Empresas inventadas", presentacion: "InversionesARG estima cuánto puede cambiar el precio de cada acción y muestra cómo le fue al probarse.",
    origen: segundos === null ? "Datos de ejemplo, con empresas inventadas." : `Datos de ejemplo, con empresas inventadas. Entrenado recién en tu navegador, en ${segundos} s.`,
  });
  $("portada").replaceChildren(portada);
  $("creerle").replaceChildren(fiabilidad);
  $("resultados").replaceChildren(cuerpo);
  $("antes").replaceChildren(vistaAntes(r) ?? "");
}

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

mostrar(leerResultado(ejemplo), null);
$("entrenar").append(panelEntrenar(mostrar));
$("con-reales").append(vistaHistorica(""));
$("hoy").append(vistaNoticias(), vistaBcra());

// «Mi cuenta» se descarga recién al abrirla, junto con Firebase.
let cuenta: Promise<unknown> | null = null;
function ubicar(alCambiar: boolean) {
  const privada = location.hash === "#cuenta";
  $("cuenta").hidden = !privada;
  $("demo").hidden = privada;
  $("ir-cuenta").setAttribute("aria-current", privada ? "page" : "false");
  $("ir-demo").setAttribute("aria-current", privada ? "false" : "page");
  if (!privada) {
    // Al volver de la cuenta, el navegador no encontró el destino porque estaba oculto.
    if (alCambiar && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    return;
  }
  scrollTo(0, 0);
  cuenta ??= import("./cuenta.ts").then((m) => m.iniciar($("cuenta"))).catch(() => {
    $("cuenta").replaceChildren(h("div", { class: "ancho puerta" }, h("h1", {}, "Mi cuenta"), banda("mal", "No se pudo abrir esta sección. Revisá la conexión y recargá la página.")));
  });
}
addEventListener("hashchange", () => ubicar(true));
ubicar(false);
