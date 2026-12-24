/** Dibuja un informe ya validado: portada con el resultado de la prueba, cuánto creerle, estimaciones y método. */
import { banda, boton, h, icono, plegable, selector, tabla, ubicar } from "./dom.ts";
import { fiabilidadInforme, vistaHistorica } from "./fiabilidad.ts";
import * as f from "./formato.ts";
import { barras, lineas } from "./grafico.ts";
import { CLAVES, lectura, nombrePlazo, plazosMedidos, SIN_PLAZOS, ypfdSinCorregir, type Clave, type Horizonte, type Informe, type Lectura, type Prediccion } from "./informe.ts";

interface Opciones {
  /** En «Mi cuenta» los nombres llevan un prefijo: la demo sigue en la misma página. */
  prefijo: string;
  /** Qué son estos datos, en letra secundaria junto a los resultados. */
  origen: string;
  /** Lo mismo en dos o tres palabras, a la vista en cada parte que muestra números. */
  sello: string;
  /** Una frase antes de la conclusión, para quien no conoce la página. */
  presentacion?: string;
  alto?: number;
}

const enMoneda = (i: Informe) => (i.moneda === "ARS nominal" ? "pesos" : i.moneda);
const ICONOS = { bien: "ok", mal: "no", neutra: "duda" } as const;
const juicio = (l: Lectura) => h("strong", { class: `juicio ${l.tipo}` }, icono(ICONOS[l.tipo]), l.corto);

/** Portada y cuerpo comparten el plazo elegido. */
export function vistaInforme(i: Informe, o: Opciones): { portada: HTMLElement; fiabilidad: HTMLElement; cuerpo: HTMLElement } {
  const claves = plazosMedidos(i);
  if (!claves.length) {
    return { portada: h("div", { class: "portada" }, h("div", { class: "cartel" }, h("h1", {}, h("span", {}, "Falta historia."), " ", h("span", { class: "b" }, "No hay veredicto.")), h("div", { class: "guia" }, h("p", {}, SIN_PLAZOS)))),
      fiabilidad: h("div", {}),
      cuerpo: h("div", {}, h("div", { class: "detalles" }, metodo(i))) };
  }
  const nombre = (k: Clave) => nombrePlazo(i.horizontes[k]);
  const titular = h("h1", { "aria-live": "polite" }), frase = h("p", {}), grafico = h("div", { class: "grafico" });
  const conclusion = h("p", {}), empresas = h("div", {}), prueba = h("div", {}), creerle = h("div", { class: "medido" });
  const tituloEmpresas = h("h2", { id: `t-${o.prefijo}predicciones` }), sello = () => h("p", { class: "sello" }, o.sello);

  function pintar(k: Clave) {
    const z = i.horizontes[k], l = lectura(z), modelo = z.modelo.retorno_pct, mantener = z.comprar_y_mantener.retorno_pct;
    titular.replaceChildren(h("span", {}, l.titular[0]), " ", h("span", { class: "b" }, l.titular[1]));
    frase.replaceChildren(o.presentacion ? `${o.presentacion} ` : "", l.detalle);
    grafico.replaceChildren(...(z.curva ? [lineas(z.curva, o.alto)] : modelo !== null && mantener !== null ? [barras(modelo, mantener)] : []));
    creerle.replaceChildren(...fiabilidadInforme(z));
    const sinSenal = !i.predicciones.some((p) => p[k].retorno_pct !== null) && i.predicciones.some((p) => p[k].rango_pct);
    tituloEmpresas.replaceChildren(sinSenal ? "Hasta dónde puede moverse cada empresa" : "Qué estima para cada empresa");
    conclusion.replaceChildren(...(sinSenal ? [h("strong", { class: "juicio neutra" }, icono("duda"), "Sin señal."), " El modelo no demostró que le gana a lo simple, así que no damos un número. El rango sí se puede dar: sale de cuánto se mueve cada acción."]
      : [juicio(l), ` ${l.consejo}`]));
    empresas.replaceChildren(...estimaciones(i, k, nombre(k)));
    prueba.replaceChildren(...detalle(z));
  }
  const selectores = ["a", "b", "c"].map((lugar) => selector(`${o.prefijo}plazo-${lugar}`, "Plazo", claves.map((k) => [k, nombre(k)]), claves[0]!, (v) => {
    for (const s of selectores) for (const r of s.querySelectorAll("input")) r.checked = r.value === v;
    pintar(v as Clave);
  }));
  pintar(claves[0]!);

  return {
    portada: h("section", { class: "portada", id: `${o.prefijo}resultado`, "aria-label": "Resultado de la prueba" },
      h("div", { class: "cartel" }, titular, h("div", { class: "guia" }, frase, selectores[0])),
      grafico, h("p", { class: "nota origen" }, `${o.origen} Rendimiento en ${enMoneda(i)}, después de comisiones.`)),
    fiabilidad: h("section", { class: "seccion", id: `${o.prefijo}fiabilidad`, "aria-labelledby": `t-${o.prefijo}fiabilidad` },
      h("div", { class: "cabeza" }, h("div", {}, sello(), h("h2", { id: `t-${o.prefijo}fiabilidad` }, "¿Cuánto le podés creer?")), selectores[2]), creerle),
    cuerpo: h("section", { class: "seccion", id: `${o.prefijo}predicciones`, "aria-labelledby": `t-${o.prefijo}predicciones` },
      h("div", { class: "cabeza" }, h("div", {}, sello(), tituloEmpresas, conclusion), selectores[1]),
      empresas,
      h("div", { class: "detalles" }, plegable("Ver la prueba completa", prueba),
        plegable("Cómo leer el rango", h("p", {}, claves.some((k) => i.horizontes[k].fiabilidad)
          ? "La barra sale de cuánto se movió cada empresa en el último tiempo. Está calculada para que 80 de cada 100 veces el precio termine adentro; más arriba se ve cuántas veces pasó en la prueba. No es un límite. Si hay un punto, es la estimación."
          : "El punto es la estimación. La barra cubre el error habitual que tuvo el modelo en la prueba y deja afuera el 10 % de los casos en cada punta. No es una probabilidad ni un límite.")),
        metodo(i))),
  };
}

