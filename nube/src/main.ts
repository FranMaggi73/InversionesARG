import "./estilo.css";
import { seccionAdivinar } from "./adivinar.ts";
import { seccionBalances } from "./balances.ts";
import { vistaBcra } from "./bcra.ts";
import { seccionCaida } from "./caida.ts";
import type { Contexto } from "./contexto.ts";
import URL_COPIA from "./copia/datos.json?url";
import { alInstante, bajarCopia, pedir, type Copia, type Precios } from "./copia.ts";
import { calibrar, sumarDias, type Cuantiles } from "./cuentas.ts";
import { $, banda, boton, esperando, h, icono, selector } from "./dom.ts";
import { EMPRESAS, empresa } from "./empresas.ts";
import { seccionEsperar } from "./esperar.ts";
import * as f from "./formato.ts";
import { HISTORICO } from "./historico.ts";
import { seccionIdeas } from "./ideas.ts";
import { vistaNoticias } from "./noticias.ts";
import { seccionRepartir } from "./repartir.ts";
import { seccionRiesgo } from "./riesgo.ts";
import { copiaVieja, pedirUltimos, ultimosGuardados, type Ultimos } from "./ultimos.ts";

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

// ---------- Direcciones de la versión anterior ----------
function alInicio() {
  if (!/^#(inicio|cuenta|demo)$/.test(location.hash)) return;
  history.replaceState(null, "", location.pathname + location.search);
  scrollTo(0, 0);
}
alInicio();
addEventListener("hashchange", alInicio);
// Quien había entrado a «Mi cuenta» tenía su sesión de Google guardada en este navegador. Ya no se usa.
try { indexedDB.deleteDatabase("firebaseLocalStorageDb"); } catch { /* no había */ }

// ---------- Página ----------
const DEMORA_MS = 400, INICIAL = "GGAL";

function armar(copia: Copia) {
  const disponibles = EMPRESAS.filter((e) => copia.series[e.ticker]), cuantiles = new Map<number, Cuantiles>(HISTORICO.map((m) => [m.ruedas, calibrar(copia.series, m.ruedas, sumarDias(copia.hasta, 1))]));
  let ticker = copia.series[INICIAL] ? INICIAL : disponibles[0]!.ticker, monto = f.MONTO_INICIAL, medicion = HISTORICO[1], precios: Precios = alInstante(copia, ticker);
  let ultimos: Ultimos | null = ultimosGuardados(copia), motivo: string | undefined;
  // Los diez años se cuentan desde hoy, para que el mes no cambie solo cuando llegan precios nuevos
  let desde = sumarDias(f.hoyAca(), -3652).slice(0, 7);
  let corte = new AbortController(), reloj: ReturnType<typeof setTimeout> | undefined;
  /** Lo que ya se pidió en esta visita, para no insistirle a data912. */
  const pedidos = new Map<string, Precios>();

  const campo = h("input", { id: "monto", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: 20, value: f.entero(monto), "aria-describedby": "error-monto" }) as HTMLInputElement;
  const error = h("p", { id: "error-monto", class: "error", role: "status" }), lista = h("select", { id: "empresa" }, ...disponibles.map((e) => h("option", { value: e.ticker, ...(e.ticker === ticker && { selected: "" }) }, `${e.nombre} (${e.rubro})`))) as HTMLSelectElement;
  const formulario = h("form", { id: "elegir", autocomplete: "off" },
    h("div", { class: "campo" }, h("label", { for: "monto" }, "Pongo"), h("div", { class: "con-signo" }, h("span", { "aria-hidden": "true" }, "$"), campo)),
    h("div", { class: "campo" }, h("label", { for: "empresa" }, "en acciones de"), lista),
    h("div", { class: "campo" }, h("span", { "aria-hidden": "true" }, "y miro a"), selector("plazo", "Plazo", HISTORICO.map((m) => [String(m.ruedas), m.plazo]), String(medicion.ruedas), (v) => { medicion = HISTORICO.find((m) => String(m.ruedas) === v)!; pintar(); })), error);
  const estado = h("p", { class: "nota estado", role: "status" });
  const historia = [seccionEsperar((mes) => { desde = mes; pintarHistoria(); }), seccionRepartir()], balances = seccionBalances(), ideas = seccionIdeas();
  const secciones = [seccionRiesgo(formulario, estado), seccionCaida(), ...historia, balances, ideas];

  const contexto = (): Contexto => ({ empresa: empresa(ticker), monto, desde, medicion, cuantiles: cuantiles.get(medicion.ruedas)!, precios, copia, ultimos, ...(motivo && { motivo }) });
  function pintar() {
    const c = contexto();
    for (const s of secciones) s.pintar(c);
  }
  /** Lo que depende de la fecha de compra y del último precio de todas. */
  function pintarHistoria() {
    const c = contexto();
    for (const s of historia) s.pintar(c);
  }
  /** Una vez por visita, y solo si la copia ya tiene un día: el último precio de todas. */
  function traerUltimos() {
    if (ultimos || !copiaVieja(copia)) return;
    void pedirUltimos(copia).then((r) => {
      if ("motivo" in r) motivo = r.motivo;
      else { ultimos = r; motivo = undefined; }
      pintarHistoria();
    });
  }
  function decirEstado(buscando: boolean) {
    const al = f.dia(precios.serie.fechas.at(-1)!), dias = f.diasDesde(precios.serie.fechas.at(-1)!), nombre = empresa(ticker).nombre;
    estado.replaceChildren(`Precios de ${nombre} al ${al}, de data912.com, que no es una fuente oficial.`,
      ...(buscando ? [" Buscando si hay más nuevos…"] : precios.motivo ? [h("strong", {}, ` No pudimos traer los más nuevos: data912 ${precios.motivo}. Esta es la copia que guarda la página. `), boton("Probar de nuevo", () => { pedidos.delete(ticker); traer(0); traerUltimos(); }, "enlace")] : []),
      !buscando && dias > 7 ? ` Ojo: tienen ${dias} días.` : "");
  }
  /** Muestra ya lo que hay y, si hace falta, pide solo la empresa elegida. */
  function traer(demora: number) {
    corte.abort();
    clearTimeout(reloj);
    const { falta, ...hay } = alInstante(copia, ticker), previo = pedidos.get(ticker);
    precios = falta && previo ? previo : hay;
    pintar();
    decirEstado(falta && !previo);
    if (!falta || previo) return;
    corte = new AbortController();
    const { signal } = corte, cual = ticker;
    reloj = setTimeout(() => void pedir(copia, cual, signal).then((r) => {
      if (signal.aborted) return;
      pedidos.set(cual, r);
      precios = r;
      pintar();
      decirEstado(false);
    }), demora);
  }

  formulario.addEventListener("submit", (e) => { e.preventDefault(); campo.blur(); });
  lista.addEventListener("change", () => { ticker = lista.value; traer(DEMORA_MS); });
  campo.addEventListener("input", () => {
    const v = f.leerMonto(campo.value), malo = v === null || v < f.MONTO_MINIMO || v > f.MONTO_MAXIMO;
    monto = v === null || v < f.MONTO_MINIMO ? f.MONTO_INICIAL : Math.min(v, f.MONTO_MAXIMO);
    error.replaceChildren(!malo ? "" : v !== null && v > f.MONTO_MAXIMO ? `El máximo es ${f.monto(f.MONTO_MAXIMO)}. Hacemos la cuenta con eso.`
      : `${v === null ? "Escribí un monto en pesos, solo con números." : `El mínimo es ${f.monto(f.MONTO_MINIMO)}.`} Mientras tanto, la cuenta usa ${f.monto(f.MONTO_INICIAL)}.`);
    campo.setAttribute("aria-invalid", String(malo));
    pintar();
  });
  campo.addEventListener("blur", () => { const v = f.leerMonto(campo.value); if (v !== null) campo.value = f.entero(v); });

  $("principal").replaceChildren(...secciones.slice(0, -1).map((s) => s.nodo), seccionAdivinar(), ideas.nodo);
  traer(0);
  traerUltimos();
}

function empezar() {
  $("principal").replaceChildren(h("div", { class: "portada ancho" }, esperando("Abriendo los precios", 4)));
  bajarCopia(new URL(URL_COPIA, document.baseURI).href).then(armar).then(() => { if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, (e) => {
    console.error(e);
    $("principal").replaceChildren(h("div", { class: "portada ancho" }, h("h1", {}, "No pudimos abrir los precios."), banda("mal", h("p", {}, "Revisá la conexión a internet."), boton("Probar de nuevo", empezar))));
  });
}
empezar();
$("hoy").append(vistaNoticias(), vistaBcra());
