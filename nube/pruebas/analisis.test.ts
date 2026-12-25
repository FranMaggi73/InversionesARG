/** Las conclusiones con datos raros, y los archivos que se descargan: tienen que decir la verdad con empates, grupos vacíos y datos faltantes. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { analizar as acciones } from "../src/acciones/analisis.ts";
import { cayeron, CEDEAR, contra, cuantas, EMPRESA, enComun, enPct, enPlata, haceAnios, nombres, parte, rindieron, type Analisis } from "../src/analisis.ts";
import { analizar as bonos } from "../src/bonos/analisis.ts";
import { peorMomento } from "../src/bonos/condiciones.ts";
import { cuenta, recupera, rendimiento } from "../src/bonos/cuentas.ts";
import { deLaCopia, leerCopia as leerBonos, type Copia as CopiaBonos } from "../src/bonos/datos.ts";
import { analizar as cedears } from "../src/cedears/analisis.ts";
import type { Copia as CopiaCedears } from "../src/cedears/copia.ts";
import { peso, separar } from "../src/cedears/separar.ts";
import type { Contexto } from "../src/contexto.ts";
import type { Copia } from "../src/copia.ts";
import { sumarDias } from "../src/cuentas.ts";
import type { DeLaCnv } from "../src/cnv.ts";
import { EMPRESAS, empresa } from "../src/empresas.ts";
import { enNombre, general, noticias } from "../src/excel.ts";
import type { Leidas } from "../src/leidas.ts";
import type { Serie, Series } from "../src/splits.ts";
import { escribir, seVisita, serial, type Libro } from "../src/xlsx.ts";
import { copiaBonos, HASTA } from "./bonos-copia.ts";
import { leerExcel, revisarLibro, textoExcel } from "./leer-archivos.ts";

const n = (t: string) => t.replace(/[\u00a0\s]+/g, " "), dice = (a: Analisis) => n(a.conclusiones.join(" | "));
const sano = (a: Analisis) => { assert.doesNotMatch(JSON.stringify(a), /undefined|NaN|Infinity/); assert.ok(a.conclusiones.length >= 1 && a.conclusiones.length <= 6); for (const f of a.filas) assert.equal(f.length, a.columnas.length); pendientes.push(leer(general(a)).then(revisarLibro)); };
const leer = async (x: Libro) => leerExcel(await escribir(x)), pendientes: Promise<void>[] = [];
/** La celda de una columna, por su título en la página. */
const ver = (a: Analisis, i: number, titulo: string) => a.filas[i]![a.columnas.findIndex((c) => c.titulo === titulo)]!;

// ---------- Acciones y CEDEARs: precios de un año, a mano ----------
const DIAS = ["2025-12-23", "2026-03-02", "2026-06-01", "2026-12-23"], serie = (...cierres: number[]): Serie => ({ fechas: DIAS.slice(-cierres.length), cierres });
/** Los precios suben 50 % en el año; el plazo fijo, 20 % nominal. */
const base = { bajada: 0, hasta: DIAS.at(-1)!, cer: serie(100, 110, 120, 150), dolar: serie(1000, 1000, 1100, 1200), tasa: { fechas: Array.from({ length: 75 }, (_, i) => sumarDias("2025-12-20", i * 5)), cierres: Array(75).fill(20) } };
const copia = (series: Series): Copia => ({ ...base, series, fechas: DIAS, mas: [], plata: {} });
const contexto = (c: Copia, t = Object.keys(c.series)[0]!): Contexto => ({ empresa: empresa(t), monto: 100_000, copia: c, ultimos: null, precios: { ...base, serie: c.series[t]!, alDia: true } }) as unknown as Contexto;
/** Sin cuentas de empresas; por defecto, ninguna pagó dividendos y está confirmado. */
const cnv = (dividendos: DeLaCnv["dividendos"] = Object.fromEntries(EMPRESAS.map((e) => [e.ticker, { desde: "", pagos: [] }]))): DeLaCnv => ({ empresas: {}, motivos: {}, dividendos, ccl: serie(1000, 1000, 1100, 1250) });
const deAcciones = (series: Series, balances = {}, trae = cnv()) => { const c = copia(series), a = acciones(contexto(c), c, 1, balances, trae); sano(a); return a; };

