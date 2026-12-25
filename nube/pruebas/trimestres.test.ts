/** Los últimos 4 trimestres, con balances hechos a mano: en pesos con inflación, en dólares, con cierre en junio, y lo que tiene que quedar vacío. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CNV } from "../src/cnv.ts";
import { sumarDias } from "../src/cuentas.ts";
import { EMPRESAS } from "../src/empresas.ts";
import type { Serie } from "../src/splits.ts";
import { leerLista, numero, RUBROS } from "../scripts/fichas.ts";
import { acumuladoEnDolares, armar, inflacion, sumarEnDolares, sumarEnPesos, ultimoCierre, type Presentado } from "../scripts/trimestres.ts";

const casi = (a: number | null | undefined, b: number, margen = 1e-6) => assert.ok(typeof a === "number" && Math.abs(a / b - 1) < margen, `${a} no es ${b}`);
const dias = (desde: string, n: number, v: (d: string) => number): Serie => { const fechas = Array.from({ length: n }, (_, i) => sumarDias(desde, i)); return { fechas, cierres: fechas.map(v) }; };
/** La inflación sube 2 % por mes, parejo. El dólar vale 100 en cada año hasta 2025 y 200 después. */
const INICIO = "2022-01-01", cer = dias(INICIO, 1900, (d) => 1.02 ** ((Date.parse(d) - Date.parse(INICIO)) / (30 * 86_400_000))), dolar = dias(INICIO, 1900, (d) => (d <= "2025-12-31" ? 100 : 200));
const en = (c: string) => inflacion(cer, c)!;

test("en pesos: lo que va del año, más el año pasado entero, menos lo mismo del año pasado, todo en plata del último cierre", () => {
  const de = (c: string) => ({ "2026-09-30": 90, "2025-12-31": 100, "2025-09-30": 60 })[c] ?? null, s = sumarEnPesos("2026-09-30", 12, cer, de)!;
  casi(s.valor, 90 + 100 * en("2026-09-30") / en("2025-12-31") - 60 * en("2026-09-30") / en("2025-09-30"));
  assert.ok(s.valor !== 130, "sumar pesos de fechas distintas daría 130");
  assert.deepEqual(s.usados, ["2026-09-30", "2025-12-31", "2025-09-30"]);
  assert.equal(sumarEnPesos("2026-09-30", 12, cer, (c) => (c === "2025-12-31" ? null : 1)), null, "si falta uno no se completa");
});
test("con cierre en junio, el año empieza en julio; y si el último balance es el anual, vale entero", () => {
  assert.deepEqual([ultimoCierre("2026-09-30", 6), ultimoCierre("2026-06-30", 6), ultimoCierre("2026-09-30", 12)], ["2026-06-30", "2025-06-30", "2025-12-31"]);
  const de = (c: string) => ({ "2026-09-30": 10, "2026-06-30": 100, "2025-09-30": 30 })[c] ?? null, s = sumarEnPesos("2026-09-30", 6, cer, de)!;
  casi(s.valor, 10 + 100 * en("2026-09-30") / en("2026-06-30") - 30 * en("2026-09-30") / en("2025-09-30"));
  assert.deepEqual(sumarEnPesos("2026-06-30", 6, cer, de), { valor: 100, usados: ["2026-06-30"] });
});
test("en dólares: cada acumulado va a dólares antes de sumar, y no se ajusta por inflación", () => {
  const de: Record<string, number> = { "2026-09-30": 9, "2025-12-31": 20, "2025-09-30": 12 };
  assert.equal(sumarEnDolares("2026-09-30", 12, (c) => (c in de ? { valor: de[c]!, usados: [c] } : null))!.valor, 17);
});

/** Un balance en miles de pesos: 1 millón de acciones de $ 1, y lo que se le pida. */
const balance = (cierre: string, mes: number, x: { gana: number; vende: number; suyo: number; anterior: number }, mas: Partial<Presentado> = {}): Presentado => ({ cierre, presentado: sumarDias(cierre, 42), numero: cierre.replaceAll("-", ""), enlace: `https://example.com/${cierre}`, anual: Number(cierre.slice(5, 7)) === mes, consolidado: true, unidad: 1000, acciones: 1_000_000,
  c: { [RUBROS.activo]: x.suyo * 2, [RUBROS.pasivo]: x.suyo, [RUBROS.patrimonio]: x.suyo, [RUBROS.capital]: 1000, [RUBROS.ajuste]: 5000, [RUBROS.ventas]: x.vende, [RUBROS.resultado]: x.gana, [RUBROS.porAccion]: x.gana / 1000, [RUBROS.anterior]: x.anterior }, ...mas });
