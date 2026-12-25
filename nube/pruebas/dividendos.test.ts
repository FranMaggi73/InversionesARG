/** Los dividendos del período, el rendimiento con ellos y cómo se lee cada formulario, contra casos armados a mano. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CNV } from "../src/cnv.ts";
import { cuantoElDolar, porAnioDe, reinvertido, repartio } from "../src/dividendos.ts";
import type { Dividendos, Pago } from "../src/informes.ts";
import type { Serie } from "../src/splits.ts";
import { enAviso, listar, type Entrada, type Pagado } from "../scripts/dividendos.ts";
import { MONEDA, TIPO } from "../scripts/fichas.ts";

const casi = (a: number | null | undefined, b: number) => assert.ok(typeof a === "number" && Math.abs(a - b) < 1e-9, `${a} no es ${b}`), serie = (...x: [string, number][]): Serie => ({ fechas: x.map(([d]) => d), cierres: x.map(([, v]) => v) });
const pago = (fecha: string, pesos: number): Pago => ({ fecha, pesos, numero: "1", enlace: "https://example.com" }), lista = (desde: string, ...pagos: Pago[]): Dividendos => ({ desde, ...(desde && { motivo: "falta uno" }), pagos });
const cer = serie(["2024-12-30", 100], ["2025-12-30", 150], ["2026-12-30", 300]);

test("los del período: el día de la compra no se cobra, el último sí, y cada uno va a plata de hoy", () => {
  const d = lista("", pago("2024-12-30", 7), pago("2025-12-30", 5), pago("2026-12-30", 10), pago("2026-12-31", 99)), r = repartio(d, "2024-12-30", "2026-12-30", 200, cer);
  assert.deepEqual([r.pagos.map((p) => p.fecha), r.confirmado], [["2025-12-30", "2026-12-30"], true]);
  casi(r.total, 5 * 2 + 10);
  casi(r.porAnio, 20 / 200 / (730 / 365.25));
  assert.equal(repartio(d, "2024-12-29", "2026-12-30", 200, cer).pagos.length, 3, "comprando un día antes, ese también");
});
test("sin confirmar no es cero: se dice, y no sale un número", () => {
  const d = lista("2025-06-01", pago("2025-12-30", 5));
  for (const [r, texto] of [[repartio(d, "2024-12-30", "2026-12-30", 200, cer), "sin confirmar"], [repartio(undefined, "2024-12-30", "2026-12-30", 200, cer), "sin confirmar"], [repartio(lista(""), "2024-12-30", "2026-12-30", 200, cer), "no pagó"]] as const) assert.equal(porAnioDe(r).texto, texto);
  assert.equal(porAnioDe(repartio(d, "2024-12-30", "2026-12-30", 200, cer)).valor, null);
  assert.ok(repartio(d, "2025-06-01", "2026-12-30", 200, cer).confirmado, "desde el día en que la lista está completa, sí");
});
test("rendimiento total: cada dividendo compra más acciones al precio de ese día, o del último con precio", () => {
  const precios = serie(["2025-01-02", 100], ["2025-06-02", 50], ["2025-12-30", 200], ["2026-12-30", 400]);
  casi(reinvertido([pago("2025-06-02", 5), pago("2026-01-01", 20)], precios), 1.1 * 1.1);
  assert.equal(reinvertido([], precios), 1);
  // 4 veces en precio, 4,84 con dividendos; la inflación fue 3 y el dólar 2
  const con = 4 * reinvertido([pago("2025-06-02", 5), pago("2026-01-01", 20)], precios), ccl = cuantoElDolar(serie(["2025-01-02", 1000], ["2026-12-28", 2000]), "2025-01-02", "2026-12-30")!;
  casi(con / 3 - 1, 4.84 / 3 - 1); casi(con / ccl - 1, 1.42);
  assert.equal(cuantoElDolar(serie(["2025-01-02", 1000], ["2026-12-01", 2000]), "2025-01-02", "2026-12-30"), null, "con el dólar de hace un mes no se calcula");
  assert.equal(cuantoElDolar(serie(["2025-01-02", 1000]), "2024-01-02", "2025-01-02"), null);
});

// ---------- Cómo se arma la lista ----------
const f = (x: Partial<Pagado["f"] & object> = {}, numero = "10", presentado = "2025-05-02"): Pagado => ({ presentado, numero, enlace: "https://example.com", f: { tipo: [TIPO.efectivo], moneda: [MONEDA.pesos], monto: [2000], porcentaje: [200], paga: "2025-05-12", ...x } });
const entrada = (x: Partial<Entrada>): Entrada => ({ ticker: "XXX", formularios: [], avisos: [], control: [], acciones: () => 1000, nominal: () => 1, dolar: serie(["2020-01-01", 1000]), hasta: "2026-12-24", ...x });
test("un formulario: el total y el porcentaje coinciden, y el control también", () => {
  assert.deepEqual(listar(entrada({ formularios: [f()], control: [["2025-05-08", 2]] })), { desde: "", pagos: [{ fecha: "2025-05-12", pesos: 2, numero: "10", enlace: "https://example.com" }] });
  assert.equal(listar(entrada({ formularios: [f({ moneda: [MONEDA.dolares], monto: [2], porcentaje: [0.2] })], control: [["2025-05-08", 2.05]] })).pagos[0]!.en, "dólares");
  assert.equal(listar(entrada({ formularios: [f(), f({}, "11", "2025-05-05")] })).pagos.length, 1, "una corrección no es otro pago");
  assert.deepEqual(listar(entrada({ formularios: [f({ tipo: [TIPO.acciones] })] })), { desde: "", pagos: [] }, "las acciones de regalo no son plata");
});
test("lo que no se explica deja la lista confirmada recién desde el día siguiente", () => {
  assert.equal(listar(entrada({ control: [["2025-05-08", 2]] })).desde, "2025-05-09");
  assert.equal(listar(entrada({ formularios: [f({ monto: [null], porcentaje: [null] })] })).desde, "2025-05-13");
  assert.equal(listar(entrada({ formularios: [f({ paga: null })] })).desde, "2025-05-03");
  assert.equal(listar(entrada({ avisos: [{ fecha: "2025-05-02", numero: "1", que: "AVISO DE PAGO DE DIVIDENDOS EN EFECTIVO", ficha: null }] })).desde, "2025-05-03");
  // Dice un monto que no cierra con las acciones ni con el control
  assert.equal(listar(entrada({ formularios: [f({ monto: [7000] })], control: [["2025-05-08", 3]] })).pagos.length, 0);
});
test("una división posterior: el pago se divide igual que el precio", () => {
  // YPF dividió cada acción en 10 en agosto de 2026
  casi(listar(entrada({ ticker: "YPFD", formularios: [f()], control: [["2025-05-08", 0.2]] })).pagos[0]!.pesos, 0.2);
});
test("un aviso ante la SEC vale si trae el monto del control y el día de pago", () => {
  const t = "The Board approved a cash dividend of Ps. 60.6310 per share, payable on November 12, 2025 to holders of record.";
  assert.deepEqual(enAviso(t, ["2025-11-07", 60.63]), { pesos: 60.631, fecha: "2025-11-12" });
  assert.equal(enAviso(t, ["2025-11-07", 70]), null);
  assert.equal(enAviso(t, ["2025-06-07", 60.63]), null);
});

test("lo que trajo el último armado: pagos ordenados, con su documento, y un motivo si falta algo", () => {
  for (const [t, d] of Object.entries(CNV.dividendos)) {
    assert.equal(!d.desde, !d.motivo, t);
    assert.deepEqual(d.pagos.map((p) => p.fecha), d.pagos.map((p) => p.fecha).sort(), t);
    for (const p of d.pagos) assert.ok(p.pesos > 0 && p.numero && /^https:\/\/(aif2\.cnv\.gov\.ar|www\.sec\.gov)\//.test(p.enlace), `${t} ${p.fecha}`);
  }
});
