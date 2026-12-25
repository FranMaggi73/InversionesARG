/**
 * El apartado de bonos en un navegador real, con las cabeceras de Firebase. Compila aparte pruebas/bonos-pagina.html.
 * Uso: npm run test:bonos. Los precios son inventados y la red está simulada: nunca le pide nada a data912.
 * COPIA=src/bonos/precios-bonos.json usa los reales, para las capturas; CAPTURAS=carpeta las guarda.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type BrowserContextOptions, type Page } from "playwright-core";
import { build, preview } from "vite";
import { bono, BONOS, peorMomento, porCobrar, total } from "../src/bonos/condiciones.ts";
import { deLaCopia, leerCopia } from "../src/bonos/datos.ts";
import { sumarDias } from "../src/cuentas.ts";
import * as f from "../src/formato.ts";
import { copiaBonos, listaBonos } from "./bonos-copia.ts";

const RAIZ = join(import.meta.dirname, ".."), SALIDA = join(RAIZ, "node_modules/.prueba-bonos"), CAPTURAS = process.env.CAPTURAS, PUERTO = 4184, BASE = `http://127.0.0.1:${PUERTO}/pruebas/bonos-pagina.html`;
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
const cruda: any = process.env.COPIA ? JSON.parse(readFileSync(process.env.COPIA, "utf8")) : copiaBonos(), copia = leerCopia(cruda), HASTA = copia.hasta;
const comun = { root: RAIZ, configFile: join(RAIZ, "vite.config.ts"), logLevel: "error" as const };
await build({ ...comun, publicDir: false, build: { outDir: SALIDA, emptyOutDir: true, rolldownOptions: { input: join(RAIZ, "pruebas/bonos-pagina.html") } } });
const servidor = await preview({ ...comun, build: { outDir: SALIDA }, preview: { port: PUERTO, strictPort: true } }), navegador = await chromium.launch({ channel: process.env.CANAL ?? "msedge" });

type Vivo = "bien" | "caido" | "roto" | "lento" | "raro";
interface Opciones extends BrowserContextOptions { vivo?: Vivo; horas?: number; ahora?: string; sinCopia?: boolean }
async function abrir({ vivo = "bien", horas = 1, ahora = `${sumarDias(HASTA, 3)}T15:00:00Z`, sinCopia, ...contexto }: Opciones = {}) {
  const c = await navegador.newContext({ locale: "es-AR", viewport: { width: 1280, height: 900 }, ...contexto }), p = await c.newPage(), errores: string[] = [], pedidos: string[] = [], estadoRed = { vivo, sinCopia };
  p.on("console", (m) => { if (["error", "warning"].includes(m.type())) errores.push(m.text()); });
  p.on("pageerror", (e) => errores.push(String(e)));
  c.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1") && !r.url().startsWith("data:")) pedidos.push(r.url()); });
  await p.clock.setFixedTime(Date.parse(ahora));
  await c.route(/precios-bonos-.*\.json/, (r) => (estadoRed.sinCopia ? r.abort() : r.fulfill({ json: { ...cruda, bajada: new Date(Date.parse(ahora) - horas * 3_600_000).toISOString() } })));
  await c.route((u) => u.protocol.startsWith("http") && u.hostname !== "127.0.0.1", (r) => {
    const headers = { "access-control-allow-origin": "*" };
    if (r.request().url() !== "https://data912.com/live/arg_bonds") return r.abort();
    if (estadoRed.vivo === "lento") return;
    if (estadoRed.vivo === "caido") return r.fulfill({ status: 503, body: "", headers });
    if (estadoRed.vivo === "roto") return r.fulfill({ body: "<html>", headers });
    return r.fulfill({ json: listaBonos(1.02).map((x) => (estadoRed.vivo === "raro" && x.symbol === "GD35" ? { ...x, c: 75 } : x)), headers });
  });
  await p.goto(BASE);
  await p.waitForSelector("#bonos-t-promesa .b, .banda");
  return { c, p, errores, pedidos, estadoRed };
}
const texto = async (p: Page, donde: string) => (await p.innerText(donde)).replace(/[\u00a0\n]+/g, " "), n = (t: string) => t.replaceAll("\u00a0", " ");
const captura = async (p: Page, nombre: string, entera = true) => { if (CAPTURAS) { await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: entera }); } };
const abrirTodo = (p: Page) => p.locator("details").evaluateAll((d) => d.forEach((x) => { (x as HTMLDetailsElement).open = true; }));
/** El gráfico se dibuja de nuevo un rato después de cada cambio, y la letra puede llegar tarde: se mide cuando ya tiene el ancho de su lugar y pasa tres cuadros sin moverse. */
const dibujado = (p: Page) => p.evaluate(async () => {
  await document.fonts.ready;
  const cuadro = () => new Promise((r) => requestAnimationFrame(r)), foto = () => {
    const l = [...document.querySelectorAll(".lienzo")];
    return l.length && l.every((x) => x.querySelector("svg")?.getAttribute("width") === String(Math.round(x.getBoundingClientRect().width))) ? JSON.stringify([...document.querySelectorAll(".lienzo svg, .lienzo text")].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, e.textContent]; })) : "";
  };
  for (let igual = 0, antes = "", desde = performance.now(); igual < 3;) {
    if (performance.now() - desde > 15_000) throw new Error("el gráfico no termina de dibujarse");
    await cuadro();
    const ahora = foto();
    igual = ahora && ahora === antes ? igual + 1 : 0;
    antes = ahora;
  }
});
const usd = (v: number) => `US$ ${v < 20 ? v.toFixed(2).replace(".", ",") : new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 }).format(v)}`;

