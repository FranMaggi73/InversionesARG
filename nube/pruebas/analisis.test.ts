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
import { empresa } from "../src/empresas.ts";
import { informe, informeNoticias, planilla, planillaNoticias } from "../src/informe.ts";
import type { Leidas } from "../src/leidas.ts";
import { analizar as letras } from "../src/letras/analisis.ts";
import { interpretar } from "../src/letras/precios.ts";
import { aBytes, medir, renglones } from "../src/pdf.ts";
import type { Serie, Series } from "../src/splits.ts";
import { copiaBonos, HASTA } from "./bonos-copia.ts";
import { celdasCsv, textoPdf } from "./leer-archivos.ts";
import { COPIA_LETRAS } from "./letras-copia.ts";

const n = (t: string) => t.replace(/[\u00a0\s]+/g, " "), dice = (a: Analisis) => n(a.conclusiones.join(" | "));
const sano = (a: Analisis) => { assert.doesNotMatch(JSON.stringify(a), /undefined|NaN|Infinity/); assert.ok(a.conclusiones.length >= 1 && a.conclusiones.length <= 5); textoPdf(informe(a)); for (const f of a.filas) assert.equal(f.length, a.columnas.length); };

// ---------- Acciones y CEDEARs: precios de un año, a mano ----------
const DIAS = ["2025-12-23", "2026-03-02", "2026-06-01", "2026-12-23"], serie = (...cierres: number[]): Serie => ({ fechas: DIAS.slice(-cierres.length), cierres });
/** Los precios suben 50 % en el año; el plazo fijo, 20 % nominal. */
const base = { bajada: 0, hasta: DIAS.at(-1)!, cer: serie(100, 110, 120, 150), dolar: serie(1000, 1000, 1100, 1200), tasa: { fechas: Array.from({ length: 75 }, (_, i) => sumarDias("2025-12-20", i * 5)), cierres: Array(75).fill(20) } };
const copia = (series: Series): Copia => ({ ...base, series, fechas: DIAS, mas: [], plata: {} });
const contexto = (c: Copia, t = Object.keys(c.series)[0]!): Contexto => ({ empresa: empresa(t), monto: 100_000, copia: c, ultimos: null, precios: { ...base, serie: c.series[t]!, alDia: true } }) as unknown as Contexto;
const deAcciones = (series: Series, balances = {}) => { const c = copia(series), a = acciones(contexto(c), c, 1, balances); sano(a); return a; };

