/** Qué lleva cada Excel. Acá, lo que comparten todos, el análisis general y las noticias; lo de una acción, un bono o un CEDEAR está en el excel.ts de cada apartado. */
import { enPct, enPlata, haceAnios, nombres, redondo, SITIO, type Analisis, type Celda, type Fuente } from "./analisis.ts";
import { contraInflacion, TRES_MESES } from "./antecedentes.ts";
import { sumarDias, valorAl, type Caida } from "./cuentas.ts";
import { EMPRESAS } from "./empresas.ts";
import * as f from "./formato.ts";
import { enOrden, type Leidas, type Nota } from "./leidas.ts";
import { anioPorAnio, elPlazoFijo, esperando, hastaHoy, lugarDeHoy, medidoEn, movimiento, porAnio } from "./pasado.ts";
import type { Serie } from "./splits.ts";
import { cerraron, contraElMedio, cuentasViejas, enMoneda, LIMITES_TRIMESTRES, LIMITES_VALOR, loQueFalta, renglones, respuestaValor, type Medio, type Valor } from "./valor.ts";
import { FALTA_SIEMPRE } from "./falta.ts";
import { enFrase, principales, titularSenales, type Senal } from "./senales.ts";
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
export function resumen(que: string, dia: string, datos: string, monto: number, filas: Fila[], lectura: Fila[] = []): Hoja {
  return {
    ...RESUMEN,
    filas: [[ARCHIVO, "Qué es", null, "", que], ...lectura, [ARCHIVO, "Aviso", null, "", AVISO], [ARCHIVO, "Fecha de los precios", { dia }, "fecha", `${datos} ${f.avisoViejo(dia) || "Donde dice «hoy», es ese día."}`],
      [ARCHIVO, "Plata que ponés", monto, "pesos", "El monto que elegiste en la página. Los demás montos de esta hoja están redondeados igual que en la pantalla."], ...filas],
  };
}
const LECTURA = "Lectura directa";
/** Lo primero que se lee: para qué lado van las señales, las que más pesan y qué pasó las otras veces. */
export const lecturaDe = (senales: readonly Senal[], antecedentes: readonly string[]): Fila[] => [[LECTURA, "En pocas palabras", null, "", `${titularSenales(senales)} Todas están en la hoja «Señales».`], ...principales(senales).map((s, i): Fila => [LECTURA, `Lo que más pesa, ${i + 1}`, null, "", enFrase(s)]), ...antecedentes.map((x, i): Fila => ["¿Va a subir o a bajar?", `Lo que pasó otras veces${antecedentes.length > 1 ? `, ${i + 1}` : ""}`, null, "", x])];
/** Lo que el archivo no trae, para que se sepa qué hay que buscar en otro lado. */
export const noTrae = (x: readonly string[]): [string, string][] => [...x, ...FALTA_SIEMPRE].map((y) => ["Qué no trae este archivo", y]);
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

const TODO = "Medidas";
/** Una medida: un número con su explicación. */
export type Medida = [tema: string, dato: string, valor: Dato, unidad: string, palabras: string];
export const medidas = (filas: Medida[]): Hoja => ({ ...RESUMEN, nombre: TODO, filas });
const columna = (titulo: string, decimales = 1, ancho = 16) => ({ titulo, decimales, ancho }), fr = (v: number | null) => (v === null ? null : redondo(v));

