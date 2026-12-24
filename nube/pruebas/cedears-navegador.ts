/**
 * El apartado de CEDEARs en un navegador real, suelto, con las cabeceras de Firebase Hosting y toda la red simulada.
 * Precios inventados y fijos; COPIA=src/cedears/copia/datos.json usa los reales. CAPTURAS=carpeta guarda imágenes.
 * Uso: npm run copia && node pruebas/cedears-navegador.ts
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type BrowserContextOptions, type Page } from "playwright-core";
import { build, preview } from "vite";
import { CEDEARS } from "../src/cedears/lista.ts";
import { respuesta } from "../src/cedears/separar.ts";
import { codificar, distancias } from "../src/codigo.ts";
import { leerCopia, VERSION } from "../src/cedears/copia.ts";
import { esperar, peorCaida, plazoFijo, sumarDias, valorAl } from "../src/cuentas.ts";
import * as f from "../src/formato.ts";

const CONFIG = join(import.meta.dirname, "cedears.vite.ts"), CAPTURAS = process.env.CAPTURAS, BASE = "http://127.0.0.1:4183/";
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
/** Precios inventados, siempre los mismos: el dólar por una acción que sube, cae a la mitad y se recupera a su ritmo. SPY empieza en 2023. */
function inventada() {
  const fechas: string[] = [];
  for (let d = "2015-01-05"; d <= "2026-12-23"; d = sumarDias(d, 1)) if (![0, 6].includes(new Date(d).getUTCDay())) fechas.push(d);
  const anios = fechas.map((d) => (Date.parse(d) - Date.parse("2015-01-05")) / (365.25 * 86_400_000)), dolar = anios.map((a) => 12 * Math.exp(0.42 * a + 0.15 * Math.sin(a * 2)));
  return {
    version: VERSION, bajada: "2026-12-23T22:00:00.000Z", inicio: fechas[0]!, dias: distancias(fechas), cer: codificar(anios.map((a) => 4 * Math.exp(0.45 * a))), dolar: codificar(dolar), tasa: codificar(anios.map((a) => 40 + 20 * Math.sin(a))),
    precios: Object.fromEntries(CEDEARS.map(({ ticker }, k) => [ticker, codificar(anios.map((a, i) => (ticker === "SPY" && fechas[i]! < "2023-01-31" ? null : (5 + k) * dolar[i]! * Math.exp((k % 6 - 2) * 0.06 * a + 0.4 * Math.sin(a * 1.3 + k) + 0.03 * Math.sin(i * 2.7 + k)))))])),
  };
}
const cruda: any = process.env.COPIA ? JSON.parse(readFileSync(process.env.COPIA, "utf8")) : inventada(), copia = leerCopia(cruda), HASTA = copia.hasta;
await build({ configFile: CONFIG, logLevel: "error" });
const servidor = await preview({ configFile: CONFIG, preview: { port: 4183, strictPort: true }, logLevel: "error" }), navegador = await chromium.launch({ channel: process.env.CANAL ?? "msedge" });

