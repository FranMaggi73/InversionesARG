import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";

// Vite importa JSON sin atributos; Node los pide.
registerHooks({ load: (url, ctx, sig) => sig(url, url.endsWith(".json") ? { ...ctx, importAttributes: { type: "json" } } : ctx) });
import { FIREBASE } from "../src/config-firebase.ts";
const n = await import("../src/noticias.ts"), b = await import("../src/bcra.ts");
const leer = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8");

test("por el servicio externo solo pasan las direcciones de la lista", () => {
  assert.deepEqual(Object.keys(n.FEEDS).map((k) => n.direccion(k as never)), [
    "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.ambito.com%2Frss%2Fpages%2Ffinanzas.xml",
    "https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.lanacion.com.ar%2Farc%2Foutboundfeeds%2Frss%2Fcategory%2Feconomia%2F%3FoutputType%3Dxml"]);
  for (const x of ["https://api.invertironline.com/x", "https://www.ambito.com/rss/pages/finanzas.xml", "toString", "__proto__", ""]) assert.throws(() => n.direccion(x as never), /no permitida/);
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
  const r = b.interpretar({ results: [fila(1, "Reservas internacionales", 40000), fila(7, "Otra serie"), fila(30, "Coeficiente de estabilización de referencia", "x")] });
  assert.deepEqual(r, [{ nombre: "Reservas", texto: "USD 40.000 millones", fecha: "2026-01-14" }]);
  assert.throws(() => b.interpretar({}));
});

test("BCRA: mismos números de serie que el programa", () => {
  const python = leer("../../modules/data_fetcher.py");
  for (const [id, descripcion] of b.VARIABLES) {
    const nombre = new RegExp(`'(\\w+)':\\s+'${descripcion}'`).exec(python)?.[1];
    assert.match(python, new RegExp(`'${nombre}':\\s+${id},`), descripcion);
  }
});

test("la política de seguridad solo permite lo necesario", () => {
  const { hosting } = JSON.parse(leer("../firebase.json")), motor = JSON.parse(leer("../motor.json"));
  const csp: string = hosting.headers[0].headers.find((x: { key: string }) => x.key === "Content-Security-Policy").value;
  // Rutas completas, no solo dominios: la página no puede llamar a otra parte de IOL ni por error.
  const directivas = Object.fromEntries(csp.split("; ").map((d) => [d.split(" ")[0], d.split(" ").slice(1)]));
  assert.deepEqual(directivas, {
    "default-src": ["'none'"], "worker-src": ["'self'"], "style-src": ["'self'"], "font-src": ["'self'"], "img-src": ["'self'", "data:"],
    "script-src": ["'self'", "'wasm-unsafe-eval'", "https://apis.google.com/js/api.js", "https://apis.google.com/_/scs/"],
    "connect-src": ["'self'", motor.cdn, "https://api.bcra.gob.ar", "https://api.rss2json.com/v1/api.json",
      "https://api.invertironline.com/api/v2/Cotizaciones/acciones/merval/argentina", "https://api.invertironline.com/api/v2/bCBA/Titulos/",
      "https://identitytoolkit.googleapis.com/v1/", "https://securetoken.googleapis.com/v1/token", `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/`],
    "frame-src": [`https://${FIREBASE.authDomain}/__/auth/iframe`],
    "base-uri": ["'none'"], "form-action": ["'none'"], "frame-ancestors": ["'none'"],
  });
  assert.equal(hosting.headers[0].headers.find((x: { key: string }) => x.key === "Cross-Origin-Opener-Policy").value, "same-origin-allow-popups");
  assert.doesNotMatch(csp, /unsafe-inline|'unsafe-eval'|\*/);
  for (const v of Object.values<string>(JSON.parse(leer("../package.json")).devDependencies)) assert.match(v, /^\d+\.\d+\.\d+$/);
});

test("la demo no escribe HTML ni pide cuentas o tokens", () => {
  for (const a of ["dom", "vista", "antes", "entrenar", "bcra", "noticias", "main", "red", "trabajador", "corrida"]) assert.doesNotMatch(leer(`../src/${a}.ts`), /innerHTML|insertAdjacentHTML|document\.write|invertironline|password/i, a);
});