// ---------- Estimaciones ----------
/** Misma escala para todas las empresas, con el cero en el medio. */
function escalaRango(ps: Prediccion[], k: Clave) {
  const maximo = Math.max(1, ...ps.flatMap((p) => [p[k].retorno_pct ?? 0, p[k].rango_pct?.pesimista ?? 0, p[k].rango_pct?.optimista ?? 0]).map(Math.abs));
  // Deja lugar a los costados para escribir las dos puntas de cada rango.
  const lim = maximo <= 2.5 ? 4 : Math.ceil(maximo * 1.5 / 10) * 10;
  return { marcas: [-lim, -lim / 2, 0, lim / 2, lim], pos: (v: number) => (v + lim) / (2 * lim) * 100 };
}
type EscalaRango = ReturnType<typeof escalaRango>;

function estimaciones(i: Informe, k: Clave, plazo: string): HTMLElement[] {
  const hay = (p: Prediccion) => p[k].retorno_pct !== null || p[k].rango_pct !== null, conNumero = i.predicciones.some((p) => p[k].retorno_pct !== null);
  // Sin señal no hay ranking: quedan por orden alfabético.
  const con = i.predicciones.filter(hay).sort((a, b) => (b[k].retorno_pct ?? -Infinity) - (a[k].retorno_pct ?? -Infinity) || a.nombre.localeCompare(b.nombre, "es"));
  if (!con.length) return [h("p", {}, "Este informe no trae estimaciones para este plazo.")];
  const e = escalaRango(con, k), sin = i.predicciones.filter((p) => !hay(p));
  const cabeza = (texto: string, ...x: (Node | false)[]) => h("th", { role: "columnheader", scope: "col" }, x.length ? h("span", { class: "oculto" }, texto) : texto, ...x);
  const filas = con.map((p) => fila(p, k, e));
  const t = h("table", { class: "pizarra plegada", role: "table" }, h("caption", { class: "oculto" }, conNumero ? `Estimación a ${plazo}, de mayor a menor` : `Rango a ${plazo}, por orden alfabético`),
    h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, cabeza("Empresa"), cabeza("Precio"), cabeza("Estimación"),
      cabeza("Rango", h("div", { class: "regla", "aria-hidden": "true" }, ...e.marcas.map((m) => ubicar(h("span", {}, `${f.decimalCorto(m)} %`), { left: `${e.pos(m)}%` })))))),
    h("tbody", { role: "rowgroup" }, ...filas));
  // El CSS decide cuántas filas entran plegadas: ocho en pantallas anchas y cuatro en teléfonos.
  const mas = boton(`Ver las ${con.length} empresas`, () => {
    const primera = filas.find((x) => !x.checkVisibility());
    t.classList.remove("plegada");
    mas.remove();
    primera?.focus();
  }, `secundario mas ${con.length > 8 ? "" : con.length > 4 ? "solo-chico" : "nunca"}`);
  const valores = con.flatMap((p) => p[k].retorno_pct ?? []), iguales = valores.length > 1 && Math.max(...valores) - Math.min(...valores) < 1;
  return [t, mas,
    ...(iguales ? [h("p", { class: "nota" }, "Las estimaciones son casi iguales: el modelo no encontró diferencias entre las empresas.")] : []),
    ...(sin.length ? [h("p", { class: "nota" }, `Sin datos a este plazo: ${sin.map((p) => p.ticker).join(", ")}.`)] : [])];
}