type Vivo = "bien" | "caido" | "lento" | "roto" | "raro";
interface Opciones extends BrowserContextOptions { vivo?: Vivo; sinBanco?: boolean; horas?: number; /** Días entre la copia y hoy. */ dias?: number; cambiar?: (c: any) => void }
const DOLAR = copia.dolar.cierres.at(-1)! * 1.02;
/** Todos subieron 4 % desde la copia. `raro`: Apple dividida por diez, Coca-Cola en cero y Visa no viene. */
const lista = (modo: Vivo) => Object.entries(copia.series).filter(([t]) => modo !== "raro" || t !== "V").flatMap(([symbol, s]) => {
  const p = s.cierres.at(-1)! * 1.04, c = modo === "raro" && symbol === "AAPL" ? p / 10 : modo === "raro" && symbol === "KO" ? 0 : p;
  return [{ symbol, c, v: 1 }, { symbol: `${symbol}C`, c: p / DOLAR, v: symbol === "AAPL" ? 0 : 1 }];
});
async function abrir({ vivo = "bien", sinBanco, horas = 1, dias = 4, cambiar, ...contexto }: Opciones = {}) {
  const c = await navegador.newContext({ locale: "es-AR", viewport: { width: 1280, height: 900 }, ...contexto }), p = await c.newPage(), errores: string[] = [], pedidos: string[] = [];
  p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errores.push(m.text()); });
  p.on("pageerror", (e) => errores.push(String(e)));
  c.on("request", (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith("data:")) pedidos.push(r.url()); });
  const ahora = Date.parse(`${sumarDias(HASTA, dias)}T15:00:00Z`), x = { ...cruda, bajada: new Date(ahora - horas * 3_600_000).toISOString() }, headers = { "access-control-allow-origin": "*" };
  cambiar?.(x);
  await p.clock.setFixedTime(ahora);
  await c.route(/assets\/datos-.*\.json/, (r) => r.fulfill({ json: x }));
  await c.route((u) => u.origin !== new URL(BASE).origin, (r) => {
    const u = r.request().url(), id = Number(/monetarias\/(\d+)/.exec(u)?.[1]);
    if (id) return sinBanco ? r.fulfill({ status: 500, body: "", headers }) : r.fulfill({ json: { results: [{ idVariable: id, detalle: [1, 2, 3, 4].map((i) => ({ fecha: sumarDias(HASTA, i), valor: (id === 30 ? copia.cer : copia.tasa).cierres.at(-1)! })) }] }, headers });
    if (u !== "https://data912.com/live/arg_cedears" || vivo === "caido") return r.fulfill({ status: 503, body: "", headers });
    if (vivo === "lento") return;
    return vivo === "roto" ? r.fulfill({ body: "<html>mantenimiento</html>", headers }) : r.fulfill({ json: lista(vivo), headers });
  });
  await p.goto(`${BASE}cedears.html`);
  await p.waitForSelector("h1");
  return { c, p, errores, pedidos };
}
const limpio = (t: string) => t.replace(/[\u00a0\n]+/g, " "), texto = async (p: Page, donde: string) => limpio(await p.innerText(donde)), cifras = async (p: Page, donde: string) => (await p.locator(`${donde} .barra-h b`).allInnerTexts()).map(limpio);
const captura = async (p: Page, nombre: string, fullPage = true) => { if (CAPTURAS) { await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage }); } };
const plata = (v: number) => limpio(f.plata(v));

