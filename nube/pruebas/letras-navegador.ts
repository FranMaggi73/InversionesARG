/**
 * El apartado de letras en un navegador real, suelto, con las cabeceras de Firebase Hosting. La red está simulada y los
 * precios son fijos (24/12/2026). Uso: npm run test:letras. CAPTURAS=carpeta guarda imágenes; CANAL=chrome usa Chrome.
 */
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { chromium, type BrowserContextOptions, type Page } from "playwright-core";
import { build, preview } from "vite";
import { VERSION, type Crudo } from "../src/letras/precios.ts";

const RAIZ = join(import.meta.dirname, ".."), SALIDA = join(RAIZ, "node_modules/.letras"), CAPTURAS = process.env.CAPTURAS, URL_BASE = "http://127.0.0.1:4183/", configFile = join(RAIZ, "vite.config.ts");
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
await build({ root: RAIZ, configFile, logLevel: "error", build: { outDir: SALIDA, emptyOutDir: true, rollupOptions: { input: join(RAIZ, "pruebas/letras.html") } } });
const servidor = await preview({ root: RAIZ, configFile, build: { outDir: SALIDA }, preview: { port: 4183, strictPort: true }, logLevel: "error" });
const navegador = await chromium.launch({ channel: process.env.CANAL ?? "msedge" });

const PRECIOS = { T15E7: 159.18, S29E7: 109.33, S16F7: 102.3, S26F7: 104.08, S16A7: 101.85, T30A7: 144.021, T31Y7: 135.85, T30J7: 137.299, S16L7: 104.1, S31G7: 102.83, X29E7: 108.9, D15E7: 163000, M30A7: 103.39, BAS27: 96.9 };
const filas = Object.entries(PRECIOS).map(([symbol, c]) => ({ symbol, c, v: symbol === "S16L7" ? 0 : 5 }));
const COPIA: Crudo = { version: VERSION, bajada: "2026-12-24T20:00:00.000Z", filas, tasa: { fecha: "2026-12-23", valor: 21.37 }, inflacion: { fecha: "2026-11-30", valor: 1.5 } };
interface Opciones extends BrowserContextOptions { ahora?: string; vivo?: "bien" | "caido" | "roto" | "lento"; copia?: unknown; nuevas?: typeof filas; sinBanco?: boolean }
async function abrir({ ahora = "2026-12-24T21:00:00Z", vivo = "bien", copia = COPIA, nuevas = filas, sinBanco, ...contexto }: Opciones = {}) {
  const c = await navegador.newContext({ locale: "es-AR", viewport: { width: 1280, height: 900 }, ...contexto }), p = await c.newPage(), errores: string[] = [], pedidos: string[] = [], headers = { "access-control-allow-origin": "*" };
  p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errores.push(m.text()); });
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.clock.setFixedTime(new Date(ahora));
  await c.route(/assets\/datos-.*\.json/, (r) => r.fulfill({ json: copia }));
  await c.route((u) => u.origin !== new URL(URL_BASE).origin, (r) => {
    const u = r.request().url();
    pedidos.push(u);
    if (u.includes("bcra")) {
      const id = Number(/monetarias\/(\d+)/.exec(u)![1]);
      return sinBanco ? r.fulfill({ status: 500, body: "", headers }) : r.fulfill({ headers, json: { results: [{ idVariable: id, detalle: [{ fecha: id === 27 ? "2026-12-31" : ahora.slice(0, 10), valor: id === 27 ? 1.8 : 22 }] }] } });
    }
    if (vivo === "caido") return r.fulfill({ status: 503, body: "", headers });
    if (vivo === "roto") return r.fulfill({ body: "<html>", headers });
    if (vivo === "lento") return;
    return r.fulfill({ json: nuevas.filter((x) => x.symbol.startsWith("T") === u.endsWith("bonds")), headers });
  });
  await p.goto(`${URL_BASE}pruebas/letras.html`);
  await p.waitForSelector(".letras h1");
  return { c, p, errores, pedidos };
}
const texto = async (p: Page, donde: string) => (await p.innerText(donde)).replace(/[\u00a0\n]+/g, " ");
const captura = async (p: Page, nombre: string, entera = true) => { if (CAPTURAS) { await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: entera }); } };

