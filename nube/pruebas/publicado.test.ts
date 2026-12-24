/** Las cifras fijas salen de RESULTADOS.md, y el rango de la página cumple lo mismo que se publicó. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fechasDe, decodificar } from "../src/codigo.ts";
import { calibrar, lugar, peorCaida, rango, sumarDias, volatilidades } from "../src/cuentas.ts";
import { EMPRESAS } from "../src/empresas.ts";
import { FECHAS, HISTORICO, MEDIDO_EL, VARIANTES } from "../src/historico.ts";
import { COMISION } from "../src/ideas.ts";
import type { Series } from "../src/splits.ts";

const leer = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8"), n = (v: number) => v.toFixed(1).replace(".", ",");
const texto = leer("../../investigacion/RESULTADOS.md"), config = leer("../../config.py");

test("cada cifra histórica está publicada en RESULTADOS.md", () => {
  const fila = (nombre: string) => texto.split("\n").find((l) => l.startsWith(`| ${nombre}`))!.split("|").slice(2, 4).map((x) => x.trim());
  assert.ok(texto.includes(`${FECHAS} trimestres de 2010 a 2024`) && texto.includes(`Se probaron ${VARIANTES} formas de mejorarlo y ninguna alcanzó`));
  HISTORICO.forEach((m, i) => {
    assert.equal(fila("Acertó si subía o bajaba")[i], `${n(m.modelo)} %`);
    assert.equal(fila('Decir siempre "sube"')[i], `${n(m.sube)} %`);
    assert.equal(fila("Diferencia (puntos)")[i], `${n(m.diferencia.pp)} [${n(m.diferencia.min)}; ${n(m.diferencia.max)}]`);
    assert.equal(fila("Terminó debajo")[i], `${n(m.rango.abajo)} / ${n(m.rango.adentro)} / ${n(m.rango.arriba)} %`);
    assert.equal(fila("Lo mismo en 2025-2026")[i], `${n(m.reciente.abajo)} / ${n(m.reciente.adentro)} / ${n(m.reciente.arriba)} %`);
  });
  assert.match(MEDIDO_EL, /^\d{4}-\d{2}-\d{2}$/);
});

test("empresas, plazos y comisión son los de config.py", () => {
  const afuera = [.../EXCLUDED_TICKERS = \[(.+)\]/.exec(config)![1]!.matchAll(/'(\w+)'/g)].map((m) => m[1]!);
  const panel = Object.keys(JSON.parse(leer("../../modules/empresas.json"))).filter((t) => !afuera.includes(t));
  assert.deepEqual(EMPRESAS.map((e) => e.ticker).sort(), panel.sort());
  assert.equal(EMPRESAS.length, 16);
  for (const m of HISTORICO) assert.match(config, new RegExp(`'${m.ruedas === 10 ? "2w" : "1m"}': ${m.ruedas}\\b`));
  assert.match(config, new RegExp(`COMISION_POR_OPERACION = ${COMISION}`));
});

// ---------- Con los precios reales de la copia ----------
const c = JSON.parse(leer("../src/copia/datos.json")), fechas = fechasDe(c.inicio, c.dias);
const series: Series = Object.fromEntries(Object.entries<(number | null)[]>(c.precios).map(([t, x]) => {
  const v = decodificar(x), con = v.flatMap((y, i) => (y === null ? [] : [i]));
  return [t, { fechas: con.map((i) => fechas[i]!), cierres: con.map((i) => v[i]!) }];
}));

/** Como el estudio: al empezar cada trimestre calibra con los tres años previos y mide el trimestre. */
function cobertura(ruedas: number, desde: number, hasta: number) {
  let total = 0, abajo = 0, arriba = 0;
  for (let q = desde * 4; q < hasta * 4 + 4; q++) {
    const inicio = (x: number) => `${Math.floor(x / 4)}-${String(x % 4 * 3 + 1).padStart(2, "0")}-01`, T = inicio(q), fin = inicio(q + 1), previo = sumarDias(T, -1095);
    const vivas = Object.fromEntries(Object.entries(series).filter(([, s]) => lugar(s.fechas, T) - lugar(s.fechas, previo) >= 150));
    if (T > fechas.at(-1)!) break;
    const k = calibrar(vivas, ruedas, T);
    for (const s of Object.values(vivas)) {
      const a = lugar(s.fechas, previo), b = lugar(s.fechas, fin), vol = volatilidades(s.cierres.slice(a, b));
      for (let i = lugar(s.fechas, T); i < b && i + ruedas < s.cierres.length; i++) {
        if (!vol[i - a] || (hasta < 2025 && s.fechas[i + ruedas]! >= "2025-01-01")) continue;
        const r = rango(vol[i - a]!, ruedas, k), cambio = s.cierres[i + ruedas]! / s.cierres[i]! - 1;
        total++;
        if (cambio < r.abajo) abajo++; else if (cambio > r.arriba) arriba++;
      }
    }
  }
  return { abajo: abajo / total * 100, adentro: (total - abajo - arriba) / total * 100, arriba: arriba / total * 100, total };
}
for (const m of HISTORICO) test(`el rango a ${m.plazo} cumple lo mismo que se publicó`, () => {
  for (const [publicado, x, margen] of [[m.rango, cobertura(m.ruedas, 2010, 2024), 0.3], [m.reciente, cobertura(m.ruedas, 2025, 2026), 1]] as const) {
    assert.ok(x.total > 5000);
    // 2025-2026 sigue creciendo con cada rueda nueva: admite un poco más
    for (const k of ["abajo", "adentro", "arriba"] as const) assert.ok(Math.abs(x[k] - publicado[k]) <= margen, `${k}: ${x[k].toFixed(2)} y ${publicado[k]}`);
    console.log(`${m.plazo}: ${n(x.abajo)} / ${n(x.adentro)} / ${n(x.arriba)}, publicado ${n(publicado.abajo)} / ${n(publicado.adentro)} / ${n(publicado.arriba)}`);
  }
});

test("todas las empresas de la copia terminan en la misma rueda", () => {
  assert.deepEqual([...new Set(Object.values(series).map((s) => s.fechas.at(-1)))], [fechas.at(-1)]);
});

test("la copia trae las 16 empresas, sin el split de YPF y con la caída de agosto de 2019", () => {
  assert.equal(Object.keys(series).length, 16);
  const cambio = (t: string, dia: string) => { const s = series[t]!, i = s.fechas.indexOf(dia); return s.cierres[i]! / s.cierres[i - 1]! - 1; };
  assert.ok(Math.abs(cambio("YPFD", "2026-08-03")) < 0.1);
  for (const t of Object.keys(series)) assert.ok(cambio(t, "2019-08-12") < -0.1, `${t}: la página dice que ese día bajaron las 16`);
  for (const s of Object.values(series)) assert.ok(!s.fechas.includes("2023-08-03") && peorCaida(s.cierres)!.cambio > -0.95);
});
