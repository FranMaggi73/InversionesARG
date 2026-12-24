import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { escala } from "../src/escala.ts";
import * as f from "../src/formato.ts";
import { enteros, juicioDireccion, juicioRango, type Direccion } from "../src/fiabilidad.ts";
import { separar } from "../src/grafico.ts";
import { FECHAS, HISTORICO } from "../src/historico.ts";
import { CLAVES, enlaceSeguro, HORIZONTES, InformeInvalido, lectura, leer, MAXIMO_BYTES, nombrePlazo, plazosMedidos, validar, ypfdSinCorregir } from "../src/informe.ts";

const json = (ruta: string) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), "utf8"));
const ejemplo = () => json("../src/ejemplo/resultado.json").informe;
const invalido = (v: unknown, motivo: RegExp) => assert.throws(() => validar(v), (e) => e instanceof InformeInvalido && motivo.test(e.message), String(motivo));

test("acepta el informe que escribe Python y no le cambia nada", () => assert.deepEqual(validar(ejemplo()), ejemplo()));

test("acepta la versión 1, sin inventar lo que no traía", () => {
  const d = ejemplo();
  d.version = 1;
  for (const k of ["macro", "noticias", "ventas_en_corto"]) delete d[k];
  for (const z of Object.values<Record<string, unknown>>(d.horizontes)) { delete z.ventaja; delete z.error_medio_pp; delete z.curva; delete z.fiabilidad; }
  for (const p of d.predicciones) for (const k of ["2w", "1m", "6m"]) delete p[k].rango_pct;
  const i = validar(d);
  assert.deepEqual([i.macro, i.noticias, i.ventas_en_corto, i.predicciones[0]!["2w"].rango_pct, i.horizontes["2w"].ventaja, i.horizontes["2w"].fiabilidad], [null, null, null, null, null, null]);
});

test("los plazos son los de config.py y los informes viejos muestran el que midieron", () => {
  const config = readFileSync(new URL("../../config.py", import.meta.url), "utf8");
  for (const k of CLAVES) assert.match(config, new RegExp(`'${k}': ${HORIZONTES[k]}\\b`));
  const nombres = (d: any) => Object.values(validar(d).horizontes).map(nombrePlazo);
  assert.deepEqual(nombres(ejemplo()), ["2 semanas", "1 mes", "6 meses"]);
  const viejo = ejemplo();
  viejo.horizontes["2w"].ruedas = 14; viejo.horizontes["1m"].ruedas = 30; viejo.horizontes["6m"].ruedas = 180;
  assert.deepEqual(validar(viejo), viejo);
  assert.deepEqual(nombres(viejo), ["3 semanas", "6 semanas", "9 meses"]);
  viejo.horizontes["2w"].ruedas = 30;
  invalido(viejo, /ruedas: debe ser 10/);
});

test("solo se muestran los plazos que se pudieron medir, también en informes viejos", () => {
  const d = ejemplo();
  assert.deepEqual(plazosMedidos(validar(d)), ["2w", "1m"]);
  d.version = 1;
  assert.deepEqual(plazosMedidos(validar(d)), ["2w", "1m"]);
  for (const z of Object.values<any>(d.horizontes)) z.evaluable = false;
  assert.deepEqual(plazosMedidos(validar(d)), []);
});

test("rechaza informes mal formados y explica por qué", () => {
  const casos: [(d: any) => void, RegExp][] = [
    [(d) => { d.version = 3; }, /versiones 1 y 2/], [(d) => { delete d.horizontes["1m"]; }, /falta «1m»/],
    [(d) => { d.predicciones[0].precio = "10"; }, /precio: debe ser un número/], [(d) => { d.predicciones[1].ticker = d.predicciones[0].ticker; }, /repetido/],
    [(d) => { d.datos_hasta = "2026-02-30"; }, /AAAA-MM-DD/], [(d) => { d.generado_en = "2026-01-01T10:00:00"; }, /zona horaria/],
    [(d) => { d.avisos = Array(61).fill("x"); }, /más de 60/], [(d) => { d.predicciones[0].nombre = "x".repeat(301); }, /más de 300/],
    [(d) => { d.predicciones[0]["2w"].rango_pct = { pesimista: 2, optimista: 1 }; }, /al revés/],
  ];
  for (const [romper, motivo] of casos) { const d = ejemplo(); romper(d); invalido(d, motivo); }
  for (const v of [null, [], "x", 3]) invalido(v, /objeto/);
  assert.throws(() => leer("{"), /JSON válido/);
  assert.throws(() => leer(`"${"ñ".repeat(MAXIMO_BYTES / 2)}"`), /pesa más/);
});

