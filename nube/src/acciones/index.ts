/** Acciones: el formulario y las diez preguntas sobre una empresa. */
import { seccionAdivinar } from "../adivinar.ts";
import { seccionBalances } from "../balances.ts";
import { seccionCaida } from "../caida.ts";
import type { Contexto } from "../contexto.ts";
import URL_COPIA from "../copia/datos.json?url";
import URL_MAS from "../copia/mas.json?url";
import { alInstante, bajarCopia, bajarMas, pedir, type Copia, type Precios } from "../copia.ts";
import { calibrar, sumarDias, type Cuantiles } from "../cuentas.ts";
import { descargas } from "../descargas.ts";
import { banda, boton, esperando, grupos, h, selector } from "../dom.ts";
import { empresa, porGrupo, PRINCIPALES } from "../empresas.ts";
import { seccionEsperar } from "../esperar.ts";
import * as f from "../formato.ts";
import { HISTORICO, PRUEBA_MAS, PRUEBA_PRINCIPALES } from "../historico.ts";
import { seccionIdeas } from "../ideas.ts";
import { seccionRepartir } from "../repartir.ts";
import { seccionRiesgo } from "../riesgo.ts";
import { seccionValor } from "../seccion-valor.ts";
import { seccionSenales } from "../seccion-senales.ts";
import { probabilidad, REFERENCIAS, REGLAS_ACCIONES } from "../senales.ts";
import { seccionDividendos } from "./dividendos.ts";
import { seccionPuntaje } from "./puntaje.ts";
import { COMO, valorDe } from "./valor.ts";
import { irA } from "../rutas.ts";
import { copiaVieja, otraVez, pedirUltimos, ultimosGuardados, type Ultimos } from "../ultimos.ts";
import { enlaceGeneral, seccionGeneral } from "./general.ts";

const DEMORA_MS = 400, INICIAL = "GGAL";

