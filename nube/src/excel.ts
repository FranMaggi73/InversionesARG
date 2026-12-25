/** Qué lleva cada Excel. Acá, lo que comparten todos, el análisis general y las noticias; lo de una acción, un bono o un CEDEAR está en el excel.ts de cada apartado. */
import { enPct, enPlata, nombres, SITIO, type Analisis, type Celda, type Fuente } from "./analisis.ts";
import { valorAl, type Caida } from "./cuentas.ts";
import { EMPRESAS } from "./empresas.ts";
import * as f from "./formato.ts";
import { enOrden, type Leidas, type Nota } from "./leidas.ts";
import type { Serie } from "./splits.ts";
import type { Dato, Hoja, Libro } from "./xlsx.ts";

export type Fila = [tema: string, dato: string, valor: Dato, unidad: string, palabras: string];
/** El número que se ve en la pantalla, con sus decimales. */
export const visto = (c: Celda): Dato => (typeof c.valor === "number" ? { n: c.valor, decimales: c.decimales ?? 0 } : c.valor);
export const pesos = (v: number): Dato => visto(enPlata(v));
/** Una fracción, en %. */
export const pct = (v: number): Dato => visto(enPct(v));

const AVISO = "Es información, no una recomendación. Lo que pasó antes no dice qué va a pasar. Podés perder parte o toda la plata.";
const ARCHIVO = "Sobre este archivo";
const RESUMEN = { nombre: "Resumen", columnas: [{ titulo: "Tema", ancho: 34 }, { titulo: "Dato", ancho: 44 }, { titulo: "Valor", ancho: 17 }, { titulo: "Unidad", ancho: 12 }, { titulo: "En palabras", ancho: 85 }] };
const TABLA_FUENTES = { nombre: "Fuentes y límites", columnas: [{ titulo: "Tipo", ancho: 24 }, { titulo: "Detalle", ancho: 100 }, { titulo: "Enlace", ancho: 55 }] };
/** `dia`: de cuándo es el precio más viejo que se usa. */
export function resumen(que: string, dia: string, datos: string, monto: number, filas: Fila[]): Hoja {
  return {
    ...RESUMEN,
    filas: [[ARCHIVO, "Qué es", null, "", que], [ARCHIVO, "Aviso", null, "", AVISO], [ARCHIVO, "Fecha de los precios", { dia }, "fecha", `${datos} ${f.avisoViejo(dia) || "Donde dice «hoy», es ese día."}`],
      [ARCHIVO, "Plata que ponés", monto, "pesos", "El monto que elegiste en la página. Los demás montos de esta hoja están redondeados igual que en la pantalla."], ...filas],
  };
}
/** `limites`: cada uno con su tipo. */
export function fuentesYLimites(fuentes: Fuente[], periodo: string, limites: [tipo: string, detalle: string, enlace?: string][], pagina: string): Hoja {
  return {
    ...TABLA_FUENTES,
    filas: [...fuentes.map(([t, u]): Dato[] => ["Fuente", t, u ? { enlace: u } : null]), ["Período", periodo, null], ...limites.map(([a, b, u]): Dato[] => [a, b, u ? { enlace: u } : null]),
      ["Celdas vacías", "Una celda vacía en una columna de números o de fechas quiere decir que no tenemos ese dato, o que no corresponde. No es un cero.", null], ["Página", "Las cuentas las hizo InversionesARG. Con los datos al día, están en:", { enlace: `${SITIO}#${pagina}` }]],
  };
}
/** «Telefónica & Cía» → «telefonica-cia», para el nombre del archivo. */
export const enNombre = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f’']/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** Un precio, sin la cola de decimales que dejan las cuentas. */
export const corto = (v: number) => Number(v.toPrecision(8));
/** El dato de un día o el último que hubo antes. Vacío si es anterior al primero o posterior al último: ahí no se sabe. */
export const eseDia = (s: Serie, d: string): number | null => { const v = d > s.fechas.at(-1)! ? null : valorAl(s, d); return v === null ? null : corto(v); };
/** Una caída, renglón por renglón. `donde`: «en pesos». */
export function filasCaida(k: Caida, donde: string, fechas: string[], monto: number | null): Fila[] {
  const tema = `Peor caída, ${donde}`, real = donde === "contando la inflación", volvio = k.vuelta === null ? "Todavía no se recuperó." : `Tardó ${f.lapso(fechas[k.pico]!, fechas[k.vuelta]!)} en volver.`;
  return [[tema, "Cuánto bajó", pct(-k.cambio), "%", `Desde ${f.mes(fechas[0]!)} hasta ${f.mes(fechas.at(-1)!)}, la mayor baja fue entre ${f.mes(fechas[k.pico]!)} y ${f.mes(fechas[k.fondo]!)}. ${volvio}`],
    ...(monto === null ? [] : [...(real ? [] : [[tema, "Cuánto quedaba en el peor momento", pesos(monto * (1 + k.cambio)), "pesos", ""]]), [tema, "Cuánto se perdía en el peor momento", pesos(-monto * k.cambio), "pesos", `Si habías puesto ${f.monto(monto)} justo antes de que empezara a bajar${real ? ". Es lo que se perdía en poder de compra" : ""}.`]] as Fila[]),
    [tema, "Día de la compra", { dia: fechas[k.pico]! }, "fecha", ""], [tema, "Peor día", { dia: fechas[k.fondo]! }, "fecha", ""],
    [tema, "Día en que volvió al precio de compra", k.vuelta === null ? null : { dia: fechas[k.vuelta]! }, "fecha", k.vuelta === null ? `Al ${f.dia(fechas.at(-1)!)} no había vuelto.` : ""]];
}

