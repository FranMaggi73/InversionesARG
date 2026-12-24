/** Lo que llega de data912 y del Banco Central se revisa antes de mostrarlo. */
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { interpretarBcra, leerCopia, sumarCola, type Copia } from "../src/copia.ts";
import { codificar, distancias } from "../src/codigo.ts";
import { sumarDias } from "../src/cuentas.ts";
import { aSerie, direccion, interpretar, revisar, type Fila } from "../src/data912.ts";
import type { Serie, Series } from "../src/splits.ts";

const HOY = "2026-12-24";
/** Fechas de lunes a viernes hasta `fin`, con un vaivén distinto por semilla. */
function precios(semilla: number, n = 300, fin = "2026-12-23"): Serie {
  const fechas: string[] = [];
  for (let d = fin; fechas.length < n; d = sumarDias(d, -1)) if (![0, 6].includes(new Date(d).getUTCDay())) fechas.unshift(d);
  return { fechas, cierres: fechas.map((_, i) => 100 * Math.exp(0.05 * Math.sin(i * semilla) + 0.001 * i)) };
}
const filas = (s: Serie): Fila[] => s.fechas.map((date, i) => ({ date, o: s.cierres[i]!, h: s.cierres[i]!, l: s.cierres[i]!, c: s.cierres[i]!, v: 10 }));
const panel = (fin?: string): Series => Object.fromEntries(["ALUA", "BBAR", "CEPU", "GGAL", "YPFD"].map((t, i) => [t, precios(i + 1, 300, fin)]));

test("solo pide la historia de una empresa", () => {
  assert.equal(direccion("GGAL"), "https://data912.com/historical/stocks/GGAL");
  for (const x of ["", "../live", "ggal", "GGAL/x", "GGAL?x=1"]) assert.throws(() => direccion(x), /no permitida/);
});

test("acepta lo sano y saca lo que no sirve", () => {
  const s = filas(precios(1, 200));
  assert.equal(interpretar(s, HOY).length, 200);
  s[10] = { ...s[10]!, c: 0 };
  assert.equal(interpretar(s, HOY).length, 199, "un cero se descarta");
  s[20] = { ...s[20]!, c: s[19]!.c * 0.5 };
  assert.equal(interpretar(s, HOY).length, 198, "un salto que se deshace al día siguiente es un error");
  s[30] = { ...s[30]!, c: "12" as never };
  assert.equal(interpretar(s, HOY).length, 197);
  const roto = filas(precios(1, 900, "2024-06-28")), i = roto.findIndex((x) => x.date === "2023-08-03");
  assert.ok(i > 0 && !interpretar(roto, HOY).some((x) => x.date === "2023-08-03"), "el día corrupto de data912");
  assert.ok(interpretar(filas(precios(1, 300, "2006-06-30")), HOY).every((x) => x.date >= "2006-01-01"));
});

test("rechaza lo raro entero", () => {
  const s = filas(precios(1)), con = (f: (x: Fila[]) => unknown) => () => interpretar(f(structuredClone(s)), HOY);
  for (const v of [null, {}, [], "x", { error: "Ticker not found" }]) assert.throws(() => interpretar(v, HOY), /desconocida/);
  assert.throws(con((x) => x.map((y, i) => (i % 10 ? y : { ...y, c: 0 }))), /demasiadas filas/);
  assert.throws(con((x) => x.map((y) => ({ ...y, date: "ayer" }))), /demasiadas filas/);
  assert.throws(con((x) => x.reverse()), /desordenadas/);
  assert.throws(con((x) => [...x, x.at(-1)]), /desordenadas/);
  assert.throws(con((x) => [...x, { ...x[0]!, date: "2027-01-04" }]), /futuro/);
  assert.throws(con((x) => x.slice(0, 20)), /muy poca/);
  assert.throws(con((x) => x.map((y) => ({ ...y, date: y.date.replace("-12-23", "-02-30") })).slice(-40)), /demasiadas filas/);
});

