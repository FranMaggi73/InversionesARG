/** El puntaje: las reglas, los factores que faltan, y la vista por sector. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { puntajeDe, sectores, tablaSectores } from "../src/acciones/puntaje.ts";
import type { Repartido } from "../src/dividendos.ts";
import type { Fichado } from "../src/perfiles.ts";
import { FACTORES, puntuar, type Medido } from "../src/puntaje.ts";

const M = (x: Partial<Medido> = {}): Medido => ({ veces: 8, perdio: false, sobrePatrimonio: 0.9, ganancia: 130, antes: 100, deudas: 0.5, banco: false, porDia: 2e9, dividendo: 0.045, ...x });
test("los pesos suman 100, y el total es el promedio con esos pesos", () => {
  assert.equal(FACTORES.reduce((a, x) => a + x.peso, 0), 100);
  const p = puntuar(M());
  assert.deepEqual(p, { factores: { valuacion: 4, tendencia: 5, deuda: 3, liquidez: 4, dividendos: 4 }, conDatos: 100, total: 4.1 });
  assert.equal(puntuar(M({ veces: 6, sobrePatrimonio: 0.7, deudas: 0.3, porDia: 5e9, dividendo: 0.06 })).total, 5);
  assert.equal(puntuar(M({ veces: null, perdio: true, sobrePatrimonio: 9, ganancia: -5, antes: 3, deudas: 0.9, porDia: 1, dividendo: 0 })).total, 1);
});
test("un factor que falta reparte su peso; con menos de 70 no hay total", () => {
  // Un banco: la deuda queda afuera. (30×4 + 25×5 + 15×4 + 10×4) / 80
  assert.deepEqual([puntuar(M({ banco: true })).conDatos, puntuar(M({ banco: true })).total, puntuar(M({ banco: true })).factores.deuda], [80, 4.3, null]);
  assert.deepEqual([puntuar(M({ banco: true, dividendo: null })).conDatos, puntuar(M({ banco: true, dividendo: null })).total], [70, 4.4]);
  const sin = puntuar(M({ antes: null, dividendo: null }));
  assert.deepEqual([sin.conDatos, sin.total], [65, null]);
  assert.equal(puntuar(M({ sobrePatrimonio: null })).factores.valuacion, null, "con una sola de las dos notas, no hay valuación");
});
test("los bordes de la tendencia y de los dividendos", () => {
  const t = (ganancia: number, antes: number) => puntuar(M({ ganancia, antes })).factores.tendencia;
  assert.deepEqual([t(125, 100), t(105, 100), t(100, 100), t(80, 100), t(70, 100), t(-1, -5), t(-9, -5), t(1, -5)], [5, 4, 3, 2, 1, 2, 1, 5]);
  assert.deepEqual([0.06, 0.04, 0.02, 0.001, 0, null].map((dividendo) => puntuar(M({ dividendo })).factores.dividendos), [5, 4, 3, 2, 1, null]);
});
test("por sector: con tres o más, la del medio; con una o dos, cada una con su nombre", () => {
  const x = (ticker: string, grupo: string) => ({ ticker, nombre: ticker, grupo, rubro: "", valor: null, perfil: {}, propio: { porDia: 1, puntaje: puntuar(M()), reparto: { confirmado: ticker === "A", piso: ticker === "B" || ticker === "D", porAnio: 0.03, pagos: [1] } } }) as unknown as Fichado;
  const todos = [x("A", "Electricidad"), x("B", "Electricidad"), x("C", "Electricidad"), x("D", "Fábricas"), x("E", "Fábricas")], real = new Map([["A", 0.1], ["B", 0.5], ["C", -0.2], ["D", 0.3], ["E", -0.123]]);
  const [e, f] = sectores(todos, real).map((s) => s.medidas[0]!);
  assert.deepEqual([e!.medio, f!.medio, f!.con], [10, null, [{ nombre: "E", v: -12.3, como: "solo precio" }, { nombre: "D", v: 30, como: "al menos" }]]);
  const t = tablaSectores(todos, real).filas.map((r) => r[2]!.replace(/\u00a0/g, " "));
  assert.deepEqual(t, ["10,0 % más (3; 1 al menos, 1 solo precio)", "E: 12,3 % menos (solo precio); D: 30,0 % más (al menos)"]);
});
test("si puede faltar un dividendo, hay nota solo cuando lo encontrado ya alcanza el 5", () => {
  const r = (porAnio: number, piso: boolean) => ({ porAnio, piso, confirmado: !piso, pagos: [], total: 0, desde: "", hasta: "", motivo: "" }) as Repartido, nota = (x: Repartido) => puntajeDe(null, x, 2e9).factores.dividendos;
  assert.deepEqual([nota(r(0.07, true)), nota(r(0.06, true)), nota(r(0.059, true)), nota(r(0.059, false)), nota({ ...r(0, true), piso: false })], [5, 5, null, 4, null]);
});
