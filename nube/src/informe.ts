/** Contrato de outputs/ultimo_informe.json (modules/json_exporter.py), versiones 1 y 2. */
export type Clave = "2w" | "1m" | "6m";
/** Ruedas de cada plazo en config.py. Los informes viejos usaban 14, 30 y 180: se abren con el nombre de lo que midieron. */
export const HORIZONTES: Record<Clave, number> = { "2w": 10, "1m": 21, "6m": 126 };
const ANTERIORES: Record<Clave, number> = { "2w": 14, "1m": 30, "6m": 180 };
const NOMBRES: Record<number, string> = { 10: "2 semanas", 21: "1 mes", 126: "6 meses", 14: "3 semanas", 30: "6 semanas", 180: "9 meses" };
export const CLAVES = Object.keys(HORIZONTES) as Clave[];
export const nombrePlazo = (z: Horizonte) => NOMBRES[z.ruedas]!;
export const MAXIMO_BYTES = 300_000;

export interface Metricas { retorno_pct: number | null; accuracy_pct: number | null; sharpe: number | null; max_drawdown_pct: number | null }
export interface Ventaja { pp: number; ic95_min_pp: number; ic95_max_pp: number; demostrable: boolean; veredicto: string }
export interface Curva { fechas: string[]; modelo: number[]; mantener: number[] }
/** Lo que se midió en la prueba para decir cuánto creerle. Los porcentajes van de 0 a 100. */
export interface Fiabilidad {
  acierto_ic95_min_pct: number; acierto_ic95_max_pct: number; error_cero_pp: number;
  rango: { prometido_pct: number; adentro_pct: number; abajo_pct: number; arriba_pct: number; ic95_min_pct: number; ic95_max_pct: number } | null;
  /** Parte de las empresas acertada en una fecha de cada período. */
  periodos: { fechas: string[]; modelo: number[]; siempre_sube: number[] };
}
export interface Horizonte {
  ruedas: number; evaluable: boolean; motivo: string | null;
  periodo_prueba: { desde: string; hasta: string } | null; n_periodos: number | null;
  modelo: Metricas; comprar_y_mantener: Metricas; siempre_sube_accuracy_pct: number | null;
  error_medio_pp: number | null; ventaja: Ventaja | null;
  /** Rendimiento acumulado en %, de punta a punta de la prueba. null en informes que no lo traían. */
  curva: Curva | null;
  /** null en informes que no lo traían. */
  fiabilidad: Fiabilidad | null;
}
/** Sin estimación pero con rango: el modelo no demostró nada y el informe dice «sin señal». */
export interface Estimacion { retorno_pct: number | null; rango_pct: { pesimista: number; optimista: number } | null }
export type Prediccion = { ticker: string; nombre: string; precio: number | null } & Record<Clave, Estimacion>;
export interface Macro {
  fecha: string | null; variables: { clave: string; valor: number; fecha: string | null }[];
  problemas: { variable: string; motivo: string }[];
}
export interface Titular { titulo: string; fuente: string; fecha: string; url: string | null }
export interface Noticias { ticker: string; cantidad: number; resumen: string | null; titulares: Titular[] }
export interface Informe {
  version: 1 | 2; generado_en: string; datos_hasta: string; moneda: string; comision_por_lado_pct: number;
  pdf: string | null; avisos: string[];
  /** true si se buscaron divisiones de acciones sin ajustar. Los informes anteriores no lo traen. */
  splits_revisados?: true; horizontes: Record<Clave, Horizonte>; predicciones: Prediccion[];
  /** null = informe de versión 1, que no traía estos datos. */
  ventas_en_corto: boolean | null; macro: Macro | null; noticias: Noticias[] | null;
}

export class InformeInvalido extends Error {}

