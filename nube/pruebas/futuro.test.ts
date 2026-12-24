/** La página, sin volver a compilar: qué precios nuevos se aceptan cuando la copia tiene meses o años. En el navegador: npm run test:futuro. */
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { bono } from "../src/bonos/condiciones.ts";
import { deHistoria, leerCopia as leerBonos, pedir, pedirHistoria as historiaBono, revisar, sinComprobar } from "../src/bonos/datos.ts";
import { leerCopia } from "../src/cedears/copia.ts";
import { deAhora, pedirHistoria, revisarNuevos } from "../src/cedears/precios.ts";
import type { Copia } from "../src/copia.ts";
import { sumarDias } from "../src/cuentas.ts";
import { avisoViejo } from "../src/formato.ts";
import type { Serie } from "../src/splits.ts";
import { pedirUltimos } from "../src/ultimos.ts";
import { copiaBonos, DOLAR, listaBonos } from "./bonos-copia.ts";
import { copiaCedears } from "./cedears-copia.ts";

const reloj = (t: TestContext, dia: string) => { t.mock.method(Date, "now", () => Date.parse(`${dia}T18:00:00Z`)); };
const red = (t: TestContext, contesta: (u: string) => unknown) => { const u: string[] = []; t.mock.method(globalThis, "fetch", async (x: string) => { u.push(x); return Response.json(contesta(x)); }); return u; };
const filas = (s: Serie) => s.fechas.map((date, i) => ({ date, o: s.cierres[i], h: s.cierres[i], l: s.cierres[i], c: s.cierres[i], v: 1 }));
/** La serie sigue `n` días más, con el precio por `k(i)`. */
const sigue = (s: Serie, n: number, k: (i: number) => number): Serie => ({ fechas: [...s.fechas, ...Array.from({ length: n }, (_, i) => sumarDias(s.fechas.at(-1)!, i + 1))], cierres: [...s.cierres, ...Array.from({ length: n }, (_, i) => s.cierres.at(-1)! * k(i))] });

test("precios viejos: se avisa con más de una semana, y dice cuánto pasó", (t) => {
  reloj(t, "2028-12-24");
  assert.equal(avisoViejo("2026-12-24"), "Estos precios son del 24/12/2026, hace 2 años. Donde dice «hoy», es ese día.");
  assert.deepEqual([avisoViejo("2028-12-17"), avisoViejo("2028-12-16") !== ""], ["", true]);
});