test("solo deja enlaces http y https", () => {
  for (const u of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "/relativo", "//x.com", ""]) assert.equal(enlaceSeguro(u), null, u);
  assert.equal(enlaceSeguro("https://example.com/a"), "https://example.com/a");
});

test("la lectura nunca da por bueno un horizonte dudoso", () => {
  const z = validar(ejemplo()).horizontes["2w"];
  const con = (modelo: number | null, mantener: number, demostrable: boolean) => lectura({ ...z, modelo: { ...z.modelo, retorno_pct: modelo },
    comprar_y_mantener: { ...z.comprar_y_mantener, retorno_pct: mantener }, ventaja: { ...z.ventaja!, demostrable } }).tipo;
  assert.deepEqual([con(1, 2, true), con(2, 2, true), con(3, 2, false), con(3, 2, true), con(null, 2, true)], ["mal", "mal", "neutra", "bien", "neutra"]);
});

test("la curva es opcional y tiene que venir completa", () => {
  const d = ejemplo(), z = d.horizontes["2w"];
  assert.equal(z.curva.modelo.at(-1), z.modelo.retorno_pct);
  assert.equal(z.curva.fechas.length, z.n_periodos + 1);
  z.curva.modelo.pop();
  invalido(d, /distinto largo/);
  delete z.curva;
  assert.equal(validar(d).horizontes["2w"].curva, null);
});

test("la fiabilidad es opcional y sus partes tienen que cerrar", () => {
  const romper = (f: (x: any) => void, motivo: RegExp) => { const d = ejemplo(); f(d.horizontes["2w"].fiabilidad); invalido(d, motivo); };
  romper((x) => { x.rango.abajo_pct += 5; }, /no suma 100/);
  romper((x) => { x.rango.adentro_pct = 180; }, /entre 0 y 100/);
  romper((x) => { x.periodos.modelo.pop(); }, /distinto largo/);
  romper((x) => { delete x.acierto_ic95_min_pct; }, /falta «acierto_ic95_min_pct»/);
  const d = ejemplo(), z = d.horizontes["2w"];
  assert.equal(z.fiabilidad.periodos.fechas.length, z.n_periodos);
  assert.ok(z.fiabilidad.acierto_ic95_min_pct <= z.modelo.accuracy_pct && z.modelo.accuracy_pct <= z.fiabilidad.acierto_ic95_max_pct);
  z.fiabilidad.rango = null;
  assert.equal(validar(d).horizontes["2w"].fiabilidad!.rango, null);
  delete z.fiabilidad;
  assert.equal(validar(d).horizontes["2w"].fiabilidad, null);
});

test("solo dice que gana o pierde si el margen entero cae de un lado", () => {
  const con = (min: number, max: number, demostrable = true): string => juicioDireccion({ modelo: 50, sube: 50, margen: null, diferencia: { pp: (min + max) / 2, min, max }, demostrable } satisfies Direccion).tipo;
  assert.deepEqual([con(1, 3), con(1, 3, false), con(-1, 3), con(-3, 0), con(-3, -1), con(0, 0)], ["bien", "neutra", "neutra", "neutra", "mal", "neutra"]);
  assert.match(juicioDireccion({ modelo: 60, sube: 50, margen: null, diferencia: null, demostrable: true }).titulo, /No se puede saber/, "sin margen no hay veredicto");
  const rango = (min: number, max: number) => juicioRango({ prometido: 80, adentro: (min + max) / 2, min, max, abajo: 0, arriba: 0 }).tipo;
  assert.deepEqual([rango(70, 79), rango(75, 85), rango(81, 90)], ["mal", "bien", "neutra"]);
  for (const x of [[9.2, 79.6, 11.3], [33.3, 33.3, 33.4], [0, 100, 0], [9.2061, 83.7416, 7.0524]]) assert.equal(enteros(x).reduce((a, b) => a + b), 100);
});