type Objeto = Record<string, unknown>;
function exigir(condicion: unknown, donde: string, que: string): asserts condicion {
  if (!condicion) throw new InformeInvalido(`${donde}: ${que}`);
}
function objeto(v: unknown, donde: string): Objeto {
  exigir(typeof v === "object" && v !== null && !Array.isArray(v), donde, "debe ser un objeto");
  return v as Objeto;
}
function campo(d: Objeto, clave: string, donde: string): unknown {
  exigir(Object.hasOwn(d, clave), donde, `falta «${clave}»`);
  return d[clave];
}
function numero(d: Objeto, clave: string, donde: string): number {
  const v = campo(d, clave, donde);
  exigir(typeof v === "number" && Number.isFinite(v), `${donde}.${clave}`, "debe ser un número");
  return v;
}
function texto(d: Objeto, clave: string, donde: string, maximo = 300): string {
  const v = campo(d, clave, donde);
  exigir(typeof v === "string", `${donde}.${clave}`, "debe ser un texto");
  exigir(v.length <= maximo, `${donde}.${clave}`, `tiene más de ${maximo} caracteres`);
  return v;
}
function booleano(d: Objeto, clave: string, donde: string): boolean {
  const v = campo(d, clave, donde);
  exigir(typeof v === "boolean", `${donde}.${clave}`, "debe ser true o false");
  return v;
}
function fecha(d: Objeto, clave: string, donde: string): string {
  const v = texto(d, clave, donde);
  exigir(/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v),
    `${donde}.${clave}`, "debe ser una fecha AAAA-MM-DD");
  return v;
}
function lista<T>(d: Objeto, clave: string, donde: string, maximo: number, leer: (v: unknown, donde: string) => T): T[] {
  const v = campo(d, clave, donde), aca = donde === "informe" ? clave : `${donde}.${clave}`;
  exigir(Array.isArray(v), aca, "debe ser una lista");
  exigir(v.length <= maximo, aca, `tiene más de ${maximo} elementos`);
  return v.map((x, i) => leer(x, `${aca}[${i}]`));
}
function onulo<T>(leer: (d: Objeto, clave: string, donde: string, maximo?: number) => T) {
  return (d: Objeto, clave: string, donde: string, maximo?: number): T | null => (campo(d, clave, donde) === null ? null : leer(d, clave, donde, maximo));
}
const numeroONulo = onulo(numero), textoONulo = onulo(texto), fechaONula = onulo(fecha);

const metricas = (v: unknown, donde: string): Metricas => {
  const d = objeto(v, donde);
  return {
    retorno_pct: numeroONulo(d, "retorno_pct", donde), accuracy_pct: numeroONulo(d, "accuracy_pct", donde),
    sharpe: numeroONulo(d, "sharpe", donde), max_drawdown_pct: numeroONulo(d, "max_drawdown_pct", donde),
  };
};

const numeros = (d: Objeto, donde: string) => (clave: string) => lista(d, clave, donde, 400, (x, a) => { exigir(typeof x === "number" && Number.isFinite(x), a, "debe ser un número"); return x; });
const fechas = (d: Objeto, donde: string) => lista(d, "fechas", donde, 400, (x, a) => fecha({ x }, "x", a));

function curva(v: unknown, donde: string): Curva {
  const d = objeto(v, donde), serie = numeros(d, donde);
  const c = { fechas: fechas(d, donde), modelo: serie("modelo"), mantener: serie("mantener") };
  exigir(c.fechas.length > 1 && c.modelo.length === c.fechas.length && c.mantener.length === c.fechas.length, donde, "tiene series de distinto largo");
  return c;
}