test("acciones: lo común, contra la inflación y el plazo fijo", () => {
  const a = deAcciones({ GGAL: serie(100, 50, 80, 300), YPFD: serie(100, 90, 95, 130), PAMP: serie(100, 100, 100, 110) });
  assert.match(dice(a), /A la inflación le ganó 1 de las 3 empresas\. A un plazo fijo renovado cada 30 días le ganaron 2 de las 3 empresas\./);
  assert.match(dice(a), /La que más rindió fue Galicia: \$ 100\.000 pasaron a ser \$ 300\.000\. La que menos rindió fue Pampa Energía: \$ 110\.000\./);
  assert.match(dice(a), /La peor caída fue la de Galicia: en el medio llegó a bajar 50,0 %\. Pampa Energía no bajó\./);
  assert.match(dice(a), /no tenemos balances/);
  assert.deepEqual(a.filas.map((f) => n(f.filter((_, i) => !a.columnas[i]!.soloExcel).map((c) => c.texto).join(" · ").replace(/ · sin dato · sin dato · no pagó · sin total · (.*) · \d+ · \d+ · sin dato$/, " · $1 · SEÑALES"))), ["Galicia (GGAL) · $ 300.000 · 100,0 % más · 140,0 % · 50,0 % · $ 300.000 · 100,0 % más · 146,0 % más · SEÑALES", "Pampa Energía (PAMP) · $ 110.000 · 26,7 % menos · −12,0 % · 0,0 % · $ 110.000 · 26,7 % menos · 9,8 % menos · SEÑALES", "YPF (YPFD) · $ 130.000 · 13,3 % menos · 4,0 % · 10,0 % · $ 130.000 · 13,3 % menos · 6,6 % más · SEÑALES"]);
});
test("acciones: empates, todas iguales, ninguna, una sola y vacío", () => {
  assert.match(dice(deAcciones({ GGAL: serie(100, 90, 90, 300), YPFD: serie(10, 9, 9, 30), PAMP: serie(1, 1, 1, 1) })), /Las que más rindieron fueron Galicia y YPF, empatadas:.*La peor caída fue la de Galicia y YPF/);
  const iguales = dice(deAcciones({ GGAL: serie(100, 100, 100, 150), YPFD: serie(100, 100, 100, 150) }));
  assert.match(iguales, /A la inflación no le ganó ninguna de las 2 empresas, y 2 empataron\. A un plazo fijo.* le ganaron las 2 empresas\..*En todos los casos fue igual: \$ 100\.000 pasaron a ser \$ 150\.000.*no bajó ninguna/);
  assert.doesNotMatch(iguales, /más rindi|menos rindi/);
  assert.match(dice(deAcciones({ GGAL: serie(100, 80, 70, 60) })), /A la inflación no le ganó la única empresa que se puede comparar\..*Con Galicia, \$ 100\.000 pasaron a ser \$ 60\.000\./);
  const vacio = deAcciones({ GGAL: serie(100, 110) });
  assert.deepEqual([vacio.filas.length, vacio.conclusiones.length, vacio.referencias.length], [0, 1, 0]);
  assert.match(vacio.aparte.join(), /Galicia: no tenemos precios/);
});
test("acciones: sin tasa no se habla del plazo fijo; quien no tiene historia queda aparte, con el motivo", () => {
  const c = copia({ GGAL: serie(100, 90, 95, 130), YPFD: serie(100, 90, 130), PAMP: { fechas: DIAS.slice(0, 3), cierres: [1, 2, 3] } }), a = acciones(contexto(c), { ...c, tasa: { fechas: ["2025-12-20"], cierres: [20] } }, 1, {}, cnv());
  sano(a);
  assert.match(dice(a), /Con el plazo fijo no pudimos comparar/);
  assert.deepEqual([a.filas.length, ver(a, 0, "Solo el precio, contra el plazo fijo").texto, a.referencias.length], [1, "sin dato", 2]);
  assert.deepEqual(a.aparte, ["Pampa Energía: su último precio es del 01/06/2026, anterior al de los demás.", "YPF: no tenemos precios anteriores al 02/03/2026."]);
});
test("acciones: los balances cuentan solo años confirmados", () => {
  const s = serie(1, 1, 1, 2), anios = (t: string) => [...t].map((x, i) => ({ anio: 2017 + i, signo: ({ g: "gano", p: "perdio", d: "sin confirmar" } as const)[x as "g"] }));
  const a = deAcciones({ GGAL: s, YPFD: s, PAMP: s, EDN: s }, { GGAL: anios("gggggggg"), YPFD: anios("dggggggg"), PAMP: anios("gpppppdd"), EDN: anios("dddddddd") });
  assert.match(dice(a), /y los tenemos de 3\. Con ganancia en todos los años que pudimos confirmar entre 2017 y 2024: Galicia y YPF\. La menor cantidad de años con ganancia es 1: Pampa Energía\. De las otras 1 no tenemos|De la otra no tenemos/);
  assert.deepEqual(Object.fromEntries(a.filas.map((f) => [f[0]!.texto.split(" ")[0], f[a.columnas.findIndex((c) => c.titulo === "Años con ganancia")]!.texto])), { Edenor: "sin dato", Galicia: "8 de 8", Pampa: "1 de 6", YPF: "7 de 7" });
  assert.match(a.limites.join(), /A Edenor, Pampa Energía e YPF|A Edenor, Pampa Energía y YPF/);
});
test("acciones: con dividendos, el resumen usa el total; si puede faltar un pago es «al menos», y si no hay ninguno va solo el precio", () => {
  const pago = (pesos: number) => ({ fecha: "2026-06-01", pesos, numero: "1", enlace: "https://aif2.cnv.gov.ar/x" }), a = deAcciones({ GGAL: serie(100, 100, 100, 120), YPFD: serie(100, 100, 100, 130), PAMP: serie(100, 100, 100, 110) }, {}, cnv({ GGAL: { desde: "", pagos: [pago(50)] }, YPFD: { desde: "2026-06-02", motivo: "falta un formulario", pagos: [pago(50)] }, PAMP: { desde: "2026-06-02", motivo: "falta otro", pagos: [] } }));
  // Galicia: 1,2 por 1,5 es 1,8, contra una inflación de 1,5 y un dólar de 1,25
  assert.deepEqual(["Con $ 100.000 y los dividendos, hoy tendrías", "Con dividendos, contra la inflación", "Con dividendos, en dólares de la bolsa", "Solo el precio, contra la inflación", "Dividendos por año"].map((t) => [0, 2, 1].map((i) => n(a.filas[i]![a.columnas.findIndex((c) => n(c.titulo) === t)]!.texto))), [["$ 180.000", "al menos $ 195.000", "$ 110.000 (solo precio)"], ["20,0 % más", "al menos 30,0 % más", "26,7 % menos (solo precio)"], ["44,0 %", "al menos 56,0 %", "−12,0 % (solo precio)"], ["20,0 % menos", "13,3 % menos", "26,7 % menos"], ["52,1 %", "al menos 48,1 %", "sin confirmar"]]);
  assert.match(dice(a), /A la inflación le ganaron 2 de las 3 empresas\..*La que más rindió fue YPF: \$ 100\.000 pasaron a ser \$ 195\.000\..*Lo de YPF es «al menos»\. Lo de Pampa Energía es solo el precio\..*Están todos en 1 de las 3; en 1 es «al menos», porque puede faltar algún pago; en 1 va solo el precio/);
  // En el Excel el número sigue siendo un número, y al lado se dice qué es
  const col = (t: string) => a.filas.map((x) => x[a.columnas.findIndex((c) => n(c.excel) === t)]!.valor);
  assert.deepEqual(col("¿Las columnas «con dividendos» los suman?"), ["sí", "no, es solo el precio", "al menos: puede faltar algún pago"]);
  assert.deepEqual(col("Con $ 100.000 y los dividendos, hoy tendrías (pesos)"), [180000, 110000, 195000]);
  // Perder «al menos» algo diría lo contrario
  const pierde = deAcciones({ GGAL: serie(100, 100, 100, 100) }, {}, cnv({ GGAL: { desde: "2026-06-02", motivo: "falta uno", pagos: [pago(10)] } }));
  assert.equal(n(ver(pierde, 0, "Con dividendos, contra la inflación").texto), "como mucho 26,7 % menos");
  assert.match(a.aclaraciones!.join(), /YPF: falta un formulario/);
  assert.match(dice(deAcciones({ GGAL: serie(100, 100, 100, 120) }, {}, cnv({}))), /son solo del precio/);
});
test("acciones: con otra fecha que la ficha, se dice", () => {
  const c = copia({ GGAL: serie(1, 1, 1, 2) }), x = contexto(c), a = acciones({ ...x, precios: { ...x.precios, serie: { fechas: [...DIAS, "2026-12-28"], cierres: [1, 1, 1, 2, 3] } } }, c, 1, {});
  assert.match(a.ojo ?? "", /precios del 23\/12\/2026, y la cuenta de Galicia sola, en la página, del 28\/12\/2026/);
  assert.equal(acciones(x, c, 1, {}).ojo, undefined);
});

