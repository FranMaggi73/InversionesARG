/** La página y modules/ tienen que dar lo mismo. El otro lado es tests/test_pagina.py, con los mismos casos. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { calibrar, rango, volatilidades } from "../src/cuentas.ts";
import { CONFIRMADOS, corregirSplits, type Series } from "../src/splits.ts";

const leer = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8");
const cerca = (a: number, b: number, que: string) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${que}: ${a} y ${b}`);

test("la tabla de splits confirmados es la de modules/splits.py", () => {
  const python = [...leer("../../modules/splits.py").matchAll(/Split\('(\w+)', '([\d-]+)', ([\d.]+), '([^']+)'\)/g)].map((m) => ({ ticker: m[1], fecha: m[2], proporcion: Number(m[3]), fuente: m[4] }));
  assert.deepEqual(CONFIRMADOS, python);
});

for (const c of JSON.parse(leer("../../tests/casos_splits.json")) as { nombre: string; series: Series; esperado: { excluidas: string[]; corregidas: string[]; cierres: Record<string, number[]> } }[]) {
  test(`splits: ${c.nombre}`, () => {
    const antes = structuredClone(c.series), r = corregirSplits(c.series);
    assert.deepEqual([r.excluidas.map((x) => x.ticker), r.corregidos.map((x) => x.ticker)], [c.esperado.excluidas, c.esperado.corregidas]);
    for (const [t, cierres] of Object.entries(c.esperado.cierres)) r.series[t]!.cierres.forEach((v, i) => assert.ok(Math.abs(v - cierres[i]!) < 1e-6));
    assert.deepEqual(c.series, antes, "no modifica lo que recibe");
  });
}

test("rango: mismos cuantiles, volatilidad y extremos que modules/model_trainer.py", () => {
  const c = JSON.parse(leer("../../tests/casos_rango.json")) as { hasta: string; series: Series; esperado: Record<string, { cuantiles: number[]; rangos: Record<string, [number, number]> }> };
  for (const [ruedas, e] of Object.entries(c.esperado)) {
    const h = Number(ruedas), q = calibrar(c.series, h, c.hasta);
    q.forEach((v, i) => cerca(v, e.cuantiles[i]!, `cuantil a ${h}`));
    for (const [t, [abajo, arriba]] of Object.entries(e.rangos)) {
      const r = rango(volatilidades(c.series[t]!.cierres).at(-1)!, h, q);
      cerca(r.abajo, abajo, t);
      cerca(r.arriba, arriba, t);
    }
  }
});