function fiabilidad(v: unknown, donde: string): Fiabilidad {
  const d = objeto(v, donde), dr = `${donde}.rango`, dp = `${donde}.periodos`;
  const parte = (o: Objeto, clave: string, a: string) => { const x = numero(o, clave, a); exigir(x >= 0 && x <= 100, `${a}.${clave}`, "debe estar entre 0 y 100"); return x; };
  let rango: Fiabilidad["rango"] = null;
  if (campo(d, "rango", donde) !== null) {
    const r = objeto(d.rango, dr);
    rango = { prometido_pct: parte(r, "prometido_pct", dr), adentro_pct: parte(r, "adentro_pct", dr), abajo_pct: parte(r, "abajo_pct", dr), arriba_pct: parte(r, "arriba_pct", dr),
      ic95_min_pct: parte(r, "ic95_min_pct", dr), ic95_max_pct: parte(r, "ic95_max_pct", dr) };
    exigir(Math.abs(rango.adentro_pct + rango.abajo_pct + rango.arriba_pct - 100) < 0.1, dr, "no suma 100");
  }
  const p = objeto(campo(d, "periodos", donde), dp), serie = numeros(p, dp);
  const periodos = { fechas: fechas(p, dp), modelo: serie("modelo"), siempre_sube: serie("siempre_sube") };
  exigir(periodos.modelo.length === periodos.fechas.length && periodos.siempre_sube.length === periodos.fechas.length, dp, "tiene series de distinto largo");
  exigir([...periodos.modelo, ...periodos.siempre_sube].every((x) => x >= 0 && x <= 100), dp, "debe estar entre 0 y 100");
  return { acierto_ic95_min_pct: parte(d, "acierto_ic95_min_pct", donde), acierto_ic95_max_pct: parte(d, "acierto_ic95_max_pct", donde), error_cero_pp: numero(d, "error_cero_pp", donde), rango, periodos };
}

function horizonte(v: unknown, clave: Clave, v2: boolean): Horizonte {
  const donde = `horizontes.${clave}`, d = objeto(v, donde);
  const ruedas = numero(d, "ruedas", donde);
  exigir(ruedas === HORIZONTES[clave] || ruedas === ANTERIORES[clave], `${donde}.ruedas`, `debe ser ${HORIZONTES[clave]}`);
  const periodo = campo(d, "periodo_prueba", donde) === null ? null : objeto(d.periodo_prueba, `${donde}.periodo_prueba`);
  const n = numeroONulo(d, "n_periodos", donde);
  exigir(n === null || (Number.isInteger(n) && n >= 0), `${donde}.n_periodos`, "debe ser un entero o null");
  const vd = v2 && campo(d, "ventaja", donde) !== null ? objeto(d.ventaja, `${donde}.ventaja`) : null;
  const dv = `${donde}.ventaja`;
  return {
    ruedas, evaluable: booleano(d, "evaluable", donde), motivo: textoONulo(d, "motivo", donde, 500),
    periodo_prueba: periodo && { desde: fecha(periodo, "desde", `${donde}.periodo_prueba`), hasta: fecha(periodo, "hasta", `${donde}.periodo_prueba`) },
    n_periodos: n,
    modelo: metricas(campo(d, "modelo", donde), `${donde}.modelo`),
    comprar_y_mantener: metricas(campo(d, "comprar_y_mantener", donde), `${donde}.comprar_y_mantener`),
    siempre_sube_accuracy_pct: numeroONulo(d, "siempre_sube_accuracy_pct", donde),
    error_medio_pp: v2 ? numeroONulo(d, "error_medio_pp", donde) : null,
    ventaja: vd && {
      pp: numero(vd, "pp", dv), ic95_min_pp: numero(vd, "ic95_min_pp", dv), ic95_max_pp: numero(vd, "ic95_max_pp", dv),
      demostrable: booleano(vd, "demostrable", dv), veredicto: texto(vd, "veredicto", dv),
    },
    curva: d.curva === undefined || d.curva === null ? null : curva(d.curva, `${donde}.curva`),
    fiabilidad: d.fiabilidad === undefined || d.fiabilidad === null ? null : fiabilidad(d.fiabilidad, `${donde}.fiabilidad`),
  };
}

