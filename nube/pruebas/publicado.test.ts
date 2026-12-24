/** Las cifras fijas salen de RESULTADOS.md, y el rango de la página cumple lo mismo que se publicó. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fechasDe, decodificar } from "../src/codigo.ts";
import { calibrar, lugar, peorCaida, rango, sumarDias, volatilidades } from "../src/cuentas.ts";
import { EMPRESAS, PRINCIPALES } from "../src/empresas.ts";
import { FECHAS, HISTORICO, MEDIDO_EL, PRUEBA_MAS, PRUEBA_PRINCIPALES, VARIANTES, type Prueba } from "../src/historico.ts";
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
  const seccion = texto.slice(texto.indexOf("### Las otras 25 empresas de la página"));
  for (const c of PRUEBA_MAS.coberturas) assert.ok(seccion.includes(`| ${c.plazo} | ${[c.rango, c.reciente].map((r) => `${n(r.abajo)} / ${n(r.adentro)} / ${n(r.arriba)} %`).join(" | ")} | ${c.entre[0]} a ${c.entre[1]} % |`), c.plazo);
  assert.match(MEDIDO_EL, /^\d{4}-\d{2}-\d{2}$/);
});

test("empresas, plazos y comisión son los de config.py", () => {
  const afuera = [.../EXCLUDED_TICKERS = \[(.+)\]/.exec(config)![1]!.matchAll(/'(\w+)'/g)].map((m) => m[1]!);
  const panel = Object.keys(JSON.parse(leer("../../modules/empresas.json"))).filter((t) => !afuera.includes(t));
  assert.deepEqual(PRINCIPALES.map((e) => e.ticker).sort(), panel.sort());
  assert.deepEqual([PRINCIPALES.length, EMPRESAS.length, new Set(EMPRESAS.map((e) => e.ticker)).size, PRUEBA_PRINCIPALES.empresas, PRUEBA_MAS.empresas], [16, 41, 41, 16, 25]);
  for (const m of HISTORICO) assert.match(config, new RegExp(`'${m.ruedas === 10 ? "2w" : "1m"}': ${m.ruedas}\\b`));
  assert.match(config, new RegExp(`COMISION_POR_OPERACION = ${COMISION}`));
});

// ---------- Con los precios reales de la copia ----------
const c = JSON.parse(leer("../src/copia/datos.json")), otras = JSON.parse(leer("../src/copia/mas.json")), fechas = fechasDe(c.inicio, c.dias);
const abrir = (precios: object): Series => Object.fromEntries(Object.entries<(number | null)[]>(precios as any).map(([t, x]) => {
  const v = decodificar(x), con = v.flatMap((y, i) => (y === null ? [] : [i]));
  return [t, { fechas: con.map((i) => fechas[i]!), cierres: con.map((i) => v[i]!) }];
}));
const principales = abrir(c.precios), mas = abrir(otras.precios), series: Series = { ...principales, ...mas };

/** Como el estudio: al empezar cada trimestre calibra con los tres años previos y mide el trimestre. */
function cobertura(series: Series, ruedas: number, desde: number, hasta: number) {
  let total = 0, abajo = 0, arriba = 0;
  const cada: Record<string, [adentro: number, total: number]> = {};
  for (let q = desde * 4; q < hasta * 4 + 4; q++) {
    const inicio = (x: number) => `${Math.floor(x / 4)}-${String(x % 4 * 3 + 1).padStart(2, "0")}-01`, T = inicio(q), fin = inicio(q + 1), previo = sumarDias(T, -1095);
    const vivas = Object.fromEntries(Object.entries(series).filter(([, s]) => lugar(s.fechas, T) - lugar(s.fechas, previo) >= 150));
    if (T > fechas.at(-1)!) break;
    const k = calibrar(vivas, ruedas, T);
    for (const [t, s] of Object.entries(vivas)) {
      const a = lugar(s.fechas, previo), b = lugar(s.fechas, fin), vol = volatilidades(s.cierres.slice(a, b));
      for (let i = lugar(s.fechas, T); i < b && i + ruedas < s.cierres.length; i++) {
        if (!vol[i - a] || (hasta < 2025 && s.fechas[i + ruedas]! >= "2025-01-01")) continue;
        const r = rango(vol[i - a]!, ruedas, k), cambio = s.cierres[i + ruedas]! / s.cierres[i]! - 1;
        total++;
        const x = cada[t] ??= [0, 0];
        x[1]++;
        if (cambio >= r.abajo && cambio <= r.arriba) x[0]++;
        if (cambio < r.abajo) abajo++; else if (cambio > r.arriba) arriba++;
      }
    }
  }
  return { abajo: abajo / total * 100, adentro: (total - abajo - arriba) / total * 100, arriba: arriba / total * 100, total, entre: Object.values(cada).map(([a, b]) => a / b * 100).sort((a, b) => a - b) };
}
for (const [grupo, datos, prueba] of [["las 16 principales", principales, PRUEBA_PRINCIPALES], ["las otras 25", mas, PRUEBA_MAS]] as [string, Series, Prueba][]) for (const m of prueba.coberturas) test(`el rango a ${m.plazo} de ${grupo} cumple lo mismo que se publicó`, () => {
  const vieja = cobertura(datos, m.ruedas, 2010, 2024);
  assert.deepEqual([vieja.entre[0]!, vieja.entre.at(-1)!].map((v, i) => Math.abs(v - m.entre[i]!) <= 1), [true, true], String(vieja.entre));
  assert.ok(Math.abs(vieja.adentro - 80) < 2, "8 de cada 10: si deja de cumplirse, el cálculo no se muestra");
  for (const [publicado, x, margen] of [[m.rango, vieja, 0.3], [m.reciente, cobertura(datos, m.ruedas, 2025, 2026), 1]] as const) {
    assert.ok(x.total > 5000);
    // 2025-2026 sigue creciendo con cada rueda nueva: admite un poco más
    for (const k of ["abajo", "adentro", "arriba"] as const) assert.ok(Math.abs(x[k] - publicado[k]) <= margen, `${k}: ${x[k].toFixed(2)} y ${publicado[k]}`);
    console.log(`${m.plazo}: ${n(x.abajo)} / ${n(x.adentro)} / ${n(x.arriba)}, publicado ${n(publicado.abajo)} / ${n(publicado.adentro)} / ${n(publicado.arriba)}`);
  }
});