function fila(p: Prediccion, k: Clave, e: EscalaRango) {
  const v = p[k].retorno_pct, r = p[k].rango_pct;
  return h("tr", { role: "row", tabindex: -1 },
    h("th", { role: "rowheader", scope: "row" }, p.nombre, h("small", {}, p.ticker)),
    h("td", { role: "cell", class: "precio" }, p.precio === null ? f.SIN_DATO : f.pesosCortos(p.precio)),
    h("td", { role: "cell", class: v === null ? "valor sin-senal" : "valor" }, v === null ? "Sin señal" : f.pct(v)),
    h("td", { role: "cell" }, r ? h("span", { class: "oculto" }, `${f.pct(r.pesimista)} a ${f.pct(r.optimista)}`) : h("span", { class: "nota" }, "sin rango"),
      h("div", { class: "tira", "aria-hidden": "true" }, ...e.marcas.map((m) => ubicar(h("i", { class: m === 0 ? "cero" : "" }), { left: `${e.pos(m)}%` })),
        r && ubicar(h("div", { class: "rango" }), { left: `${e.pos(r.pesimista)}%`, width: `${e.pos(r.optimista) - e.pos(r.pesimista)}%` }),
        r && ubicar(h("span", { class: "desde" }, f.pct(r.pesimista)), { left: `${e.pos(r.pesimista)}%` }),
        r && ubicar(h("span", { class: "hasta" }, f.pct(r.optimista)), { right: `${100 - e.pos(r.optimista)}%` }),
        v !== null && ubicar(h("div", { class: "punto" }), { left: `${e.pos(v)}%` }))));
}

// ---------- Detalle ----------
function detalle(z: Horizonte): HTMLElement[] {
  return [
    h("p", {}, z.periodo_prueba ? `Del ${f.dia(z.periodo_prueba.desde)} al ${f.dia(z.periodo_prueba.hasta)}, ` : "Fechas sin informar, ",
      z.n_periodos === null ? "cantidad de períodos sin informar." : `${f.entero(z.n_periodos)} períodos de ${z.ruedas} ruedas de bolsa que no se superponen.`,
      z.n_periodos !== null && z.n_periodos < 30 && " Son pocos: el resultado puede deberse al azar."),
    tabla("Modelo contra comprar y esperar", ["Medida", "Modelo", "Comprar y esperar"], [
      ["Rendimiento total", f.pct(z.modelo.retorno_pct), f.pct(z.comprar_y_mantener.retorno_pct)],
      ["Peor caída", f.pct(z.modelo.max_drawdown_pct), f.pct(z.comprar_y_mantener.max_drawdown_pct)],
      ["Sharpe anualizado", f.decimal(z.modelo.sharpe), f.decimal(z.comprar_y_mantener.sharpe)],
      ["Acertó si subía o bajaba", f.pct(z.modelo.accuracy_pct, false), `${f.pct(z.siempre_sube_accuracy_pct, false)} *`],
    ]),
    h("p", { class: "nota" }, "* Diciendo siempre «sube»."),
  ];
}

