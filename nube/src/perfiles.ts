/** Las hojas que comparan a todos con las mismas medidas, para que cada Excel alcance solo. */
import type { Antecedente, Estado } from "./antecedentes.ts";
import { redondo } from "./analisis.ts";
import type { Columna, Dato, Hoja } from "./xlsx.ts";
import { de, inclina, contado, venia, type Perfil, type Senal } from "./senales.ts";
import { mediana } from "./splits.ts";
import { losSuma, seSuma, type Repartido } from "./dividendos.ts";
import type { Puntaje } from "./puntaje.ts";
import type { Valor } from "./valor.ts";

/** Lo que solo se mira en las acciones. */
export interface Propio { reparto: Repartido; /** Pesos que se negocian por día de bolsa, en promedio. null si no se sabe. */ porDia: number | null; puntaje: Puntaje }
export interface Fichado { nombre: string; ticker: string; rubro: string; /** Con quiénes se compara. */ grupo: string; perfil: Perfil; valor: Valor | null; propio?: Propio }
/** Un cálculo caro que no cambia mientras no cambien los precios. */
export function memoria<T>(maximo = 200) { const m = new Map<string, T>(); return (clave: string, hacer: () => T): T => { let x = m.get(clave); if (x === undefined) { if (m.size >= maximo) m.clear(); m.set(clave, x = hacer()); } return x; }; }

const p1 = (v: number | null | undefined) => (typeof v === "number" ? redondo(v) : null), una = (v: number | null | undefined) => (typeof v === "number" ? Math.round(v * 10) / 10 : null);
/** Cada medida, con su columna y cómo se saca. Todas son números y se pueden ordenar. */
type Medida = [titulo: string, saca: (x: Fichado) => number | null, /** Si no es de los dos apartados. */ solo?: "cedear" | "accion", /** De cuándo es, si no es de la fecha de los precios: va en la columna de al lado. */ fecha?: ((x: Fichado) => string | null) | null, /** Una aclaración en la columna de al lado. */ aclara?: [titulo: string, dice: (x: Fichado) => string]];
const alCierre = (x: Fichado) => x.valor?.c.cierre ?? null;
/** Una cifra de balance. En las acciones lleva su fecha al lado. */
const deBalance = (acciones: string, saca: Medida[1], cedears = acciones): Medida[] => [[cedears, saca, "cedear"], [acciones, saca, "accion", alCierre]];
const tramo = (x: Fichado, anios: number) => x.perfil.tramos.find((t) => t.anios === anios);
const MEDIDAS: readonly Medida[] = [
  ["Cambio en 1 mes, contra la inflación (%)", (x) => p1(x.perfil.uno)], ["Cambio en 3 meses, contra la inflación (%)", (x) => p1(x.perfil.tres)], ["Cambio en 6 meses, contra la inflación (%)", (x) => p1(x.perfil.seis)], ["Cambio en 12 meses, contra la inflación (%)", (x) => p1(x.perfil.doce)],
  ["Cambio en 3 años, contra la inflación (%)", (x) => p1(x.perfil.tresAnios)], ["Cambio en 5 años, contra la inflación (%)", (x) => p1(x.perfil.cinco)], ["Cambio en 12 meses, en dólares de la bolsa (%)", (x) => p1(x.perfil.enDolares), "cedear"],
  ["Distancia a su precio más alto, contando la inflación (%)", (x) => p1(x.perfil.lugar.bajo)], ["Días de su historia en que estuvo más barata que hoy, contando la inflación (de cada 100)", (x) => una(x.perfil.lugar.masBarata)], ["Peor caída de su historia, contando la inflación (%)", (x) => p1(x.perfil.caida)], ["Cuánto se mueve, llevado a un año (%)", (x) => p1(x.perfil.mueve)],
  ["Esperando 6 meses: en cuántas de cada 100 veces le ganó a la inflación", (x) => { const t = tramo(x, 0.5); return t ? una(t.gano / t.veces * 100) : null; }], ["Esperando 6 meses: el peor resultado, contra la inflación (%)", (x) => p1((tramo(x, 0.5)?.peor ?? NaN) - 1 || null)],
  ["Esperando 5 años: en cuántas de cada 100 veces le ganó a la inflación", (x) => { const t = tramo(x, 5); return t ? una(t.gano / t.veces * 100) : null; }], ["Esperando 5 años: el peor resultado, contra la inflación (%)", (x) => p1((tramo(x, 5)?.peor ?? NaN) - 1 || null)],
  ...deBalance("Precio contra la ganancia de los últimos 4 trimestres (veces)", (x) => una(x.valor?.veces), "Precio contra la ganancia de un año (veces)"), ...deBalance("Precio contra lo que tiene, sin sus deudas (veces)", (x) => una(x.valor?.sobrePatrimonio)),
  ...deBalance("Cambio de la ganancia contra los 4 trimestres anteriores (%)", (x) => p1(x.valor?.ganancia), "Cambio de la ganancia contra el año anterior (%)"), ...deBalance("Cambio de las ventas contra los 4 trimestres anteriores (%)", (x) => p1(x.valor?.ventas), "Cambio de las ventas contra el año anterior (%)"),
  ...deBalance("De lo que vende, cuánto le queda (%)", (x) => p1(x.valor?.margen)), ...deBalance("De todo lo que tiene, cuánto debe (%)", (x) => p1(x.valor?.deudas)), ["Dividendos del año, contra el precio de hoy (%)", (x) => p1(x.valor?.dividendo), "cedear"],
  ["Dividendos por año en el período elegido, contra el precio de hoy (%)", (x) => (x.propio && seSuma(x.propio.reparto) ? p1(x.propio.reparto.porAnio) : null), "accion", null, ["¿Están todos los dividendos del período?", (x) => (!x.propio ? "" : seSuma(x.propio.reparto) ? losSuma(x.propio.reparto) : "no encontramos ninguno")]],
  ["Cuánto se negocia por día, en promedio (millones de pesos)", (x) => (typeof x.propio?.porDia === "number" ? Number((x.propio.porDia / 1e6).toPrecision(3)) : null), "accion"],
];
const medidasDe = (cedear: boolean) => MEDIDAS.filter((m) => !m[2] || (m[2] === "cedear") === cedear);
const nombresDe = (s: Senal[], l: Senal["lado"]) => de(s, l).map((x) => x.senal).join("; ") || null;
export const COMO_VIENE: Record<Estado, string> = { perdiendo: "perdiendo", ganando: "ganando" };

