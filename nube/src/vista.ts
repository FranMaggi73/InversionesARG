/** Dibuja un informe ya validado. */
import { aviso, h, insignia, tabla } from "./dom.ts";
import { escala, type Escala } from "./escala.ts";
import * as f from "./formato.ts";
import { CLAVES, lectura, nombrePlazo, plazosMedidos, type Clave, type Horizonte, type Informe, type Prediccion } from "./informe.ts";

const enMoneda = (i: Informe) => (i.moneda === "ARS nominal" ? "pesos" : i.moneda);
// En «Mi cuenta» los identificadores llevan un prefijo: la demo sigue en la misma página.
let prefijo = "";
const seccion = (id: string, titulo: string, ...hijos: Parameters<typeof h>[2][]) =>
  h("section", { id: prefijo + id, "aria-labelledby": `t-${prefijo}${id}` }, h("h2", { id: `t-${prefijo}${id}` }, titulo), ...hijos);

const ubicar = (e: HTMLElement, propiedades: Record<string, string>) => {
  for (const [k, v] of Object.entries(propiedades)) e.style.setProperty(k, v);
  return e;
};

export const vistaInforme = (i: Informe) => { prefijo = ""; return [evaluacion(i), predicciones(i), supuestos(i)].filter((x) => x !== null); };
/** Informe propio, con precios reales: suma la procedencia y los datos económicos usados. */
export const vistaReal = (i: Informe) => { prefijo = "mio-"; return [procedencia(i), evaluacion(i), predicciones(i), contexto(i), supuestos(i)].filter((x) => x !== null); };

function procedencia(i: Informe) {
  const dias = f.diasDesde(i.datos_hasta);
  return h("div", {},
    h("p", {}, insignia("bien", "Precios reales"), " Generado el ", h("strong", {}, f.fechaHora(i.generado_en)), ", con precios de IOL hasta el ", h("strong", {}, f.dia(i.datos_hasta)), ` (${f.haceDias(dias)}).`),
    dias > 7 && aviso("alerta", h("strong", {}, "Informe viejo. "), "Los precios tienen más de una semana."),
    i.avisos.length > 0 && aviso("alerta", h("strong", {}, "Avisos del informe"),
      h("ul", {}, ...i.avisos.map((a) => h("li", {}, a.replace(/^(2w|1m|6m):/, (_, k: Clave) => `${nombrePlazo(i.horizontes[k])}:`).replace(/^Dato macro (\w+):/, (_, v: string) => `${nombreMacro(v)}:`))))));
}

const MACRO: Record<string, [string, (v: number) => string]> = {
  dolar_oficial: ["Dólar oficial (minorista)", f.pesos],
  inflacion_mensual: ["Inflación mensual", (v) => f.pct(v, false)],
  inflacion_interanual: ["Inflación interanual", (v) => f.pct(v, false)],
  tasa_badlar: ["Tasa BADLAR", (v) => f.pct(v, false)],
  reservas: ["Reservas", (v) => `USD ${f.entero(v)} millones`],
  cer: ["CER", f.decimal],
};
const nombreMacro = (clave: string) => MACRO[clave]?.[0] ?? clave;

function contexto(i: Informe) {
  return seccion("economia", "Economía al generar el informe",
    h("p", {}, "Datos del Banco Central. Sus series sí entran en el entrenamiento."),
    i.macro?.variables.length ? h("dl", { class: "grilla cifras" }, ...i.macro.variables.map((v) => h("div", { class: "tarjeta" },
      h("dt", {}, nombreMacro(v.clave)), h("dd", {}, (MACRO[v.clave]?.[1] ?? f.decimal)(v.valor), v.fecha && h("small", {}, `al ${f.dia(v.fecha)}`)))))
      : aviso("info", "No se pudieron leer los datos del Banco Central: el modelo se entrenó sin ellos."));
}

// ---------- Evaluación ----------
function evaluacion(i: Informe) {
  const claves = plazosMedidos(i);
  if (!claves.length) return seccion("evaluacion", "¿Se le puede creer?", aviso("info", "Con esta historia de precios no se pudo medir el modelo, así que no hay predicciones."));
  const medidos = claves.filter((k) => i.horizontes[k].modelo.retorno_pct !== null && i.horizontes[k].comprar_y_mantener.retorno_pct !== null);
  return seccion("evaluacion", "¿Se le puede creer?",
    h("p", {}, "Se probó el modelo en fechas que no vio al entrenarse y se lo comparó con lo más simple: comprar todas las acciones y no tocarlas."),
    h("div", { class: "grilla" }, ...claves.map((k) => {
      const l = lectura(i.horizontes[k]);
      return h("article", { class: "tarjeta" }, h("h3", {}, nombrePlazo(i.horizontes[k]), h("small", {}, `${i.horizontes[k].ruedas} ruedas de bolsa`)), insignia(l.tipo, l.titulo), h("p", {}, l.detalle));
    })),
    medidos.length > 0 && graficoRetornos(i, medidos),
    ...claves.map((k) => detalle(nombrePlazo(i.horizontes[k]), i.horizontes[k])));
}

