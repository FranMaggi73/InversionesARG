/** Las señales, la lectura directa y los antecedentes, contra casos armados a mano. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { comoViene, medir } from "../src/antecedentes.ts";
import { haceAnios } from "../src/analisis.ts";
import { sumarDias } from "../src/cuentas.ts";
import type { Cuentas } from "../src/informes.ts";
import { elPlazoFijo } from "../src/pasado.ts";
import { conMas, hojaFrente, type Fichado } from "../src/perfiles.ts";
import { de, inclina, perfil, principales, probabilidad, REFERENCIAS, titularSenales, type Lado, type Senal } from "../src/senales.ts";
import type { Serie, Series } from "../src/splits.ts";
import { valuar } from "../src/valor.ts";

const HOY = "2026-12-23", serie = (x: Record<string, number>): Serie => { const f = Object.keys(x).sort(); return { fechas: f, cierres: f.map((d) => x[d]!) }; };
const quieta = serie({ "2015-01-02": 1, [HOY]: 1 }), atras = (d: number) => sumarDias(HOY, -d), medios = { bancos: { veces: 10, patrimonio: 1 }, resto: { veces: 10, patrimonio: 1 }, cedears: { veces: 10, patrimonio: 1 } };
const mirar = (x: Partial<Parameters<typeof perfil>[0]> & { serie: Serie }) => perfil({ cer: quieta, hasta: HOY, valor: null, medios, ...x }), una = (s: Senal[], que: RegExp) => s.find((x) => que.test(x.senal));

test("viene perdiendo o ganando: 12 meses contra la inflación, y para dónde fueron los últimos 3", () => {
  const con = (hace12: number, hace3: number) => mirar({ serie: serie({ "2015-01-02": 100, [haceAnios(HOY, 1)]: hace12, [atras(91)]: hace3, [HOY]: 100 }) });
  const baja = una(con(200, 120).senales, /perdiendo/)!;
  assert.deepEqual([baja.senal, baja.lado, baja.cifra], ["Cuidado: viene perdiendo y sigue bajando", "en contra", -50]);
  assert.equal(una(con(200, 80).senales, /perdiendo/)!.senal, "Cuidado: viene perdiendo");
  assert.equal(una(con(50, 80).senales, /Viene/)!.senal, "Viene ganando y sigue subiendo");
  assert.equal(una(con(105, 100).senales, /Viene/)!.lado, "neutra");
  // Subió 50 % en pesos, pero los precios se duplicaron
  const cer = serie({ "2015-01-02": 1, [haceAnios(HOY, 1)]: 1, [HOY]: 2 });
  assert.equal(una(mirar({ cer, serie: serie({ [haceAnios(HOY, 1)]: 100, [HOY]: 150 }) }).senales, /perdiendo/)!.cifra, -25);
  assert.ok(!mirar({ serie: serie({ [atras(30)]: 1, [HOY]: 2 }) }).senales.some((x) => /Viene|5 años/.test(x.senal)), "sin un año de precios no se dice nada");
});
const cuentas = (x: Partial<Cuentas>, ganancia: number, antes: number, debe = 500): Cuentas => ({ informe: "", presentado: "2026-04-01", enlace: "", cierre: "2025-12-31", moneda: "ARS", control: { antes: 1, ahora: 1, esperado: 1, pasa: true }, porAccion: ganancia / 10, acciones: 10, banco: false, ejercicios: [{ cierre: "2024-12-31", ventas: 100, ganancia: antes, patrimonio: 400, activos: 1000, debe, deudaLarga: null, caja: null, dividendos: null }, { cierre: "2025-12-31", ventas: 105, ganancia, patrimonio: 400, activos: 1000, debe, deudaLarga: null, caja: null, dividendos: 100 }], ...x });
test("las cuentas: pérdida, caída de la ganancia, deuda, precio contra el del medio y dividendos", () => {
  const s = serie({ [HOY]: 100 }), con = (c: Cuentas, precio = 100) => mirar({ serie: s, valor: valuar(c, precio) }).senales, lados = (x: Senal[]) => Object.fromEntries(x.map((y) => [y.senal, y.lado]));
  assert.equal(lados(con(cuentas({}, -50, 100)))["Perdió plata en su último año"], "en contra");
  const cae = lados(con(cuentas({}, 50, 100, 900)));
  assert.deepEqual([cae["Su ganancia cayó fuerte"], cae["Debe mucho"], cae["Cara contra lo que gana"], cae["Cara contra lo que tiene"], cae["Reparte buenos dividendos"]], ["en contra", "en contra", "en contra", "en contra", "a favor"]);
  const bien = lados(con(cuentas({}, 200, 100, 100), 10));
  assert.deepEqual([bien["Su ganancia creció fuerte"], bien["Debe poco"], bien["Barata contra lo que gana"], bien["Vende parecido"]], ["a favor", "a favor", "a favor", "neutra"]);
  assert.equal(lados(con(cuentas({ banco: true }, 200, 100, 900)))["Deudas de un banco"], "neutra");
  assert.ok(!con(cuentas({ control: null }, 50, 100)).some((x) => /ganancia cayó|Vende/.test(x.senal)), "sin el control entre años, no se habla de cambios");
});
const falsa = (senal: string, lado: Lado, peso = 1): Senal => ({ senal, lado, peso, cifra: 1, decimales: 0, unidad: "", dato: "", periodo: "", fecha: HOY, porque: "" });
test("la lectura directa dice cuántas y no suaviza", () => {
  const c = (n: number) => Array.from({ length: n }, (_, i) => falsa(`c${i}`, "en contra")), a = (n: number) => Array.from({ length: n }, (_, i) => falsa(`a${i}`, "a favor"));
  assert.deepEqual([[...c(5), ...a(1)], [...c(1), ...a(3)], [...c(2), ...a(2)], c(1), a(2), [falsa("n", "neutra")]].map(titularSenales), ["Cuidado: 5 señales en contra y 1 a favor.", "3 señales a favor y 1 en contra.", "Está dividido: 2 señales en contra y 2 a favor.", "Cuidado: 1 señal en contra y ninguna a favor.", "2 señales a favor y ninguna en contra.", "No hay señales claras para ningún lado."]);
  assert.deepEqual(principales([...c(5), ...a(1)]).map((x) => x.senal), ["c0", "c1", "c2"]);
  assert.equal(conMas([{ nombre: "A", senales: c(3) }, { nombre: "B", senales: a(1) }, { nombre: "C", senales: c(1) }], "en contra"), "A (3), C (1)");
});

// ---------- Antecedentes ----------
/** Un precio por mes durante 20 años; `mueve` da el cambio de cada mes. */
const papel = (mueve: (mes: number) => number): Serie => { let v = 100; const x: Record<string, number> = {}; for (let i = 0; i < 240; i++) { x[`${2005 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01`] = v; v *= 1 + mueve(i); } return serie(x); };
const plana = serie({ "2005-01-01": 1, "2024-12-01": 1 });
test("cómo viene: más de 25 % en 12 meses, y los últimos 3 para el mismo lado", () => {
  assert.equal(comoViene(papel(() => -0.05), plana, "2024-12-01")!.estado, "perdiendo");
  assert.equal(comoViene(papel(() => 0.05), plana, "2024-12-01")!.estado, "ganando");
  assert.equal(comoViene(papel((i) => (i >= 236 ? 0.01 : -0.05)), plana, "2024-12-01")!.estado, null);
});
test("los antecedentes: si lo que baja sigue bajando, la diferencia es clara; si es azar, no inclina", () => {
  const tendencia: Series = Object.fromEntries(Array.from({ length: 6 }, (_, k) => [`T${k}`, papel((i) => (Math.floor((i + k * 8) / 48) % 2 ? -0.05 : 0.05))]));
  const con = medir(tendencia, plana, "2006-02-01", "2024-12-01", "2015-01-01"), baja = con.find((a) => a.estado === "perdiendo" && a.meses === 3)!;
  assert.ok(baja.claro && baja.diferencia > 50 && baja.margen[0] > 0, JSON.stringify(baja));
  assert.match(inclina(baja), /es clara/);
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, azar: Series = Object.fromEntries(Array.from({ length: 8 }, (_, k) => { const x = Array.from({ length: 240 }, () => (r() - 0.5) * 0.3); return [`A${k}`, papel((i) => x[i]!)]; }));
  const sin = medir(azar, plana, "2006-02-01", "2024-12-01", "2015-01-01");
  assert.ok(sin.length === 4 && sin.every((a) => a.casos + a.otros > 1000 && Math.abs(a.diferencia) < 15));
  assert.ok(sin.filter((a) => !a.claro).length >= 3, JSON.stringify(sin.map((a) => [a.diferencia, a.margen])));
  assert.deepEqual(medir(azar, plana, "2006-02-01", "2024-12-01", "2015-01-01"), sin, "con los mismos precios da siempre lo mismo");
  assert.deepEqual(medir({ A: papel(() => 0) }, plana, "2006-02-01", "2024-12-01"), [], "sin casos no se inventa");
});
test("la probabilidad dice los dos números, el margen, y si no inclina lo dice", () => {
  for (const cual of ["acciones", "cedears"] as const) for (const e of ["perdiendo", "ganando", null] as const) {
    const t = probabilidad(e, REFERENCIAS.antecedentes[cual], "una acción");
    assert.ok(t.length, "tiene que decir algo");
    for (const x of t) { assert.match(x, /\d+ de cada 100/); if (e) assert.match(x, /no inclina la balanza|es clara/); }
  }
  assert.match(probabilidad("perdiendo", [], "una acción")[0]!, /No hay historia suficiente/);
});
test("frente a las demás: la del medio de su grupo, la de todas y el puesto", () => {
  const f = (ticker: string, grupo: string, baja: number): Fichado => ({ nombre: ticker, ticker, rubro: "", grupo, valor: null, perfil: mirar({ serie: serie({ "2015-01-02": 100, [haceAnios(HOY, 1)]: 100, [HOY]: baja }) }) });
  const [h] = hojaFrente("A", [f("A", "x", 60), f("B", "x", 80), f("C", "x", 120), f("D", "y", 200)], false), fila = h!.filas.find((x) => /12 meses/.test(x[0] as string))!;
  assert.deepEqual(fila.slice(1), [-40, -20, 3, 0, 4, 4]);
  assert.deepEqual(de([falsa("x", "neutra")], "en contra"), []);
});
test("quiénes tienen más señales: sin esconder los empates", () => {
  const s = (n: number) => Array.from({ length: n }, () => ({ lado: "en contra" }) as Senal), uno = (nombre: string, n: number) => ({ nombre, senales: s(n) });
  assert.equal(conMas([uno("A", 5), ...Array.from({ length: 9 }, (_, i) => uno(`B${i}`, 4))], "en contra"), "A (5) y 9 más con 4");
  assert.equal(conMas(Array.from({ length: 10 }, (_, i) => uno(`B${i}`, 2)), "en contra"), "todos (2 cada uno)");
});
test("el plazo fijo se mide contra la inflación igual que los papeles", () => {
  const fechas = Array.from({ length: 800 }, (_, i) => new Date(Date.parse("2020-01-01") + i * 86_400_000).toISOString().slice(0, 10)), hasta = fechas.at(-1)!;
  const quieta = { fechas, cierres: fechas.map(() => 100) }, p = elPlazoFijo({ fechas, cierres: fechas.map(() => 36.5) }, quieta, hasta)!;
  assert.ok(Math.abs(p.seis - (1.03 ** (182 / 30) - 1)) < 1e-9);
  assert.deepEqual(p.inflacion, [0, 0]);
  assert.ok(p.tramos.every((t) => t.gano === t.veces && t.peor > 1));
  assert.equal(elPlazoFijo({ fechas: [], cierres: [] }, quieta, hasta), null);
});
test("dividendos: si puede faltar un pago, la señal sale solo cuando lo encontrado ya llega al 4 %", () => {
  const s = (porAnio: number, piso: boolean) => mirar({ serie: quieta, reparto: { desde: "2025-01-02", hasta: "2026-01-02", pagos: [{ fecha: "2025-06-02", pesos: 1, numero: "1", enlace: "x" }], total: 1, porAnio, confirmado: !piso, piso, motivo: "" } }).senales.filter((x) => /[Rr]epart/.test(x.senal)).map((x) => `${x.senal}: ${x.lado}`);
  assert.deepEqual([s(0.05, true), s(0.039, true), s(0.039, false)], [["Reparte buenos dividendos: a favor"], [], ["Reparte poco: neutra"]]);
});