const pruebas: Record<string, () => Promise<void>> = {
  async "se ve en teléfono y computadora, claro y oscuro, con contraste AA y sin pedir nada"() {
    await Promise.all(([["computadora", 1280, 900], ["telefono", 390, 844], ["angosto", 320, 640]] as const).flatMap(([nombre, width, height]) => (["light", "dark"] as const).map(async (colorScheme) => {
      const { c, p, errores, pedidos } = await abrir({ viewport: { width, height }, colorScheme }), tema = colorScheme === "dark" ? "oscuro" : "claro";
      await captura(p, `${nombre}-${tema}-primera`, false);
      await captura(p, `${nombre}-${tema}`);
      await p.locator("details").evaluateAll((d) => d.forEach((x) => { (x as HTMLDetailsElement).open = true; }));
      await captura(p, `${nombre}-${tema}-detalles`);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `desborde en ${nombre}`);
      const malos = await p.evaluate(() => {
        const lienzo = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
        const rgb = (color: string) => { lienzo.clearRect(0, 0, 1, 1); lienzo.fillStyle = color; lienzo.fillRect(0, 0, 1, 1); return [...lienzo.getImageData(0, 0, 1, 1).data]; };
        const luz = (v: number[]) => v.slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i]!, 0);
        const r: string[] = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t; t = w.nextNode()) {
          const e = t.parentElement!;
          if (!t.textContent!.trim() || !e.checkVisibility() || e.closest(".oculto")) continue;
          const s = getComputedStyle(e), tam = parseFloat(s.fontSize), grande = tam >= 24 || (tam >= 18.66 && Number(s.fontWeight) >= 700);
          let q: Element | null = e;
          while (q && rgb(getComputedStyle(q).backgroundColor)[3]! < 255) q = q.parentElement;
          const [a, b] = [luz(rgb(s.color)), luz(rgb(getComputedStyle(q ?? document.body).backgroundColor))].sort((x, y) => y - x) as [number, number];
          if ((a + 0.05) / (b + 0.05) < (grande ? 3 : 4.5)) r.push(`${t.textContent!.trim().slice(0, 30)}: ${((a + 0.05) / (b + 0.05)).toFixed(2)}`);
        }
        return r;
      });
      assert.deepEqual([malos, errores, pedidos], [[], [], []]);
      assert.equal(await p.locator("h1").count(), 1);
      await c.close();
    })));
  },
  async "las cifras, contra cuentas hechas aparte"() {
    const { c, p } = await abrir();
    // S29E7: 100.000 / 1,005 / 109,33 × 111,68489 = 101.645,80; plazo fijo: 100.000 × (1 + 21,37 % × 36 / 365) = 102.107,73
    assert.match(await texto(p, "h1"), /Si ponés \$ 100\.000 en esta letra, cobrás \$ 101\.646 el 29 de enero de 2027\./);
    assert.match(await texto(p, ".letras .bajada"), /\$ 1\.646, en 36 días\. Un plazo fijo por los mismos días te daría \$ 462 más\./);
    assert.match(await texto(p, ".portada .aviso"), /La comisión se lleva \$ 508 de los \$ 2\.154/);
    await p.fill("#letras-comision", "0");
    assert.match(await texto(p, "h1"), /cobrás \$ 102\.154/);
    assert.match(await texto(p, ".letras .bajada"), /casi lo mismo/);
    assert.equal(await p.locator(".portada .aviso").count(), 0);
    await p.fill("#letras-comision", "3");
    assert.match(await texto(p, ".letras .bajada"), /Es menos de lo que ponés: perderías/);
    assert.match(await texto(p, "[aria-labelledby=t-letras-inflacion]"), /pierde contra cualquier inflación/);
    await p.fill("#letras-comision", "0,5");
    await p.selectOption("#letras-cual", "S16L7");
    assert.match(await texto(p, ".estado"), /no figura con operaciones/);
    await p.selectOption("#letras-cual", "T15E7");
    assert.match(await texto(p, ".portada"), /menos de 30 días: en este caso es solo para comparar/);
    assert.deepEqual((await p.locator(".letras-tabla tbody th").allInnerTexts()).map((x) => x.slice(-5)), ["T15E7", "S29E7", "S16F7", "S26F7", "S16A7", "T30A7", "T31Y7", "T30J7", "S16L7", "S31G7"], "por fecha, no por lo que pagan");
    await c.close();
  },
  async "montos y comisiones mal escritos se avisan"() {
    const { c, p } = await abrir();
    await p.fill("#letras-monto", "hola");
    assert.match(await texto(p, "#letras-error"), /Escribí un monto.*\$ 100\.000 y 0,5 %/);
    assert.equal(await p.getAttribute("#letras-monto", "aria-invalid"), "true");
    await p.fill("#letras-monto", "250000");
    await p.fill("#letras-comision", "40");
    assert.match(await texto(p, "#letras-error"), /máxima es 5 %.*\$ 250\.000 y 5 %/);
    await p.fill("#letras-comision", "1");
    assert.equal(await p.textContent("#letras-error"), "");
    await p.locator("#letras-monto").press("Enter");
    assert.equal(await p.inputValue("#letras-monto"), "250.000");
    await c.close();
  },
  async "se usa solo con el teclado"() {
    const { c, p } = await abrir(), foco = () => p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName), orden: (string | undefined)[] = [];
    for (let i = 0; i < 5; i++) { await p.keyboard.press("Tab"); orden.push(await foco()); }
    assert.deepEqual(orden, ["letras-monto", "letras-comision", "letras-cual", "A", "SUMMARY"]);
    await p.keyboard.press("Enter");
    assert.ok(await p.locator("details").first().evaluate((d) => (d as HTMLDetailsElement).open));
    await p.focus("#letras-cual");
    await p.keyboard.press("ArrowDown");
    assert.match(await texto(p, "h1"), /16 de febrero de 2027/);
    assert.notEqual(await p.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle), "none");
    await c.close();
  },
  async "al otro día pide una vez cada lista, y no repite dentro de la hora"() {
    const nuevas = filas.map((x) => (x.symbol === "S29E7" ? { ...x, c: 109.6 } : x)).concat({ symbol: "S30S7", c: 100.4, v: 9 });
    const { c, p, errores, pedidos } = await abrir({ ahora: "2026-12-28T15:00:00Z", nuevas });
    await p.getByText("letra que esta página todavía no conoce: S30S7").waitFor();
    // 100.000 / 1,005 / 109,6 × 111,68489 = 101.395; 32 días
    assert.match(await texto(p, "h1"), /\$ 101\.395 el 16 de febrero|\$ 101\.395 el 29 de enero/);
    assert.match(await texto(p, ".estado"), /28\/12\/2026 a las 12:00/);
    assert.match(await texto(p, "[aria-labelledby=t-letras-inflacion]"), /1,8 %, la de diciembre de 2026/);
    assert.deepEqual(pedidos.map((u) => u.replace(/\?.*/, "").split("/").at(-1)).sort(), ["1190", "27", "arg_bonds", "arg_notes"]);
    await p.reload();
    await p.waitForSelector(".letras h1");
    assert.equal(pedidos.length, 4);
    assert.deepEqual(errores, []);
    await c.close();
  },
  async "si data912 falla queda la copia, con su fecha y el motivo"() {
    for (const [vivo, dice] of [["caido", /data912 no contestó/], ["roto", /contestó algo que no se entiende/]] as const) {
      const { c, p } = await abrir({ ahora: "2027-01-04T15:00:00Z", vivo });
      await p.getByRole("button", { name: "Probar de nuevo" }).waitFor();
      const e = await texto(p, ".estado");
      assert.match(e, dice);
      assert.match(e, /24\/12\/2026 a las 17:00.*con los precios de ese día.*Ojo: tienen 11 días/);
      assert.match(await texto(p, ".letras .bajada"), /^Con los precios del 24\/12\/2026, que no son de hoy/);
      if (vivo === "caido") await captura(p, "computadora-claro-sin-precios-nuevos", false);
      await c.close();
    }
    const { c, p } = await abrir({ ahora: "2026-12-28T15:00:00Z", vivo: "lento" });
    assert.match(await texto(p, ".estado"), /Buscando si hay más nuevos/);
    assert.match(await texto(p, "h1"), /cobrás/);
    await c.close();
  },
  async "sin la tasa del Banco Central no inventa el plazo fijo"() {
    const { c, p } = await abrir({ copia: { ...COPIA, tasa: null, inflacion: null } });
    assert.match(await texto(p, ".letras"), /No pudimos traer la tasa del plazo fijo/);
    assert.equal(await p.locator(".barra-h.plazo").count(), 0);
    assert.doesNotMatch(await texto(p, ".letras"), /undefined|null|NaN|false/);
    await c.close();
  },
  async "las vencidas desaparecen; si vencieron todas o la copia no se lee, lo dice"() {
    const a = await abrir({ ahora: "2027-01-20T15:00:00Z", vivo: "caido" });
    assert.equal(await a.p.locator("#letras-cual option[value=T15E7]").count(), 0);
    assert.equal(await a.p.locator("#letras-cual option").count(), 9);
    await a.c.close();
    const b = await abrir({ ahora: "2028-01-20T15:00:00Z", vivo: "caido" });
    await b.p.getByRole("button", { name: "Probar de nuevo" }).waitFor();
    assert.match(await texto(b.p, ".letras"), /No tenemos precios de letras que sigan en venta.*24\/12\/2026, y data912 no contestó/);
    await b.c.close();
    const d = await abrir({ copia: { version: 9 } });
    assert.match(await texto(d.p, ".letras"), /No pudimos abrir los precios de las letras/);
    await d.c.close();
  },
};
let fallas = 0;
await Promise.all(Object.entries(pruebas).map(async ([nombre, prueba]) => {
  try { await prueba(); console.log(`ok    ${nombre}`); } catch (e) { fallas++; console.error(`FALLA ${nombre}\n${e instanceof Error ? e.stack : e}`); }
}));
await navegador.close();
await servidor.close();
rmSync(SALIDA, { recursive: true, force: true });
console.log(`${Object.keys(pruebas).length - fallas} de ${Object.keys(pruebas).length} pruebas bien`);
process.exit(fallas ? 1 : 0);
