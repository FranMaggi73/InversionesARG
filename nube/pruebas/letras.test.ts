/** Las letras: cuánto pagan, qué precios se usan y qué se hace con una respuesta rara. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { nuevasEn } from "../scripts/letras.ts";
import { codigoDe, CONDICIONES, ES_FIJA } from "../src/letras/condiciones.ts";
import { cobro, dias360, diasEntre, empate, interesMensual, pagoFinal, precioCon, seCompra, unPlazoFijo, venta } from "../src/letras/cuentas.ts";
import { elegir, interpretar, leerInflacion, leerTasa, revisar, VERSION, type Fila } from "../src/letras/precios.ts";

const cerca = (a: number, b: number, margen: number, que = "") => assert.ok(Math.abs(a - b) <= margen, `${que} ${a} contra ${b}`);
const de = (codigo: string) => CONDICIONES.find((c) => c.codigo === codigo)!;
const HOY = "2026-12-24";
/** Precios de data912 del 24/12/2026. */
const PRECIOS: Record<string, number> = { T15E7: 159.18, S29E7: 109.33, S16F7: 102.3, S26F7: 104.08, S16A7: 101.85, T30A7: 144.021, T31Y7: 135.85, T30J7: 137.299, S16L7: 104.1, S31G7: 102.83 };
const filas = (cambios: Record<string, unknown> = {}): Fila[] => Object.entries({ ...PRECIOS, ...cambios }).map(([symbol, c]) => ({ symbol, c: c as number, v: 1 }));

test("días con meses de 30: a mano", () => {
  assert.equal(dias360("2026-08-31", "2027-01-29"), 149); // 31 cuenta como 30: 4 × 30 + 29
  assert.equal(dias360("2026-10-30", "2027-02-26"), 116);
  assert.equal(dias360("2025-12-15", "2027-05-31"), 526); // 17 meses y 16 días
  assert.equal(dias360("2025-10-31", "2027-01-31"), 450); // de fin de mes a fin de mes
  assert.equal(diasEntre("2026-12-24", "2027-01-29"), 36);
});

test("el pago final coincide con lo que implican las reaperturas oficiales", () => {
  // Precio por $ 1.000 y tasa anual (TIREA) que publicó el Tesoro, con la fecha de liquidación. La TIREA usa meses de 30.
  for (const [codigo, liquidacion, precio, tirea] of [["T31Y7", "2026-08-31", 1240, 30.69], ["T15E7", "2026-09-30", 1494.5, 29.36], ["S29E7", "2026-10-16", 1041.92, 27.47], ["S29E7", "2026-11-13", 1060, 28.08], ["T30J7", "2026-11-13", 1320.17, 30.36], ["T30A7", "2025-11-10", 1020, 34.23]] as const)
    cerca(pagoFinal(de(codigo)), precio / 10 * (1 + tirea / 100) ** (dias360(liquidacion, de(codigo).vence) / 360), 0.01, codigo);
  cerca(pagoFinal(de("S29E7")), 111.685, 0.001);
});

test("el pago final coincide con otra fuente: argentinadatos.com, 24/12/2026", () => {
  // Precio, tasa nominal anual y días que informaba
  for (const [codigo, precio, tna, dias] of [["T15E7", 159.18, 24.57, 18], ["S29E7", 109.34, 24.5, 32], ["S16F7", 102.1, 25.51, 50], ["S26F7", 104.02, 25.43, 60], ["S16A7", 101.69, 26.92, 109], ["T30A7", 144.12, 27.22, 123], ["T31Y7", 135.85, 27.41, 154], ["T30J7", 136.45, 28.48, 184], ["S16L7", 103.5, 29.88, 200], ["S31G7", 102.79, 31.32, 246]] as const)
    cerca(pagoFinal(de(codigo)), precio * (1 + tna / 100 * dias / 365), 0.02, codigo);
});