test("una serie nueva tiene que coincidir con la copia, y un salto sin explicar no se muestra", () => {
  const copia = panel("2026-12-18"), nueva = precios(4, 303);
  assert.deepEqual(revisar("GGAL", nueva, copia).cierres.length, 303);
  assert.ok(revisar("GGAL", { ...nueva, cierres: nueva.cierres.map((c) => c / 10) }, copia), "si la fuente ajustó todos los precios, sirve igual");
  assert.throws(() => revisar("GGAL", precios(9, 303), copia), /no coincide/, "precios de otra cosa");
  assert.throws(() => revisar("GGAL", precios(4, 290, "2026-12-01"), copia), /más vieja/);
  const salto = { ...nueva, cierres: nueva.cierres.map((c, i) => (i > 300 ? c / 5 : c)) };
  assert.throws(() => revisar("GGAL", salto, copia), /salto de precio sin explicación/);
  const ypf = precios(5, 303), i = ypf.fechas.indexOf("2026-08-03"), cruda = { ...ypf, cierres: ypf.cierres.map((c, j) => (j < i ? c * 10 : c)) };
  revisar("YPFD", cruda, copia).cierres.forEach((c, j) => assert.ok(Math.abs(c / ypf.cierres[j]! - 1) < 1e-9), "el split confirmado se corrige");
});

test("la cola nueva se suma en la escala de la copia", () => {
  const base = { fechas: ["2026-01-01", "2026-01-02"], cierres: [10, 20] };
  assert.deepEqual(sumarCola(base, { fechas: ["2026-01-02", "2026-01-05"], cierres: [2, 3] }), { fechas: ["2026-01-01", "2026-01-02", "2026-01-05"], cierres: [10, 20, 30] });
  assert.throws(() => sumarCola(base, { fechas: ["2026-01-05"], cierres: [3] }), /no coincide/);
});

test("Banco Central: solo suma datos nuevos, de la serie pedida y sin saltos", () => {
  const base = { fechas: ["2026-01-02"], cierres: [100] }, r = (detalle: unknown, idVariable = 30) => ({ results: [{ idVariable, detalle }] });
  assert.deepEqual(interpretarBcra(r([{ fecha: "2026-01-06", valor: 102 }, { fecha: "2026-01-05", valor: 101 }, { fecha: "2026-01-02", valor: 1 }, { fecha: "x", valor: 3 }, { fecha: "2026-01-07", valor: null }]), 30, base),
    { fechas: ["2026-01-02", "2026-01-05", "2026-01-06"], cierres: [100, 101, 102] });
  assert.deepEqual(interpretarBcra(r([]), 30, base), base);
  assert.throws(() => interpretarBcra(r([], 4), 30, base), /desconocida/);
  assert.throws(() => interpretarBcra(null, 30, base), /desconocida/);
  assert.throws(() => interpretarBcra(r([{ fecha: "2026-01-05", valor: 9 }]), 30, base), /salto/);
});

// ---------- Copia, caché y fallas, con la red simulada ----------
const original = globalThis.fetch, UN_DIA = 86_400_000;
let pedidos: string[] = [], guardado: Record<string, string> = {};
beforeEach(() => {
  pedidos = []; guardado = {};
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => guardado[k] ?? null, setItem: (k: string, v: string) => { guardado[k] = v; } } });
});
afterEach(() => { globalThis.fetch = original; });
const { alInstante, pedir } = await import("../src/copia.ts");

function copiaDe(horas: number): Copia {
  const s = panel("2026-12-18"), fechas = s.GGAL!.fechas, cod = (x: number[]) => codificar(x);
  return leerCopia({ version: 1, bajada: new Date(Date.now() - horas * 3_600_000).toISOString(), inicio: fechas[0], dias: distancias(fechas), cer: cod(fechas.map((_, i) => 100 + i)), dolar: cod(fechas.map(() => 1000)), precios: Object.fromEntries(Object.entries(s).map(([t, x]) => [t, cod(x.cierres)])) });
}
const red = (f: (url: string) => Response | Promise<Response>) => { globalThis.fetch = (async (u: string) => { pedidos.push(u); return f(u); }) as typeof fetch; };
const nunca = new AbortController().signal;
const sana = (u: string) => (u.includes("data912") ? Response.json(filas(precios(4, 303))) : Response.json({ results: [{ idVariable: u.includes("/30?") ? 30 : 4, detalle: [{ fecha: "2026-12-23", valor: u.includes("/30?") ? 400 : 1010 }] }] }));

