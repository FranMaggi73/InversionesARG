/** Si está cara o barata, y el precio contra su propia historia: cada cuenta contra valores hechos a mano. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { armar, controlar, leerInforme } from "../scripts/valor.ts";
import { duracion, rendimiento, vendiendoEn } from "../src/bonos/cuentas.ts";
import { CIK } from "../src/balances.ts";
import { sumarDias } from "../src/cuentas.ts";
import { AFUERA, type Cuentas } from "../src/informes.ts";
import { anioPorAnio, esperando, hastaHoy, lugarDeHoy, medidoEn, porAnio } from "../src/pasado.ts";
import type { Serie } from "../src/splits.ts";
import { contraElMedio, CUENTAS, cuentasViejas, deAccion, deCedear, delMedio, millones, renglones, respuestaValor, valuar } from "../src/valor.ts";

const casi = (a: number | null | undefined, b: number, que = "") => assert.ok(typeof a === "number" && Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${que} ${a} y no ${b}`);

// ---------- El informe ----------
const contexto = (id: string, fecha: string, parte = "") => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier>${parte && `<xbrli:segment><xbrldi:explicitMember dimension="us-gaap:StatementClassOfStockAxis">${parte}</xbrldi:explicitMember></xbrli:segment>`}</xbrli:entity><xbrli:period>${fecha}</xbrli:period></xbrli:context>`;
const anio = (a: number) => `<xbrli:startDate>${a}-01-01</xbrli:startDate><xbrli:endDate>${a}-12-31</xbrli:endDate>`, dia = (a: number) => `<xbrli:instant>${a}-12-31</xbrli:instant>`;
const unidades = `<xbrli:unit id="ars"><xbrli:measure>iso4217:ARS</xbrli:measure></xbrli:unit><xbrli:unit id="acc"><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unit><xbrli:unit id="por"><xbrli:divide><xbrli:unitNumerator><xbrli:measure>iso4217:ARS</xbrli:measure></xbrli:unitNumerator><xbrli:unitDenominator><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unitDenominator></xbrli:divide></xbrli:unit>`;
const contextos = contexto("a25", anio(2025)) + contexto("a24", anio(2024)) + contexto("d25", dia(2025)) + contexto("d24", dia(2024)) + contexto("trimestre", "<xbrli:startDate>2025-10-01</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate>") + contexto("parte", anio(2025), "x:OtraCosaMember") + contexto("clase", anio(2025), "us-gaap:CommonClassAMember");
const dato = (campo: string, donde: string, v: number, unidad = "ars", decimales = "0") => `<${campo} contextRef="${donde}" unitRef="${unidad}" decimals="${decimales}" id="f">${v}</${campo}>`;
const xml = (...d: string[]) => `<xbrli:xbrl>${contextos}${unidades}${d.join("")}</xbrli:xbrl>`, D = "ifrs-full:ProfitLossAttributableToOwnersOfParent", E = "ifrs-full:DilutedEarningsLossPerShare", P = "ifrs-full:AdjustedWeightedAverageShares";
const BASE = [dato(D, "a25", 1000), dato(D, "a24", 500), dato("ifrs-full:Revenue", "a25", 8000), dato("ifrs-full:Assets", "d25", 9000), dato("ifrs-full:Equity", "d25", 3000), dato("ifrs-full:EquityAttributableToOwnersOfParent", "d25", 2900)];
const arma = (x: string, banco = false) => { const r = armar(leerInforme(x), "2025-12-31", banco); assert.notEqual(typeof r, "string", String(r)); return r as Exclude<typeof r, string>; };

test("el informe: solo años enteros y toda la empresa, y lo que gana cada acción tiene que cerrar con la ganancia", () => {
  const r = arma(xml(...BASE, dato(D, "trimestre", 77), dato(D, "parte", 88), dato(E, "a25", 10, "por"), dato(P, "a25", 100, "acc")));
  assert.deepEqual([r.moneda, r.porAccion, r.acciones, r.ejercicios.length], ["ARS", 10, 100, 2]);
  assert.deepEqual(r.ejercicios[1], { cierre: "2025-12-31", ventas: 8000, ganancia: 1000, patrimonio: 2900, activos: 9000, debe: 6000, deudaLarga: null, caja: null, dividendos: null });
  assert.equal(arma(xml(...BASE, dato(E, "a25", 10, "por"), dato(P, "a25", 0.1, "acc"))).acciones, 100, "las acciones pueden venir en miles");
  assert.equal(arma(xml(...BASE, dato(E, "a25", 25, "por"), dato(P, "a25", 100, "acc"))).porAccion, null, "si no cierra, no se usa");
  assert.equal(arma(xml(...BASE, dato(E, "clase", 10, "por"))).porAccion, 10, "Visa lo informa solo para su clase A");
  assert.equal(arma(xml(...BASE)).porAccion, null);
  assert.equal(arma(xml(...BASE, dato(P, "a25", 100, "acc"))).porAccion, null, "sin otra cifra que lo confirme, no se usa");
  assert.equal(arma(xml(...BASE, dato(P, "a25", 100, "acc"), dato("dei:EntityCommonStockSharesOutstanding", "d25", 101, "acc"))).porAccion, 10);
  assert.deepEqual([arma(xml(...BASE), true).ejercicios[1]!.ventas, arma(xml(...BASE), true).banco], [null, true]);
});
test("el informe: repetido redondeado vale el más preciso; contradictorio, ninguno; sin el año del cierre, nada", () => {
  assert.equal(arma(xml(...BASE, dato("ifrs-full:LongtermBorrowings", "d25", 2000, "ars", "-3"), dato("ifrs-full:LongtermBorrowings", "d25", 1987, "ars", "0"))).ejercicios[1]!.deudaLarga, 1987);
  assert.equal(arma(xml(...BASE, dato("ifrs-full:LongtermBorrowings", "d25", 2000), dato("ifrs-full:LongtermBorrowings", "d25", 1987))).ejercicios[1]!.deudaLarga, null);
  assert.match(armar(leerInforme(xml(...BASE)), "2026-12-31", false) as string, /no trae el resultado al 2026-12-31/);
  // Con otros dueños de por medio, el patrimonio de todos no vale por el de los accionistas
  const sin = BASE.filter((x) => !x.includes("EquityAttributable"));
  assert.equal(arma(xml(...sin, dato("ifrs-full:ProfitLoss", "a25", 2000))).ejercicios[1]!.patrimonio, null);
  assert.equal(arma(xml(...sin, dato("ifrs-full:ProfitLoss", "a25", 1001))).ejercicios[1]!.patrimonio, 3000);
});

// ---------- Cara o barata ----------
const C = (x: Partial<Cuentas> = {}): Cuentas => ({ control: { antes: 1, ahora: 1, esperado: 1, pasa: true }, informe: "1", presentado: "2026-04-01", enlace: "https://www.sec.gov/x", cierre: "2025-12-31", moneda: "ARS", porAccion: 10, acciones: 100, banco: false, ejercicios: [{ cierre: "2024-12-31", ventas: 5000, ganancia: 500, patrimonio: 2000, activos: 4000, debe: 2000, deudaLarga: null, caja: null, dividendos: null }, { cierre: "2025-12-31", ventas: 4000, ganancia: 1000, patrimonio: 2500, activos: 5000, debe: 2500, deudaLarga: 100, caja: 50, dividendos: 200 }], ...x });
const serie = (...x: [string, number][]): Serie => ({ fechas: x.map((y) => y[0]), cierres: x.map((y) => y[1]) }), cer = serie(["2025-12-31", 100], ["2026-12-23", 150]), dolar = serie(["2025-12-31", 1000], ["2026-12-23", 1500]);

test("valuar: 50 por acción contra 10 de ganancia son 5 veces", () => {
  const v = valuar(C(), 50);
  casi(v.veces, 5); casi(v.sobrePatrimonio, 2); casi(v.dividendo, 0.04); casi(v.deudas, 0.5); casi(v.ventas, -0.2); casi(v.ganancia, 1); casi(v.margen, 0.25);
  assert.equal(respuestaValor(v), "Pagás 5,0 veces lo que ganó en un año.");
  const mala = C({ porAccion: -3 }); mala.ejercicios[1]!.ganancia = -300;
  const p = valuar(mala, 50);
  assert.deepEqual([p.veces, p.perdio], [null, true]);
  assert.match(respuestaValor(p), /perdió plata/);
  assert.deepEqual(renglones(p).slice(1, 2).map((r) => [r.rotulo, r.cifra.valor]), [["Lo que perdió en el año", 0]]);
});
test("una acción: el precio de hoy va a la plata del cierre; en dólares, al oficial; y descuenta una división posterior", () => {
  casi(deAccion("XXX", 75, "2026-12-23", cer, dolar, { XXX: C() })!.veces, 5);
  casi(deAccion("XXX", 75_000, "2026-12-23", cer, dolar, { XXX: C({ moneda: "USD" }) })!.veces, 5);
  // YPF dividió cada acción en 10 en agosto de 2026
  casi(deAccion("YPFD", 7500, "2026-12-23", cer, dolar, { YPFD: C({ moneda: "USD" }) })!.veces, 5);
  casi(deAccion("YPFD", 75_000, "2026-12-23", cer, dolar, { YPFD: C({ moneda: "USD", presentado: "2026-09-01" }) })!.veces, 5);
  assert.equal(deAccion("NADA", 1, "2026-12-23", cer, dolar, {}), null);
});
test("un CEDEAR: por cuántos hacen un papel, y cuántas acciones tiene el papel", () => {
  casi(deCedear("AAPL", 2.5, 20, { AAPL: C({ moneda: "USD" }) })!.veces, 5);
  // Alibaba: 9 CEDEARs, 8 acciones por papel, cuentas en yuanes a 0,125 dólares
  casi(deCedear("BABA", 50 * 8 * 0.125 / 9, 9, { BABA: C({ moneda: "CNY", enUsd: 0.125 }) })!.veces, 5);
  assert.equal(deCedear("SPY", 10, 60), null);
});
test("palabras: la del medio, los montos y las cuentas viejas", () => {
  const v = (x: number) => valuar(C(), x * 10);
  assert.equal(delMedio([1, 2].map(v)).veces, null, "con pocas no se compara");
  casi(delMedio([...[5, 1, 9, 2, 8].map(v), null]).veces, 5);
  assert.deepEqual([4, 5, 6].map((x) => /: esta (.+)\.$/.exec(contraElMedio(v(x), { veces: 5, patrimonio: null }, "todas"))![1]), ["es más barata", "cuesta lo mismo", "es más cara"]);
  assert.deepEqual([millones(1_998e6, "USD"), millones(-23.6e6, "ARS"), millones(1e6, "CNY")].map((x) => x.replaceAll("\u00a0", " ")), ["US$ 2.000 millones", "−$ 23,6 millones", "¥ 1 millón"]);
  assert.deepEqual([cuentasViejas(v(1), "2027-04-30"), cuentasViejas(v(1), "2027-08-30")], [false, true]);
});
test("lo que trajo el último armado: las empresas son las de la lista y sus cuentas cierran", () => {
  for (const [t, c] of Object.entries(CUENTAS)) {
    assert.ok(t in CIK || t in AFUERA, t);
    const u = c.ejercicios.at(-1)!;
    assert.deepEqual([u.cierre, /^https:\/\/www\.sec\.gov\/Archives\//.test(c.enlace), c.presentado > c.cierre], [c.cierre, true, true], t);
    if (c.porAccion && c.acciones) assert.ok(Math.abs(c.porAccion * c.acciones / u.ganancia! - 1) < 0.15, `${t}: ${c.porAccion} por ${c.acciones} contra ${u.ganancia}`);
    if (u.activos && u.debe) assert.ok(u.debe > 0 && u.debe < u.activos * 1.5, t);
  }
});

test("los años se comparan solo si el control da: en pesos, lo que la inflación; en dólares, nada", () => {
  const d = (val: number, accn = "viejo", end = "2025-12-31") => ({ start: "2025-01-01", end, val, accn, form: "20-F", filed: "2026-04-01" });
  const con = (antes: number, ahora: number, moneda: string) => controlar([d(antes), d(999, "este")], "este", "2025-12-31", ahora, moneda, cer, "2026-12-23");
  assert.deepEqual([con(100, 150, "ARS"), con(100, 100, "ARS"), con(100, 100, "USD"), con(100, 150, "USD")].map((x) => x!.pasa), [true, false, true, false]);
  assert.equal(controlar([d(999, "este")], "este", "2025-12-31", 1, "ARS", cer, "2026-12-23"), null, "no se compara un informe consigo mismo");
  for (const control of [null, { antes: 1, ahora: 9, esperado: 1, pasa: false }]) { const v = valuar(C({ control }), 50); assert.deepEqual([v.ganancia, v.ventas], [null, null]); casi(v.veces, 5); }
});

// ---------- Contra su propia historia ----------
test("el lugar de hoy: distancia al máximo y cuántos días estuvo más barata", () => {
  const x = lugarDeHoy(serie(["2026-01-01", 10], ["2026-01-02", 40], ["2026-01-03", 5], ["2026-01-04", 30], ["2026-01-05", 20]));
  casi(x.bajo, -0.5); casi(x.masBarata, 50);
  assert.equal(x.cuando, "2026-01-02");
  assert.deepEqual(medidoEn(serie(["2025-12-30", 1], ["2025-12-31", 200], ["2026-12-23", 300]), cer, true), serie(["2025-12-31", 300], ["2026-12-23", 300]), "en plata de hoy, y sin los días anteriores al índice");
});
/** Un precio por mes que sube `tasa` cada mes, durante `meses`. */
const mensual = (meses: number, valor: (i: number) => number): Serie => { const fechas = Array.from({ length: meses }, (_, i) => `${2015 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01`); return { fechas, cierres: fechas.map((_, i) => valor(i)) }; };
test("año por año: del último precio de un año al último del otro, y el primero no entra", () => {
  const r = anioPorAnio(serie(["2023-06-01", 5], ["2023-12-28", 10], ["2024-03-01", 8], ["2024-12-30", 20], ["2025-02-01", 15]), serie(["2023-01-01", 1], ["2024-12-30", 1.5]), serie(["2024-12-30", 100], ["2025-02-01", 200]));
  assert.deepEqual(r.map((x) => [x.anio, x.hasta, x.dolar]), [[2024, "2024-12-30", null], [2025, "2025-02-01", 1]]);
  casi(r[0]!.cambio, 1); casi(r[0]!.inflacion, 0.5); casi(r[0]!.caida, 0.2); casi(r[1]!.cambio, -0.25);
});
test("esperando: cuenta los meses en que le ganó a la inflación", () => {
  const plano = mensual(48, () => 1), r = esperando(mensual(48, (i) => 1.01 ** i), plano, "2018-12-01");
  assert.deepEqual(r.map((x) => [x.anios, x.gano === x.veces]), [[0.5, true], [1, true], [3, true]]);
  assert.equal(r[1]!.veces, 36);
  casi(porAnio(4, "2020-01-01", "2022-01-01"), 4 ** (365.25 / 731) - 1);
  assert.equal(esperando(mensual(48, (i) => 0.99 ** i), plano, "2018-12-01")[0]!.gano, 0);
  assert.deepEqual(hastaHoy(plano, plano, plano, { fechas: [], cierres: [] }, "2018-12-01").map((x) => [x.anios, x.x.accion, x.plazo]), [[1, 1, null], [3, 1, null]], "no hay 5 años de precios");
});

// ---------- Bonos ----------
test("bonos: cuánto tarda, cuánto se mueve y vender en un año, a mano", () => {
  // 100 hoy, un pago de 121 en dos años: rinde 10 %
  const hoy = "2026-01-01", c = { hoy: 100, pagos: [{ fecha: sumarDias(hoy, 730), interes: 21, capital: 100 }] }, r = rendimiento(c, hoy)!;
  casi(Math.round(r * 1e9) / 1e9, 0.1);
  const d = duracion(c, hoy, 0.1);
  casi(d.anios, 2); casi(d.porPunto, 2 / 1.1 / 100);
  casi(vendiendoEn(c, hoy, 1, 0.1), 0.1); casi(vendiendoEn(c, hoy, 1, 0.21), 0); casi(vendiendoEn(c, hoy, 5, 0.5), 0.21); assert.ok(vendiendoEn(c, hoy, 0.5, 0.5) < -0.3);
  // Lo cobrado en el año cuenta entero
  casi(vendiendoEn({ hoy: 100, pagos: [{ fecha: sumarDias(hoy, 100), interes: 5, capital: 0 }, ...c.pagos] }, hoy, 1, 0.21), 0.05);
});