const cierres = (mes: number) => (mes === 12 ? ["2023-12-31", "2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"] : ["2023-06-30", "2023-09-30", "2023-12-31", "2024-03-31", "2024-06-30", "2024-09-30", "2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"]);
/** Una empresa que en plata constante gana 10 y vende 100 por trimestre. */
function pareja(mes: number, moneda: "ARS" | "USD") {
  const lleva = (c: string) => (moneda === "ARS" ? en(c) : 1), anual = (c: string) => ultimoCierre(c, mes);
  return cierres(mes).map((c) => { const n = ((Number(c.slice(5, 7)) - mes + 12) % 12 || 12) / 3; return balance(c, mes, { gana: 10_000 * n * lleva(c), vende: 100_000 * n * lleva(c), suyo: 200_000 * lleva(c), anterior: 200_000 * lleva(moneda === "ARS" ? c : anual(c)) }); });
}
for (const mes of [12, 6]) test(`una empresa entera, con cierre en ${mes === 6 ? "junio" : "diciembre"}: cuatro trimestres iguales dan cuatro veces uno, y el año anterior da lo mismo`, () => {
  const c = armar("XXX", pareja(mes, "ARS"), { cer, dolar, banco: false });
  assert.ok(typeof c !== "string", String(c));
  const [antes, ahora] = c.ejercicios;
  assert.deepEqual([c.cierre, c.moneda, c.trimestres!.desde, c.control!.pasa, c.acciones, antes!.cierre], ["2026-09-30", "ARS", "2025-10-01", true, 1_000_000, "2025-09-30"]);
  // En miles: 40.000 × 1000, en plata de septiembre de 2026
  casi(ahora!.ganancia, 40e6 * en("2026-09-30")); casi(ahora!.ventas, 400e6 * en("2026-09-30")); casi(antes!.ganancia, ahora!.ganancia!); casi(c.porAccion, 40 * en("2026-09-30"));
  assert.ok(c.trimestres!.partes.every((p) => p.numero && p.enlace && p.presentado > p.cierre));
});
test("en dólares: no se ajusta por inflación, y lo que se tiene va al dólar del cierre", () => {
  const c = armar("XXX", pareja(12, "USD"), { cer, dolar, banco: false });
  assert.ok(typeof c !== "string", String(c));
  assert.equal(c.moneda, "USD");
  // 3 trimestres a 200 y uno a 100: 30.000/200 + 10.000/100, en miles
  casi(c.ejercicios[1]!.ganancia, 250_000, 0.01); casi(c.ejercicios[1]!.patrimonio, 1_000_000);
});
test("lo que no se puede comprobar queda afuera, con el motivo", () => {
  const b = pareja(12, "ARS"), sin = (cierre: string) => armar("XXX", b.filter((x) => x.cierre !== cierre), { cer, dolar, banco: false });
  assert.match(String(sin("2025-12-31")), /falta algún balance/);
  assert.match(String(armar("XXX", [], { cer, dolar, banco: false })), /no hay un balance anual/);
  // Dice que está en pesos, pero las acciones dicen que está en miles: no hay forma de saber
  assert.match(String(armar("XXX", b.map((x) => ({ ...x, unidad: 1 })), { cer, dolar, banco: false })), /en pesos, en miles o en millones/);
  const banco = armar("XXX", b, { cer, dolar, banco: true });
  assert.ok(typeof banco !== "string" && banco.ejercicios[1]!.ventas === null && /banco/.test(banco.trimestres!.faltan.ventas!));
});
test("una rectificación: vale el último que se presentó", () => {
  const b = pareja(12, "ARS"), u = b.at(-1)!, c = armar("XXX", [...b, { ...u, presentado: sumarDias(u.presentado, 5), numero: "corregido", c: { ...u.c, [RUBROS.resultado]: u.c[RUBROS.resultado]! * 1.1, [RUBROS.porAccion]: u.c[RUBROS.porAccion]! * 1.1 } }], { cer, dolar, banco: false });
  assert.ok(typeof c !== "string");
  assert.equal(c.informe, "corregido");
  casi(c.ejercicios[1]!.ganancia, 43e6 * en("2026-09-30"));
});
test("los números de la CNV: con coma o con punto, y los negativos", () => {
  assert.deepEqual(["1.234,5", "1234.5", "-12", "(3,5)", ""].map(numero).slice(0, 3), [1234.5, 1234.5, -12]);
  assert.deepEqual(leerLista("<html>nada</html>"), []);
});

test("lo que trajo el último armado: las cuentas cierran, tienen su fecha y dicen de dónde salen", () => {
  for (const [t, c] of Object.entries(CNV.empresas)) {
    assert.ok(EMPRESAS.some((e) => e.ticker === t), t);
    const x = c.trimestres!, u = c.ejercicios.at(-1)!;
    assert.deepEqual([u.cierre, c.presentado > c.cierre, c.enlace.startsWith("https://aif2.cnv.gov.ar/"), x.partes.length >= 2, x.partes.at(-1)!.cierre], [c.cierre, true, true, true, c.cierre], t);
    assert.ok((Date.parse(c.cierre) - Date.parse(x.desde)) / 86_400_000 > 360, t);
    if (c.porAccion && c.acciones) casi(c.porAccion * c.acciones, u.ganancia!, 0.15);
    if (u.activos && u.debe) assert.ok(u.debe > 0 && u.debe < u.activos * 1.5, t);
    for (const k of ["ganancia", "ventas", "patrimonio"] as const) if (u[k] === null) assert.ok(x.faltan[k], `${t}: falta ${k} y no dice por qué`);
    if (!c.control?.pasa) assert.ok(x.faltan.variacion, `${t}: no se compara y no dice por qué`);
  }
});
test("en dólares: si el patrimonio va al dólar del cierre, las ganancias van al promedio de todo el tramo", () => {
  // Un dólar que sube un peso por día: el de cierre es bastante más alto que el promedio
  const d = Array.from({ length: 366 }, (_, i) => sumarDias("2025-12-31", i)), sube = { fechas: d, cierres: d.map((_, i) => 1000 + i) }, van: Record<string, number> = { "2026-03-31": 100, "2026-06-30": 300, "2026-09-30": 600 }, de = (c: string) => van[c] ?? null;
  const entero = acumuladoEnDolares("2026-09-30", 12, sube, Object.keys(van), () => true, de)!, separado = acumuladoEnDolares("2026-09-30", 12, sube, Object.keys(van), () => false, de)!;
  casi(entero.valor, 600 / (1000 + 274 / 2)); // 273 días: del 1 al 273
  assert.deepEqual([entero.usados, separado.usados.length], [["2026-09-30"], 3]);
  assert.ok(entero.valor > 600 / 1273 * 1.05 && separado.valor < entero.valor);
});
