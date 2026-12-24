/**
 * «¿Cuánto le podés creer?»: lo que se midió, siempre al lado de una referencia y con su margen.
 * Los mismos dibujos sirven para el informe y para la medición histórica, que nunca se mezclan.
 */
import { h, icono, plegable, ubicar } from "./dom.ts";
import * as f from "./formato.ts";
import { periodos } from "./grafico.ts";
import { HISTORICO, FECHAS, MEDIDO_EL } from "./historico.ts";
import { nombrePlazo, type Horizonte } from "./informe.ts";

export interface Direccion {
  modelo: number; sube: number; margen: { min: number; max: number } | null;
  /** Modelo menos «siempre sube», en puntos. null si el informe no trae el margen. */
  diferencia: { pp: number; min: number; max: number } | null;
  /** También le gana a decir siempre «baja». */
  demostrable: boolean;
}
export interface Rango { prometido: number; adentro: number; min: number; max: number; abajo: number; arriba: number }
export interface Juicio { tipo: "bien" | "mal" | "neutra"; titulo: string; porque: string }

const ICONOS = { bien: "ok", mal: "no", neutra: "duda" } as const;
const RESULTADOS = "https://github.com/FranMaggi73/InversionesARG/blob/main/investigacion/RESULTADOS.md";

/** Solo gana o pierde si el margen entero cae de un lado. */
export function juicioDireccion(d: Direccion): Juicio {
  const x = d.diferencia;
  if (!x) return { tipo: "neutra", titulo: "No se puede saber si acierta más.", porque: "Este informe no trae el margen de error." };
  if (x.max < 0) return { tipo: "mal", titulo: "Acierta menos que decir siempre «sube».", porque: "Todo el margen de error queda del lado de «menos»." };
  if (x.min > 0 && d.demostrable) return { tipo: "bien", titulo: "Acierta más que decir siempre «sube».", porque: "Todo el margen de error queda del lado de «más»." };
  return { tipo: "neutra", titulo: "No se puede saber si acierta más.", porque: x.min > 0 ? "Le ganó a decir siempre «sube», pero no a decir siempre «baja»: en una época de caídas, cualquiera le gana a «sube»." : "El margen de error toca el medio: la diferencia puede ser casualidad." };
}

export function juicioRango(r: Rango): Juicio {
  if (r.max < r.prometido) return { tipo: "mal", titulo: "El rango promete más de lo que cumple.", porque: "El precio se le escapó más veces de lo prometido." };
  if (r.min > r.prometido) return { tipo: "neutra", titulo: "El rango es más ancho de lo necesario.", porque: "El precio terminó adentro más veces de lo prometido." };
  return { tipo: "bien", titulo: "El rango cumplió lo que promete.", porque: "Lo que pasó y lo prometido coinciden, dentro del margen de error." };
}