/** El precio contra su propia historia. `dolar` es el que usa cada apartado, y `cual`, cómo se llama. */
export function historiaPropia(s: Serie, { cer, dolar, tasa }: { cer: Serie; dolar: Serie; tasa: Serie }, hasta: string, cual: string): { medidas: Medida[]; hojas: Hoja[] } {
  const real = lugarDeHoy(medidoEn(s, cer, true)), usd = lugarDeHoy(medidoEn(s, dolar)), mueve = movimiento(s.cierres), tema = "Hoy, contra su propia historia", desde = f.mes(s.fechas[0]!), dolares = f.mes(s.fechas.find((d) => d >= dolar.fechas[0]!)!);
  const plazos = hastaHoy(s, cer, dolar, tasa, hasta), tramos = esperando(s, cer, hasta), anios = anioPorAnio(s, cer, dolar);
  return {
    medidas: [
      ...([["1 mes", sumarDias(hasta, -30)], ["3 meses", sumarDias(hasta, -TRES_MESES)], ["6 meses", sumarDias(hasta, -182)], ["12 meses", haceAnios(hasta, 1)], ["3 años", haceAnios(hasta, 3)], ["5 años", haceAnios(hasta, 5)]] as const).flatMap(([t, d]): Medida[] => { const x = contraInflacion(s, cer, d, hasta); return x === null ? [] : [["Cómo viene, contra la inflación", `Cambio en ${t}`, pct(x), "%", ""]]; }),
      [tema, "Distancia al precio más alto, contando la inflación", pct(real.bajo), "%", `El más alto desde ${desde}, en plata de hoy, fue en ${f.mes(real.cuando)}.`],
      [tema, "Días de su historia en que estuvo más barata que hoy, contando la inflación", { n: redondo(real.masBarata / 100), decimales: 1 }, "de cada 100", "Cerca de 0, hoy está entre lo más barato de su historia. Cerca de 100, entre lo más caro."],
      [tema, `Distancia al precio más alto, en ${cual}`, pct(usd.bajo), "%", `El más alto desde ${dolares} fue en ${f.mes(usd.cuando)}.`],
      [tema, `Días de su historia en que estuvo más barata que hoy, en ${cual}`, { n: redondo(usd.masBarata / 100), decimales: 1 }, "de cada 100", `Con precios desde ${dolares}.`],
      ...(mueve === null ? [] : [[tema, "Cuánto se mueve el precio, llevado a un año (volatilidad)", pct(mueve), "%", "Según los últimos tres meses de bolsa. Cuanto más alto, más grandes son las subas y las bajas."] as Medida]),
    ],
    hojas: [
      ...(plazos.length ? [{ nombre: "Comprando hace unos años", columnas: [columna("Años", 0, 8), { titulo: "Día de la compra", ancho: 13 }, columna("Cambio en pesos (%)"), columna("Inflación (%)"), columna("Contra la inflación (%)"), columna("Contra la inflación, por año (%)", 1, 18), columna("Contra el plazo fijo (%)"), columna(`Cambio en ${cual} (%)`, 1, 20)],
        filas: plazos.map(({ anios, x, plazo }): Dato[] => [anios, { dia: x.desde }, fr(x.accion - 1), fr(x.inflacion - 1), fr(x.accion / x.inflacion - 1), fr(porAnio(x.accion / x.inflacion, x.desde, x.hasta)), plazo ? fr(x.accion / plazo - 1) : null, x.dolar ? fr(x.accion / x.dolar - 1) : null]) }] : []),
      ...(tramos.length ? [{ nombre: "Según cuánto se esperó", columnas: [columna("Años de espera", 1, 10), columna("Meses de compra que probamos", 0), columna("En cuántos le ganó a la inflación", 0), columna("En cuántos le ganó (%)"), columna("El peor resultado, contra la inflación (%)", 1, 20), columna("El del medio, contra la inflación (%)", 1, 20), columna("El mejor, contra la inflación (%)", 1, 20)],
        filas: tramos.map((t): Dato[] => [t.anios, t.veces, t.gano, fr(t.gano / t.veces), fr(t.peor - 1), fr(t.medio - 1), fr(t.mejor - 1)]) }] : []),
      ...(anios.length ? [{ nombre: "Año por año", columnas: [{ titulo: "Año", ancho: 8 }, { titulo: "Último precio que se usó (fecha)", ancho: 17 }, columna("Cambio en pesos (%)"), columna("Inflación (%)"), columna("Contra la inflación (%)"), columna(`Cambio en ${cual} (%)`, 1, 20), columna("Peor caída dentro del año, en pesos (%)", 1, 20)],
        filas: anios.map((a): Dato[] => [{ anio: a.anio }, { dia: a.hasta }, fr(a.cambio), fr(a.inflacion), a.inflacion === null ? null : fr((1 + a.cambio) / (1 + a.inflacion) - 1), a.dolar === null ? null : fr((1 + a.cambio) / (1 + a.dolar) - 1), fr(a.caida)]) }] : []),
    ],
  };
}
/** La otra opción que tiene cualquiera, medida igual que los papeles. */
export function filasPlazo(tasa: Serie, cer: Serie, hasta: string): Fila[] {
  const p = elPlazoFijo(tasa, cer, hasta), tema = "Para comparar: un plazo fijo";
  if (!p) return [[tema, "Tasa promedio, por año", null, "%", "Falta la tasa del Banco Central."]];
  return [[tema, "Tasa promedio, por año", { n: Math.round(p.tasa * 10) / 10, decimales: 1 }, "%", `La que pagaron los bancos a las personas el ${f.dia(p.dia)}. Cada banco paga distinto.`], [tema, "Lo que daría en 6 meses, si la tasa no cambia", pct(p.seis), "%", "En pesos, renovándolo cada 30 días. No descuenta la inflación."],
    [tema, "Inflación de los últimos 6 meses", pct(p.inflacion[0]), "%", "La de los próximos no la sabe nadie."], [tema, "Inflación de los últimos 12 meses", pct(p.inflacion[1]), "%", ""],
    ...p.tramos.flatMap((t): Fila[] => { const e = t.anios === 0.5 ? "6 meses" : t.anios === 1 ? "1 año" : `${t.anios} años`; return [[tema, `Esperando ${e}: en cuántas de cada 100 veces le ganó a la inflación`, pct(t.gano / t.veces), "de cada 100", `Se probaron ${t.veces} comienzos, uno por mes desde ${f.mes(p.desde)}.`], [tema, `Esperando ${e}: el peor resultado, contra la inflación`, pct(t.peor - 1), "%", ""]]; })];
}
export const LIMITES_HISTORIA: [string, string][] = [
  ["Qué cuenta y qué no", "Solo están los papeles que siguen en la bolsa. Con los que quebraron o se fueron, lo que pasó esperando unos años se vería peor."],
  ["Qué cuenta y qué no", "«Según cuánto se esperó» prueba comprar al empezar cada mes de la historia y esperar esos años. Los períodos se pisan entre sí: 100 meses de compra no son 100 experiencias distintas."],
  ["Qué cuenta y qué no", "En «Año por año», el último año llega hasta la fecha que se indica, y el primer año con precios no está porque está incompleto."],
];