test("todas las empresas de la copia terminan en la misma rueda", () => {
  assert.deepEqual([...new Set(Object.values(series).map((s) => s.fechas.at(-1)))], [fechas.at(-1)]);
});

test("la copia trae las 16 y las otras 25 aparte, sin el split de YPF y con la caída de agosto de 2019", () => {
  assert.deepEqual([Object.keys(principales).sort(), Object.keys(mas).sort(), c.mas, otras.bajada], [PRINCIPALES.map((e) => e.ticker).sort(), EMPRESAS.filter((e) => e.mas).map((e) => e.ticker).sort(), Object.keys(mas), c.bajada]);
  const cambio = (t: string, dia: string) => { const s = series[t]!, i = s.fechas.indexOf(dia); return s.cierres[i]! / s.cierres[i - 1]! - 1; };
  for (const [t, dia] of [["YPFD", "2026-08-03"], ["MIRG", "2026-08-03"], ["BYMA", "2025-05-26"], ["COME", "2025-08-13"], ["MORI", "2025-09-05"]] as const) assert.ok(Math.abs(cambio(t, dia)) < 0.3, `${t}: ${cambio(t, dia)}`);
  const cotizaban = Object.keys(series).filter((t) => series[t]!.fechas[0]! < "2019-08-12");
  assert.equal(cotizaban.length, 40);
  for (const t of cotizaban) assert.ok(cambio(t, "2019-08-12") < -0.1, `${t}: la página dice que ese día bajaron todas`);
  for (const s of Object.values(series)) assert.ok(!s.fechas.includes("2023-08-03") && peorCaida(s.cierres)!.cambio > -0.99);
  for (const t of Object.keys(mas)) assert.ok(otras.plata[t] > 0, t);
  assert.ok(leer("../src/copia/datos.json").length < 400_000, "la primera carga no crece con las empresas nuevas");
});