test("CEDEARs: en pesos, en dólares y qué puso el dólar", () => {
  const de = (series: Series, dolar = base.dolar) => { const a = cedears({ ...base, dolar, series } as CopiaCedears, null, 100_000, 1); sano(a); return a; };
  const a = de({ AAPL: serie(100, 100, 100, 240), KO: serie(100, 100, 110, 120), SPY: serie(100, 100) });
  assert.match(dice(a), /pasó de \$ 1\.000 a \$ 1\.200\. Solo por ese cambio, \$ 100\.000 puestos en cualquiera de ellos pasaban a ser \$ 120\.000/);
  assert.match(dice(a), /Medidos en dólares, 1 de los 2 CEDEARs subió\. 1 de los 2 CEDEARs cambió en pesos más por el dólar que por la empresa\./);
  assert.match(a.aparte.join(), /SPY: no tenemos precios anteriores/);
  assert.match(dice(de({ AAPL: serie(4, 3, 2, 1), KO: serie(8, 6, 4, 2) }, serie(1000, 900, 800, 500))), /Medidos en dólares, ninguno de los 2 CEDEARs subió.*La peor caída en dólares fue la de Apple y Coca-Cola: en el medio llegó a bajar 50,0 %/);
  de({});
  assert.deepEqual([peso(separar(6, 4)), peso(separar(6, 1.5)), peso(separar(4, 2)), peso(separar(1, 2))], [-1, 1, 0, 0]);
});

