import "./estilo.css";
import ejemplo from "./ejemplo/resultado.json";
import { vistaAntes } from "./antes.ts";
import { vistaBcra } from "./bcra.ts";
import { $, aviso, h } from "./dom.ts";
import { panelEntrenar } from "./entrenar.ts";
import { vistaNoticias } from "./noticias.ts";
import { leerResultado, type Resultado } from "./resultado.ts";
import { vistaInforme } from "./vista.ts";

function mostrar(r: Resultado, segundos: number | null) {
  $("resultados").replaceChildren(
    aviso("info", h("strong", {}, segundos === null ? "Resultado de ejemplo ya calculado. " : "Entrenado recién en tu navegador. "),
      segundos === null ? "Es una corrida real del programa sobre precios inventados. Podés repetirla con «Entrenar modelo»."
        : `Tardó ${segundos} s y probó ${r.intentos} configuraciones por plazo. Puede diferir un poco del ejemplo, porque cada sistema sortea distinto.`),
    vistaAntes(r), ...vistaInforme(r.informe));
}

function tema(t: string | undefined) {
  const oscuro = t ? t === "oscuro" : matchMedia("(prefers-color-scheme: dark)").matches;
  $("tema").textContent = oscuro ? "Modo claro" : "Modo oscuro";
  return oscuro;
}
tema(document.documentElement.dataset.tema);
$("tema").addEventListener("click", () => {
  const nuevo = tema(document.documentElement.dataset.tema) ? "claro" : "oscuro";
  document.documentElement.dataset.tema = nuevo;
  try { localStorage.setItem("tema", nuevo); } catch { /* sin almacenamiento, dura lo que dure la página */ }
  tema(nuevo);
});

mostrar(leerResultado(ejemplo), null);
$("entrenar").append(panelEntrenar(mostrar));
$("reales").append(vistaBcra(), vistaNoticias());

// «Mi cuenta» se descarga recién al abrirla, junto con Firebase.
let cuenta: Promise<unknown> | null = null;
function ubicar(alCambiar: boolean) {
  const privada = location.hash === "#cuenta";
  $("cuenta").hidden = !privada;
  $("demo").hidden = $("franja").hidden = privada;
  if (!privada) {
    // Al volver de la cuenta, el navegador no encontró el destino porque estaba oculto.
    if (alCambiar && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    return;
  }
  scrollTo(0, 0);
  cuenta ??= import("./cuenta.ts").then((m) => m.iniciar($("cuenta"))).catch(() => {
    $("cuenta").replaceChildren(h("h1", {}, "Mi cuenta"), aviso("error", "No se pudo abrir esta sección. Revisá la conexión y recargá la página."));
  });
}
addEventListener("hashchange", () => ubicar(true));
ubicar(false);