/** Redondea sin que la suma deje de dar 100. */
export function enteros(partes: number[]): number[] {
  const r = partes.map(Math.floor), falta = 100 - r.reduce((a, b) => a + b, 0);
  const orden = partes.map((p, i) => [p - Math.floor(p), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of orden.slice(0, Math.max(0, falta))) r[i]!++;
  return r;
}

const titulo = (j: Juicio) => h("h3", { class: `juicio ${j.tipo}` }, icono(ICONOS[j.tipo]), j.titulo);
const redondo = (v: number) => `${f.entero(v)}\u00a0%`;

// ---------- Acierto contra la referencia ----------
/** El porcentaje nunca va solo: al lado está lo que acertaba una regla que no piensa. */
function cifras(d: Direccion) {
  const una = (clase: string, antes: string, v: number, despues: string, nota: string | null) => h("div", { class: `medida ${clase}` },
    h("span", {}, antes), h("b", {}, f.pct(v, false)), h("span", {}, despues), nota && h("small", {}, nota));
  return h("div", { class: "cifras" },
    una("modelo", "Acertó si subía o bajaba el", d.modelo, "de las veces", d.margen && `Margen de error: de ${redondo(d.margen.min)} a ${redondo(d.margen.max)}`),
    una("sube", "Decir siempre «sube» acertaba el", d.sube, "de las veces", null));
}

const TOPES = [1, 2, 5, 10, 15, 20, 30, 50, 100];
function diferencia(d: Direccion): HTMLElement[] {
  const x = d.diferencia;
  if (!x) return [];
  const lim = TOPES.find((t) => t >= Math.max(Math.abs(x.min), Math.abs(x.max)) * 1.15) ?? 100, pos = (v: number) => (v + lim) / (2 * lim) * 100;
  const j = juicioDireccion(d), medido = `La diferencia fue de ${f.puntos(x.pp)} puntos; con el margen de error, entre ${f.puntos(x.min)} y ${f.puntos(x.max)}.`;
  return [
    h("div", { class: `diferencia ${j.tipo}`, role: "img", "aria-label": `Modelo contra decir siempre «sube». ${medido} ${j.titulo}` },
      h("div", { class: "lados" }, h("span", {}, "Acierta menos"), h("span", {}, "Acierta más")),
      h("div", { class: "eje" }, h("i", { class: "medio" }),
        ubicar(h("div", { class: "margen" }), { left: `${pos(x.min)}%`, width: `${pos(x.max) - pos(x.min)}%` }), ubicar(h("div", { class: "punto" }), { left: `${pos(x.pp)}%` })),
      h("div", { class: "lados escala" }, h("span", {}, f.decimalCorto(-lim)), h("span", {}, "igual que «sube»"), h("span", {}, `+${lim} puntos`))),
    h("p", {}, medido),
    // El dibujo solo muestra la comparación con «sube»: si el freno es la otra, hay que decirlo.
    ...(x.min > 0 && !d.demostrable ? [h("p", { class: "otra-regla" }, j.porque)] : []),
    h("p", { class: "nota" }, "La banda es el margen de error. Si toca la línea del medio, no se puede saber."),
  ];
}

const bloqueDireccion = (d: Direccion) => h("div", { class: "bloque direccion" }, cifras(d),
  h("div", { class: "lectura" }, titulo(juicioDireccion(d)), ...diferencia(d), !d.diferencia && h("p", {}, juicioDireccion(d).porque)));

// ---------- Rango ----------
function reparto(rotulo: string, partes: number[], clase: string) {
  return h("div", { class: `reparto ${clase}` }, h("span", { class: "que" }, rotulo),
    h("div", { class: "numeros" }, ...partes.map((p) => h("b", {}, f.entero(p)))),
    h("div", { class: "barra-rango" }, ...partes.map((p, i) => ubicar(h("i", { class: i === 1 ? "adentro" : "afuera" }), { "flex-grow": String(p) }))));
}
function bloqueRango(r: Rango, cuando: string) {
  const [abajo, adentro, arriba] = enteros([r.abajo, r.adentro, r.arriba]) as [number, number, number], fuera = (100 - r.prometido) / 2, j = juicioRango(r);
  return h("div", { class: "bloque rangos" }, titulo(j),
    h("p", {}, `${adentro} de cada 100 veces, el precio terminó adentro del rango. Se prometen ${f.entero(r.prometido)}.`),
    h("div", { class: "comparado", role: "img", "aria-label": `De cada 100 veces, ${cuando.toLowerCase()}: ${abajo} por debajo del rango, ${adentro} adentro y ${arriba} por encima. Prometido: ${fuera}, ${r.prometido} y ${fuera}.` },
      h("div", { class: "lados" }, h("span", {}, "Por debajo"), h("span", {}, "Adentro"), h("span", {}, "Por encima")),
      reparto(cuando, [abajo, adentro, arriba], "medicion"), reparto("Lo prometido", [fuera, r.prometido, fuera], "prometido")),
    h("p", { class: "nota" }, "Lo rayado son las veces que el precio se escapó del rango."));
}

// ---------- Del informe ----------
function deInforme(z: Horizonte): Direccion | null {
  const modelo = z.modelo.accuracy_pct, sube = z.siempre_sube_accuracy_pct, v = z.ventaja, x = z.fiabilidad;
  if (modelo === null || sube === null) return null;
  return { modelo, sube, margen: x && { min: x.acierto_ic95_min_pct, max: x.acierto_ic95_max_pct }, diferencia: v && { pp: v.pp, min: v.ic95_min_pp, max: v.ic95_max_pp }, demostrable: v?.demostrable ?? false };
}

/** Lo medido en la prueba de este informe. Lo que un informe viejo no trae, no se dibuja. */
export function fiabilidadInforme(z: Horizonte): HTMLElement[] {
  const d = deInforme(z), r = z.fiabilidad?.rango, p = z.fiabilidad?.periodos, plazo = nombrePlazo(z), n = z.n_periodos;
  return [
    d ? bloqueDireccion(d) : h("p", {}, "Este informe no trae cuántas veces acertó."),
    h("div", { class: "pares" },
      r ? bloqueRango({ prometido: r.prometido_pct, adentro: r.adentro_pct, min: r.ic95_min_pct, max: r.ic95_max_pct, abajo: r.abajo_pct, arriba: r.arriba_pct }, "En la prueba") : null,
      p && p.fechas.length > 1 ? bloquePeriodos(p, plazo) : null),
    ...(z.fiabilidad ? [] : [h("p", { class: "nota" }, "Es un informe anterior: no guardó cuántas veces cumplió el rango ni los aciertos de cada período.")]),
    plegable("Cómo se midió", h("ul", { class: "puntos" },
      h("li", {}, z.periodo_prueba ? `En fechas que el modelo no había visto, del ${f.dia(z.periodo_prueba.desde)} al ${f.dia(z.periodo_prueba.hasta)}. ` : "",
        n === null ? "" : `Son ${f.entero(n)} períodos de ${z.ruedas} ruedas que no se superponen.${n < 30 ? " Son pocos: el resultado puede deberse al azar." : ""}`),
      z.ventaja && h("li", {}, `Diferencia de acierto: ${f.puntos(z.ventaja.pp)} puntos, con un intervalo de confianza de 95 % de ${f.puntos(z.ventaja.ic95_min_pp)} a ${f.puntos(z.ventaja.ic95_max_pp)}. Conclusión: ${z.ventaja.veredicto}.`),
      z.ventaja && h("li", {}, `El margen de error se calcula sorteando muchas veces tramos de ${z.ruedas} ruedas seguidas, porque los días vecinos y las empresas de un mismo día se parecen.`),
      r && h("li", {}, `El rango contuvo el resultado el ${f.pct(r.adentro_pct, false)} de las veces, con un margen de ${f.pct(r.ic95_min_pct, false)} a ${f.pct(r.ic95_max_pct, false)}.`),
      z.error_medio_pp !== null && h("li", {}, `En promedio, el número del modelo le erró por ${f.puntos(z.error_medio_pp, false)} puntos${z.fiabilidad ? `; decir siempre «no cambia», por ${f.puntos(z.fiabilidad.error_cero_pp, false)}` : ""}.`),
      h("li", {}, "No damos un porcentaje para cada empresa: con tan pocos períodos no se puede distinguir a una de otra."))),
  ];
}

function bloquePeriodos(p: NonNullable<Horizonte["fiabilidad"]>["periodos"], plazo: string) {
  const dif = p.modelo.map((v, i) => v - p.siempre_sube[i]!), mas = dif.filter((v) => v > 0).length, menos = dif.filter((v) => v < 0).length, igual = dif.length - mas - menos;
  const cuenta = `De ${dif.length} períodos, acertó más en ${mas}, menos en ${menos} e igual en ${igual}.`;
  return h("div", { class: "bloque" }, h("h3", {}, "Período por período"), h("p", {}, cuenta),
    periodos(p.fechas, dif, `Aciertos del modelo contra decir siempre «sube», cada ${plazo}. ${cuenta}`),
    h("p", { class: "nota" }, "Cada barra es un período. Hacia arriba, el modelo acertó más empresas que decir siempre «sube»; hacia abajo, menos."));
}

// ---------- Histórico ----------
/** Referencia fija con precios reales: no cambia con el plazo elegido, la demo ni el informe. */
export function vistaHistorica(prefijo: string): HTMLElement {
  const id = `${prefijo}historico`, [corto, mes] = HISTORICO as [typeof HISTORICO[0], typeof HISTORICO[0]];
  return h("section", { class: "seccion historico", id, "aria-labelledby": `t-${id}` },
    h("div", { class: "cabeza" }, h("div", {}, h("p", { class: "sello real" }, "Precios reales"), h("h2", { id: `t-${id}` }, "Cómo le habría ido de 2010 a 2024"),
      h("p", {}, `Se simuló usar el programa ${FECHAS} veces, una por trimestre, con precios de verdad. Es una medición fija, hecha el ${f.dia(MEDIDO_EL)}: no cambia con ${prefijo ? "tu informe" : "la demo"}.`))),
    h("div", { class: "pares" }, ...HISTORICO.map((m) => h("div", { class: "plazo" }, h("p", { class: "unica" }, `A ${m.plazo}`), bloqueDireccion(m.direccion), bloqueRango(m.rango, "De 2010 a 2024")))),
    h("p", { class: "aviso-reciente" }, h("strong", {}, "En 2025 y 2026 el rango falló más por abajo. "),
      `De cada 100 veces, el precio terminó por debajo ${f.entero(corto.reservado.abajo)} a ${corto.plazo} y ${f.entero(mes.reservado.abajo)} a ${mes.plazo}, en vez de 10.`),
    plegable("Qué tener en cuenta", h("ul", { class: "puntos" },
      h("li", {}, "Los precios son de data912.com, no de IOL, y no descuentan dividendos."),
      h("li", {}, "Se usaron las empresas que hoy están en el panel. Faltan las que dejaron de cotizar, y eso mejora los resultados."),
      h("li", {}, `En 2025 y 2026 el rango contuvo el resultado el ${f.pct(corto.reservado.adentro, false)} de las veces a ${corto.plazo} y el ${f.pct(mes.reservado.adentro, false)} a ${mes.plazo}.`),
      h("li", {}, "El plazo de 6 meses no figura: solo entraron unos 11 períodos y no alcanzan para concluir."),
      h("li", {}, h("a", { href: RESULTADOS, target: "_blank", rel: "noopener noreferrer" }, "Leer el estudio completo")))));
}