test("mismas fechas: elige el día con más precios y nadie entra con otro", () => {
  const s = (f: string[]): Serie => ({ fechas: f, cierres: f.map(() => 1) }), r = enComun({ A: s(["2026-01-02", "2026-01-05", "2026-12-23"]), B: s(["2026-01-05", "2026-12-23"]), C: s(["2026-01-02", "2026-01-06", "2026-12-23"]) }, "2026-01-01", "2026-12-23", (t) => t);
  assert.deepEqual([r.inicio, r.entran, r.aparte], ["2026-01-02", ["A", "C"], ["B: no tenemos precios anteriores al 05/01/2026."]]);
  assert.deepEqual([haceAnios("2028-02-29", 1), haceAnios("2028-02-29", 4), haceAnios("2026-12-24", 10)], ["2027-02-28", "2024-02-29", "2016-12-24"]);
});

// ---------- Bonos ----------
test("bonos: el rendimiento y cuándo se junta lo puesto, a mano", () => {
  const pago = (fecha: string, monto: number) => ({ fecha, interes: monto, capital: 0 }), cerca = (a: number | null, b: number) => assert.ok(Math.abs(a! - b) < 1e-9, `${a} no es ${b}`);
  cerca(rendimiento({ hoy: 100, pagos: [pago("2027-12-24", 110)] }, "2026-12-24"), 0.1);
  cerca(rendimiento({ hoy: 100, pagos: [pago("2027-12-24", 10), pago("2028-12-23", 110)] }, "2026-12-24"), 0.1);
  cerca(rendimiento({ hoy: 100, pagos: [pago("2027-12-24", 50)] }, "2026-12-24"), -0.5);
  assert.equal(rendimiento({ hoy: 100, pagos: [] }, "2026-12-24"), null);
  assert.deepEqual([recupera({ hoy: 100, pagos: [pago("a", 60), pago("b", 40)] }), recupera({ hoy: 100, pagos: [pago("a", 60), pago("b", 39)] })], ["b", null]);
});
test("bonos: lo común, todos iguales, uno que no junta lo puesto, uno sin precio y uno sin historia", () => {
  const c = leerBonos(copiaBonos()), de = (x: CopiaBonos, p = deLaCopia(x)) => { const a = bonos(x, p, 100_000, (b) => peorMomento(x.dolares[b.ticker]!, b.vence)); sano(a); return a; };
  assert.match(dice(de(c)), /prometen entre US\$ .* El próximo pago es en julio de 2026 para todos\..*rinden entre .* por año, en dólares.*no está más barato en ninguno de los 5 pares.*¿Y si no pagan\?.*en el peor momento desde septiembre de 2021/);
  const p = deLaCopia(c), caro = de(c, { ...p, pesos: { ...p.pesos, GD29: 200 * p.dolar } });
  assert.match(dice(caro), /El de ley argentina está más barato en 1 de los 5 pares.*Con 1 no los juntás ni cobrando todo/);
  assert.equal(ver(caro, 1, "Juntás lo que pusiste").texto, "ni cobrando todo");
  const solo = { ...c, dolares: { AL30: c.dolares.AL30! } };
  assert.match(dice(de(solo)), /el AL30 promete US\$/);
  assert.doesNotMatch(dice(de(solo)), /pares|para todos|todos/);
  const { GD35: _, ...sin } = p.pesos;
  assert.match(de(c, { ...p, pesos: sin, afuera: ["GD35"] }).aparte.join(), /^GD35: su precio nuevo no llegó/);
  const corto = { ...c, dolares: { ...c.dolares, GD41: { fechas: ["2025-01-02", HASTA], cierres: [70, 78] } } }, a = de(corto);
  assert.deepEqual([a.filas.length, ver(a, 9, "Peor caída, en dólares").texto], [10, "sin dato"]);
  assert.match(a.aparte.join(), /GD41, solo en la peor caída/);
  const q = deLaCopia(c);
  assert.ok(Math.abs(rendimiento(cuenta({ ticker: "AL30", vence: "2030", ley: "argentina" }, 1e5, q), q.dia)! - rendimiento(cuenta({ ticker: "AL30", vence: "2030", ley: "argentina" }, 1e7, q), q.dia)!) < 1e-12, "no depende del monto");
});