test("cada cifra histórica está publicada en RESULTADOS.md", () => {
  const texto = readFileSync(new URL("../../investigacion/RESULTADOS.md", import.meta.url), "utf8"), n = (v: number) => v.toFixed(1).replace(".", ",");
  const fila = (nombre: string) => texto.split("\n").find((l) => l.startsWith(`| ${nombre}`))!.split("|").slice(2, 4).map((x) => x.trim());
  assert.ok(texto.includes(`${FECHAS} trimestres de 2010 a 2024`));
  HISTORICO.forEach((m, i) => {
    const d = m.direccion, x = d.diferencia!;
    assert.equal(fila("Acertó si subía o bajaba")[i], `${n(d.modelo)} %`);
    assert.equal(fila('Decir siempre "sube"')[i], `${n(d.sube)} %`);
    assert.equal(fila("Diferencia (puntos)")[i], `${n(x.pp)} [${n(x.min)}; ${n(x.max)}]`);
    assert.equal(fila("Terminó debajo")[i], `${n(m.rango.abajo)} / ${n(m.rango.adentro)} / ${n(m.rango.arriba)} %`);
    assert.equal(fila("Lo mismo en 2025-2026")[i], `${n(m.reservado.abajo)} / ${n(m.reservado.adentro)} / ${n(m.reservado.arriba)} %`);
    for (const [r, cuando] of [[m.rango, "2010-2024"], [m.reservado, "reservado 2025-26"]] as const) assert.ok(texto.includes(`| ${m.ruedas} ruedas, ${cuando} |`) && texto.includes(`**${n(r.adentro)} [${n(r.min)}; ${n(r.max)}]**`), `${m.plazo} ${cuando}`);
  });
});

test("los rótulos de un lado no se pisan", () => {
  assert.deepEqual(separar([100, 110], 40), [85, 125]);
  assert.deepEqual(separar([200, 100], 40), [200, 100]);
});

test("escala: incluye el cero y usa marcas redondas", () => {
  const e = escala([-8.4, 11.7]);
  assert.deepEqual(e.ticks, [-10, -5, 0, 5, 10, 15]);
  assert.deepEqual([e.pos(-10), e.pos(15)], [0, 100]);
  assert.ok(escala([0, 0]).ticks.length > 1 && escala([5]).min === 0);
});

test("formato argentino", () => {
  assert.deepEqual([f.pct(-1.25), f.pct(0.01), f.pct(null), f.pesos(1234.5), f.dia("2026-01-14")], ["−1,3\u00a0%", "0,0\u00a0%", "sin dato", "$\u00a01.234,50", "14/01/2026"]);
  assert.equal(f.fechaHora("2026-01-15T02:30:00Z").replace(/\s/g, " "), "14/01/2026, 23:30");
});

test("avisa del split de YPFD solo en los informes que seguro lo tienen sin corregir", () => {
  const con = (cambios: object, ticker = "YPFD") => { const d = ejemplo(); d.predicciones[0].ticker = ticker; return validar({ ...d, datos_hasta: "2026-12-23", generado_en: "2026-12-24T12:00:00-03:00", ...cambios }); };
  assert.ok(ypfdSinCorregir(con({})));
  for (const x of [con({ splits_revisados: true }), con({ datos_hasta: "2026-07-31" }), con({ generado_en: "2026-12-26T12:00:00-03:00" }), con({}, "GGAL")]) assert.ok(!ypfdSinCorregir(x));
  assert.ok(!("splits_revisados" in con({})) && con({ splits_revisados: true }).splits_revisados);
});