function metodo(i: Informe) {
  const sinMedir = CLAVES.filter((k) => !i.horizontes[k].evaluable).map((k) => i.horizontes[k]);
  return plegable("Qué supone la prueba", h("ul", { class: "puntos" },
    h("li", {}, "Reparte la plata en partes iguales entre las empresas. ", i.ventas_en_corto === true ? "Compra las que estima en suba y vende en corto las demás."
      : i.ventas_en_corto === false ? "Compra las que estima en suba; el resto queda en pesos sin rendir." : ""),
    h("li", {}, `Cobra ${f.pct(i.comision_por_lado_pct, false)} de comisión por cada compra o venta. No cuenta impuestos ni la diferencia entre puntas.`),
    h("li", {}, `Los rendimientos son en ${enMoneda(i)}: no descuentan inflación ni devaluación.`),
    h("li", {}, "Usa las empresas que hoy están en el panel, lo que mejora los resultados pasados del modelo y también los de comprar y esperar."),
    sinMedir.length > 0 && h("li", {}, sinMedir.map((z) => `No se midió el plazo de ${nombrePlazo(z)}: ${z.motivo ?? "falta historia de precios"}.`).join(" "))));
}

// ---------- Informe propio ----------
export const NOMBRES_MACRO: Record<string, [string, (v: number) => string]> = {
  dolar_oficial: ["Dólar oficial (minorista)", f.pesos],
  inflacion_mensual: ["Inflación mensual", (v) => f.pct(v, false)],
  inflacion_interanual: ["Inflación interanual", (v) => f.pct(v, false)],
  tasa_badlar: ["Tasa BADLAR", (v) => f.pct(v, false)],
  reservas: ["Reservas", (v) => `USD ${f.entero(v)} millones`],
  cer: ["CER", f.decimal],
};
const nombreMacro = (clave: string) => NOMBRES_MACRO[clave]?.[0] ?? clave;
export const datosEconomicos = (datos: { nombre: string; texto: string; fecha: string | null }[]) => h("dl", { class: "economia" },
  ...datos.map((d) => h("div", {}, h("dt", {}, d.nombre, d.fecha && h("small", {}, `al ${f.dia(d.fecha)}`)), h("dd", {}, d.texto))));

/** Informe con precios reales: suma los avisos y los datos económicos que usó. */
export function vistaReal(i: Informe): HTMLElement[] {
  const dias = f.diasDesde(i.datos_hasta);
  const { portada, fiabilidad, cuerpo } = vistaInforme(i, { prefijo: "mio-", alto: 340, sello: "Tu informe, precios de IOL", origen: `Precios de IOL hasta el ${f.dia(i.datos_hasta)} (${f.haceDias(dias)}).` });
  // El veredicto de cada plazo ya está en la prueba completa.
  const avisos = i.avisos.filter((a) => !/^(2w|1m|6m):/.test(a)).map((a) => a.replace(/^Dato macro (\w+):/, (_, v: string) => `${nombreMacro(v)}:`));
  cuerpo.querySelector(".detalles")!.append(plegable("Economía al generar el informe",
    h("p", {}, "Datos del Banco Central. Sus series sí entran en el entrenamiento."),
    i.macro?.variables.length ? datosEconomicos(i.macro.variables.map((v) => ({ nombre: nombreMacro(v.clave), texto: (NOMBRES_MACRO[v.clave]?.[1] ?? f.decimal)(v.valor), fecha: v.fecha })))
      : h("p", {}, "No se pudieron leer: el modelo se entrenó sin ellos.")));
  return [portada, ...(ypfdSinCorregir(i) ? [banda("mal", h("p", {}, h("strong", {}, "No uses lo que dice de YPFD. "), "IOL no había ajustado su división de acciones 10 a 1 del 03/08/2026 y este informe la tomó como una caída de 90 %. También altera los resultados del modelo. Entrená uno nuevo."))] : []),
    ...(dias > 7 ? [banda("info", h("p", {}, h("strong", {}, "Informe viejo. "), "Los precios tienen más de una semana."))] : []),
    ...(avisos.length ? [banda("info", h("strong", {}, "Avisos del informe"), h("ul", {}, ...avisos.map((a) => h("li", {}, a))))] : []), fiabilidad, cuerpo, vistaHistorica("mio-")];
}