function estimacion(v: unknown, donde: string, v2: boolean): Estimacion {
  const d = objeto(v, donde);
  let rango: Estimacion["rango_pct"] = null;
  if (v2 && campo(d, "rango_pct", donde) !== null) {
    const r = objeto(d.rango_pct, `${donde}.rango_pct`);
    rango = { pesimista: numero(r, "pesimista", `${donde}.rango_pct`), optimista: numero(r, "optimista", `${donde}.rango_pct`) };
    exigir(rango.pesimista <= rango.optimista, `${donde}.rango_pct`, "está al revés");
  }
  return { retorno_pct: numeroONulo(d, "retorno_pct", donde), rango_pct: rango };
}

/** Solo http y https: nunca javascript:, data: ni direcciones relativas. */
export function enlaceSeguro(v: string | null): string | null {
  if (v === null) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

function macro(v: unknown): Macro {
  const d = objeto(v, "macro");
  return {
    fecha: fechaONula(d, "fecha", "macro"),
    variables: lista(d, "variables", "macro", 30, (x, donde) => {
      const o = objeto(x, donde);
      return { clave: texto(o, "clave", donde, 60), valor: numero(o, "valor", donde), fecha: fechaONula(o, "fecha", donde) };
    }),
    problemas: lista(d, "problemas", "macro", 30, (x, donde) => {
      const o = objeto(x, donde);
      return { variable: texto(o, "variable", donde, 60), motivo: texto(o, "motivo", donde, 1000) };
    }),
  };
}

function noticias(x: unknown, donde: string): Noticias {
  const d = objeto(x, donde), cantidad = numero(d, "cantidad", donde);
  exigir(Number.isInteger(cantidad) && cantidad >= 0, `${donde}.cantidad`, "debe ser un entero");
  return {
    ticker: texto(d, "ticker", donde, 20), cantidad, resumen: textoONulo(d, "resumen", donde, 8000),
    titulares: lista(d, "titulares", donde, 20, (t, dt) => {
      const o = objeto(t, dt);
      return { titulo: texto(o, "titulo", dt, 1000), fuente: texto(o, "fuente", dt, 100), fecha: fecha(o, "fecha", dt), url: enlaceSeguro(textoONulo(o, "url", dt, 2000)) };
    }),
  };
}

/** Devuelve una copia que solo tiene los campos conocidos. Nunca inventa valores. */
export function validar(v: unknown): Informe {
  const d = objeto(v, "informe"), donde = "informe", version = campo(d, "version", donde);
  exigir(version === 1 || version === 2, "version", "solo se admiten las versiones 1 y 2");
  const v2 = version === 2, generado = texto(d, "generado_en", donde);
  exigir(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(generado) && !Number.isNaN(Date.parse(generado)),
    "generado_en", "debe ser una fecha y hora ISO 8601 con zona horaria");
  const vistos = new Set<string>();
  const hs = objeto(campo(d, "horizontes", donde), "horizontes");
  return {
    version, generado_en: generado, datos_hasta: fecha(d, "datos_hasta", donde), moneda: texto(d, "moneda", donde, 60),
    comision_por_lado_pct: numero(d, "comision_por_lado_pct", donde), pdf: textoONulo(d, "pdf", donde),
    avisos: lista(d, "avisos", donde, 60, (x, a) => { exigir(typeof x === "string" && x.length <= 1000, a, "debe ser un texto de hasta 1000 caracteres"); return x; }),
    ...(d.splits_revisados === true && { splits_revisados: true as const }),
    horizontes: Object.fromEntries(CLAVES.map((k) => [k, horizonte(campo(hs, k, "horizontes"), k, v2)])) as Record<Clave, Horizonte>,
    predicciones: lista(d, "predicciones", donde, 100, (x, a) => {
      const p = objeto(x, a), ticker = texto(p, "ticker", a, 20);
      exigir(!vistos.has(ticker), a, "ticker repetido");
      vistos.add(ticker);
      return {
        ticker, nombre: texto(p, "nombre", a), precio: numeroONulo(p, "precio", a),
        ...(Object.fromEntries(CLAVES.map((k) => [k, estimacion(campo(p, k, a), `${a}.${k}`, v2)])) as Record<Clave, Estimacion>),
      };
    }),
    ventas_en_corto: v2 ? booleano(d, "ventas_en_corto", donde) : null,
    macro: v2 ? macro(campo(d, "macro", donde)) : null,
    noticias: v2 ? lista(d, "noticias", donde, 100, noticias) : null,
  };
}

/** Lee el contenido de un archivo o de la base. Lanza InformeInvalido con un motivo legible. */
export function leer(contenido: string): Informe {
  if (new TextEncoder().encode(contenido).length > MAXIMO_BYTES) throw new InformeInvalido(`pesa más de ${MAXIMO_BYTES / 1000} KB`);
  let datos: unknown;
  try {
    datos = JSON.parse(contenido.replace(/^\uFEFF/, ""));
  } catch {
    throw new InformeInvalido("no es un archivo JSON válido");
  }
  return validar(datos);
}

/**
 * Informes hechos con la serie de IOL que no ajustaba el split de YPFD del 03/08/2026. Solo es seguro
 * hasta el 24/12/2026, el día en que se comprobó: después IOL pudo haberla arreglado.
 */
export const ypfdSinCorregir = (i: Informe) => !i.splits_revisados && i.datos_hasta >= "2026-08-03" && Date.parse(i.generado_en) < Date.parse("2026-12-25T00:00:00-03:00") && i.predicciones.some((p) => p.ticker === "YPFD");

/** Plazos que se pudieron medir. Los demás no se muestran en ningún lado. */
export const plazosMedidos = (i: Informe) => CLAVES.filter((k) => i.horizontes[k].evaluable);

/** Con esto se reemplaza todo el resultado cuando no se pudo medir ningún plazo. */
export const SIN_PLAZOS = "Con esta historia de precios no se pudo medir el modelo, así que no hay predicciones.";

export interface Lectura { tipo: "bien" | "mal" | "neutra"; titular: [string, string]; corto: string; detalle: string; consejo: string }

/** Qué se puede decir de un plazo medido. El titular nunca festeja más de lo que la prueba permite. */
export function lectura(z: Horizonte): Lectura {
  const modelo = z.modelo.retorno_pct, mantener = z.comprar_y_mantener.retorno_pct;
  if (modelo === null || mantener === null) {
    return { tipo: "neutra", titular: ["Faltan datos.", "No se puede comparar."], corto: "Sin comparación.", detalle: "El informe no trae los datos para comparar el modelo con comprar y esperar.", consejo: "No hay forma de saber si son confiables." };
  }
  if (modelo <= mantener) {
    const empate = modelo === mantener;
    return { tipo: "mal", titular: [empate ? "El modelo empató." : "El modelo perdió.", empate ? "No alcanza." : "Y te lo decimos."], corto: empate ? "No le ganó a comprar y esperar." : "Perdió contra comprar y esperar.",
      detalle: `En fechas que nunca había visto, comprar todo y no tocarlo rindió ${empate ? "lo mismo" : "más"}.`, consejo: "Sus estimaciones no son confiables para decidir." };
  }
  if (!z.ventaja?.demostrable) {
    return { tipo: "neutra", titular: ["El modelo ganó.", "Pudo ser suerte."], corto: "Ganó, pero pudo ser suerte.", consejo: "Sus estimaciones no alcanzan para decidir.",
      detalle: `En fechas que nunca había visto rindió más que comprar y esperar, pero ${z.ventaja ? "no demostró acertar la dirección mejor que una regla fija" : "este informe no dice si pudo ser casualidad"}.` };
  }
  return { tipo: "bien", titular: ["El modelo ganó.", "Falta que se repita."], corto: "Le ganó a comprar y esperar.", consejo: "Eso no garantiza que se repita.",
    detalle: "En fechas que nunca había visto rindió más que comprar y esperar, y acertó la dirección más que una regla fija." };
}