test("una copia de menos de un día no pide nada; una vieja pide solo la empresa elegida", async () => {
  assert.deepEqual([alInstante(copiaDe(2), "GGAL").falta, alInstante(copiaDe(2), "GGAL").alDia], [false, true]);
  const c = copiaDe(30);
  assert.deepEqual([alInstante(c, "GGAL").falta, alInstante(c, "GGAL").alDia], [true, false]);
  red(sana);
  const p = await pedir(c, "GGAL", nunca);
  assert.deepEqual([p.alDia, p.serie.fechas.at(-1), p.cer.cierres.at(-1), p.dolar.cierres.at(-1)], [true, "2026-12-23", 400, 1010]);
  assert.deepEqual(pedidos.filter((u) => u.includes("data912")), ["https://data912.com/historical/stocks/GGAL"]);
  // Queda en caché un día
  const g = alInstante(c, "GGAL");
  assert.deepEqual([g.falta, g.serie.fechas.at(-1), g.serie.cierres.length], [false, "2026-12-23", 303]);
  assert.equal(alInstante(c, "ALUA").falta, true);
  guardado["precios:GGAL"] = guardado["precios:GGAL"]!.replace(/"hora":\d+/, `"hora":${Date.now() - UN_DIA - 1}`);
  assert.equal(alInstante(c, "GGAL").falta, true, "vencida");
  for (const roto of ["{", "null", '{"hora":' + Date.now() + "}"]) { guardado["precios:GGAL"] = roto; assert.equal(alInstante(c, "GGAL").falta, true); }
  assert.equal(alInstante(copiaDe(31), "GGAL").falta, true, "lo guardado no se mezcla con otra copia");
});

test("si data912 falla o contesta algo raro, queda la copia y se dice por qué", async () => {
  const c = copiaDe(30), casos: [(u: string) => Response | Promise<Response>, RegExp][] = [
    [() => { throw new TypeError("Failed to fetch"); }, /^no contestó$/], [() => new Response("", { status: 429 }), /^no contestó$/], [() => new Response("<html>"), /no se entiende/],
    [() => { throw new DOMException("x", "TimeoutError"); }, /tardó demasiado/], [() => Response.json({ error: "x" }), /desconocida/], [() => Response.json(filas(precios(9, 303))), /no coincide/],
    [() => new Response(`[${" ".repeat(2_000_001)}]`), /demasiado grande/],
  ];
  for (const [f, motivo] of casos) {
    red(f);
    const p = await pedir(c, "GGAL", nunca);
    assert.match(p.motivo!, motivo);
    assert.deepEqual([p.alDia, p.serie], [false, c.series.GGAL]);
  }
  assert.deepEqual(guardado, {}, "una falla no se guarda");
});

test("si falla solo el Banco Central, los precios igual se actualizan", async () => {
  const c = copiaDe(30);
  red((u) => (u.includes("bcra") ? new Response("", { status: 500 }) : sana(u)));
  const p = await pedir(c, "GGAL", nunca);
  assert.deepEqual([p.alDia, p.serie.fechas.at(-1), p.cer.fechas.at(-1)], [true, "2026-12-23", "2026-12-18"]);
});

test("una copia rota no se usa", () => {
  for (const v of [null, {}, { version: 2 }, { version: 1, bajada: "x", dias: [] }, { version: 1, bajada: "2026-01-01", inicio: "2026-01-01", dias: [0, 1], cer: [1], dolar: [1], precios: {} }]) assert.throws(() => leerCopia(v));
  assert.equal(aSerie(filas(precios(1))).cierres.length, 300);
});