// ---------- Palabras y celdas ----------
test("las frases concuerdan en número y género", () => {
  assert.deepEqual([0, 1, 2, 3].map((k) => cuantas(k, 3, EMPRESA, "le ganó", "le ganaron")), ["no le ganó ninguna de las 3 empresas", "le ganó 1 de las 3 empresas", "le ganaron 2 de las 3 empresas", "le ganaron las 3 empresas"]);
  assert.deepEqual([0, 1, 2, 3].map((k) => parte(k, 3, CEDEAR, "subió", "subieron")), ["ninguno de los 3 CEDEARs subió", "1 de los 3 CEDEARs subió", "2 de los 3 CEDEARs subieron", "los 3 CEDEARs subieron"]);
  assert.deepEqual([0, 1].map((k) => parte(k, 1, CEDEAR, "subió", "subieron")), ["el único CEDEAR que se puede comparar no subió", "el único CEDEAR que se puede comparar subió"]);
  assert.equal(nombres(["a", "b", "c", "d", "e"]), "a, b, c y 2 más");
  // Lo que en la tabla se lee «igual» no cuenta como ganar
  assert.match(rindieron([{ nombre: "A", hoy: 1, real: 0.0004, plazo: -0.0004 }, { nombre: "B", hoy: 2, real: -0.2, plazo: 0.2 }], 1000, EMPRESA)[0]!, /no le ganó ninguna de las 2 empresas, y 1 empató\..*le ganó 1 de las 2 empresas, y 1 empató/);
  assert.match(cayeron([{ nombre: "A", caida: 0 }, { nombre: "B", caida: 0 }], EMPRESA), /no bajó ninguna/);
  assert.deepEqual([contra(-0.123), contra(0.00001), enPct(-0.3), enPlata(1_249_999)].map((c) => [n(c.texto), c.valor]), [["12,3 % menos", -12.3], ["igual", 0], ["−30,0 %", -30], ["$ 1,3 millones", 1_300_000]]);
});