/** Si está cara o barata: los renglones de la pantalla y la hoja con las cuentas de los últimos años. */
export function cuentasDe(nombre: string, v: Valor | null, medio: Medio | null, quienes: string, motivo?: string): { filas: Fila[]; hojas: Hoja[]; fuentes: Fuente[]; limites: [string, string][] } {
  const tema = "¿Está cara o barata?";
  if (!v && motivo) return { filas: [[tema, "Precio contra la ganancia de los últimos 4 trimestres", null, "veces", `De ${nombre} no mostramos sus cuentas: ${motivo}. Eso no dice nada malo de ella.`]], hojas: [], fuentes: [], limites: [["Dato que falta", `Las ventas, la ganancia y las deudas de ${nombre}: ${motivo}.`]] };
  if (!v) return { filas: [[tema, "Precio contra la ganancia de un año", null, "veces", `De ${nombre} no tenemos sus cuentas. Eso no dice nada malo de ella.`]], hojas: [], fuentes: [], limites: [["Dato que falta", `Las ventas, la ganancia y las deudas de ${nombre}: no hay un informe suyo ante la SEC que podamos usar.`]] };
  const m = `millones de ${enMoneda(v.c.moneda)}`, mill = (x: number | null) => (x === null ? null : Number((x / 1e6).toFixed(1))), monto = (t: string) => columna(`${t} (${m})`, 1, 20);
  const filas: Fila[] = [[tema, "En pocas palabras", null, "", `${respuestaValor(v)} ${contraElMedio(v, medio, quienes)} ${cerraron(v)}${cuentasViejas(v) ? " Son cuentas viejas: ya tendría que haber un informe más nuevo." : ""}`.replace(/  +/g, " ")], ...renglones(v).map((r): Fila => [tema, r.rotulo, visto(r.cifra), r.unidad, [r.fecha && `${r.fecha}.`, r.palabras].filter(Boolean).join(" ")])], t = v.c.trimestres;
  if (t) return {
    filas,
    hojas: [{ nombre: "Cuentas de la empresa", columnas: [{ titulo: "Qué 4 trimestres", ancho: 16 }, { titulo: "Desde (fecha)", ancho: 14 }, { titulo: "Hasta (fecha)", ancho: 14 }, monto("Ventas"), monto("Ganancia o pérdida"), { titulo: "Fecha de lo que sigue: cierre del balance", ancho: 18 }, monto("Lo que tiene"), monto("Lo que debe"), monto("Lo que tiene, sin sus deudas"), monto("Deuda a más de un año, con intereses"), monto("Efectivo")],
      filas: v.c.ejercicios.map((e): Dato[] => { const ultimos = e === v.ultimo; return [ultimos ? "los últimos" : "los anteriores", { dia: ultimos ? t.desde : haceAnios(t.desde, 1) }, { dia: e.cierre }, mill(e.ventas), mill(e.ganancia), { dia: e.cierre }, ...[e.activos, e.debe, e.patrimonio, e.deudaLarga, e.caja].map(mill)]; }) },
      { nombre: "Balances usados", columnas: [{ titulo: "Cierre del balance (fecha)", ancho: 16 }, { titulo: "Presentado (fecha)", ancho: 16 }, { titulo: "Número en la CNV", ancho: 16 }, { titulo: "Enlace", ancho: 80 }], filas: t.partes.map((p): Dato[] => [{ dia: p.cierre }, { dia: p.presentado }, p.numero, { enlace: p.enlace }]) }],
    fuentes: [[`Cuentas de la empresa: balances de ${nombre}${t.sola ? " sola, sin sus controladas," : ""} ante la Comisión Nacional de Valores. El último se presentó el ${f.dia(v.c.presentado)}.`, v.c.enlace]],
    limites: [...LIMITES_TRIMESTRES.map((x): [string, string] => ["Cuentas de la empresa", x]), ["Cuentas de la empresa", v.c.moneda === "ARS" ? `Todos los montos de esa hoja están en plata de ${f.mes(v.c.cierre)}, para poder compararlos.` : "Los montos de esa hoja están en dólares."], ...loQueFalta(v.c).map((x): [string, string] => ["Dato que falta", x])],
  };
  return {
    filas,
    hojas: [{ nombre: "Cuentas de la empresa", columnas: [{ titulo: "Cierre del año contable (fecha)", ancho: 17 }, monto("Ventas"), monto("Ganancia o pérdida"), monto("Lo que tiene"), monto("Lo que debe"), monto("Lo que tiene, sin sus deudas"), monto("Deuda a más de un año, con intereses"), monto("Efectivo"), monto("Dividendos pagados")],
      filas: v.c.ejercicios.map((e): Dato[] => [{ dia: e.cierre }, ...[e.ventas, e.ganancia, e.activos, e.debe, e.patrimonio, e.deudaLarga, e.caja, e.dividendos].map(mill)]) }],
    fuentes: [[`Cuentas de la empresa: informe anual de ${nombre} ante la SEC, presentado el ${f.dia(v.c.presentado)}.`, v.c.enlace]],
    limites: [...LIMITES_VALOR.map((x): [string, string] => ["Cuentas de la empresa", x]), ["Cuentas de la empresa", `Todos los años de esa hoja salen del mismo informe${v.c.moneda === "ARS" ? `, en plata de ${f.mes(v.c.cierre)}` : ""}. «Ganancia» y «lo que tiene, sin sus deudas» son la parte de los dueños de las acciones.${v.c.banco ? " De un banco no mostramos ventas ni deuda a largo plazo, porque no se comparan con las de otras empresas." : ""}`]],
  };
}
/** Todas las del apartado, para comparar a la elegida. */
export const comparacion = (a: Analisis): Hoja[] => (a.filas.length ? [{ nombre: "Comparación", columnas: a.columnas.map((c) => ({ titulo: c.excel })), filas: a.filas.map((x) => x.map(visto)) }] : []);
export const limitesComparacion = (a: Analisis): [string, string][] => (a.filas.length ? [["Hoja «Comparación»", `${a.periodo} ${a.datos} ${a.orden} No es un orden de preferencia.`], ...a.aparte.map((x): [string, string] => ["Fuera de la comparación", x])] : []);