/** `negociado`: entre qué días se promedió lo que se negocia. */
export function hojaMedidas(todos: readonly Fichado[], cedear: boolean, negociado?: { desde: string; hasta: string }): Hoja {
  const dia = (d: string | null | undefined): Dato => (d ? { dia: d } : null), de4 = !cedear;
  /** «Precio contra la ganancia… (veces)» → «Precio contra la ganancia…: balance al (fecha)». */
  const suFecha = (t: string) => `${t.replace(/ \([^)]*\)$/, "")}: balance al (fecha)`;
  const texto = (titulo: string, ancho: number): Columna => ({ titulo, ancho }), num = (titulo: string, decimales = 1): Columna => ({ titulo, decimales, ancho: 17 });
  return {
    nombre: "Medidas de cada una",
    columnas: [texto(cedear ? "CEDEAR" : "Empresa", 24), texto("Código", 9), texto("Qué es", 26), texto("Grupo con el que se compara", 20), num("Señales en contra", 0), num("Señales a favor", 0), texto("Cuáles, en contra", 60), texto("Cuáles, a favor", 60), texto("Cómo viene, según la hoja «Antecedentes»", 18), ...medidasDe(cedear).flatMap(([t, , , fecha, aclara]) => [num(t), ...(fecha ? [texto(suFecha(t), 14)] : []), ...(aclara ? [texto(aclara[0], 20)] : [])]),
      ...(de4 ? [texto("Lo que se negocia: desde (fecha)", 14), texto("Lo que se negocia: hasta (fecha)", 14), texto("Dividendos: desde (fecha)", 14), texto("Dividendos: hasta (fecha)", 14), texto("Resultado de los últimos 4 trimestres", 14), texto("Esos 4 trimestres empiezan (fecha)", 14), texto("Esos 4 trimestres terminan (fecha)", 14), texto("El último balance se presentó (fecha)", 14)] : [texto("Resultado del último año", 14), texto("Cierre de esas cuentas (fecha)", 14)])],
    filas: todos.map((x): Dato[] => { const s = x.perfil.senales, g = x.valor?.ultimo.ganancia; return [x.nombre, x.ticker, x.rubro, x.grupo, de(s, "en contra").length, de(s, "a favor").length, nombresDe(s, "en contra"), nombresDe(s, "a favor"), x.perfil.estado ? COMO_VIENE[x.perfil.estado] : "ninguno de los dos", ...medidasDe(cedear).flatMap(([, saca, , fecha, aclara]): Dato[] => { const v = saca(x); return [v, ...(fecha ? [v === null ? null : dia(fecha(x))] : []), ...(aclara ? [aclara[1](x)] : [])]; }),
      ...(de4 ? [...(typeof x.propio?.porDia === "number" ? [dia(negociado?.desde), dia(negociado?.hasta)] : [null, null]), dia(x.propio?.reparto.desde), dia(x.propio?.reparto.hasta)] : []), typeof g === "number" ? (g < 0 ? "perdió" : "ganó") : null, ...(de4 ? [dia(x.valor?.c.trimestres?.desde)] : []), x.valor ? { dia: x.valor.c.cierre } : null, ...(de4 ? [dia(x.valor?.c.presentado)] : [])]; }),
  };
}
/** Las señales, una por fila. Con varios, dice de quién es cada una. */
export function hojaSenales(todos: readonly { nombre: string; ticker: string; senales: readonly Senal[] }[]): Hoja {
  const varios = todos.length !== 1, columnas: Columna[] = [...(varios ? [{ titulo: "De cuál", ancho: 24 }, { titulo: "Código", ancho: 9 }] : []), { titulo: "Señal", ancho: 38 }, { titulo: "A favor, en contra o neutra", ancho: 14 }, { titulo: "Cifra", ancho: 12 }, { titulo: "Unidad", ancho: 16 }, { titulo: "Dato", ancho: 70 }, { titulo: "Período", ancho: 26 }, { titulo: "Fecha del dato", ancho: 13 }, { titulo: "Por qué importa", ancho: 80 }];
  return { nombre: "Señales", columnas, filas: todos.flatMap((x) => x.senales.map((s): Dato[] => [...(varios ? [x.nombre, x.ticker] : []), s.senal, s.lado, { n: s.cifra, decimales: s.decimales }, s.unidad, s.dato, s.periodo, { dia: s.fecha }, s.porque])) };
}
/** Uno contra los de su grupo y contra todos. */
export function hojaFrente(ticker: string, todos: readonly Fichado[], cedear: boolean): Hoja[] {
  const yo = todos.find((x) => x.ticker === ticker);
  if (!yo || todos.length < 3) return [];
  const grupo = todos.filter((x) => x.grupo === yo.grupo), del = (l: readonly Fichado[], saca: Medida[1]) => l.flatMap((x) => saca(x) ?? []), medio = (v: number[]) => (v.length >= 3 ? Math.round(mediana(v) * 10) / 10 : null);
  const filas = [["Señales en contra (cantidad)", (x: Fichado) => de(x.perfil.senales, "en contra").length], ["Señales a favor (cantidad)", (x: Fichado) => de(x.perfil.senales, "a favor").length], ...medidasDe(cedear)].flatMap(([t, saca]): Dato[][] => {
    const f = saca as Medida[1], v = f(yo), g = del(grupo, f), a = del(todos, f);
    return v === null ? [] : [[t as string, v, medio(g), g.length, medio(a), a.filter((x) => x > v).length + 1, a.length]];
  });
  const n = (titulo: string, decimales: number, ancho = 16): Columna => ({ titulo, decimales, ancho });
  return [{ nombre: "Frente a las demás", columnas: [{ titulo: "Medida, con su unidad", ancho: 70 }, n(yo.nombre, 1), n(`La del medio de su grupo (${yo.grupo})`, 1, 24), n("Cuántas hay en su grupo con ese dato", 0), n("La del medio de todas", 1), n("Puesto, de mayor a menor", 0), n("Cuántas hay con ese dato", 0)], filas }];
}
/** Qué pasó después, las otras veces. `estado`: cómo viene hoy el elegido, si hay uno. */
export function hojaAntecedentes(lista: readonly Antecedente[], uno: string, elegido?: { nombre: string; estado: Estado | null }): Hoja[] {
  if (!lista.length) return [];
  const n = (titulo: string, decimales = 1): Columna => ({ titulo, decimales, ancho: 17 }), t = (titulo: string, ancho: number): Columna => ({ titulo, ancho }), u = (v: number) => Math.round(v * 10) / 10;
  return [{
    nombre: "Antecedentes",
    columnas: [t("Cómo venía el precio", 50), ...(elegido ? [t(`¿${elegido.nombre} viene así hoy?`, 16)] : []), n("Meses después", 0), n("Casos que venían así", 0), n("Los demás casos", 0), n("De los que venían así, cuántos terminaron por debajo de la inflación (de cada 100)"), n("De los demás, cuántos terminaron por debajo de la inflación (de cada 100)"), n("Diferencia (puntos)"), n("Margen de la diferencia: desde (puntos)"), n("Margen de la diferencia: hasta (puntos)"), n("Diferencia en la primera mitad (puntos)"), n("Diferencia en la segunda mitad (puntos)"), t("La segunda mitad empieza (fecha)", 15), n("Resultado del medio de los que venían así, contra la inflación (%)"), n("Resultado del medio de los demás, contra la inflación (%)"), t("¿Inclina la balanza?", 14), t("Primer mes que se miró (fecha)", 15), t("Último mes que se miró (fecha)", 15), t("En palabras", 110)],
    filas: lista.map((a): Dato[] => [`${venia(a.estado).slice(0, 1).toUpperCase()}${venia(a.estado).slice(1)}`, ...(elegido ? [elegido.estado === a.estado ? "sí" : "no"] : []), a.meses, a.casos, a.otros, u(a.de100), u(a.otras100), u(a.diferencia), u(a.margen[0]), u(a.margen[1]), ...a.tramos.map((x) => (x.diferencia === null ? null : u(x.diferencia))), { dia: a.tramos[1]!.desde }, redondo(a.medio), redondo(a.medioOtras), a.claro ? "sí" : "no", { dia: a.desde }, { dia: a.hasta }, `${contado(a, uno)} ${inclina(a)}`]),
  }];
}
export const LIMITES_ANTECEDENTES: [string, string][] = [
  ["Antecedentes", "Se miró cada papel al empezar cada mes, y qué pasó después contra la inflación. Es una cuenta de lo que ya pasó, no un pronóstico."],
  ["Antecedentes", "Los meses se pisan y los papeles se mueven juntos, así que los casos no son independientes. El margen lo tiene en cuenta: sale de volver a sortear la historia 2.000 veces, en bloques de dos años enteros. La diferencia inclina la balanza solo si el margen no incluye el cero y las dos mitades de la historia van para el mismo lado."],
  ["Antecedentes", "Solo están los papeles que siguen en la bolsa. Con los que quebraron o se fueron, los resultados serían peores."],
];
export const LIMITES_SENALES = (reglas: readonly [string, string][]): [string, string][] => [...reglas.map(([a, b]): [string, string] => ["Regla de las señales", `${a}. ${b}`]), ["Señales", "Las reglas son fijas e iguales para todos. Varias miran el precio de distinta forma: contar señales no es ponerle una nota, y no todas pesan lo mismo."]];
/** Quiénes tienen más de cada lado. */
export function conMas(todos: readonly { nombre: string; senales: readonly Senal[] }[], l: Senal["lado"], cuantos = 5): string {
  const v = todos.map((x) => ({ nombre: x.nombre, n: de(x.senales, l).length })).filter((x) => x.n).sort((a, b) => b.n - a.n), corte = v[Math.min(cuantos, v.length) - 1]?.n ?? 0, van = v.filter((x) => x.n > corte || (x.n === corte && v.filter((y) => y.n >= corte).length <= cuantos + 3));
  const resto = v.filter((x) => x.n === corte).length;
  if (!van.length && resto) return resto === todos.length ? `todos (${corte} cada uno)` : `${resto} que tienen ${corte} cada uno`;
  return [...van.map((x) => `${x.nombre} (${x.n})`), ...(van.some((x) => x.n === corte) || !resto ? [] : [`y ${resto} más con ${corte}`])].join(", ").replace(", y ", " y ");
}