function graficoRetornos(i: Informe, claves: Clave[]) {
  const pares = claves.map((k) => [k, i.horizontes[k].modelo.retorno_pct!, i.horizontes[k].comprar_y_mantener.retorno_pct!] as const);
  const e = escala(pares.flatMap(([, a, b]) => [a, b]), 4);
  const barra = (serie: string, nombre: string, v: number) => h("div", { class: "barra" },
    h("span", { class: "oculto" }, `${nombre}: `),
    h("div", { class: "pista", "aria-hidden": "true" }, ...rejilla(e),
      ubicar(h("div", { class: `relleno ${serie} ${v < 0 ? "negativa" : ""}` }), { left: `${e.pos(Math.min(0, v))}%`, width: `${Math.abs(e.pos(v) - e.pos(0))}%` })),
    h("span", { class: "valor" }, f.pct(v)));
  return h("figure", { class: "tarjeta" },
    h("figcaption", {}, h("strong", {}, "Retorno total en el período de prueba"), h("small", {}, `Después de comisiones, en ${enMoneda(i)}. No es una promesa de lo que va a pasar.`)),
    h("p", { class: "leyenda", "aria-hidden": "true" }, h("span", { class: "muestra modelo" }), "Modelo", h("span", { class: "muestra mantener" }), "Comprar y mantener"),
    ...pares.map(([k, modelo, mantener]) => h("div", { class: "par" }, h("div", { class: "rotulo" }, nombrePlazo(i.horizontes[k])),
      h("div", {}, barra("modelo", "Modelo", modelo), barra("mantener", "Comprar y mantener", mantener)))));
}

const rejilla = (e: Escala) => e.ticks.map((t) => ubicar(h("i", { class: t === 0 ? "cero" : "" }), { left: `${e.pos(t)}%` }));

function detalle(plazo: string, z: Horizonte) {
  const filas: [string, string, string][] = [
    ["Retorno total", f.pct(z.modelo.retorno_pct), f.pct(z.comprar_y_mantener.retorno_pct)],
    ["Acierto de dirección", f.pct(z.modelo.accuracy_pct, false), `${f.pct(z.siempre_sube_accuracy_pct, false)} (diciendo siempre «sube»)`],
    ["Sharpe anualizado", f.decimal(z.modelo.sharpe), f.decimal(z.comprar_y_mantener.sharpe)],
    ["Peor caída", f.pct(z.modelo.max_drawdown_pct), f.pct(z.comprar_y_mantener.max_drawdown_pct)],
  ];
  const v = z.ventaja;
  return h("details", { class: "tarjeta" }, h("summary", {}, `Detalle de la prueba a ${plazo}`),
    h("p", {}, z.periodo_prueba ? `Del ${f.dia(z.periodo_prueba.desde)} al ${f.dia(z.periodo_prueba.hasta)}, ` : "Fechas sin informar, ",
      z.n_periodos === null ? "cantidad de períodos sin informar." : `${f.entero(z.n_periodos)} períodos que no se superponen.`,
      z.n_periodos !== null && z.n_periodos < 30 && " Son pocos: el resultado puede deberse al azar."),
    tabla("Modelo contra la alternativa simple", ["Medida", "Modelo", "Comprar y mantener"], filas),
    v && h("p", {}, `Diferencia de acierto: ${f.puntos(v.pp)} puntos (intervalo de 95 %: ${f.puntos(v.ic95_min_pp)} a ${f.puntos(v.ic95_max_pp)}). Conclusión: ${v.veredicto}.`),
    z.error_medio_pp !== null && h("p", {}, `En promedio, cada estimación le erró por ${f.puntos(z.error_medio_pp, false)} puntos porcentuales.`));
}

// ---------- Predicciones ----------
function predicciones(i: Informe) {
  const claves = plazosMedidos(i);
  if (!claves.length) return null;
  const zona = h("div", { "aria-live": "polite" });
  const elegir = (k: Clave) => zona.replaceChildren(...tablaHorizonte(i, k));
  const opciones = claves.map((k, n) => {
    const radio = h("input", { type: "radio", name: `${prefijo}plazo`, value: k, ...(n ? {} : { checked: "" }) });
    radio.addEventListener("change", () => elegir(k));
    return h("label", {}, radio, h("span", {}, nombrePlazo(i.horizontes[k])));
  });
  elegir(claves[0]!);
  return seccion("predicciones", "Predicciones por empresa",
    h("p", {}, `Cuánto estima el modelo que cambiaría cada precio, en ${enMoneda(i)} (sin descontar inflación). El rango cubre el error habitual que tuvo en la prueba, dejando afuera el 10 % de los casos en cada punta; no es una probabilidad ni un límite.`),
    h("fieldset", { class: "segmentos" }, h("legend", { class: "oculto" }, "Plazo de la predicción"), ...opciones), zona);
}