const pruebas: Record<string, () => Promise<void>> = {
  async "teléfono y computadora, claro y oscuro: entra, contraste AA y sin pedir nada"() {
    await Promise.all(([["computadora", 1280, 900], ["telefono", 390, 844], ["chico", 320, 640]] as const).flatMap(([nombre, width, height]) => (["light", "dark"] as const).map(async (colorScheme) => {
      const { c, p, errores, pedidos } = await abrir({ viewport: { width, height }, colorScheme }), tema = colorScheme === "dark" ? "oscuro" : "claro";
      for (const id of ["hoy", "separar", "caida", "que-es"]) assert.ok(await p.isVisible(`#cedears-${id}`), id);
      if (height > 700) assert.ok((await p.locator("h1 .b").boundingBox())!.y + 40 < height, "la respuesta entra en la primera pantalla");
      await captura(p, `${nombre}-${tema}-primera`, false);
      await captura(p, `${nombre}-${tema}`);
      await p.locator("details").evaluateAll((d) => d.forEach((x) => { (x as HTMLDetailsElement).open = true; }));
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `desplazamiento horizontal, ${nombre}`);
      await captura(p, `${nombre}-${tema}-detalles`);
      assert.deepEqual([errores, pedidos], [[], []]);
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
          const [a, b] = [luz(rgb(e instanceof SVGElement ? s.fill : s.color)), luz(rgb(getComputedStyle(q ?? document.body).backgroundColor))].sort((x, y) => y - x) as [number, number];
          if ((a + 0.05) / (b + 0.05) < (grande ? 3 : 4.5)) r.push(t.textContent!.trim().slice(0, 30));
        }
        return r;
      });
      assert.deepEqual(malos, [], `contraste, ${tema}`);
      assert.equal(await p.locator("[role=img]:not([aria-label])").count(), 0);
      assert.equal(await p.evaluate(() => new Set([...document.querySelectorAll("[id]")].map((e) => e.id)).size === document.querySelectorAll("[id]").length), true, "ids repetidos");
      await c.close();
    })));
  },
  async "cada cifra sale de los datos, en los 20, con otro monto y otra fecha"() {
    const { c, p, errores } = await abrir();
    await p.fill("#cedears-monto", "250000");
    for (const { ticker, nombre, fondo, proporcion } of CEDEARS) for (const anio of ["2023", "2025"]) {
      await p.selectOption("#cedears-cual", ticker);
      await p.selectOption("#cedears-anio", anio);
      const mes = await p.inputValue("#cedears-mes"), s = copia.series[ticker]!, x = esperar(s, copia.cer, copia.dolar, `${anio}-${mes}-01`, HASTA)!, m = 250_000, empresa = x.accion / x.dolar!;
      assert.ok((await texto(p, "h1")).includes(`${plata(m * x.accion)}.`), ticker);
      assert.deepEqual(await cifras(p, "#cedears-hoy"), [x.accion, x.inflacion, plazoFijo(copia.tasa, x.desde, x.hasta)!, x.dolar!].sort((a, b) => b - a).map((v) => plata(m * v)), ticker);
      assert.deepEqual(await cifras(p, "#cedears-separar"), [empresa, x.dolar!, x.accion].map((v) => plata(m * v)), ticker);
      assert.ok((await texto(p, "#t-cedears-separar")).endsWith(respuesta(nombre, { total: x.accion, empresa, dolar: x.dolar! })), ticker);
      assert.ok((await texto(p, "#t-cedears-caida")).includes(`quedado en ${plata(m * (1 + peorCaida(s.cierres)!.cambio))}`), ticker);
      const d = peorCaida(s.cierres.map((v, i) => v / valorAl(copia.dolar, s.fechas[i]!)!))!;
      assert.ok((await texto(p, "#cedears-caida .aviso")).includes(limpio(f.pct(-d.cambio * 100))), ticker);
      const que = await texto(p, "#cedears-que-es");
      assert.ok(que.includes(proporcion === 1 ? "equivale a" : `Hacen falta ${proporcion} CEDEARs`) && que.includes(plata(s.cierres.at(-1)!)) && que.includes("no es una empresa") === !!fondo, ticker);
      assert.doesNotMatch(await texto(p, "main"), /null|undefined|NaN|Infinity/);
    }
    assert.deepEqual(errores, []);
    await c.close();
  },
  async "copia vieja: un pedido, precio y dólar nuevos, y al volver no pide de nuevo"() {
    const { c, p, errores, pedidos } = await abrir({ horas: 30 });
    await p.locator("#cedears-hoy .estado", { hasText: "Precio que informaba data912.com" }).waitFor();
    const s = copia.series.AAPL!, x = esperar(s, copia.cer, copia.dolar, `${await p.inputValue("#cedears-anio")}-${await p.inputValue("#cedears-mes")}-01`, HASTA)!;
    assert.deepEqual(await cifras(p, "#cedears-separar"), [x.accion * 1.04 / (x.dolar! * 1.02), x.dolar! * 1.02, x.accion * 1.04].map((v) => plata(100_000 * v)));
    assert.equal(pedidos.length, 3);
    await p.reload();
    await p.locator("#cedears-hoy .estado", { hasText: "Precio que informaba" }).waitFor();
    assert.equal(pedidos.length, 3);
    assert.deepEqual(errores, []);
    await c.close();
  },
  async "si data912 o el Banco Central fallan queda la copia, se dice la fecha y se puede reintentar"() {
    await Promise.all(([["caido", /no contestó/], ["roto", /no se entiende/], ["bien", /Banco Central no mandó/]] as const).map(async ([vivo, dice]) => {
      const { c, p, pedidos } = await abrir({ vivo, horas: 24 * 20, sinBanco: vivo === "bien", dias: 12 }), estado = p.locator("#cedears-hoy .estado");
      await estado.locator("strong").waitFor();
      assert.match(await texto(p, "#cedears-hoy .estado"), dice);
      assert.ok((await texto(p, "#cedears-hoy .estado")).includes(`Precios al ${f.dia(HASTA)}`));
      const antes = pedidos.length;
      await p.getByRole("button", { name: "Probar de nuevo" }).click();
      await estado.locator("strong").waitFor();
      assert.equal(pedidos.length, antes + 3);
      await c.close();
    }));
  },
  async "data912 lento: se usa igual y a los 12 segundos lo dice"() {
    const { c, p } = await abrir({ vivo: "lento", horas: 30 });
    assert.match(await texto(p, "#cedears-hoy .estado"), /Buscando si hay más nuevos/);
    await p.selectOption("#cedears-cual", "KO");
    assert.match(await texto(p, "#t-cedears-separar"), /Coca-Cola/);
    await p.locator("#cedears-hoy .estado", { hasText: "tardó demasiado" }).waitFor({ timeout: 15_000 });
    await c.close();
  },
  async "un precio raro no se usa: ese CEDEAR sigue con la copia y lo dice"() {
    const { c, p } = await abrir({ vivo: "raro", horas: 30 });
    await p.locator("#cedears-hoy .estado", { hasText: "cambió mucho más que el de los demás" }).waitFor();
    for (const t of ["KO", "V"]) { await p.selectOption("#cedears-cual", t); assert.match(await texto(p, "#cedears-hoy .estado"), /no llegó bien/); }
    await p.selectOption("#cedears-cual", "MSFT");
    assert.match(await texto(p, "#cedears-hoy .estado"), /Precio que informaba/);
    await c.close();
  },
  async "copia ilegible y CEDEAR que falta"() {
    const a = await abrir({ cambiar: (x) => { x.version = 9; } });
    assert.match(await texto(a.p, "main"), /No pudimos abrir los precios.*Probar de nuevo/);
    await a.c.close();
    const b = await abrir({ cambiar: (x) => { x.precios = { ...x.precios }; delete x.precios.AAPL; } });
    assert.equal(await b.p.locator("#cedears-cual option").count(), 19);
    assert.deepEqual(b.errores, []);
    await b.c.close();
  },
  async "todo con el teclado, y un monto mal escrito se explica"() {
    const { c, p } = await abrir(), foco = () => p.evaluate(() => document.activeElement!.id || document.activeElement!.tagName);
    await p.locator("#cedears-monto").focus();
    const orden = [await foco()];
    for (let i = 0; i < 4; i++) { await p.keyboard.press("Tab"); orden.push(await foco()); }
    assert.deepEqual(orden, ["cedears-monto", "cedears-cual", "cedears-mes", "cedears-anio", "SUMMARY"]);
    assert.notEqual(await p.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle), "none");
    await p.keyboard.press("Enter");
    assert.ok(await p.locator("#cedears-separar details").evaluate((d) => (d as HTMLDetailsElement).open));
    await p.fill("#cedears-monto", "hola");
    assert.match(await texto(p, "#cedears-error"), /solo con números/);
    await p.fill("#cedears-monto", "50");
    assert.match(await texto(p, "#cedears-error"), /mínimo/);
    await p.fill("#cedears-monto", "9999999999");
    assert.match(await texto(p, "#cedears-error"), /máximo/);
    await c.close();
  },
};
let fallas = 0;
await Promise.all(Object.entries(pruebas).map(async ([nombre, prueba]) => {
  try { await prueba(); console.log(`ok    ${nombre}`); } catch (e) { fallas++; console.error(`FALLA ${nombre}\n${e instanceof Error ? e.stack : e}`); }
}));
await navegador.close();
await servidor.close();
console.log(`${Object.keys(pruebas).length - fallas} de ${Object.keys(pruebas).length} pruebas bien`);
process.exit(fallas ? 1 : 0);
