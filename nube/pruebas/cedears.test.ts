/** Las cuentas de los CEDEARs, contra valores hechos a mano y contra el precio de las acciones en Estados Unidos. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { dolarDeBonos, dolarDeLista } from "../src/cedears/dolar.ts";
import { CEDEARS } from "../src/cedears/lista.ts";
import { revisarNuevos } from "../src/cedears/precios.ts";
import { CAMBIOS, corregir, REALES } from "../src/cedears/proporciones.ts";
import { respuesta, separar } from "../src/cedears/separar.ts";
import { leerCopia, type Copia } from "../src/cedears/copia.ts";
import { sumarDias, valorAl } from "../src/cuentas.ts";
import type { Serie, Series } from "../src/splits.ts";
import { dolarGuardado } from "../scripts/cedears.ts";

const cerca = (a: number, b: number, error: number, que = "") => assert.ok(Math.abs(a / b - 1) <= error, `${que}: ${a} y ${b}`);
const DATOS = join(import.meta.dirname, "../src/cedears/copia/cedears.json"), real = existsSync(DATOS) ? leerCopia(JSON.parse(readFileSync(DATOS, "utf8"))) : null;

/** Un día o dos por año. Falta 2021: buena parte de ese año esa fuente seguía a un dólar con el precio intervenido. */
const OTRA: [string, number][] = [["2015-06-01", 11.68], ["2016-06-01", 14.14], ["2017-06-01", 16.2], ["2018-02-01", 19.7], ["2019-06-03", 44.84], ["2020-03-02", 82.03], ["2022-03-02", 202.23], ["2022-09-01", 288.74], ["2023-02-01", 367.07], ["2024-02-01", 1268.95], ["2024-09-03", 1305.25], ["2025-06-02", 1194.75], ["2026-06-01", 1491.45], ["2026-12-23", 1750.05]];
/** Cierre el 01/02/2023 y el 23/12/2026, corregido por divisiones. Yahoo Finance, consultado el 24/12/2026. */
const ESTADOS_UNIDOS: [string, number, number][] = [["AAPL", 145.43, 342.43], ["AMD", 84.64, 487.62], ["AMZN", 105.15, 273.24], ["BABA", 112.82, 85.12], ["EWZ", 29.99, 30.23], ["GOOGL", 100.43, 289.42], ["IBM", 135.09, 280.08], ["INTC", 29.07, 58], ["KO", 61.33, 93.59], ["MCD", 266.27, 284.84], ["MELI", 1214.29, 1517.36], ["META", 153.12, 730.22], ["MSFT", 252.75, 460.21], ["NFLX", 36.2, 64.75], ["PBR", 11.42, 16.35], ["QQQ", 300.92, 677.26], ["SPY", 410.8, 734.44], ["TSLA", 181.41, 394.02], ["V", 230.9, 440.76], ["VALE", 18.45, 9.73]];

test("separar: lo de la empresa por lo del dólar da el total", () => {
  // De $ 100 a $ 600 con el dólar de $ 200 a $ 800: el dólar por 4 y la empresa por 1,5
  assert.deepEqual(separar(6, 4), { total: 6, dolar: 4, empresa: 1.5 });
  assert.equal(separar(0.9, 1.8).empresa, 0.5);
});

test("la respuesta en palabras, para cada combinación", () => {
  for (const [empresa, dolar, dice] of [
    [1.5, 4, "Las dos cosas, y más el dólar."], [4, 1.5, "Las dos cosas, y más Apple."], [2, 2.02, "Las dos cosas, casi por igual."],
    [1.5, 0.8, "Subió Apple. El dólar bajó."], [1.5, 1.01, "Subió Apple. El dólar casi no cambió."], [0.7, 1.4, "Subió el dólar. Apple bajó."], [0.99, 1.4, "Subió el dólar. Apple casi no cambió."],
    [1.01, 0.8, "Casi no cambió Apple. El dólar bajó."], [0.8, 1, "Casi no cambió el dólar. Apple bajó."], [0.8, 0.7, "Ninguna de las dos: bajaron Apple y el dólar."], [1, 1.02, "Ninguna de las dos: Apple y el dólar casi no cambiaron."],
  ] as const) assert.equal(respuesta("Apple", { total: empresa * dolar, empresa, dolar }), dice);
});

const dias = Array.from({ length: 12 }, (_, i) => sumarDias("2022-11-10", i)), plano = (v = 100): Serie => ({ fechas: dias, cierres: dias.map(() => v) });
const cambia = (dia: string, por: number): Serie => ({ fechas: dias, cierres: dias.map((d) => (d < dia ? 100 : 100 * por)) });
test("un cambio de proporción confirmado no es una caída; uno sin explicar deja afuera al CEDEAR", () => {
  const otras = { A: plano(), B: plano(), C: plano() };
  const bien = corregir({ ...otras, MSFT: cambia("2022-11-17", 1 / 3), AMD: cambia("2022-11-17", 1 / 20) });
  assert.deepEqual(bien.corregidos.map((x) => x.ticker).sort(), ["AMD", "MSFT"]);
  for (const t of ["MSFT", "AMD"]) bien.series[t]!.cierres.forEach((c, i) => cerca(c, t === "AMD" ? 5 : 100 / 3, 1e-9, `${t} ${i}`));
  for (const [t, s] of [["KO", cambia("2022-11-17", 1 / 3)], ["MSFT", cambia("2022-11-15", 1 / 3)], ["MSFT", cambia("2022-11-17", 1 / 10)], ["MSFT", cambia("2022-11-17", 3)]] as const) {
    const mal = corregir({ ...otras, [t]: s });
    assert.deepEqual([mal.excluidos.map((x) => x.ticker), mal.series[t]], [[t], undefined]);
  }
  // La fuente ya lo corrigió: no se corrige dos veces
  assert.deepEqual(corregir({ ...otras, MSFT: plano() }).series.MSFT, plano());
});

