import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { escala } from "../src/escala.ts";
import * as f from "../src/formato.ts";
import { separar } from "../src/grafico.ts";
import { CLAVES, enlaceSeguro, HORIZONTES, InformeInvalido, lectura, leer, MAXIMO_BYTES, nombrePlazo, plazosMedidos, validar } from "../src/informe.ts";

const json = (ruta: string) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), "utf8"));
const ejemplo = () => json("../src/ejemplo/resultado.json").informe;
const invalido = (v: unknown, motivo: RegExp) => assert.throws(() => validar(v), (e) => e instanceof InformeInvalido && motivo.test(e.message), String(motivo));

test("acepta el informe que escribe Python y no le cambia nada", () => assert.deepEqual(validar(ejemplo()), ejemplo()));

test("acepta la versión 1, sin inventar lo que no traía", () => {
  const d = ejemplo();
  d.version = 1;
  for (const k of ["macro", "noticias", "ventas_en_corto"]) delete d[k];
  for (const z of Object.values<Record<string, unknown>>(d.horizontes)) { delete z.ventaja; delete z.error_medio_pp; delete z.curva; }
  for (const p of d.predicciones) for (const k of ["2w", "1m", "6m"]) delete p[k].rango_pct;
  const i = validar(d);
  assert.deepEqual([i.macro, i.noticias, i.ventas_en_corto, i.predicciones[0]!["2w"].rango_pct, i.horizontes["2w"].ventaja], [null, null, null, null, null]);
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