test("acciones: lo común, contra la inflación y el plazo fijo", () => {
  const a = deAcciones({ GGAL: serie(100, 50, 80, 300), YPFD: serie(100, 90, 95, 130), PAMP: serie(100, 100, 100, 110) });
  assert.match(dice(a), /A la inflación le ganó 1 de las 3 empresas\. A un plazo fijo renovado cada 30 días le ganaron 2 de las 3 empresas\./);
  assert.match(dice(a), /La que más rindió fue Galicia: \$ 100\.000 pasaron a ser \$ 300\.000\. La que menos rindió fue Pampa Energía: \$ 110\.000\./);
  assert.match(dice(a), /La peor caída fue la de Galicia: en el medio llegó a bajar 50,0 %\. Pampa Energía no bajó\./);
  assert.match(dice(a), /no tenemos balances/);
  assert.deepEqual(a.filas.map((f) => n(f.map((c) => c.texto).join(" · "))), ["Galicia (GGAL) · $ 300.000 · 100,0 % más · 146,0 % más · 50,0 % · sin dato", "Pampa Energía (PAMP) · $ 110.000 · 26,7 % menos · 9,8 % menos · 0,0 % · sin dato", "YPF (YPFD) · $ 130.000 · 13,3 % menos · 6,6 % más · 10,0 % · sin dato"]);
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
  const c = copia({ GGAL: serie(100, 90, 95, 130), YPFD: serie(100, 90, 130), PAMP: { fechas: DIAS.slice(0, 3), cierres: [1, 2, 3] } }), a = acciones(contexto(c), { ...c, tasa: { fechas: ["2025-12-20"], cierres: [20] } }, 1, {});
  sano(a);
  assert.match(dice(a), /Con el plazo fijo no pudimos comparar/);
  assert.deepEqual([a.filas.length, a.filas[0]![3]!.texto, a.referencias.length], [1, "sin dato", 2]);
  assert.deepEqual(a.aparte, ["Pampa Energía: su último precio es del 01/06/2026, anterior al de los demás.", "YPF: no tenemos precios anteriores al 02/03/2026."]);
});
test("acciones: los balances cuentan solo años confirmados", () => {
  const s = serie(1, 1, 1, 2), anios = (t: string) => [...t].map((x, i) => ({ anio: 2017 + i, signo: ({ g: "gano", p: "perdio", d: "sin confirmar" } as const)[x as "g"] }));
  const a = deAcciones({ GGAL: s, YPFD: s, PAMP: s, EDN: s }, { GGAL: anios("gggggggg"), YPFD: anios("dggggggg"), PAMP: anios("gpppppdd"), EDN: anios("dddddddd") });
  assert.match(dice(a), /Tenemos los balances de 3\. Con ganancia en todos los años que pudimos confirmar entre 2017 y 2024: Galicia y YPF\. La menor cantidad de años con ganancia es 1: Pampa Energía\. De las otras 1 no tenemos|De la otra no tenemos/);
  assert.deepEqual(Object.fromEntries(a.filas.map((f) => [f[0]!.texto.split(" ")[0], f[5]!.texto])), { Edenor: "sin dato", Galicia: "8 de 8", Pampa: "1 de 6", YPF: "7 de 7" });
  assert.match(a.limites.join(), /A Edenor, Pampa Energía e YPF|A Edenor, Pampa Energía y YPF/);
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

// ---------- Letras ----------
test("letras: lo común, una sola, sin tasa, comisión que se come todo y ninguna", () => {
  const datos = interpretar(COPIA_LETRAS), de = (d = datos, comision = 0.5, hoy = "2026-12-24") => { const a = letras(d, 100_000, comision, hoy); sano(a); return a; };
  assert.match(dice(de()), /cobrás \$ 100\.705 en 22 días.*\$ 120\.\d{3} en 250 días.*las 10 letras devuelven más de lo que ponés, con una comisión de 0,5 %.*La que más da por mes es S31G7.*Es con la tasa del 23\/12\/2026: 21,37 % anual/);
  assert.match(de().limites.join(), /Sin operaciones informadas: S16L7/);
  assert.match(dice(de(datos, 5)), /\d de las 10 letras devuelven más de lo que ponés, con una comisión de 5 %\. En las otras, la comisión y el precio se comen el interés/);
  assert.doesNotMatch(dice(de(datos, 0)), /comisión de|La comisión se paga/);
  assert.match(dice(de({ ...datos, tasa: null, ultimaInflacion: null })), /Con el plazo fijo no pudimos comparar/);
  const una = de({ ...datos, precios: { S31G7: datos.precios.S31G7! } });
  assert.match(dice(una), /Hay una sola letra con precio, S31G7.*la única letra que se puede comparar devuelve más/);
  assert.doesNotMatch(dice(una), /más da por mes/);
  assert.match(dice(de(datos, 0.5, "2028-01-01")), /No tenemos precios de letras/);
  assert.match(de({ ...datos, nuevas: ["S30S7"], sinPrecio: ["T15E7"] }).aparte.join(), /S30S7: todavía no cargamos.*T15E7: no tiene un precio/);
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
  assert.equal(caro.filas.find((f) => f[0]!.texto.startsWith("GD29"))![6]!.texto, "ni cobrando todo");
  const solo = { ...c, dolares: { AL30: c.dolares.AL30! } };
  assert.match(dice(de(solo)), /el AL30 promete US\$/);
  assert.doesNotMatch(dice(de(solo)), /pares|para todos|todos/);
  const { GD35: _, ...sin } = p.pesos;
  assert.match(de(c, { ...p, pesos: sin, afuera: ["GD35"] }).aparte.join(), /^GD35: su precio nuevo no llegó/);
  const corto = { ...c, dolares: { ...c.dolares, GD41: { fechas: ["2025-01-02", HASTA], cierres: [70, 78] } } }, a = de(corto);
  assert.deepEqual([a.filas.length, a.filas.at(-1)![7]!.texto], [10, "sin dato"]);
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
test("la planilla: negativos como números, y nada de afuera se ejecuta", () => {
  const a = letras(interpretar(COPIA_LETRAS), 100_000, 0.5, "2026-12-24"), t = planilla({ ...a, aparte: ["=1+1", "con \"comillas\"; y punto y coma"] }), c = celdasCsv(t);
  assert.ok(t.startsWith("\ufeffLetra;Vence;") && t.includes("\r\n"));
  assert.equal(c[1]!.join("|"), "T15E7|15/01/2027|22|100705|0,7|1,0|-583");
  assert.ok(c.some((f) => f[1] === "'=1+1") && c.some((f) => f[1] === "con \"comillas\"; y punto y coma"));
});
test("noticias: fórmulas, enlaces raros, letras que el PDF no conoce y un medio que faltó", () => {
  const nota = (titulo: string, url = "https://example.com/a(b)", empresas: string[] = []) => ({ titulo, url, empresas, fuente: "Ámbito", fecha: "2026-12-24T02:30:00.000Z" });
  const x: Leidas = { hora: Date.parse("2026-12-24T12:00:00Z"), faltan: ["La Nación"], notas: [nota("=cmd|' /C calc'!A0"), nota("+1"), nota("-1"), nota("@x"), nota("\t=2"), nota("Sube YPF 🚀", "https://example.com/z", ["YPFD", "ZZZ"]), nota("x".repeat(250), `https://example.com/${"largo-".repeat(150)}`)] };
  const c = celdasCsv(planillaNoticias(x));
  assert.deepEqual(c.slice(1, 7).map((f) => f[0]), ["Sube YPF 🚀", "'=cmd|' /C calc'!A0", "'+1", "'-1", "'@x", "'=2"]);
  assert.deepEqual(c[1]!.slice(1), ["Ámbito", "23/12/2026", "23:30", "YPF (YPFD) y ZZZ", "https://example.com/z"]);
  const t = textoPdf(informeNoticias(x));
  assert.match(t, /Son 7 titulares\. La página los leyó el 24\/12\/2026 a las 09:00, de los RSS de Ámbito\. No se pudo leer La Nación/);
  assert.match(t, /Sube YPF \?/);
  const crudo = Buffer.from(informeNoticias({ ...x, notas: [nota("Mala", "javascript:alert(1)")] })).toString("latin1");
  assert.doesNotMatch(crudo, /URI\(javascript/);
});
test("el PDF: acentos en un byte y renglones que entran", () => {
  assert.deepEqual(aBytes("ñ¿−’…€"), [0xf1, 0xbf, 0x96, 0x92, 0x85, 0x80]);
  assert.equal(medir("Hola", "normal", 1000), 722 + 556 + 222 + 556);
  for (const t of ["una frase común que no entra en un renglón", "x".repeat(200), "$\u00a012.345.678,9\u00a0millones de algo"]) {
    const r = renglones(t, "normal", 12, 90);
    assert.ok(r.every((y) => medir(y, "normal", 12) <= 90), t);
    assert.equal(r.join("").replace(/[ \u00a0]/g, ""), t.replace(/[ \u00a0]/g, ""));
  }
});
