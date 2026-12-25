/** Los dividendos del período, el rendimiento con ellos y cómo se lee cada formulario, contra casos armados a mano. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CNV } from "../src/cnv.ts";
import { cuantoElDolar, losSuma, porAnioDe, reinvertido, repartio, seSuma } from "../src/dividendos.ts";
import type { Dividendos, Pago } from "../src/informes.ts";
import type { Serie } from "../src/splits.ts";
import { enAviso, listar, type Entrada, type Pagado } from "../scripts/dividendos.ts";
import { cambiosDeAcciones, type Presentado } from "../scripts/trimestres.ts";
import { MONEDA, RUBROS, TIPO } from "../scripts/fichas.ts";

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
test("si puede faltar un pago, lo encontrado es un piso; si no hay ninguno, no es cero ni sale un número", () => {
  const d = lista("2025-06-01", pago("2025-12-30", 5));
  for (const [r, texto] of [[repartio(d, "2024-12-30", "2026-12-30", 200, cer), "al menos 2,5 %"], [repartio(lista("2025-06-01"), "2024-12-30", "2026-12-30", 200, cer), "sin confirmar"], [repartio(undefined, "2024-12-30", "2026-12-30", 200, cer), "sin confirmar"], [repartio(lista(""), "2024-12-30", "2026-12-30", 200, cer), "no pagó"]] as const) assert.equal(porAnioDe(r).texto.replace(/\u00a0/g, " "), texto);
  assert.deepEqual([porAnioDe(repartio(d, "2024-12-30", "2026-12-30", 200, cer)).valor, porAnioDe(repartio(undefined, "2024-12-30", "2026-12-30", 200, cer)).valor], [2.5, null]);
  const r = (x: Dividendos) => { const y = repartio(x, "2024-12-30", "2026-12-30", 200, cer); return [y.confirmado, y.piso, seSuma(y), losSuma(y)]; };
  assert.deepEqual([r(d), r(lista("2025-06-01")), r(lista(""))], [[false, true, true, "al menos: puede faltar algún pago"], [false, false, false, "no, es solo el precio"], [true, false, true, "sí"]]);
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
const entrada = (x: Partial<Entrada>): Entrada => ({ ticker: "XXX", formularios: [], avisos: [], control: [], acciones: () => 1000, nominal: () => 1, hoy: 1000, cambios: [], dolar: serie(["2020-01-01", 1000]), hasta: "2026-12-24", ...x });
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
  casi(listar(entrada({ ticker: "YPFD", hoy: 10_000, formularios: [f()], control: [["2025-05-08", 0.2]] })).pagos[0]!.pesos, 0.2);
});
// ---------- Divisiones que la historia de precios ya trae descontadas ----------
/** Un balance con tantas acciones de un peso y un patrimonio en plata constante. */
const balance = (cierre: string, acciones: number, patrimonio: number): Presentado => ({ cierre, presentado: cierre, numero: "1", enlace: "x", anual: false, consolidado: true, unidad: 1, acciones, c: { [RUBROS.capital]: acciones, [RUBROS.patrimonio]: patrimonio } });
const quieto = serie(["2020-01-01", 100], ["2027-12-31", 100]), cambios = (b: Presentado[], hoy: number, saltos: Parameters<typeof cambiosDeAcciones>[4] = []) => cambiosDeAcciones("BYMA", b, () => 1, hoy, saltos, quieto, "2026-09-30");
// BYMA: 762,5 millones de acciones; por 5 en mayo de 2024, que el precio ya trae, y por 2 en mayo de 2025, que se descuenta aparte
const deByma = [balance("2023-03-31", 762.5e6, 100), balance("2024-03-31", 762.5e6, 110), balance("2024-06-30", 3812.5e6, 105), balance("2025-03-31", 3812.5e6, 100), balance("2025-06-30", 7625e6, 98), balance("2026-09-30", 7625e6, 99)];
const pagoByma = f({ monto: [5.6e9], porcentaje: [734], paga: "2023-04-18" }, "10", "2023-04-11"), byma = (x: Partial<Entrada> = {}) => listar(entrada({ ticker: "BYMA", hoy: 7625e6, cambios: cambios(deByma, 7625e6), acciones: () => 762.5e6, formularios: [pagoByma], control: [["2023-04-14", 0.734426]], ...x }));
test("BYMA, 18/04/2023: el pago queda en la misma base que el precio, con las dos divisiones", () => {
  assert.deepEqual(cambios(deByma, 7625e6), [{ desde: "2024-03-31", hasta: "2024-06-30", veces: 5, enPrecio: true }], "la de 2025 ya se conoce y no se cuenta dos veces");
  casi(byma().pagos[0]!.pesos, 0.73442623);
  assert.equal(byma({ control: [] }).pagos[0]!.pesos, 0.73442623, "sin el control da lo mismo");
});
test("un pago que no cierra con las acciones de hoy y las divisiones conocidas no se usa", () => {
  const d = byma({ cambios: [] });
  assert.deepEqual([d.pagos, d.desde], [[], "2023-04-19"]); assert.match(d.motivo!, /cantidad de acciones cambió/);
  assert.equal(byma({ hoy: null }).pagos.length, 0);
  const otro = { corte: "2023-04-14", fecha: "2023-04-18", pesos: 3.67, numero: "1", enlace: "x" };
  assert.equal(byma({ formularios: [], otros: [otro] }).pagos.length, 0, "tampoco uno de un aviso ante la SEC");
});
test("no toda suba de acciones es una división: si entró plata o el precio saltó, el pago no se divide", () => {
  const emite = cambios([balance("2024-03-31", 1000, 100), balance("2024-06-30", 2000, 200)], 2000);
  assert.equal(emite[0]!.enPrecio, false);
  assert.equal(listar(entrada({ ticker: "XXX", hoy: 2000, cambios: emite, formularios: [f({ paga: "2024-02-10" }, "10", "2024-02-01")] })).pagos[0]!.pesos, 2);
  assert.equal(cambios([balance("2024-03-31", 1000, 100), balance("2024-06-30", 2000, 100)], 2000, [{ ticker: "BYMA", fecha: "2024-05-07", cambio: -0.7, exceso: -0.69 }])[0]!.enPrecio, false);
  assert.deepEqual(cambios([balance("2024-03-31", 1000, 100), balance("2024-06-30", 1200, 100)], 1200), [], "una emisión común");
  assert.deepEqual(cambios([balance("2024-03-31", 1000, 100), balance("2024-06-30", 400, 100), balance("2024-09-30", 1000, 100)], 1000), [], "un balance suelto mal cargado");
  // Mirgor: el capital pasó de 18 a 180 millones de pesos porque cada acción pasó a valer un peso. Las acciones son las mismas
  assert.deepEqual(cambios([{ ...balance("2024-03-31", 180, 100), c: { [RUBROS.capital]: 18, [RUBROS.patrimonio]: 100 } }, { ...balance("2024-06-30", 180, 100), c: { [RUBROS.capital]: 18, [RUBROS.patrimonio]: 100 } }, balance("2024-09-30", 180, 100)], 180), []);
});
test("una división entre dos balances: el total del formulario dice de qué lado cayó el pago", () => {
  const c = cambios([balance("2023-12-31", 1000, 100), balance("2024-12-31", 5000, 100)], 5000), en = (monto: number | null, porcentaje: number) => listar(entrada({ hoy: 5000, cambios: c, acciones: () => 1000, formularios: [f({ monto: [monto], porcentaje: [porcentaje], paga: "2024-06-10" }, "10", "2024-06-01")], control: [["2024-06-07", porcentaje / 100]] })).pagos.map((p) => p.pesos);
  assert.deepEqual([en(2000, 200), en(10_000, 200), en(null, 200)], [[0.4], [2], []]);
});
test("un pago en dos partes distintas se suma entero, aunque el control traiga una sola", () => {
  const d = listar(entrada({ formularios: [f({ tipo: [TIPO.efectivo, TIPO.especie], moneda: [MONEDA.pesos, MONEDA.dolares], monto: [2000, 8], porcentaje: [200, 800] })], control: [["2025-05-08", 2]] })).pagos[0]!;
  assert.deepEqual([d.pesos, d.en], [10, "especie"]);
});
test("un aviso ante la SEC vale si trae el monto del control y el día de pago", () => {
  const t = "The Board approved a cash dividend of Ps. 60.6310 per share, payable on November 12, 2025 to holders of record.";
  assert.deepEqual(enAviso(t, ["2025-11-07", 60.63]), { pesos: 60.631, fecha: "2025-11-12" });
  assert.equal(enAviso(t, ["2025-11-07", 70]), null);
  assert.equal(enAviso(t, ["2025-06-07", 60.63]), null);
});
test("un aviso con el total en pesos: se divide por las acciones del aviso o del balance", () => {
  const solo = "the distribution of AR$ 200,000,000,000 as cash dividends. Said cash dividends shall be available for payment to shareholders as from June 11, 2025.";
  assert.deepEqual(enAviso(solo, ["2025-06-05", 200.1], 1e9), { pesos: 200, fecha: "2025-06-11" });
  assert.deepEqual([enAviso(solo, ["2025-06-05", 200.1]), enAviso(solo, ["2025-06-05", 210], 1e9), enAviso(solo, ["2025-03-05", 200.1], 1e9)], [null, null, null], "sin las acciones, con otro monto o en otra fecha, no");
  assert.equal(enAviso(solo, ["2025-06-05", 20.01], 1e9, 10)!.pesos, 20, "si después cada acción se dividió en diez");
  // El porcentaje tiene las mismas cifras que el monto por acción, aunque la coma esté en otro lado
  const con = (p: string) => `a cash dividend of ARS 4,340,000,000, charged to the year, equivalent to ${p}% of the stock capital represented by a total of 801,569,067 shares, will be made available to the shareholders as of November 8, 2022, or later`;
  casi(enAviso(con("541,438059261"), ["2022-11-04", 5.658])!.pesos, 4340 / 801.569067);
  assert.equal(enAviso(con("641,438059261"), ["2022-11-04", 5.658]), null, "si el porcentaje no coincide, no");
});
test("un pago en parte en papeles: se suma si el aviso dice cuánto valen, y si no, queda dicho que falta", () => {
  const t = (p: string) => `a cash dividend for the sum of ARS 2,000,000,000.- and a dividend in kind through the delivery of 1,000,000 shares of OTRA, according to the price of said shares which amounts to the sum of ARS 500.50, equivalent to 200 . 0000% for the cash dividend and ${p}% for the dividend in kind, represented by a total of 1,000,000,000 shares, will be made available to the shareholders as of October 12, 2023`, c = ["2023-10-10", 2] as const;
  casi(enAviso(t("50.05000"), c)!.pesos, 2.5005);
  assert.equal(enAviso(t("50.05000"), c)!.en, "especie");
  assert.equal(enAviso(t("70.00000"), c)!.parcial, true);
  assert.deepEqual(listar(entrada({ control: [c], otros: [{ corte: c[0], parcial: true, fecha: "2023-10-12", pesos: 2, numero: "1", enlace: "x" }] })).desde, "2023-10-13");
  const bonos = "the dividend payment equivalent to $ 32.431222 per share as follows: 7.00% of Dividends shall be paid in Pesos, which is $ 2.270186 per share, on December 11, 2023";
  assert.deepEqual(enAviso(bonos, ["2023-12-07", 2.270185]), { pesos: 32.431222, fecha: "2023-12-11", en: "especie" });
});

test("lo que trajo el último armado: pagos ordenados, con su documento, y un motivo si falta algo", () => {
  for (const [t, d] of Object.entries(CNV.dividendos)) {
    assert.equal(!d.desde, !d.motivo, t);
    assert.deepEqual(d.pagos.map((p) => p.fecha), d.pagos.map((p) => p.fecha).sort(), t);
    for (const p of d.pagos) assert.ok(p.pesos > 0 && p.numero && /^https:\/\/(aif2\.cnv\.gov\.ar|www\.sec\.gov)\//.test(p.enlace), `${t} ${p.fecha}`);
  }
});
