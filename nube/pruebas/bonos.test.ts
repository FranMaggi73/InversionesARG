/** Los pagos prometidos, la peor caída y la revisión de precios, contra valores hechos a mano y publicados por otros. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { bono, BONOS, corte, pagos, peorMomento, porAnio, porCobrar, total, type Vence } from "../src/bonos/condiciones.ts";
import { deLaCopia, leerCopia, pagando, revisar } from "../src/bonos/datos.ts";
import { copiaBonos, HASTA, listaBonos } from "./bonos-copia.ts";

const cerca = (a: number, b: number, dif = 1e-9) => assert.ok(Math.abs(a - b) <= dif, `${a} no es ${b}`);
const VENCES: Vence[] = ["2029", "2030", "2035", "2038", "2041"], pago = (v: Vence, fecha: string) => pagos(v).find((p) => p.fecha === fecha)!;

test("cada bono devuelve 100, en las cuotas y fechas del decreto", () => {
  for (const [v, cuotas, primera, ultima] of [["2029", 10, "2025-01-09", "2029-07-09"], ["2030", 13, "2024-07-09", "2030-07-09"], ["2035", 10, "2031-01-09", "2035-07-09"], ["2038", 22, "2027-07-09", "2038-01-09"], ["2041", 28, "2028-01-09", "2041-07-09"]] as const) {
    const con = pagos(v).filter((p) => p.capital);
    cerca(con.reduce((a, p) => a + p.capital, 0), 100);
    assert.deepEqual([con.length, con[0]!.fecha, con.at(-1)!.fecha, pagos(v).at(-1)!.fecha], [cuotas, primera, ultima, ultima], v);
    assert.equal(pagos(v)[0]!.fecha, "2021-07-09");
  }
});

test("enero de 2026: lo mismo que publicó iProfesional el 07/01/2026", () => {
  for (const [v, interes, capital] of [["2029", 0.4, 10], ["2030", 0.3, 8], ["2035", 2.0625, 0], ["2038", 2.5, 0], ["2041", 1.75, 0]] as const) {
    cerca(pago(v, "2026-01-09").interes, interes);
    cerca(pago(v, "2026-01-09").capital, capital);
  }
});

test("a mano: primer período de 305 días y las tasas que suben", () => {
  cerca(pago("2030", "2021-07-09").interes, 0.125 * 305 / 360);
  // 2030, desde enero de 2027: debe 64, 56, 48, 40, 32, 24, 16 y 8; 0,75 % hasta julio de 2027 y 1,75 % después
  const a = porCobrar("2030", "2026-12-24");
  assert.deepEqual(a.map((p) => Number(p.interes.toFixed(4))), [0.24, 0.21, 0.42, 0.35, 0.28, 0.21, 0.14, 0.07]);
  cerca(total(a), 64 + 1.92);
  // 2035: 2 pagos a 4,125 %, 2 a 4,75 %, 5 a 5 % sobre 100 (hasta enero de 2031, que ya devuelve 10) y 9 sobre lo que queda
  cerca(total(porCobrar("2035", "2026-12-24")), 100 + 2 * 2.0625 + 2 * 2.375 + 5 * 2.5 + 2.5 * (0.9 + 0.8 + 0.7 + 0.6 + 0.5 + 0.4 + 0.3 + 0.2 + 0.1));
  // 2038: 2,5 en enero y julio de 2027, y después sobre 21/22, 20/22… 1/22
  cerca(total(porCobrar("2038", "2026-12-24")), 100 + 2.5 * 2 + 2.5 * (21 * 22 / 2) / 22);
  assert.deepEqual(porAnio(a).map((x) => [x.anio, x.capital]), [["2027", 16], ["2028", 16], ["2029", 16], ["2030", 16]]);
});

test("desde qué día el que compra ya no cobra: los saltos de precio que se vieron", () => {
  for (const [p, c] of [["2025-01-09", "2025-01-08"], ["2025-07-09", "2025-07-08"], ["2026-01-09", "2026-01-08"], ["2026-07-09", "2026-07-08"], ["2024-07-09", "2024-07-08"], ["2027-01-09", "2027-01-08"]]) assert.equal(corte(p!), c);
  assert.equal(corte("2023-01-09"), "2023-01-05", "antes se entregaba en dos días hábiles");
  assert.equal(porCobrar("2030", "2027-01-07")[0]!.fecha, "2027-01-09");
  assert.equal(porCobrar("2030", "2027-01-08")[0]!.fecha, "2027-07-09");
});

test("la peor caída no llama pérdida a un pago", () => {
  // El 2029 paga 10,4 en enero de 2026: el precio baja eso mismo y nadie perdió
  assert.equal(peorMomento({ fechas: ["2026-01-07", "2026-01-08"], cierres: [70.4, 60] }, "2029"), null);
  const x = peorMomento({ fechas: ["2026-01-05", "2026-01-07", "2026-01-08", "2026-01-12", "2026-01-20"], cierres: [70, 80, 60, 40, 69.6] }, "2029")!;
  assert.deepEqual([x.compra, x.fondo, x.vuelta], ["2026-01-07", "2026-01-12", "2026-01-20"]);
  cerca(x.queda, 50.4 / 80);
  cerca(x.cobrado, 10.4 / 80);
});

const c = leerCopia(copiaBonos()), HOY = "2026-06-20", lista = (cambiar = (x: any): any => x) => listaBonos(1).map((x) => cambiar({ ...x }));
test("la copia: última fecha, dólar y bonos", () => {
  assert.deepEqual([c.hasta, Object.keys(c.dolares).length], [HASTA, BONOS.length]);
  cerca(deLaCopia(c).dolar, 1500, 2);
  assert.throws(() => leerCopia({ ...copiaBonos(), version: 0 }));
  assert.throws(() => leerCopia({ ...copiaBonos(), pesos: {} }));
});

test("precios nuevos: usa los buenos y aparta los que no se explican", () => {
  assert.deepEqual(revisar(lista(), c, HOY).afuera, []);
  const uno = (t: string, v: unknown) => revisar(lista((x) => (x.symbol === t ? { ...x, c: v } : x)), c, HOY).afuera;
  for (const v of [0, null, "88000", NaN, -5]) assert.deepEqual(uno("GD35", v), ["GD35"]);
  assert.deepEqual(uno("GD35", 70), ["GD35"], "en dólares en vez de pesos");
  assert.deepEqual(uno("AL41", 1100), ["AL41"], "por cada 1 en vez de cada 100");
  assert.throws(() => revisar(lista((x) => (x.symbol === "AL30D" ? { ...x, c: 5 } : x)), c, HOY), /no coinciden entre sí/);
  assert.throws(() => revisar(lista((x) => (x.symbol === "AL30" ? { ...x, c: 0 } : x)), c, HOY), /AL30/);
  assert.throws(() => revisar(lista((x) => (x.symbol.endsWith("D") ? x : { ...x, c: x.c / 1000 })), c, HOY));
  assert.throws(() => revisar(lista((x) => ({ ...x, c: x.c / (x.symbol.endsWith("D") ? 5 : 5) })), c, HOY), /no se parecen/);
  for (const v of [{}, null, [], "x"]) assert.throws(() => revisar(v, c, HOY));
});

test("un pago entre la copia y hoy no parece un salto", () => {
  // En julio de 2026 el AL29 y el GD29 pagan 10,35 sobre un precio de unos 65
  const hoy = "2026-07-20", baja = lista((x) => { const b = BONOS.find((y) => x.symbol.startsWith(y.ticker)), p = b && pago(b.vence, "2026-07-09"), k = x.symbol.endsWith("D") ? 1 : 1500; return p ? { ...x, c: x.c - (p.interes + p.capital) * k } : x; });
  assert.deepEqual(revisar(baja, c, hoy).afuera, []);
});

test("mientras los bonos pagan no se usa un precio sin fecha, salvo que la copia sea posterior", () => {
  assert.deepEqual([["2027-01-04", "2026-12-24"], ["2027-01-05", "2026-12-24"], ["2027-01-13", "2026-12-24"], ["2027-01-14", "2026-12-24"], ["2027-01-12", "2027-01-08"], ["2027-07-08", "2027-06-01"], ["2027-06-08", "2027-06-01"]].map(([h, x]) => pagando(h!, x!)), [false, true, true, false, false, true, false]);
});

test("leyes y nombres", () => {
  assert.deepEqual(BONOS.map((b) => b.ticker), ["AL29", "GD29", "AL30", "GD30", "AL35", "GD35", "AE38", "GD38", "AL41", "GD41"]);
  assert.ok(BONOS.every((b) => (b.ley === "Nueva York") === b.ticker.startsWith("GD")) && bono("AE38").vence === "2038" && VENCES.length === 5);
});