function armar(raiz: HTMLElement, copia: Copia) {
  const principales = PRINCIPALES.filter((e) => copia.series[e.ticker]), cuantiles = new Map<string, Cuantiles>();
  let ticker = copia.series[INICIAL] ? INICIAL : principales[0]!.ticker, monto = f.MONTO_INICIAL, anios = 5, medicion = HISTORICO[1], precios: Precios = alInstante(copia, ticker);
  let ultimos: Ultimos | null = ultimosGuardados(copia), motivo: string | undefined;
  // Los diez años se cuentan desde hoy, para que el mes no cambie solo cuando llegan precios nuevos
  let desde = sumarDias(f.hoyAca(), -3652).slice(0, 7);
  let corte = new AbortController(), reloj: ReturnType<typeof setTimeout> | undefined;
  /** Lo que ya se pidió en esta visita, para no insistirle a data912. */
  const pedidos = new Map<string, Precios>();

  const campo = h("input", { id: "monto", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: 20, value: f.entero(monto), "aria-describedby": "error-monto" }) as HTMLInputElement;
  const error = h("p", { id: "error-monto", class: "error", role: "status" }), lista = h("select", { id: "empresa" }, ...grupos(porGrupo((t) => !!copia.series[t] || copia.mas.includes(t)).map((g) => ({ grupo: g.grupo, opciones: g.empresas.map((e) => [e.ticker, `${e.nombre} (${e.rubro})`]) })))) as HTMLSelectElement;
  lista.value = ticker;
  const trayendo = h("p", { class: "trayendo", role: "status" });
  const formulario = h("form", { id: "elegir", autocomplete: "off" },
    h("div", { class: "campo" }, h("label", { for: "monto" }, "Pongo"), h("div", { class: "con-signo" }, h("span", { "aria-hidden": "true" }, "$"), campo)),
    h("div", { class: "campo" }, h("label", { for: "empresa" }, "en acciones de"), lista),
    h("div", { class: "campo" }, h("span", { "aria-hidden": "true" }, "y miro a"), selector("plazo", "Plazo", HISTORICO.map((m) => [String(m.ruedas), m.plazo]), String(medicion.ruedas), (v) => { medicion = HISTORICO.find((m) => String(m.ruedas) === v)!; pintar(); })), error, trayendo);
  const estado = h("p", { class: "nota estado", role: "status" });
  const historia = [seccionEsperar((mes) => { desde = mes; pintarHistoria(); }), seccionRepartir()], balances = seccionBalances(), ideas = seccionIdeas(), general = seccionGeneral(new URL(URL_MAS, document.baseURI).href, (n) => { anios = n; pintarHistoria(); }), excel = descargas("de esta empresa", async () => { const c = contexto(), [m, todas] = await Promise.all([import("./excel.ts"), general.completo(c)]); return m.libro(c, todas); });
  const caraOBarata = seccionValor("valor"), valor = { nodo: caraOBarata.nodo, pintar(c: Contexto) { const { x, medio, quienes, motivo } = valorDe(c), { senales, estado } = x.perfil; caraOBarata.pintar(c.empresa.nombre, x.valor, medio, quienes, COMO, motivo); dividendos.pintar(x, c.anios); puntaje.pintar(x); datos.pintar(senales, probabilidad(estado, REFERENCIAS.antecedentes.acciones, "una acción")); } }, datos = seccionSenales("senales", REGLAS_ACCIONES), dividendos = seccionDividendos(), puntaje = seccionPuntaje();
  const secciones = [seccionRiesgo(formulario, estado), seccionCaida(), ...historia, balances, valor, ideas];
  secciones[0]!.nodo.append(excel.nodo, enlaceGeneral());

  /** El rango se calibra con el grupo en el que se lo probó: las 16 principales o las otras. */
  function calibrado(mas: boolean): Cuantiles {
    const clave = `${mas} ${medicion.ruedas}`, previo = cuantiles.get(clave);
    if (previo) return previo;
    const q = calibrar(Object.fromEntries(Object.entries(copia.series).filter(([t]) => !!empresa(t).mas === mas)), medicion.ruedas, sumarDias(copia.hasta, 1));
    cuantiles.set(clave, q);
    return q;
  }
  let bajando: Promise<void> | undefined;
  /** Las empresas que no vinieron con la primera carga: se bajan todas juntas, una sola vez. */
  function completar(): Promise<void> {
    return bajando ??= bajarMas(new URL(URL_MAS, document.baseURI).href, copia).then(() => {
      if (ultimos) try { ultimos = otraVez(ultimos, copia); } catch { /* las nuevas quedan con el precio de la copia */ }
      pintar();
    }, (e) => { bajando = undefined; throw e; });
  }
  const contexto = (): Contexto => ({ empresa: empresa(ticker), monto, desde, medicion, cuantiles: calibrado(!!empresa(ticker).mas), prueba: empresa(ticker).mas ? PRUEBA_MAS : PRUEBA_PRINCIPALES, anios, completar, precios, copia, ultimos, ...(motivo && { motivo }) });
  function pintar() {
    const c = contexto();
    for (const s of [...secciones, general]) s.pintar(c);
    excel.limpiar();
  }
  /** Lo que depende de la fecha de compra y del último precio de todas. */
  function pintarHistoria() {
    const c = contexto();
    for (const s of [...historia, valor, general]) s.pintar(c);
    excel.limpiar();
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
  /** Cambia de empresa. Si sus precios todavía no están, sigue la anterior hasta que lleguen. */
  function elegir() {
    const t = lista.value;
    trayendo.replaceChildren();
    if (copia.series[t]) { ticker = t; traer(DEMORA_MS); return; }
    trayendo.replaceChildren(`Trayendo los precios de ${empresa(t).nombre}…`);
    completar().then(() => { if (lista.value === t) elegir(); }, (e) => {
      console.error(e);
      if (lista.value !== t) return;
      lista.value = ticker;
      trayendo.replaceChildren(`No pudimos traer los precios de ${empresa(t).nombre}. Seguís viendo ${empresa(ticker).nombre}. `, boton("Probar de nuevo", () => { lista.value = t; elegir(); lista.focus(); }, "enlace"));
    });
  }
  lista.addEventListener("change", elegir);
  campo.addEventListener("input", () => {
    const v = f.leerMonto(campo.value), malo = v === null || v < f.MONTO_MINIMO || v > f.MONTO_MAXIMO;
    monto = v === null || v < f.MONTO_MINIMO ? f.MONTO_INICIAL : Math.min(v, f.MONTO_MAXIMO);
    error.replaceChildren(!malo ? "" : v !== null && v > f.MONTO_MAXIMO ? `El máximo es ${f.monto(f.MONTO_MAXIMO)}. Hacemos la cuenta con eso.`
      : `${v === null ? "Escribí un monto en pesos, solo con números." : `El mínimo es ${f.monto(f.MONTO_MINIMO)}.`} Mientras tanto, la cuenta usa ${f.monto(f.MONTO_INICIAL)}.`);
    campo.setAttribute("aria-invalid", String(malo));
    pintar();
  });
  campo.addEventListener("blur", () => { const v = f.leerMonto(campo.value); if (v !== null) campo.value = f.entero(v); });

  raiz.replaceChildren(secciones[0]!.nodo, datos.nodo, ...secciones.slice(1, -1).map((s) => s.nodo), dividendos.nodo, puntaje.nodo, seccionAdivinar(), ideas.nodo, general.nodo);
  traer(0);
  traerUltimos();
}

/** Abre la copia y, si la dirección apunta a una sección, va hasta ella. */
function empezar(raiz: HTMLElement) {
  raiz.replaceChildren(h("div", { class: "portada ancho" }, esperando("Abriendo los precios", 4)));
  bajarCopia(new URL(URL_COPIA, document.baseURI).href).then((c) => armar(raiz, c)).then(() => irA(raiz), (e) => {
    console.error(e);
    raiz.replaceChildren(h("div", { class: "portada ancho" }, h("h1", {}, "No pudimos abrir los precios."), banda("mal", h("p", {}, "Revisá la conexión a internet."), boton("Probar de nuevo", () => empezar(raiz)))));
  });
}
export function crear(): HTMLElement {
  const raiz = h("div", {});
  empezar(raiz);
  return raiz;
}
