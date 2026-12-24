import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Vite importa JSON sin atributos; Node los pide.
registerHooks({ load: (url, ctx, sig) => sig(url, url.endsWith(".json") ? { ...ctx, importAttributes: { type: "json" } } : ctx) });
const n = await import("../src/noticias.ts"), b = await import("../src/bcra.ts");
const leer = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8");

test("por el servicio externo solo pasan las direcciones de la lista", () => {
  assert.deepEqual(Object.keys(n.FEEDS).map((k) => n.direccion(k as never)), [
    "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.ambito.com%2Frss%2Fpages%2Ffinanzas.xml",
    "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.lanacion.com.ar%2Farc%2Foutboundfeeds%2Frss%2Fcategory%2Feconomia%2F%3FoutputType%3Dxml"]);
  for (const x of ["https://data912.com/historical/stocks/GGAL", "https://www.ambito.com/rss/pages/finanzas.xml", "toString", "__proto__", ""]) assert.throws(() => n.direccion(x as never), /no permitida/);
  assert.throws(() => { (n.FEEDS as Record<string, string>).otra = "https://x"; });
  assert.equal(leer("../src/noticias.ts").split("rss2json.com/v1").length, 2, "debe haber un solo uso");
});

test("reconoce empresas igual que el programa de la terminal", () => {
  for (const [clave, texto, esperado] of JSON.parse(leer("../../tests/casos_menciones.json"))) assert.equal(n.menciona(clave, texto), esperado, `${clave}: ${texto}`);
});

test("noticias: saltea lo mal formado y limita la cantidad", () => {
  const nota = { title: "Sube YPF", link: "https://example.com/1", pubDate: "2026-01-15 02:00:00", description: "" };
  const leidas = n.interpretar({ status: "ok", items: [nota, null, { ...nota, link: "javascript:x" }, { ...nota, pubDate: "ayer" }, { ...nota, title: 3 }, { ...nota, title: "x".repeat(5000) }] }, "Ámbito");
  assert.deepEqual(leidas[0], { titulo: "Sube YPF", fuente: "Ámbito", url: "https://example.com/1", fecha: "2026-01-15T02:00:00.000Z", empresas: ["YPFD"] });
  assert.deepEqual(leidas.map((x) => x.titulo.length), [8, 250]);
  assert.equal(n.interpretar({ status: "ok", items: Array(50).fill(nota) }, "x").length, 10);
  for (const v of [null, {}, { status: "error", items: [] }, { status: "ok", items: {} }]) assert.throws(() => n.interpretar(v, "x"));
});

test("BCRA: descarta un número que cambió de significado", () => {
  const fila = (idVariable: number, descripcion: string, v: unknown = 5) => ({ idVariable, descripcion, ultValorInformado: v, ultFechaInformada: "2026-01-14" });
  const r = b.interpretar({ results: [fila(4, "Tipo de cambio minorista", 1500), fila(27, "Otra serie"), fila(28, "Inflación interanual", "x")] });
  assert.deepEqual(r, [{ nombre: "Dólar oficial (minorista)", texto: "$\u00a01.500,00", fecha: "2026-01-14" }]);
  assert.throws(() => b.interpretar({}));
});

test("BCRA: mismos números de serie que el programa", () => {
  const python = leer("../../modules/data_fetcher.py");
  for (const [id, descripcion] of b.VARIABLES) {
    const nombre = new RegExp(`'(\\w+)':\\s+'${descripcion}'`).exec(python)?.[1];
    assert.match(python, new RegExp(`'${nombre}':\\s+${id},`), descripcion);
  }
});

test("solo deja enlaces http y https", () => {
  for (const u of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "/relativo", "//x.com", ""]) assert.equal(n.enlaceSeguro(u), null, u);
  assert.equal(n.enlaceSeguro("https://example.com/a"), "https://example.com/a");
});

test("la política de seguridad solo permite lo necesario", () => {
  const { hosting, emulators } = JSON.parse(leer("../firebase.json")), cabecera = (k: string): string => hosting.headers[0].headers.find((x: { key: string }) => x.key === k).value, csp = cabecera("Content-Security-Policy");
  assert.deepEqual(Object.fromEntries(csp.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)])), {
    "default-src": ["'none'"], "script-src": ["'self'"], "style-src": ["'self'"], "font-src": ["'self'"], "img-src": ["'self'", "data:"],
    "connect-src": ["'self'", "https://data912.com/historical/stocks/", "https://data912.com/historical/cedears/", "https://data912.com/historical/bonds/", "https://data912.com/live/arg_stocks", "https://data912.com/live/arg_bonds", "https://data912.com/live/arg_cedears", "https://api.bcra.gob.ar/estadisticas/v4.0/", "https://api.rss2json.com/v1/api.json"],
    "base-uri": ["'none'"], "form-action": ["'none'"], "frame-ancestors": ["'none'"],
  });
  assert.equal(cabecera("Cross-Origin-Opener-Policy"), "same-origin");
  assert.equal(emulators, undefined);
  for (const v of Object.values<string>(JSON.parse(leer("../package.json")).devDependencies)) assert.match(v, /^\d+\.\d+\.\d+$/);
});

test("no quedan cuentas, tokens ni predictor en la página, y la base niega todo", () => {
  for (const a of readdirSync(new URL("../src/", import.meta.url)).filter((x) => x.endsWith(".ts"))) assert.doesNotMatch(leer(`../src/${a}`), /innerHTML|insertAdjacentHTML|document\.write|invertironline|password|pyodide|googleapis|firestore/i, a);
  assert.deepEqual(Object.keys(JSON.parse(leer("../package.json")).devDependencies), ["@types/node", "playwright-core", "typescript", "vite"]);
  assert.deepEqual(leer("../firestore.rules").match(/allow .+;/g), ["allow read, write: if false;"]);
});
