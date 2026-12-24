/** ¿La empresa gana plata?: la regla con informes hechos a mano, y el archivo fijo empresa por empresa. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { armar, decidir, DUENIOS, informes, REVISADOS, TOTAL, type Dato, type Hechos } from "../scripts/balances.ts";
import { ANIOS, BALANCES, CIK, resumen, type Signo } from "../src/balances.ts";
import { PRINCIPALES } from "../src/empresas.ts";

const EPS = "BasicEarningsLossPerShare", ANTES = "ProfitLossBeforeTax", IMPUESTO = "IncomeTaxExpenseContinuingOperations";
/** Un informe por entrada: qué trae cada campo sobre 2020. */
const hechos = (...lista: (Record<string, number> & { mas?: never })[]): Hechos => {
  const r: Hechos = {};
  lista.forEach((campos, i) => Object.entries(campos).forEach(([campo, val]) => ((r[campo] ??= { units: { ARS: [] } }).units.ARS!).push({ start: "2020-01-01", end: "2020-12-31", val, accn: `inf-${i}`, form: "20-F", filed: `202${i + 1}-04-01` })));
  return r;
};
const dice = (...l: Parameters<typeof hechos>) => decidir(informes(hechos(...l), 2020));

test("la regla: vale si todos los informes coinciden y al menos uno se cruza", () => {
  const bien = dice({ [TOTAL]: 10, [EPS]: 0.1 }, { [TOTAL]: 25, [DUENIOS]: 24 });
  assert.deepEqual([bien.signo, bien.informe, bien.campo, bien.cierre, bien.motivo], ["gano", "inf-1", TOTAL, "2020-12-31", undefined]);
  assert.equal(dice({ [TOTAL]: -10, [DUENIOS]: -9 }).signo, "perdio");
  // El origen es el más nuevo que se pudo cruzar
  assert.equal(dice({ [TOTAL]: 10, [EPS]: 1 }, { [TOTAL]: 20 }).informe, "inf-0");
  for (const [que, r] of Object.entries({
    "un solo dato": dice({ [TOTAL]: 10 }), "dos informes opuestos": dice({ [TOTAL]: 10, [EPS]: 1 }, { [TOTAL]: -10, [EPS]: -1 }),
    "choca adentro": dice({ [TOTAL]: 10, [EPS]: 1 }, { [TOTAL]: -10, [DUENIOS]: 10 }), "nada": decidir([]),
  })) { assert.equal(r.signo, "sin confirmar", que); assert.ok(r.motivo, que); }
});

test("la regla: impuestos con cualquier signo, ceros, trimestres y otros formularios", () => {
  const cuenta = "antes de impuestos menos impuestos";
  assert.deepEqual(dice({ [TOTAL]: 70, [ANTES]: 100, [IMPUESTO]: 30 }).cruce, [cuenta]);
  assert.deepEqual(dice({ [TOTAL]: 70, [ANTES]: 100, [IMPUESTO]: -30 }).cruce, [cuenta]);
  assert.equal(dice({ [TOTAL]: 70, [ANTES]: -100, [IMPUESTO]: 30 }).signo, "sin confirmar", "la cuenta da −70");
  assert.equal(dice({ [TOTAL]: 70, [ANTES]: 500, [IMPUESTO]: 30 }).signo, "sin confirmar", "otra cuenta: no sirve para cruzar");
  assert.deepEqual([dice({ [DUENIOS]: 5, [EPS]: 1 }).campo, dice({ [DUENIOS]: 0, [EPS]: 1 }).motivo], [DUENIOS, "Ningún informe trae ese año."]);
  const malo = (cambio: Partial<Dato>) => { const h = hechos({ [TOTAL]: 10, [EPS]: 1 }); for (const c of Object.values(h)) Object.assign(c.units.ARS![0]!, cambio); return informes(h, 2020).length; };
  assert.deepEqual([malo({}), malo({ start: "2020-10-01" }), malo({ form: "6-K" }), malo({ form: "20-F/A" })], [1, 0, 0, 1]);
});

test("los años revisados a mano: una resolución siempre tiene su documento", () => {
  for (const [clave, r] of Object.entries(REVISADOS)) {
    assert.equal(r.signo !== "sin confirmar", /^https:\/\/www\.(edenor|centralpuerto|prnewswire)\.com\//.test(r.fuente ?? ""), clave);
    const [ticker, anio] = clave.split(" ") as [string, string];
    assert.equal(BALANCES[ticker]!.find((a) => a.anio === Number(anio))!.motivo, r.motivo);
  }
  assert.equal(armar("EDN", {})[1]!.signo, "sin confirmar", "sin informes no alcanza con la revisión");
});

test("el archivo: cada empresa, cada año", () => {
  const signos: Record<string, string> = {
    BBAR: "+-++++++", BMA: "+-++++++", CEPU: "++++-+++", CRES: "?+-+-+++", EDN: "+++---++", GGAL: "+-++++++", IRSA: "?+-+-++-", LOMA: "++++++++",
    PAMP: "+++-++++", SUPV: "---+--++", TECO2: "++--+--+", TGSU2: "++++++++", YPFD: "++--?+-+",
  }, letra: Record<Signo, string> = { gano: "+", perdio: "-", "sin confirmar": "?" };
  assert.deepEqual(Object.fromEntries(Object.entries(BALANCES).map(([t, l]) => [t, l.map((a) => letra[a.signo]).join("")])), signos);
  assert.deepEqual(Object.keys(CIK), Object.keys(BALANCES));
  for (const [t, l] of Object.entries(BALANCES)) {
    assert.deepEqual(l.map((a) => a.anio), [...ANIOS], t);
    for (const a of l) {
      assert.match(a.informe!, /^\d{10}-\d{2}-\d{6}$/);
      assert.equal(a.cierre, `${a.anio}-${t === "CRES" || t === "IRSA" ? "06-30" : "12-31"}`);
      assert.ok(a.motivo || (a.cruce!.length && a.presentado! > a.cierre!), `${t} ${a.anio}`);
      assert.ok(a.signo !== "sin confirmar" || a.motivo);
    }
  }
  assert.deepEqual(PRINCIPALES.filter((e) => !BALANCES[e.ticker]).map((e) => e.ticker), ["ALUA", "METR", "TXAR", "TRAN", "TGNO4"]);
});

test("el titular cuenta solo lo confirmado", () => {
  const r = (s: string) => resumen([...s].map((c) => ({ signo: c === "+" ? "gano" : c === "-" ? "perdio" : "sin confirmar" })));
  assert.equal(r("+-++++++"), "Ganó plata en 7 de los 8 años, de 2017 a 2024.");
  assert.equal(r("++--?+-+"), "Ganó plata en 4 de los 7 años que pudimos confirmar, de 2017 a 2024.");
  assert.equal(r("++++++++"), "Ganó plata en los 8 años, de 2017 a 2024.");
  assert.equal(r("--------"), "Perdió plata en los 8 años, de 2017 a 2024.");
  assert.equal(r("????????"), "No pudimos confirmar ningún año.");
});