function tablaHorizonte(i: Informe, k: Clave): HTMLElement[] {
  const l = lectura(i.horizontes[k]);
  const estado = h("p", { class: "estado" }, insignia(l.tipo, l.titulo), ` ${l.detalle}`);
  if (!i.predicciones.length) return [aviso("info", "El informe no trae predicciones.")];
  if (i.predicciones.every((p) => p[k].retorno_pct === null)) return [estado, aviso("info", `Este informe no tiene estimaciones a ${nombrePlazo(i.horizontes[k])}.`)];
  const orden = [...i.predicciones].sort((a, b) => (b[k].retorno_pct ?? -Infinity) - (a[k].retorno_pct ?? -Infinity));
  const e = escala(orden.flatMap((p) => [p[k].retorno_pct ?? 0, p[k].rango_pct?.pesimista ?? 0, p[k].rango_pct?.optimista ?? 0]));
  const eje = h("div", { class: "eje", "aria-hidden": "true" }, h("div", { class: "pista" },
    ...e.ticks.map((t) => ubicar(h("span", {}, f.entero(t).replace("-", "−")), { left: `${e.pos(t)}%` }))), h("small", {}, "Cambio estimado, en %"));
  const t = tabla(`Estimación a ${nombrePlazo(i.horizontes[k])}, de mayor a menor`, ["Empresa", "Precio", "Estimación", "Rango", "Gráfico"], orden.map((p) => fila(p, k, e, l.tipo !== "bien")), "predicciones");
  const valores = orden.flatMap((p) => p[k].retorno_pct ?? []);
  const iguales = valores.length > 1 && valores[0]! - valores.at(-1)! < 1;
  return [estado, h("div", { class: "tarjeta" }, t, eje),
    ...(iguales ? [h("p", { class: "nota" }, "Las estimaciones son casi iguales: el modelo no encontró diferencias entre las empresas.")] : [])];
}

function fila(p: Prediccion, k: Clave, e: Escala, incierta: boolean) {
  const { retorno_pct: v, rango_pct: r } = p[k];
  return [
    h("span", {}, p.nombre, h("small", {}, p.ticker)),
    p.precio === null ? f.SIN_DATO : f.pesos(p.precio),
    v === null ? h("span", { class: "tenue" }, "sin estimación") : h("span", {}, h("strong", {}, f.pct(v)), incierta && h("small", {}, "incierta")),
    r ? `${f.pct(r.pesimista)} a ${f.pct(r.optimista)}` : h("span", { class: "tenue" }, f.SIN_DATO),
    h("div", { class: "pista", "aria-hidden": "true" }, ...rejilla(e),
      r && ubicar(h("div", { class: "rango" }), { left: `${e.pos(r.pesimista)}%`, width: `${e.pos(r.optimista) - e.pos(r.pesimista)}%` }),
      v !== null && ubicar(h("div", { class: "punto" }), { left: `${e.pos(v)}%` })),
  ];
}

function supuestos(i: Informe) {
  return seccion("supuestos", "Qué supone la prueba",
    h("ul", {},
      h("li", {}, "Reparte la plata en partes iguales entre las empresas. ", i.ventas_en_corto === true ? "Compra las que estima en suba y vende en corto las demás."
        : i.ventas_en_corto === false ? "Compra las que estima en suba; el resto queda en pesos sin rendir." : ""),
      h("li", {}, `Cobra ${f.pct(i.comision_por_lado_pct, false)} de comisión por cada compra o venta. No cuenta impuestos ni la diferencia entre puntas.`),
      h("li", {}, `Los retornos son en ${enMoneda(i)}: no descuentan inflación ni devaluación.`),
      h("li", {}, "Usa las empresas que hoy están en el panel, lo que mejora los resultados pasados del modelo y también los de comprar y mantener."),
      ...CLAVES.filter((k) => !i.horizontes[k].evaluable).map((k) => h("li", {}, `No se midió el plazo de ${nombrePlazo(i.horizontes[k])}: ${i.horizontes[k].motivo ?? "falta historia de precios"}.`))),
    h("p", { class: "nota" }, "Este informe se genera automáticamente y no es asesoramiento financiero. Invertir puede hacerte perder parte o todo el capital."));
}