const C = leerCopia(copiaCedears()), D = C.dolar.cierres.at(-1)!, cer = (dia: string, k: number): Serie => ({ fechas: [...C.cer.fechas, dia], cierres: [...C.cer.cierres, C.cer.cierres.at(-1)! * k] });
const lista = (dolar: number, k = 1) => Object.entries(C.series).flatMap(([symbol, s]) => { const c = s.cierres.at(-1)! * k; return [{ symbol, c, v: 1 }, { symbol: `${symbol}C`, c: c / dolar, v: 1 }]; });
test("CEDEARs: el dólar puede subir con la inflación y con los años, pero no de golpe; después de seis meses la lista no alcanza", (t) => {
  assert.throws(() => revisarNuevos(lista(D * 3), C, cer("2027-01-10", 1), "2027-01-10"), /dólar/);
  reloj(t, "2028-12-24");
  const n = revisarNuevos(lista(D * 5, 4), C, cer("2028-12-24", 3), "2028-12-24");
  assert.ok(Math.abs(n.dolar / D - 5) < 1e-9);
  assert.deepEqual([Object.keys(n.precios).length, new Set(Object.values(n.afuera)), Object.keys(n.lista).length], [0, new Set(["vieja"]), 20]);
  assert.throws(() => revisarNuevos(lista(D * 40), C, cer("2028-12-24", 3), "2028-12-24"), /dólar/);
});
test("CEDEARs: la historia del elegido se revisa día por día, y el precio que se muestra es el que se paga", async (t) => {
  const dia = sumarDias(C.hasta, 400), s = C.series.KO!, larga = sigue(s, 400, (i) => 1 + i / 400);
  reloj(t, dia);
  const n = { hora: 0, dia, ...revisarNuevos(lista(D, 2), C, cer(dia, 1.5), dia), cer: C.cer, tasa: C.tasa };
  let responde = larga;
  const pedidos = red(t, () => filas(responde)), bien = await pedirHistoria(C, "KO");
  assert.deepEqual([pedidos, bien.serie.fechas.at(-1)], [["https://data912.com/historical/cedears/KO"], dia]);
  assert.equal(deAhora(C, "KO", n, bien)!.precio, s.cierres.at(-1)! * 2);
  // data912 ya corrigió un cambio de proporción de 1 a 10: la serie no salta, y cada uno cuesta diez veces menos
  responde = { fechas: larga.fechas, cierres: larga.cierres.map((x) => x / 10) };
  const x = deAhora(C, "KO", { ...n, lista: { KO: s.cierres.at(-1)! / 5 } }, await pedirHistoria(C, "KO"))!;
  assert.ok(Math.abs(x.precio / (s.cierres.at(-1)! / 5) - 1) < 1e-9 && Math.abs(x.serie.cierres.at(-1)! / (s.cierres.at(-1)! * 2) - 1) < 0.02);
  // Sin corregir: un salto que nadie explica no se usa
  responde = { fechas: larga.fechas, cierres: larga.cierres.map((y, i) => (i > s.fechas.length + 200 ? y / 10 : y)) };
  await assert.rejects(pedirHistoria(C, "KO"), /salto de precio sin explicación/);
  assert.equal(deAhora(C, "KO", n, null), null);
  // Dejó de negociarse hace meses: no es el precio de hoy
  assert.equal(deAhora(C, "KO", n, { serie: sigue(s, 100, () => 1), crudo: 1 }), null);
});
test("acciones: después de seis meses no se pide la lista, y se dice por qué", async (t) => {
  reloj(t, "2027-12-24");
  const pedidos = red(t, () => []), r = await pedirUltimos({ hasta: "2026-12-24" } as Copia);
  assert.ok("motivo" in r && /más de seis meses/.test(r.motivo));
  assert.equal(pedidos.length, 0);
});

const B = leerBonos(copiaBonos()), AL30 = bono("AL30"), previa = B.dolares.AL30!;
test("bonos: la historia nueva acepta los pagos y una caída de a poco, y rechaza un salto", async (t) => {
  reloj(t, sumarDias(B.hasta, 60));
  let responde = sigue(previa, 60, (i) => (i > 26 ? 0.86 : 1));
  red(t, () => filas(responde));
  const s = await historiaBono(B, AL30);
  assert.equal(s.fechas.length, previa.fechas.length + 60);
  const p = deHistoria(AL30, s, 2000)!;
  assert.deepEqual([p.dia, p.hora, Math.round(p.pesos.AL30! / 2000 * 100)], [sumarDias(B.hasta, 60), undefined, Math.round(previa.cierres.at(-1)! * 86)]);
  assert.equal(deHistoria(AL30, previa, 2000), null, "un precio de hace dos meses no es el de hoy");
  assert.equal(deHistoria(AL30, s, undefined), null);
  responde = sigue(previa, 60, (i) => (i > 40 ? 0.3 : 1));
  await assert.rejects(historiaBono(B, AL30), /salto de precio/);
});
test("bonos: el dólar puede subir más cuanto más tiempo pasa", () => {
  const con = (k: number) => listaBonos(1).map((x) => (/D$/.test(x.symbol) ? x : { ...x, c: x.c * k }));
  assert.throws(() => revisar(con(6), B, "2026-06-20"), /no coinciden/);
  assert.equal(Math.round(revisar(con(6), B, "2028-06-20").dolar), DOLAR * 6);
});
test("bonos: en los días de pago, con la copia vieja, queda el dólar para usar el último precio con fecha", async (t) => {
  reloj(t, "2028-07-11");
  red(t, () => listaBonos(1));
  const r = await pedir(B);
  assert.ok("motivo" in r && /están pagando/.test(r.motivo) && r.dolar === DOLAR);
});
test("bonos: se dice que la página no comprueba los pagos posteriores a la copia", () => {
  assert.equal(sinComprobar(AL30, B.hasta, "2026-07-01"), "");
  assert.match(sinComprobar(AL30, B.hasta, "2028-01-20"), /pagó en fecha desde junio de 2026: la página no puede comprobarlo/);
});