test("la tabla: CEDEARs que existen, sin repetidos y con fuente", () => {
  assert.equal(new Set(CEDEARS.map((c) => c.ticker)).size, 20);
  for (const c of [...CAMBIOS, ...REALES]) assert.ok(CEDEARS.some((x) => x.ticker === c.ticker) && c.fuente.startsWith("https://"), c.ticker);
});

const lista = (cambio = 1, dolar = 1500) => CEDEARS.flatMap(({ ticker }) => [{ symbol: ticker, c: 100 * cambio, v: 5 }, { symbol: `${ticker}C`, c: 100 * cambio / dolar, v: 5 }]);
test("el dólar de hoy: el del medio, con lo que se vendió hoy", () => {
  cerca(dolarDeLista(lista()), 1500, 1e-9);
  // Uno disparatado y varios sin ventas no lo mueven
  const v = lista();
  v[1]!.c = 1; v[3]!.c = 0; v[5]!.v = 0; v[5]!.c = 7;
  cerca(dolarDeLista(v), 1500, 1e-9);
  assert.throws(() => dolarDeLista(lista().filter((x) => !x.symbol.endsWith("C"))), /precios en dólares/);
  assert.throws(() => dolarDeLista(lista().map((x) => ({ ...x, v: 0 }))), /precios en dólares/, "20 pares viejos no alcanzan");
  assert.throws(() => dolarDeLista({ Error: "x" }), /desconocida/);
});
test("el dólar de los bonos: solo si los dos coinciden", () => {
  const s = (c: number[]): Serie => ({ fechas: ["2027-01-04", "2027-01-05", "2027-01-06"], cierres: c });
  const r = dolarDeBonos([{ pesos: s([90000, 91000, 92000]), dolares: s([50, 50, 50]) }, { pesos: s([91000, 99000, 93000]), dolares: s([50, 50, 50]) }], "2027-01-03");
  assert.deepEqual(r, { fechas: ["2027-01-04", "2027-01-06"], cierres: [1810, 1850] });
  assert.deepEqual(dolarDeBonos([{ pesos: s([1, 1, 1]), dolares: s([1, 1, 1]) }], "2027-01-05").fechas, ["2027-01-06"]);
});

test("precios de hoy: ceros, textos, faltantes y saltos no se usan", () => {
  const cer: Serie = { fechas: ["2026-12-23", "2026-12-28"], cierres: [100, 100.3] }, base: Copia = { bajada: 0, hasta: "2026-12-23", cer, tasa: cer, dolar: { fechas: ["2026-12-23"], cierres: [1450] }, series: Object.fromEntries(CEDEARS.map((c) => [c.ticker, { fechas: ["2026-12-23"], cierres: [100] }])) as Series };
  const v: any[] = lista(1.04);
  const de = (t: string) => v.find((x) => x.symbol === t);
  de("AAPL").c = 0; de("KO").c = "104"; de("SPY").c = 104 / 3; v.splice(v.indexOf(de("MELI")), 1);
  const r = revisarNuevos(v, base, cer, "2026-12-28");
  assert.deepEqual(r.afuera, { AAPL: "sin precio", KO: "sin precio", MELI: "sin precio", SPY: "salto" });
  cerca(r.precios.V!, 104, 1e-9);
  cerca(r.dolar, 1500, 1e-9);
  assert.throws(() => revisarNuevos(lista(1, 4000), base, cer, "2026-12-28"), /dólar que no se parece/);
  assert.throws(() => revisarNuevos(lista(6), base, cer, "2026-12-28"), /no se parecen/);
  assert.throws(() => revisarNuevos([], base, cer, "2026-12-28"));
});

test("el dólar de la bolsa guardado coincide con otra fuente, argentinadatos.com, consultada el 24/12/2026", () => {
  const d = dolarGuardado();
  for (const [dia, v] of OTRA) cerca(valorAl(d, dia)!, v, 0.02, dia);
  assert.ok(d.cierres.every((c, i) => i === 0 || Math.abs(Math.log(c / d.cierres[i - 1]!)) < 0.2));
});

test("la copia real: cada empresa cambió lo mismo que su acción en Estados Unidos", { skip: !real }, () => {
  for (const [t, a, b] of ESTADOS_UNIDOS) if (real!.series[t]) {
    const s = real!.series[t]!, en = (d: string) => valorAl(s, d)! / valorAl(real!.dolar, d)!;
    cerca(en("2026-12-23") / en("2023-02-01"), b / a, 0.025, t);
  }
});
test("la copia real: un CEDEAR por su proporción vale lo que la acción", { skip: !real }, () => {
  for (const [t, , b] of ESTADOS_UNIDOS) if (real!.series[t]) cerca(valorAl(real!.series[t]!, "2026-12-23")! * CEDEARS.find((c) => c.ticker === t)!.proporcion / valorAl(real!.dolar, "2026-12-23")!, b, 0.03, t);
});