const pruebas: Record<string, () => Promise<void>> = {
  async "teléfono y computadora, claro y oscuro: completa, sin desborde y con contraste AA"() {
    await Promise.all(([["computadora", 1280, 900], ["telefono", 390, 844], ["chico", 320, 640]] as const).flatMap(([nombre, width, height]) => (["light", "dark"] as const).map(async (colorScheme) => {
      const { c, p, errores, pedidos } = await abrir({ viewport: { width, height }, colorScheme }), cual = `${nombre}-${colorScheme === "dark" ? "oscuro" : "claro"}`;
      if (nombre !== "chico") assert.ok((await p.locator("#bonos-t-promesa").boundingBox())!.y + 90 < height, "la respuesta entra en la primera pantalla");
      await captura(p, `${cual}-primera`, false);
      await captura(p, cual);
      await abrirTodo(p);
      for (const t of ["AL30", "GD41"]) {
        await p.selectOption("#bonos-cual", t);
        await p.fill("#bonos-monto", t === "GD41" ? "1.000.000.000" : "100.000");
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${cual}: desplazamiento horizontal con ${t}`);
        const cortados = await p.evaluate(() => [...document.querySelectorAll(".bonos *")].filter((e) => !e.closest("svg, .oculto") && getComputedStyle(e).overflowX !== "auto" && !["SELECT", "INPUT", "OPTION"].includes(e.tagName) && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => `${e.tagName}.${e.className}`));
        assert.deepEqual(cortados, [], `${cual}: texto que se sale con ${t}`);
        await dibujado(p);
        assert.ok(await p.evaluate(() => { const s = document.querySelector(".lienzo svg")!.getBoundingClientRect(); return [...document.querySelectorAll(".lienzo text")].every((e) => { const r = e.getBoundingClientRect(); return r.left >= s.left - 1 && r.right <= s.right + 1; }); }), `${cual}: rótulo del gráfico cortado con ${t}`);
      }
      await captura(p, `${cual}-detalles-GD41`);
      const malos = await p.evaluate(() => {
        const lienzo = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
        const rgb = (color: string) => { lienzo.clearRect(0, 0, 1, 1); lienzo.fillStyle = color; lienzo.fillRect(0, 0, 1, 1); return [...lienzo.getImageData(0, 0, 1, 1).data]; };
        const luz = (v: number[]) => v.slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i]!, 0);
        const r: string[] = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t; t = w.nextNode()) {
          const e = t.parentElement!;
          if (!t.textContent!.trim() || !e.checkVisibility() || e.closest(".oculto, option")) continue;
          const s = getComputedStyle(e), tam = parseFloat(s.fontSize), grande = tam >= 24 || (tam >= 18.66 && Number(s.fontWeight) >= 700);
          let q: Element | null = e;
          while (q && rgb(getComputedStyle(q).backgroundColor)[3]! < 255) q = q.parentElement;
          const [a, b] = [luz(rgb(e instanceof SVGElement ? s.fill : s.color)), luz(rgb(getComputedStyle(q ?? document.body).backgroundColor))].sort((x, y) => y - x) as [number, number];
          if ((a + 0.05) / (b + 0.05) < (grande ? 3 : 4.5)) r.push(t.textContent!.trim().slice(0, 30));
        }
        return r;
      });
      assert.deepEqual([malos, errores, pedidos], [[], [], []], `${cual}: contraste, errores y pedidos`);
      assert.equal(await p.locator("[role=img]:not([aria-label])").count(), 0);
      assert.equal(await p.evaluate(() => { const v = [...document.querySelectorAll("[id]")].map((e) => e.id); return v.length - new Set(v).size; }), 0, "ids repetidos");
      await c.close();
    })));
  },
  async "cada cifra sale de los datos, en los diez bonos"() {
    const { c, p, errores } = await abrir(), precios = deLaCopia(copia), monto = 250_000;
    await p.fill("#bonos-monto", "250000");
    await abrirTodo(p);
    for (const { ticker, vence, ley } of BONOS) {
      await p.selectOption("#bonos-cual", ticker);
      const veces = monto / precios.pesos[ticker]!, faltan = porCobrar(vence, HASTA), x = peorMomento(copia.dolares[ticker]!, bono(ticker).vence)!, primero = faltan[0]!;
      assert.ok((await texto(p, "h1")).includes(`te prometen ${usd(total(faltan) * veces)}.`), ticker);
      const ficha = await texto(p, ".bonos-ficha");
      assert.ok(ficha.includes("Dólares") && ficha.includes(ley === "argentina" ? "Argentina" : "Nueva York") && ficha.includes(f.mes(faltan.at(-1)!.fecha)), ticker);
      assert.ok((await texto(p, "#bonos-t-cuando")).includes(`${f.mes(primero.fecha)}, ${usd((primero.interes + primero.capital) * veces)}.`), ticker);
      assert.equal(await p.locator(".bonos-anios li").count(), new Set(faltan.map((q) => q.fecha.slice(0, 4))).size);
      assert.equal(await p.locator("#bonos-cuando tbody tr").count(), faltan.length + 1);
      assert.ok((await texto(p, "#bonos-t-caida")).includes(n(f.plata(monto * x.queda))), ticker);
      assert.ok((await texto(p, "#bonos-caida .medida b")).includes(n(f.plata(monto * (1 - x.queda)))), ticker);
      const filas = await p.locator("#bonos-cuando tbody tr").evaluateAll((l) => l.map((r) => Number(r.lastElementChild!.textContent!.replaceAll(".", "").replace(",", "."))));
      assert.ok(Math.abs(filas.slice(0, -1).reduce((a, b) => a + b, 0) - filas.at(-1)!) < 0.005 * filas.length + 0.01, "la tabla suma lo que dice");
    }
    assert.deepEqual(errores, []);
    await c.close();
  },
  async "con la copia vieja pide una sola vez, y al volver usa lo guardado"() {
    const { c, p, pedidos } = await abrir({ horas: 30 });
    await p.waitForFunction(() => /último precio que informaba/.test(document.querySelector(".estado")!.textContent!));
    for (const t of ["GD30", "AL41"]) await p.selectOption("#bonos-cual", t);
    await p.reload();
    await p.waitForSelector("#bonos-t-promesa .b");
    assert.match(await texto(p, ".estado"), /último precio que informaba/);
    assert.deepEqual(pedidos, ["https://data912.com/live/arg_bonds"]);
    await c.close();
  },
  async "si data912 falla queda la copia, se dice por qué y se puede reintentar"() {
    await Promise.all((["caido", "roto"] as const).map(async (vivo) => {
      const { c, p, estadoRed } = await abrir({ horas: 30, vivo });
      await p.waitForSelector(".estado .enlace");
      const dice = await texto(p, ".estado");
      assert.ok(dice.includes(`al ${f.dia(HASTA)}`) && dice.includes(vivo === "caido" ? "data912 no contestó" : "data912 contestó algo que no se entiende"), dice);
      assert.match(await texto(p, "h1"), /te prometen US\$/);
      if (vivo === "caido") await captura(p, "falla-data912", false);
      estadoRed.vivo = "bien";
      await p.click(".estado .enlace");
      await p.waitForFunction(() => /último precio que informaba/.test(document.querySelector(".estado")!.textContent!));
      await c.close();
    }));
  },
  async "un bono con un precio raro sigue con el de la copia, y los demás se actualizan"() {
    const { c, p } = await abrir({ horas: 30, vivo: "raro" });
    await p.waitForFunction(() => /último precio que informaba/.test(document.querySelector(".estado")!.textContent!));
    await p.selectOption("#bonos-cual", "GD35");
    assert.match(await texto(p, ".estado"), new RegExp(`Precio del GD35 al ${f.dia(HASTA)}.*El nuevo no llegó o cambió mucho más`));
    await c.close();
  },
  async "mientras espera ya muestra la copia"() {
    const { c, p } = await abrir({ horas: 30, vivo: "lento" });
    assert.match(await texto(p, ".estado"), /Buscando si hay más nuevos/);
    assert.match(await texto(p, "h1"), /te prometen US\$/);
    await c.close();
  },
  async "en los días de pago no pide precios sin fecha y lo explica"() {
    const anio = Number(HASTA.slice(0, 4)), dia = HASTA.slice(5) < "07-01" ? `${anio}-07-08` : `${anio + 1}-01-08`;
    const { c, p, pedidos } = await abrir({ horas: 24 * 20, ahora: `${dia}T15:00:00Z` });
    await p.waitForSelector(".estado .enlace");
    assert.match(await texto(p, ".estado"), /los bonos están pagando.*La cuenta es la de quien compró ese día/);
    assert.deepEqual(pedidos, []);
    await c.close();
  },
  async "sin la copia avisa y deja reintentar"() {
    const { c, p, estadoRed } = await abrir({ sinCopia: true });
    assert.match(await texto(p, "h1"), /No pudimos abrir los precios de los bonos/);
    estadoRed.sinCopia = false;
    await p.click(".banda button");
    await p.waitForSelector("#bonos-t-promesa .b");
    await c.close();
  },
  async "con el teclado: monto, bono y detalles; un monto malo se explica"() {
    const { c, p } = await abrir();
    await p.keyboard.press("Tab");
    assert.equal(await p.evaluate(() => document.activeElement!.id), "bonos-monto");
    for (const [escribe, dice] of [["abc", /solo con números/], ["500", /El mínimo es \$ 10\.000/], ["5000000000", /El máximo es/]] as const) {
      await p.fill("#bonos-monto", escribe);
      assert.match(await texto(p, "#bonos-error"), dice);
      assert.equal(await p.getAttribute("#bonos-monto", "aria-invalid"), "true");
    }
    await p.fill("#bonos-monto", "200000");
    assert.equal(await texto(p, "#bonos-error"), "");
    await p.keyboard.press("Tab");
    assert.equal(await p.evaluate(() => document.activeElement!.id), "bonos-cual");
    await p.keyboard.press("ArrowDown");
    assert.equal(await p.inputValue("#bonos-cual"), "GD30");
    const vistos = new Set<string>();
    for (let i = 0; i < 30 && vistos.size < 5; i++) {
      await p.keyboard.press("Tab");
      const x = await p.evaluate(() => { const e = document.activeElement!; return e.tagName === "SUMMARY" ? [e.textContent!, getComputedStyle(e).outlineStyle] : null; });
      if (x) { assert.notEqual(x[1], "none", "el foco se ve"); vistos.add(x[0]!); await p.keyboard.press("Enter"); }
    }
    assert.equal(vistos.size, await p.locator("details[open]").count());
    assert.equal(vistos.size, 5);
    await c.close();
  },
};

const resultados = await Promise.all(Object.entries(pruebas).map(async ([nombre, prueba]) => {
  try { await prueba(); return `ok   ${nombre}`; } catch (e) { process.exitCode = 1; return `MAL  ${nombre}\n${e instanceof Error ? e.stack : e}`; }
}));
console.log(resultados.join("\n"));
await navegador.close();
await servidor.close();
