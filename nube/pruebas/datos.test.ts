/** Lo que llega de data912 y del Banco Central se revisa antes de mostrarlo. */
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { emparejar } from "../scripts/copia.ts";
import { interpretarBcra, interpretarTasa, leerCopia, VERSION, sumarCola, sumarMas, type Copia } from "../src/copia.ts";
import { codificar, distancias } from "../src/codigo.ts";
import { plazoFijo, sumarDias } from "../src/cuentas.ts";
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

test("tasa del plazo fijo: puede bajar a la mitad en meses, pero un dato de otra magnitud no se usa", () => {
  const base = { fechas: ["2026-01-02"], cierres: [30] }, r = (...v: number[]) => ({ results: [{ idVariable: 1190, detalle: v.map((valor, i) => ({ fecha: sumarDias("2026-01-05", i), valor })) }] });
  assert.deepEqual(interpretarTasa(r(14, 13), base).cierres, [30, 14, 13]);
  for (const v of [[2.1], [2100], [29, 2900], [29, 0.29, 29]]) assert.throws(() => interpretarTasa(r(...v), base), /salto/, String(v));
  assert.throws(() => interpretarTasa({ results: [{ idVariable: 12, detalle: [] }] }, base), /desconocida/);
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
  return leerCopia({ version: VERSION, bajada: new Date(Date.now() - horas * 3_600_000).toISOString(), inicio: fechas[0], dias: distancias(fechas), cer: cod(fechas.map((_, i) => 100 + i)), dolar: cod(fechas.map(() => 1000)), tasa: cod(fechas.map(() => 30)), precios: Object.fromEntries(Object.entries(s).map(([t, x]) => [t, cod(x.cierres)])) });
}
const red = (f: (url: string) => Response | Promise<Response>) => { globalThis.fetch = (async (u: string) => { pedidos.push(u); return f(u); }) as typeof fetch; };
const nunca = new AbortController().signal;
/** Número de serie y valor de cada pedido al Banco Central. */
const deBcra = (u: string, fecha: string, valores: Record<number, number>) => { const id = Number(/monetarias\/(\d+)/.exec(u)![1]); return Response.json({ results: [{ idVariable: id, detalle: [{ fecha, valor: valores[id] }] }] }); };
const sana = (u: string) => (u.includes("data912") ? Response.json(filas(precios(4, 303))) : deBcra(u, "2026-12-23", { 30: 400, 4: 1010, 1190: 25 }));

test("una copia de menos de un día no pide nada; una vieja pide solo la empresa elegida", async () => {
  assert.deepEqual([alInstante(copiaDe(2), "GGAL").falta, alInstante(copiaDe(2), "GGAL").alDia], [false, true]);
  const c = copiaDe(30);
  assert.deepEqual([alInstante(c, "GGAL").falta, alInstante(c, "GGAL").alDia], [true, false]);
  red(sana);
  const p = await pedir(c, "GGAL", nunca);
  assert.deepEqual([p.alDia, p.serie.fechas.at(-1), p.cer.cierres.at(-1), p.dolar.cierres.at(-1), p.tasa.cierres.at(-1)], [true, "2026-12-23", 400, 1010, 25]);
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

test("si falla solo la tasa, lo demás se actualiza y el plazo fijo no se inventa", async () => {
  const c = copiaDe(30), sinTasa: Copia = { ...c, tasa: { fechas: ["2026-10-01"], cierres: [30] } };
  red((u) => (u.includes("/1190?") ? new Response("", { status: 500 }) : sana(u)));
  const p = await pedir(sinTasa, "GGAL", nunca);
  assert.deepEqual([p.alDia, p.cer.cierres.at(-1), p.tasa], [true, 400, sinTasa.tasa]);
  assert.equal(plazoFijo(p.tasa, "2026-10-01", "2026-12-23"), null);
});

// ---------- El último precio de todas ----------
const { conUltimo, otraVez, pedirUltimos, revisarUltimos, ultimosGuardados } = await import("../src/ultimos.ts");
const { CONFIRMADOS } = await import("../src/splits.ts");
const { hoyAca } = await import("../src/formato.ts");
const ultimo = (c: Copia, t: string) => c.series[t]!.cierres.at(-1)!;
const vivo = (c: Copia, cambios: Record<string, unknown> = {}) => Object.keys(c.series).map((symbol) => ({ symbol, v: 0, c: symbol in cambios ? cambios[symbol] : ultimo(c, symbol) * 1.02 }));
const plano = { fechas: ["2006-01-01"], cierres: [1] };

test("precio faltante, cero, negativo, en texto o repetido: esa empresa sigue con la copia", () => {
  const c = copiaDe(30);
  for (const malo of [undefined, null, 0, -5, "5605", NaN, Infinity]) {
    const r = revisarUltimos(vivo(c, { GGAL: malo }), c, plano, HOY);
    assert.deepEqual(r.afuera, { GGAL: "sin precio" }, String(malo));
    assert.deepEqual(Object.keys(r.precios).sort(), ["ALUA", "BBAR", "CEPU", "YPFD"]);
    assert.ok(Math.abs(r.precios.ALUA! / ultimo(c, "ALUA") - 1.02) < 1e-9);
  }
  assert.deepEqual(revisarUltimos(vivo(c).filter((x) => x.symbol !== "GGAL"), c, plano, HOY).afuera, { GGAL: "sin precio" });
  assert.deepEqual(revisarUltimos([...vivo(c), { symbol: "GGAL", c: 1 }], c, plano, HOY).afuera, { GGAL: "sin precio" });
  assert.deepEqual(revisarUltimos(vivo(c), c, plano, HOY).afuera, {}, "volumen en cero antes de abrir: el precio es el último que hubo");
});

test("un salto propio no se adivina; uno de todo el mercado es inflación o una caída general", () => {
  const c = copiaDe(30);
  for (const k of [0.1, 0.5, 2, 10]) assert.deepEqual(revisarUltimos(vivo(c, { GGAL: ultimo(c, "GGAL") * k }), c, plano, HOY).afuera, { GGAL: "salto" }, `por ${k}`);
  const todas = (k: number) => vivo(c, Object.fromEntries(Object.keys(c.series).map((t) => [t, ultimo(c, t) * k])));
  for (const k of [0.5, 2]) assert.deepEqual(revisarUltimos(todas(k), c, plano, HOY).afuera, {});
  for (const k of [0.01, 10]) assert.throws(() => revisarUltimos(todas(k), c, plano, HOY), /no se parecen/);
  for (const v of [null, {}, "x", { error: 1 }]) assert.throws(() => revisarUltimos(v, c, plano, HOY), /desconocida/);
  assert.throws(() => revisarUltimos([], c, plano, HOY), /muy pocos/);
});

test("un split confirmado después de la copia se corrige; antes de su fecha o con dos explicaciones, no", () => {
  const base = copiaDe(30), split = CONFIRMADOS.find((s) => s.ticker === "YPFD")!;
  // La misma copia, pero terminada antes del split
  const n = base.series.YPFD!.fechas.findIndex((d) => d >= split.fecha), series = Object.fromEntries(Object.entries(base.series).map(([t, s]) => [t, { fechas: s.fechas.slice(0, n), cierres: s.cierres.slice(0, n) }]));
  const c: Copia = { ...base, series, hasta: series.YPFD!.fechas.at(-1)! }, v = (k: number) => vivo(c, { YPFD: ultimo(c, "YPFD") * k });
  const r = revisarUltimos(v(0.102), c, plano, HOY);
  assert.deepEqual(r.afuera, {});
  assert.ok(Math.abs(r.precios.YPFD! / ultimo(c, "YPFD") - 1.02) < 1e-9, "en la escala de la copia");
  assert.deepEqual(revisarUltimos(v(0.102), c, plano, c.hasta).afuera, { YPFD: "salto" }, "todavía no había pasado");
  assert.ok(Math.abs(revisarUltimos(v(1.02), c, plano, HOY).precios.YPFD! / ultimo(c, "YPFD") - 1.02) < 1e-9, "el día del split, antes de abrir");
  assert.deepEqual(revisarUltimos(v(0.4), c, plano, HOY).afuera, { YPFD: "salto" });
  // Un 2 a 1 con una baja de 30 %: puede ser cualquiera de las dos cosas
  const byma: Copia = { ...c, series: { ...series, BYMA: series.YPFD! }, hasta: "2025-05-20" };
  assert.deepEqual(revisarUltimos(vivo(byma, { BYMA: ultimo(byma, "BYMA") * 0.72 }), byma, plano, HOY).afuera, { BYMA: "salto" });
});

const conBanco = (lista: () => Response | Promise<Response>, dia = hoyAca()) => red((u) => (u.includes("data912") ? lista() : deBcra(u, dia, { 30: 410, 4: 1020, 1190: 26 })));

test("la lista se pide una vez, comparte el Banco Central con la empresa elegida y dura una hora", async () => {
  const c = copiaDe(30);
  conBanco(() => Response.json(vivo(c)));
  const u = await pedirUltimos(c);
  assert.ok("precios" in u);
  assert.deepEqual([u.dia, u.cer.cierres.at(-1), u.dolar.cierres.at(-1), u.tasa.cierres.at(-1)], [hoyAca(), 410, 1020, 26]);
  assert.deepEqual(ultimosGuardados(c), u);
  conBanco(() => Response.json(filas(precios(4, 303))));
  const elegida = await pedir(c, "GGAL", nunca);
  assert.deepEqual([elegida.alDia, elegida.cer.cierres.at(-1)], [true, 410]);
  assert.deepEqual(pedidos.map((x) => x.split("?")[0]!.split("/").at(-1)).sort(), ["1190", "30", "4", "GGAL", "arg_stocks"], "un pedido por serie");
  assert.equal(ultimosGuardados(copiaDe(31)), null, "no se mezcla con otra copia");
  const sano = guardado.ultimos!;
  for (const roto of ["{", "null", sano.replace(/"hora":\d+/, `"hora":${Date.now() - 3_600_001}`), sano.replace(/"lista":\[.*?\]/, '"lista":null'), sano.replace(/"lista":\[.*?\]/, '"lista":[]')]) { guardado.ultimos = roto; assert.equal(ultimosGuardados(c), null); }
});

test("las otras empresas se suman a la copia abierta y usan la misma lista, sin otro pedido", async () => {
  const c = copiaDe(30), otras = precios(7, 300, "2026-12-18"), v = { version: VERSION, bajada: new Date(c.bajada).toISOString(), precios: { LOMA: codificar(otras.cierres) }, plata: { LOMA: 5e6 } };
  c.mas.push("LOMA");
  conBanco(() => Response.json([...vivo(c), { symbol: "LOMA", c: otras.cierres.at(-1)! * 1.03 }, { symbol: "GGALD", c: 3 }]));
  const u = await pedirUltimos(c), antes = pedidos.length;
  assert.ok("precios" in u && !("LOMA" in u.precios) && !u.lista.some((x) => x.symbol === "GGALD"));
  for (const roto of [null, {}, { ...v, version: 2 }, { ...v, bajada: "2026-01-01T00:00:00Z" }, { ...v, precios: {} }, { ...v, precios: { LOMA: [1] } }]) {
    assert.throws(() => sumarMas(c, roto));
    assert.equal("LOMA" in c.series, false, "a medias no se suma nada");
  }
  sumarMas(c, v);
  assert.deepEqual([c.series.LOMA!.fechas, c.plata], [c.fechas, { LOMA: 5e6 }]);
  const x = otraVez(u, c);
  assert.ok(Math.abs(x.precios.LOMA! / ultimo(c, "LOMA") - 1.03) < 1e-3 && x.precios.GGAL === u.precios.GGAL);
  assert.deepEqual([ultimosGuardados(c), pedidos.length], [x, antes]);
});

test("lista caída, lenta o rara, o sin inflación reciente: no se usa nada y se dice por qué", async () => {
  const casos: [(c: Copia) => void, RegExp][] = [
    [() => conBanco(() => new Response("", { status: 503 })), /^data912 no contestó$/], [() => conBanco(() => { throw new DOMException("x", "TimeoutError"); }), /^data912 tardó demasiado$/],
    [() => conBanco(() => new Response("<html>")), /no se entiende/], [() => conBanco(() => Response.json([])), /muy pocos/], [() => conBanco(() => new Response(" ".repeat(200_001))), /demasiado grande/],
    [(c) => red((u) => (u.includes("bcra") ? new Response("", { status: 500 }) : Response.json(vivo(c)))), /^el Banco Central/], [() => conBanco(() => Response.json([]), sumarDias(hoyAca(), -30)), /^el Banco Central/],
  ];
  for (const [preparar, motivo] of casos) {
    // Una copia de hace meses, para que el Banco Central viejo se note
    const c = copiaDe(30 * 24), viejo: Copia = { ...c, hasta: "2026-10-01", series: c.series, cer: { fechas: ["2026-10-01"], cierres: [400] }, dolar: { fechas: ["2026-10-01"], cierres: [1000] }, tasa: { fechas: ["2026-10-01"], cierres: [30] } };
    preparar(viejo);
    const u = await pedirUltimos(viejo);
    assert.ok("motivo" in u && motivo.test(u.motivo), JSON.stringify(u).slice(0, 200));
  }
  assert.deepEqual(guardado, {}, "una falla no se guarda");
});

test("el último precio reemplaza al del mismo día y no toca la serie", () => {
  const s = { fechas: ["2026-12-22", "2026-12-23"], cierres: [10, 20] };
  assert.deepEqual(conUltimo(s, "2026-12-24", 30), { fechas: [...s.fechas, "2026-12-24"], cierres: [10, 20, 30] });
  assert.deepEqual(conUltimo(s, "2026-12-23", 30).cierres, [10, 30]);
  assert.deepEqual(s.cierres, [10, 20]);
});

// ---------- La copia al compilar: todas terminan en la misma rueda ----------
const sinUltimas = (s: Serie, n: number): Serie => ({ fechas: s.fechas.slice(0, -n), cierres: s.cierres.slice(0, -n) });
const finales = (s: Series) => [...new Set(Object.values(s).map((x) => x.fechas.at(-1)))];

test("día a medio cargar: todas terminan en la última rueda completa", () => {
  const p = panel("2026-12-24"), pareja = emparejar(p);
  assert.deepEqual([pareja.series, pareja.hasta, pareja.atrasadas, pareja.paradas], [p, "2026-12-24", [], []]);
  // A dos les falta el 24, y a una también el 23
  const r = emparejar({ ...p, GGAL: sinUltimas(p.GGAL!, 1), YPFD: sinUltimas(p.YPFD!, 2) });
  assert.deepEqual([finales(r.series), r.hasta, r.ultima, r.atrasadas, r.paradas], [["2026-12-22"], "2026-12-22", "2026-12-24", ["GGAL", "YPFD"], []]);
  assert.deepEqual(r.series.ALUA, sinUltimas(p.ALUA!, 2), "solo se saca la cola");
  // Una sola empresa cargada antes que el resto no adelanta a nadie
  assert.deepEqual(finales(emparejar({ ...panel("2026-12-23"), ALUA: p.ALUA! }).series), ["2026-12-23"]);
  // Un hueco justo en la última rueda completa: se busca la anterior
  const i = p.CEPU!.fechas.indexOf("2026-12-23"), hueco = { fechas: p.CEPU!.fechas.toSpliced(i, 1), cierres: p.CEPU!.cierres.toSpliced(i, 1) };
  assert.deepEqual(finales(emparejar({ ...p, GGAL: sinUltimas(p.GGAL!, 1), CEPU: hueco }).series), ["2026-12-22"]);
});

test("empresa suspendida: hasta 5 ruedas sin precio se la espera; con más, queda afuera y no atrasa a las demás", () => {
  const p = panel("2026-12-24");
  assert.deepEqual([emparejar({ ...p, BBAR: sinUltimas(p.BBAR!, 5) }).hasta, emparejar({ ...p, BBAR: sinUltimas(p.BBAR!, 5) }).paradas], ["2026-12-17", []]);
  const r = emparejar({ ...p, BBAR: sinUltimas(p.BBAR!, 6), GGAL: sinUltimas(p.GGAL!, 1) });
  assert.deepEqual([Object.keys(r.series), finales(r.series), r.paradas, r.atrasadas], [["ALUA", "CEPU", "GGAL", "YPFD"], ["2026-12-23"], [{ ticker: "BBAR", fecha: "2026-12-16" }], ["GGAL"]]);
  // Si no hay ninguna rueda completa, no se inventa: queda la copia anterior
  const n = p.ALUA!.fechas.length - 6, sinEsas = (par: number) => ({ fechas: p.ALUA!.fechas.filter((_, j) => j < n || j % 2 === par), cierres: p.ALUA!.cierres.filter((_, j) => j < n || j % 2 === par) });
  assert.throws(() => emparejar({ A: sinEsas(0), B: sinEsas(1) }), /ninguna.*completa/);
});

test("con la copia emparejada, lo guardado en el navegador no pierde ninguna rueda", async () => {
  const p = panel("2026-12-24"), { series, hasta } = emparejar({ ...p, GGAL: sinUltimas(p.GGAL!, 1) }), c: Copia = { ...copiaDe(30), series, hasta };
  red((u) => (u.includes("data912") ? Response.json(filas(p.GGAL!)) : deBcra(u, "2026-12-24", { 30: 400, 4: 1010, 1190: 25 })));
  const pedida = await pedir(c, "GGAL", nunca), reabierta = alInstante(c, "GGAL");
  assert.deepEqual([pedida.serie.fechas.at(-1), reabierta.falta], ["2026-12-24", false]);
  assert.deepEqual(reabierta.serie.fechas, p.GGAL!.fechas);
});

test("una copia rota no se usa", () => {
  for (const v of [null, {}, { version: 1 }, { version: VERSION, bajada: "x", dias: [] }, { version: VERSION, bajada: "2026-01-01", inicio: "2026-01-01", dias: [0, 1], cer: [1], dolar: [1], tasa: [1], precios: {} }, { version: VERSION, bajada: "2026-01-01", inicio: "2026-01-01", dias: [0, 1], cer: [1, 0], dolar: [1, 0], precios: {} }]) assert.throws(() => leerCopia(v));
  assert.equal(aSerie(filas(precios(1))).cierres.length, 300);
});
