/** Cada cuenta contra valores hechos a mano. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { codificar, decodificar, distancias, fechasDe } from "../src/codigo.ts";
import { calibrar, comienzos, cuantil, esperar, juntar, lugar, peorCaida, perdidas, plazoFijo, rango, repartir, sumarDias, valorAl, volatilidades } from "../src/cuentas.ts";
import * as f from "../src/formato.ts";
import type { Serie } from "../src/splits.ts";

const cerca = (a: number | null | undefined, b: number, margen = 1e-12) => assert.ok(typeof a === "number" && Math.abs(a - b) < margen, `${a} y ${b}`);
const dias = (n: number, desde = "2020-01-01") => Array.from({ length: n }, (_, i) => sumarDias(desde, i));
const serie = (cierres: number[], desde?: string): Serie => ({ fechas: dias(cierres.length, desde), cierres });

test("volatilidad: sube y baja lo mismo, y con menos de 40 cambios no opina", () => {
  // Cambios de +1 % y −1 % en logaritmos: 40 en total, media 0, desvío raíz de 40·0,0001/39
  const c = Array.from({ length: 41 }, (_, i) => Math.exp(i % 2 ? 0.01 : 0)), v = volatilidades(c);
  assert.equal(v[39], null);
  cerca(v[40], Math.sqrt(40 * 0.0001 / 39));
  // Solo cuentan los últimos 63 cambios: un salto viejo se olvida
  const largo = [1, ...Array.from({ length: 64 }, () => 5)];
  assert.ok(volatilidades(largo)[63]! > 0);
  assert.equal(volatilidades(largo)[64], 0);
});

test("rango: con volatilidad de 2 % y cuantiles −1 y 1,5, a 25 días", () => {
  const r = rango(0.02, 25, [-1, 1.5]);
  cerca(r.abajo, Math.exp(-0.1) - 1);
  cerca(r.arriba, Math.exp(0.15) - 1);
  assert.deepEqual([cuantil([5, 1, 3], 0.5), cuantil([0, 10], 0.1), cuantil([7], 0.9)], [3, 1, 7]);
  assert.throws(() => calibrar({ A: serie([1, 2, 3]) }, 10, "2020-02-01"), /no hay historia/);
});

test("calibrar no mira nada desde la fecha indicada", () => {
  const c = Array.from({ length: 300 }, (_, i) => 100 + 10 * Math.sin(i * i)), a = serie(c), b = serie(c.map((v, i) => (i >= 200 ? v * 9 : v)));
  assert.deepEqual(calibrar({ A: a }, 10, a.fechas[200]!), calibrar({ A: b }, 10, b.fechas[200]!));
});

test("peor caída: 100 → 40 es −60 %, y vuelve cuando iguala el máximo", () => {
  assert.deepEqual(peorCaida([80, 100, 70, 90, 40, 60, 100, 50, 120]), { pico: 1, fondo: 4, vuelta: 6, cambio: -0.6 });
  assert.deepEqual(peorCaida([100, 50, 99]), { pico: 0, fondo: 1, vuelta: null, cambio: -0.5 });
  assert.equal(peorCaida([1, 2, 3]), null);
  assert.equal(peorCaida([5]), null);
  assert.equal(peorCaida([100, 100, 50])!.pico, 1, "si el máximo se repite, cuenta desde el último");
});

test("esperar: la acción se triplica, los precios se quintuplican y el dólar se duplica", () => {
  const p = serie([10, 20, 30], "2020-01-02"), cer = serie([2, 4, 6, 10]), dolar = { fechas: ["2020-01-01", "2020-01-04"], cierres: [50, 100] };
  assert.deepEqual(esperar(p, cer, dolar, "2020-01-01", "2020-01-04"), { desde: "2020-01-02", hasta: "2020-01-04", accion: 3, inflacion: 2.5, dolar: 2 });
  assert.equal(esperar(p, cer, { fechas: ["2020-01-03"], cierres: [1] }, "2020-01-02", "2020-01-04")!.dolar, null, "sin dato al comprar no se inventa");
  assert.equal(esperar(p, cer, dolar, "2020-01-04", "2020-01-04"), null);
  assert.equal(esperar(p, cer, dolar, "2020-01-01", "2020-01-03")!.accion, 2, "no pasa de la fecha final");
  assert.deepEqual([valorAl(dolar, "2020-01-03"), valorAl(dolar, "2019-12-31"), valorAl(dolar, "2021-01-01")], [50, null, 100]);
});

test("plazo fijo: capitaliza cada 30 días a la tasa de ese día, y el último por los días que pasaron", () => {
  // 36,5 % nominal anual es 0,1 % por día: 3 % cada 30 días
  const tasa = { fechas: ["2020-01-01", "2020-01-31", "2020-02-28"], cierres: [36.5, 73, 36.5] };
  cerca(plazoFijo(tasa, "2020-01-01", "2020-01-31"), 1.03);
  cerca(plazoFijo(tasa, "2020-01-01", "2020-01-11"), 1.01);
  cerca(plazoFijo(tasa, "2020-01-01", "2020-01-01"), 1);
  // Segundo plazo al 73 %, 6 %; el tercero empieza el 01/03, con la tasa del 28/02, y lleva 10 días: 1 %
  cerca(plazoFijo(tasa, "2020-01-01", "2020-03-11"), 1.03 * 1.06 * 1.01);
  // Doce renovaciones y 5 días a tasa fija: la efectiva supera a la nominal
  const fija = { fechas: dias(400), cierres: dias(400).map(() => 36.5) };
  cerca(plazoFijo(fija, "2020-01-01", sumarDias("2020-01-01", 365)), 1.03 ** 12 * 1.005);
});

test("plazo fijo: sin tasa no inventa; un feriado largo sí se cubre", () => {
  const tasa = { fechas: ["2020-01-10", "2020-02-01"], cierres: [36.5, 36.5] };
  assert.equal(plazoFijo(tasa, "2020-01-09", "2020-02-09"), null, "antes del primer dato");
  assert.equal(plazoFijo(tasa, "2020-01-12", "2020-03-20"), null, "la segunda renovación, el 12/03, quedó sin tasa");
  cerca(plazoFijo(tasa, "2020-01-12", "2020-03-12"), 1.03 ** 2, 1e-9);
  cerca(plazoFijo(tasa, "2020-01-20", "2020-01-30"), 1.01);
  assert.equal(plazoFijo(tasa, "2020-01-21", "2020-01-30"), null, "11 días sin dato");
  assert.equal(plazoFijo({ fechas: [], cierres: [] }, "2020-01-01", "2020-02-01"), null);
});

test("repartir la plata: partes iguales al comprar, sin volver a repartir", () => {
  // Una se cuadruplica y la otra cae a la mitad: 1 y 1 pasan a 4 y 0,5, que es 2,25 veces
  const j = juntar([serie([10, 20, 40]), serie([100, 50, 50])], "2020-01-01")!;
  assert.deepEqual(j, { fechas: dias(3), solas: [[1, 2, 4], [1, 0.5, 0.5]], repartido: [1, 1.25, 2.25] });
  // Volviendo a repartir cada día daría 1,25 × 1,5 = 1,875: no es lo que se hace
  assert.notEqual(j.repartido[2], 1.875);
});

test("la caída del conjunto se mide sobre la suma, no promediando caídas", () => {
  // Caen 50 % en días distintos: juntas pasan de 1 a 0,75 y de vuelta a 1
  const j = juntar([serie([10, 5, 10]), serie([10, 10, 5])], "2020-01-01")!;
  assert.deepEqual([j.repartido, peorCaida(j.repartido)!.cambio, ...j.solas.map((s) => peorCaida(s)!.cambio)], [[1, 0.75, 0.75], -0.25, -0.5, -0.5]);
  // Caen el mismo día: repartir no ayudó en nada
  assert.equal(peorCaida(juntar([serie([10, 5]), serie([8, 4])], "2020-01-01")!.repartido)!.cambio, -0.5);
});

test("repartir: mismas fechas para todas, desde el primer día con precio de todas", () => {
  const vieja = serie([1, 2, 4, 8]), nueva = serie([5, 10], "2020-01-03"), j = juntar([vieja, nueva], "2020-01-01")!;
  assert.deepEqual(j, { fechas: ["2020-01-03", "2020-01-04"], solas: [[1, 2], [1, 2]], repartido: [1, 2] });
  // A una le falta un día: vale su último precio
  const j2 = juntar([vieja, { fechas: ["2020-01-01", "2020-01-03", "2020-01-04"], cierres: [10, 10, 20] }], "2020-01-01")!;
  assert.deepEqual(j2.solas[1], [1, 1, 1, 2]);
  assert.equal(juntar([vieja, serie([1, 2], "2021-01-01")], "2020-01-01"), null, "nunca coinciden");
  assert.equal(juntar([vieja, nueva], "2020-01-04"), null, "un solo día no alcanza");
});

test("comienzos de mes: uno por mes y nunca del último año", () => {
  const fechas = dias(800), c = comienzos(fechas, fechas.at(-1)!);
  assert.deepEqual(c.slice(0, 3), ["2020-01-01", "2020-02-01", "2020-03-01"]);
  assert.ok(c.at(-1)! <= sumarDias(fechas.at(-1)!, -365));
  // La acción no se mueve y los precios suben siempre: se pierde en todos
  const quieta = { fechas, cierres: fechas.map(() => 10) }, sube = { fechas, cierres: fechas.map((_, i) => 100 + i) };
  assert.deepEqual(perdidas(quieta, sube, fechas.at(-1)!), { perdio: c.length, total: c.length });
  assert.deepEqual(perdidas(sube, quieta, fechas.at(-1)!), { perdio: 0, total: c.length });
  assert.deepEqual(perdidas(serie([1, 2]), sube, "2020-01-02"), { perdio: 0, total: 0 });
});

test("repartir siempre suma el total", () => {
  assert.deepEqual([repartir([9.2, 79.6, 11.3], 10), repartir([9.4, 79.8, 10.8], 10), repartir([1, 1, 1], 10)], [[1, 8, 1], [1, 8, 1], [4, 3, 3]]);
});

test("la copia comprimida devuelve los precios con menos de 0,03 % de error, sin que se acumule", () => {
  const v = Array.from({ length: 5000 }, (_, i) => (i % 97 === 0 ? null : 3 + 1000 * Math.abs(Math.sin(i)))), d = decodificar(codificar(v));
  v.forEach((x, i) => (x === null ? assert.equal(d[i], null) : assert.ok(Math.abs(d[i]! / x - 1) < 0.0003)));
  assert.deepEqual(fechasDe("2020-02-27", distancias(["2020-02-27", "2020-02-28", "2020-03-02"])), ["2020-02-27", "2020-02-28", "2020-03-02"]);
  assert.deepEqual([lugar(["a", "c"], "b"), lugar(["a", "c"], "c"), lugar([], "a")], [1, 1, 0]);
});

test("formato: plata, montos, tiempos y fechas", () => {
  const n = (t: string) => t.replaceAll("\u00a0", " ");
  assert.deepEqual([86_449, 121_550, 999.9, 12_345_678, 2_345_678_901, 85.27].map((v) => n(f.plata(v))), ["$ 86.400", "$ 122.000", "$ 1.000", "$ 12,3 millones", "$ 2.350 millones", "$ 85,3"]);
  assert.deepEqual([999_400, 999_600, 1_000_000, 1_040_000, 1_060_000, 6_380_000, 9_960_000, 25_000_000, 203_456_789].map((v) => n(f.plata(v))), ["$ 999.000", "$ 1 millón", "$ 1 millón", "$ 1 millón", "$ 1,1 millones", "$ 6,4 millones", "$ 10 millones", "$ 25 millones", "$ 203 millones"]);
  assert.deepEqual([100_000, 1_234_567, 1e9, 12_345_678].map((v) => n(f.monto(v))), ["$ 100.000", "$ 1.234.567", "$ 1.000 millones", "$ 12.345.678"]);
  assert.deepEqual([f.lapso("2007-02-26", "2010-08-18"), f.lapso("2020-01-31", "2020-02-01"), f.lapso("2020-01-15", "2021-01-15"), f.lapso("2020-01-15", "2020-03-14")], ["3 años y 5 meses", "1 día", "1 año", "1 mes"]);
  assert.deepEqual([n(f.pct(-1.25)), n(f.pct(0.01)), f.puntos(-0.04), f.dia("2026-01-14"), f.mes("2018-09-03")], ["−1,3 %", "0,0 %", "0,0", "14/01/2026", "septiembre de 2018"]);
  assert.equal(n(f.fechaHora("2026-01-15T02:30:00Z")), "14/01/2026, 23:30");
});

test("monto: acepta cómo escribe la gente y rechaza el resto", () => {
  assert.deepEqual(["100.000", "$ 100000", "100000,50", "1.000.000", "100,000", " 5 "].map(f.leerMonto), [100_000, 100_000, 100_000, 1_000_000, 100_000, 5]);
  for (const x of ["", "  ", "-5", "1e5", "cien", "$", "10 pesos"]) assert.equal(f.leerMonto(x), null, x);
});