test("las condiciones: el código dice el vencimiento, sin repetidas, con enlaces oficiales", () => {
  assert.equal(new Set(CONDICIONES.map((c) => c.codigo)).size, CONDICIONES.length);
  for (const c of CONDICIONES) {
    assert.equal(codigoDe(c.vence, c.codigo[0]!), c.codigo);
    assert.match(c.codigo, ES_FIJA);
    assert.ok(c.emision < c.vence && c.publicada <= c.emision && c.tem > 1 && c.tem < 5, c.codigo);
    for (const u of [c.llamado, c.resultado]) assert.match(u, /^https:\/\/www\.argentina\.gob\.ar\//);
  }
});

test("cuánto cobro, comisión y plazo fijo: a mano", () => {
  cerca(cobro(100_000, 109.33, 111.685, 0), 102_154.03, 0.01);
  cerca(cobro(100_500, 109.33, 111.685, 0.5), 102_154.03, 0.01); // $ 500 de comisión sobre $ 100.000 de letra
  cerca(unPlazoFijo(100_000, 21.37, 36), 102_107.73, 0.01);
  cerca(interesMensual(100, 102, "2027-01-01", "2027-02-01"), 0.02, 1e-9);
  cerca(precioCon(0.02, 102, "2027-01-01", "2027-02-01"), 100, 1e-9);
  cerca(venta(100_000, 100, 100, 1), 98_019.80, 0.01); // compro 99.009,90 y al vender pierdo otro 1 %
  const e = empate(100_000, 102_000, 365 / 12);
  cerca(e.total, 0.02, 1e-9); cerca(e.mensual, 0.02, 1e-9);
});

test("una letra vencida, o que vence antes de completar la compra, desaparece sola", () => {
  assert.equal(seCompra("2027-01-13", "2027-01-15"), true);
  assert.equal(seCompra("2027-01-14", "2027-01-15"), false);
  assert.equal(seCompra("2027-01-15", "2027-01-18"), false); // viernes: se completa el lunes
  assert.equal(revisar(filas(), "2027-01-20").precios.T15E7, undefined);
  assert.throws(() => revisar(filas(), "2028-01-01"), /muy pocos/);
});

test("precios raros: no se usan, y si son muchos no se usa nada", () => {
  assert.equal(Object.keys(revisar(filas(), HOY).precios).length, 10);
  for (const malo of [0, -1, NaN, null, "104", 1040.8, 10.4, 90]) assert.deepEqual(revisar(filas({ S26F7: malo }), HOY).sinPrecio, ["S26F7"], String(malo));
  assert.deepEqual(revisar([...filas(), { symbol: "S26F7", c: 104, v: 1 }], HOY).sinPrecio, ["S26F7"], "repetida");
  assert.throws(() => revisar(filas().map((x) => ({ ...x, c: x.c * 10 })), HOY), /no se parecen/); // por cada 1.000
  assert.throws(() => revisar(filas().map((x) => ({ ...x, c: x.c / 1650 })), HOY), /no se parecen/); // en dólares
  assert.throws(() => revisar(filas().slice(0, 3), HOY), /muy pocos/);
});

test("nombra las que no conoce y separa los otros tipos", () => {
  const r = revisar([...filas(), ...["S30S7", "X29E7", "D15E7", "M30A7", "BAS27", "SL7D"].map((symbol) => ({ symbol, c: 100, v: 0 }))], HOY);
  assert.deepEqual([r.nuevas, r.inflacion, r.dolar, r.variable, r.otras], [["S30S7"], ["X29E7"], ["D15E7"], ["M30A7"], ["BAS27", "SL7D"]]);
  assert.equal(r.precios.S30S7, undefined);
  assert.throws(() => elegir({ Error: "x" }, []), /desconocida/);
  assert.deepEqual(elegir([{ symbol: "S1E7", c: 1, v: 1 }, { symbol: "<img>", c: 1 }, null], [{ symbol: "AL30", c: 1, v: 1 }, { symbol: "T30A7", c: 2, v: 0 }]).map((x) => x.symbol), ["S1E7", "T30A7"]);
});

test("tasa e inflación: última fecha, sin saltos ni datos rotos", () => {
  const v = (id: number, detalle: unknown[]) => ({ results: [{ idVariable: id, detalle }] });
  assert.deepEqual(leerTasa(v(1190, [{ fecha: "2026-12-23", valor: 21.37 }, { fecha: "2026-12-22", valor: 21.08 }])), { fecha: "2026-12-23", valor: 21.37 });
  assert.throws(() => leerTasa(v(1190, [{ fecha: "2026-12-23", valor: 213 }, { fecha: "2026-12-22", valor: 21 }])), /salto/);
  assert.throws(() => leerTasa({ results: [] }), /desconocida/);
  assert.deepEqual(leerInflacion(v(27, [{ fecha: "2026-11-30", valor: 1.5 }, { fecha: "2026-10-31", valor: 2.2 }])), { fecha: "2026-11-30", valor: 1.5 });
  const crudo = { version: VERSION, bajada: `${HOY}T15:00:00Z`, filas: filas(), tasa: { fecha: "2026-12-01", valor: 21 }, inflacion: null };
  assert.equal(interpretar(crudo).tasa, null, "una tasa de hace 23 días no se usa");
  assert.throws(() => interpretar({ ...crudo, version: 9 }), /desconocida/);
});

test("lee las condiciones nuevas de las páginas oficiales", () => {
  // Renglones reales del llamado del 09/12/2026 y del resultado del 11/12/2026
  const llamado = "<p>a. LETRA DEL TESORO NACIONAL CAPITALIZABLE EN PESOS CON VENCIMIENTO 16 DE ABRIL DE 2027 (nueva); </p><p>LETRA DEL TESORO NACIONAL CAPITALIZABLE EN PESOS CON VENCIMIENTO 16 DE ABRIL DE 2027 (nueva)</p><table><tr><td>Fecha de emisión</td><td>15 de diciembre de 2026</td></tr></table>";
  assert.deepEqual(nuevasEn(llamado), [{ codigo: "S16A7", vence: "2027-04-16", emision: "2026-12-15" }]);
  const resultado = "<tr><td>LETRA DEL TESORO NACIONAL CAPITALIZABLE EN PESOS CON VENCIMIENTO 16 DE ABRIL DE 2027 (S16A7 - nueva)</td><td>$ 3.870.022</td><td>$ 3.723.549</td><td>$ 3.723.549</td><td>2,36%</td><td>32,30%</td></tr><tr><td>BONO DEL TESORO NACIONAL CAPITALIZABLE EN PESOS CON VENCIMIENTO 30 DE JUNIO DE 2027 (T30J7 - reapertura)</td><td>$ 1.320,17</td></tr>";
  assert.deepEqual(nuevasEn(resultado), [{ codigo: "S16A7", vence: "2027-04-16", tem: 2.36 }]);
});