// ---------- Archivos ----------
test("los análisis de arriba, también los vacíos y los que tienen huecos, dan un Excel sano", async () => { assert.ok(pendientes.length > 12); await Promise.all(pendientes); });
test("el Excel del análisis: números con signo, huecos vacíos y nada que se ejecute", async () => {
  const a = deAcciones({ GGAL: serie(100, 90, 95, 130) }), x = await leer(general({ ...a, aparte: ["=1+1", "con \"comillas\"; <b> & 'algo'"] })), h = x["Comparación"]!;
  assert.deepEqual(h.encabezados, ["Empresa", "Código", "Con $ 100.000 y los dividendos, hoy tendrías (pesos)", "Con dividendos, contra la inflación (%)", "Con dividendos, en dólares de la bolsa (%)", "¿Las columnas «con dividendos» los suman?", "Peor caída, en pesos (%)", "Precio contra la ganancia de los últimos 4 trimestres (veces)", "Balances hasta (fecha)", "Dividendos por año, contra el precio de hoy (%)", "¿Están todos los pagos de esa cifra?", "Puntaje, de 1 a 5", "Solo el precio: con $ 100.000, hoy tendrías (pesos)", "Solo el precio, contra la inflación (%)", "Solo el precio, contra el plazo fijo (%)", "Señales en contra", "Señales a favor", "Años con ganancia", "Años que se pudieron confirmar, de 8"]);
  assert.deepEqual([[...h.filas[0]!.slice(0, 7), ...h.filas[0]!.slice(12, 15)], h.filas[0]!.slice(-2)], [["Galicia", "GGAL", 130000, -13.3, 4, "sí", 10, 130000, -13.3, 6.6], [null, null]]);
  assert.deepEqual(x["Fuentes y límites"]!.filas.filter((f) => f[0] === "Queda aparte").map((f) => f[1]), ["=1+1", "con \"comillas\"; <b> & 'algo'"]);
});
test("noticias: fórmulas, letras raras y enlaces con problemas quedan como texto", async () => {
  const nota = (titulo: string, url = "https://example.com/a(b)", empresas: string[] = []) => ({ titulo, url, empresas, fuente: "Ámbito", fecha: "2026-12-24T02:30:00.000Z" }), malas = ["=cmd|' /C calc'!A0", "+1", "-1", "@x", "=HYPERLINK(\"http://malo.example\";\"premio\")"];
  const x: Leidas = { hora: Date.parse("2026-12-24T12:00:00Z"), faltan: ["La Nación"], notas: [...malas.map((y) => nota(y)), nota("Sube YPF 🚀", "https://example.com/z", ["YPFD", "ZZZ"]), nota("a\u0000b\u000bc \ud800 _x0041_ <&>\uffff", "https://example.com/%zz"), nota("dos numerales", "https://example.com/#a#b"), nota("Mala", "javascript:alert(1)"), nota("x".repeat(250), `https://example.com/?a=1&b=${"largo-".repeat(150)}`)] };
  const l = await leer(noticias(x)), h = l.Noticias!, fila = (t: string) => h.filas.find((f) => String(f[0]).startsWith(t))!, enlace = (t: string) => h.enlaces[`E${h.filas.indexOf(fila(t)) + 2}`];
  revisarLibro(l);
  assert.deepEqual(h.filas[0], ["Sube YPF 🚀", "Ámbito", { fecha: "2026-12-23T23:30" }, "YPF (YPFD) y ZZZ", "https://example.com/z"]);
  assert.deepEqual(h.filas.slice(1, 6).map((f) => f[0]), malas, "quedan tal cual, sin apóstrofos");
  assert.equal(fila("ab")[0], "abc  _x0041_ <&>");
  assert.deepEqual([enlace("Sube"), enlace("ab"), enlace("dos"), enlace("Mala")], ["https://example.com/z", undefined, undefined, undefined]);
  assert.equal(enlace("xxx"), x.notas.at(-1)!.url);
  assert.match(textoExcel(l), /La página los leyó el 24\/12\/2026 a las 09:00, de los RSS de Ámbito\. No se pudo leer La Nación/);
});
test("el .xlsx: fechas, direcciones y un navegador que no sabe comprimir", async (t) => {
  assert.deepEqual([serial(Date.UTC(1900, 2, 1)), serial(Date.UTC(2026, 11, 24))], [61, 46380]);
  assert.deepEqual(["https://a.com", "http://a.com/x?y=1&z=%20#w", "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=1&type=20-F", "ftp://a.com", "https://a.com/a b", "https://a.com/%2", "https://a.com/[x]", "/relativa"].map(seVisita), [true, true, true, false, false, false, false, false]);
  const libro: Libro = { nombre: "x", titulo: "X & Y", hojas: [{ nombre: "Hoja", columnas: [{ titulo: "Uno" }, { titulo: "Dos", decimales: 2 }], filas: [["ñandú", -1234.5], [null, { dia: "2020-02-29" }], ["", { anio: 2024 }]] }] };
  const con = await escribir(libro);
  t.mock.method(globalThis, "CompressionStream", function () { throw new TypeError("no existe"); } as never);
  const sin = await escribir(libro);
  assert.ok(sin.length > con.length);
  assert.deepEqual(leerExcel(sin), leerExcel(con));
  assert.deepEqual(leerExcel(sin).Hoja!.filas, [["ñandú", -1234.5], [null, { fecha: "2020-02-29" }], [null, 2024]]);
  assert.deepEqual(leerExcel(sin).Hoja!.formatos, { A1: "0", B1: "0", A2: "49", B2: "#,##0.00", B3: "dd/mm/yyyy", B4: "0" });
  await assert.rejects(escribir({ ...libro, hojas: [{ ...libro.hojas[0]!, filas: [["x", NaN]] }] }), /no es un número/);
  assert.deepEqual(["McDonald’s", "Transportadora de Gas del Sur", "Cablevisión Holding"].map(enNombre), ["mcdonalds", "transportadora-de-gas-del-sur", "cablevision-holding"]);
});