export function general(a: Analisis): Libro {
  return {
    nombre: `${a.id}-todos-${a.dia}`.replace("acciones-todos", "acciones-todas"), titulo: a.titulo,
    hojas: [
      resumen(`${a.titulo}: el análisis general de InversionesARG. ${a.filas.length ? "La tabla completa está en la hoja «Comparación»." : "En este período no hubo con qué armar la tabla."}`, a.dia, `${a.datos}${a.ojo ? ` ${a.ojo}` : ""}`, a.monto, [
        ["Qué se compara", "Período", null, "", a.periodo], ...a.conclusiones.map((x, i): Fila => ["Lo que muestran los números", `Conclusión ${i + 1}`, null, "", x]), ...a.referencias.map(([k, v, u]): Fila => ["Para comparar", k, visto(v), u, `${k}: ${v.texto}.`])]),
      ...(a.filas.length ? [{ nombre: "Comparación", columnas: a.columnas.map((c) => ({ titulo: c.excel })), filas: a.filas.map((x) => x.map(visto)) }] : []),
      fuentesYLimites(a.fuentes, a.periodo, [...a.aparte.map((x): [string, string] => ["Queda aparte", x]), ...(a.filas.length ? [["Orden de la tabla", `${a.orden} No es un orden de preferencia.`] as [string, string]] : []), ...a.limites.map((x): [string, string] => ["Qué cuenta y qué no", x])], `${a.id}-analisis`),
    ],
  };
}

const menciona = (x: Nota) => nombres(x.empresas.map((t) => { const e = EMPRESAS.find((y) => y.ticker === t); return e ? `${e.nombre} (${t})` : t; }), 20);
export function noticias(x: Leidas): Libro {
  const medios = [...new Set(x.notas.map((n) => n.fuente))].sort((a, b) => a.localeCompare(b, "es")), n = x.notas.length, cuando = `La página los leyó el ${f.momento(x.hora)}, de los RSS de ${nombres(medios)}.${x.faltan.length ? ` No se pudo leer ${nombres(x.faltan)}.` : ""}`;
  return {
    nombre: `noticias-${f.hoyAca(x.hora)}`, titulo: "Noticias de economía y finanzas",
    hojas: [
      { ...RESUMEN, filas: [[ARCHIVO, "Qué es", null, "", "Los titulares de economía y finanzas que leyó InversionesARG. Están en la hoja «Noticias»."], [ARCHIVO, "Aviso", null, "", "Es información, no una recomendación. Que una noticia nombre a una empresa no quiere decir que explique su precio."],
        [ARCHIVO, "Cuándo se leyeron", { hora: x.hora }, "hora argentina", cuando], ["Titulares", "Cuántos son", n, "titulares", ""], ["Titulares", "Cuántos nombran a una empresa de la página", x.notas.filter((y) => y.empresas.length).length, "titulares", ""]] },
      { nombre: "Noticias", columnas: [{ titulo: "Título", ancho: 80 }, { titulo: "Medio", ancho: 14 }, { titulo: "Fecha y hora (de la Argentina)", ancho: 18 }, { titulo: "Empresas que menciona", ancho: 32 }, { titulo: "Enlace", ancho: 70 }],
        filas: enOrden(x.notas).map((y) => [y.titulo, y.fuente, { hora: Date.parse(y.fecha) }, y.empresas.length ? menciona(y) : null, { enlace: y.url }]) },
      { ...TABLA_FUENTES,
        filas: [["Fuente", `Los RSS de cada medio, por medio de rss2json.com. ${cuando}`, null], ["Fuente", "El contenido de cada nota es del medio que la publicó. Acá van el título y el enlace, no el texto.", null],
          ["Límite", "No cambian ninguna cuenta de la página.", null], ["Orden", "Primero, las que nombran a una empresa que sigue la página; después, las demás. En cada grupo, de la más nueva a la más vieja.", null],
          ["Página", "Las noticias de hoy están en:", { enlace: `${SITIO}#noticias` }]] },
    ],
  };
}