export function general(a: Analisis): Libro {
  return {
    nombre: `${a.id}-todos-${a.dia}`.replace("acciones-todos", "acciones-todas"), titulo: a.titulo,
    hojas: [
      resumen(`${a.titulo}: el análisis general de InversionesARG. ${a.filas.length ? "La tabla completa está en la hoja «Comparación»." : "En este período no hubo con qué armar la tabla."}`, a.dia, `${a.datos}${a.ojo ? ` ${a.ojo}` : ""}`, a.monto, [
        ["Qué se compara", "Período", null, "", a.periodo], ...a.conclusiones.map((x, i): Fila => ["Lo que muestran los números", `Conclusión ${i + 1}`, null, "", x]), ...a.referencias.map(([k, v, u]): Fila => ["Para comparar", k, visto(v), u, `${k}: ${v.texto}.`]), ...(a.banco ? filasPlazo(a.banco.tasa, a.banco.cer, a.dia) : [])], (a.lectura ?? []).map(([k, t]): Fila => [LECTURA, k, null, "", t])),
      ...(a.hojas?.() ?? []).filter((x) => x.filas.length),
      ...comparacion(a),
      fuentesYLimites(a.fuentes, a.periodo, [...a.aparte.map((x): [string, string] => ["Queda aparte", x]), ...(a.filas.length ? [["Orden de la tabla", `${a.orden} No es un orden de preferencia.`] as [string, string]] : []), ...a.limites.map((x): [string, string] => ["Qué cuenta y qué no", x]), ...(a.aclaraciones ?? []), ...noTrae(a.falta ?? [])], `${a.id}-analisis`),
    ],
  };
}

/** Las noticias que ya leyó la página y nombran a esa empresa. */
export function noticiasDe(ticker: string, x: Leidas | null): Hoja[] {
  const notas = x?.notas.filter((n) => n.empresas.includes(ticker)) ?? [];
  return notas.length ? [{ nombre: "Noticias que la nombran", columnas: [{ titulo: "Título", ancho: 80 }, { titulo: "Medio", ancho: 14 }, { titulo: "Fecha y hora (de la Argentina)", ancho: 18 }, { titulo: "Enlace", ancho: 70 }], filas: notas.map((n) => [n.titulo, n.fuente, { hora: Date.parse(n.fecha) }, { enlace: n.url }]) }] : [];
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
