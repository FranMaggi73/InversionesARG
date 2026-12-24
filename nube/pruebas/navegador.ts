/**
 * Abre la página compilada en un navegador real (Edge o Chrome instalado), con las mismas
 * cabeceras de seguridad que Firebase Hosting. Uso: npm run build && npm run test:navegador
 * CAPTURAS=carpeta guarda capturas. La red externa está simulada, salvo los paquetes de
 * Python, que se bajan de verdad.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";
import { preview } from "vite";

const RAIZ = join(import.meta.dirname, ".."), CAPTURAS = process.env.CAPTURAS;
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
const ejemplo = JSON.parse(readFileSync(join(RAIZ, "src/ejemplo/resultado.json"), "utf8"));
const servidor = await preview({ root: RAIZ, configFile: join(RAIZ, "vite.config.ts"), preview: { port: 4181, strictPort: true }, logLevel: "error" });
const URL_BASE = "http://127.0.0.1:4181/";
const navegador: Browser = await chromium.launch({ channel: process.env.CANAL ?? "msedge" });

const BCRA = { results: [{ idVariable: 4, descripcion: "Tipo de cambio minorista (promedio vendedor)", ultFechaInformada: "2026-01-14", ultValorInformado: 1000 },
  { idVariable: 27, descripcion: "Otra cosa", ultFechaInformada: "2026-01-14", ultValorInformado: 3 }] };
const MALA = "<img src=x onerror=\"window.pwned=1\">YPF sube &amp; baja";
const RSS = { status: "ok", items: [{ title: MALA, link: "https://example.com/nota-de-prueba", pubDate: "2026-01-15 12:00:00", description: "<script>window.pwned=1</script>" },
  { title: "Nota de prueba del mercado", link: "https://example.com/otra", pubDate: "2026-01-15 11:00:00", description: "" },
  { title: "Peligrosa", link: "javascript:window.pwned=1", pubDate: "2026-01-15 12:00:00" }] };

interface Opciones extends BrowserContextOptions { sinRed?: boolean; corrupto?: boolean }
async function abrir({ sinRed, corrupto, ...contexto }: Opciones = {}) {
  const c = await navegador.newContext({ locale: "es-AR", viewport: { width: 1280, height: 900 }, ...contexto });
  const p = await c.newPage(), errores: string[] = [], pedidos: string[] = [];
  p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errores.push(m.text()); });
  p.on("pageerror", (e) => errores.push(String(e)));
  c.on("request", (r) => pedidos.push(r.url()));
  const permitir = { "access-control-allow-origin": "*" };
  await c.route((u) => u.origin !== new URL(URL_BASE).origin, async (r) => {
    const u = r.request().url();
    if (sinRed) return r.abort();
    if (u.startsWith("https://api.bcra.gob.ar/")) return r.fulfill({ json: BCRA, headers: permitir });
    if (u.startsWith("https://api.rss2json.com/")) return r.fulfill({ json: RSS, headers: permitir });
    if (corrupto && u.includes("numpy")) return r.fulfill({ body: Buffer.from("alterado"), headers: permitir });
    return r.continue();
  });
  await p.goto(URL_BASE);
  await p.waitForSelector("#noticias .titulares, #noticias .aviso");
  return { c, p, errores, pedidos };
}
const captura = async (p: Page, nombre: string, entera = true) => { if (CAPTURAS) await p.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: entera }); };
const sinDesborde = async (p: Page) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, true, "hay desplazamiento horizontal");

const pruebas: Record<string, () => Promise<void>> = {
  async "se ve completa en teléfono y escritorio, claro y oscuro"() {
    await Promise.all([["escritorio", 1280, 900], ["telefono", 390, 844]].flatMap(([n, width, height]) => (["light", "dark"] as const).map(async (colorScheme) => {
      const { c, p, errores, pedidos } = await abrir({ viewport: { width: width as number, height: height as number }, colorScheme });
      await sinDesborde(p);
      assert.deepEqual(errores, []);
      assert.ok(!pedidos.some((u) => /motor|jsdelivr/.test(u)), "no debe bajar Python antes de tocar el botón");
      for (const id of ["antes", "evaluacion", "predicciones", "economia", "noticias"]) assert.ok(await p.isVisible(`#${id}`), id);
      assert.match(await p.innerText(".franja"), /inventados/);
      assert.equal(await p.innerText("#economia dl"), "Dólar oficial (minorista)\n$\u00a01.000,00\nal 14/01/2026");
      await captura(p, `${n}-${colorScheme === "dark" ? "oscuro" : "claro"}`);
      await c.close();
    })));
  },
  async "el interruptor muestra las cifras calculadas, antes y después"() {
    const { c, p } = await abrir();
    const cifra = (v: number) => `${v.toFixed(1).replace(".", ",")}\u00a0%`;
    assert.equal(await p.innerText("#antes .cifra >> nth=0"), cifra(ejemplo.metodo_viejo["2w"].aciertos_pct));
    await p.getByLabel("Después").check({ force: true });
    assert.equal(await p.innerText("#antes .cifra >> nth=0"), cifra(ejemplo.informe.horizontes["2w"].modelo.accuracy_pct));
    assert.equal(await p.getByLabel("6 meses").count(), 0);
    assert.doesNotMatch(await p.innerText("#evaluacion"), /6 meses|No se pudo evaluar/);
    await c.close();
  },
  async "sin internet, la demo funciona y lo explica"() {
    const { c, p } = await abrir({ sinRed: true });
    assert.equal(await p.locator("#predicciones tbody tr").count(), 8);
    assert.match(await p.innerText("#noticias"), /no se pudieron leer/);
    await p.waitForSelector("#economia .aviso");
    await p.getByRole("button", { name: "Entrenar modelo" }).click();
    await p.getByText("Falló la descarga").waitFor();
    assert.equal(await p.locator("#predicciones tbody tr").count(), 8);
    await c.close();
  },
  async "las noticias son texto, con enlaces seguros, y se piden una sola vez por hora"() {
    const { c, p, pedidos } = await abrir();
    assert.equal(await p.evaluate(() => (window as { pwned?: number }).pwned), undefined);
    assert.equal(await p.locator("#noticias img, #noticias script").count(), 0);
    assert.deepEqual(await p.locator("#noticias a").evaluateAll((a) => a.map((x) => x.getAttribute("href"))), ["https://example.com/nota-de-prueba", "https://example.com/otra"]);
    assert.match(await p.innerText("#noticias"), /YPF sube & baja[\s\S]*Menciona a YPFD/);
    await p.reload();
    await p.waitForSelector("#noticias .titulares");
    assert.deepEqual(pedidos.filter((u) => u.includes("rss2json")).length, 2);
    assert.deepEqual(Object.keys(await p.evaluate(() => ({ ...localStorage }))), ["noticias"]);
    await c.close();
  },
  async "un paquete alterado se rechaza"() {
    const { c, p } = await abrir({ corrupto: true });
    await p.getByRole("button", { name: "Entrenar modelo" }).click();
    await p.getByText("no coincidió con el esperado").waitFor({ timeout: 60_000 });
    await c.close();
  },
  async "se puede cancelar y volver a empezar"() {
    const { c, p } = await abrir();
    await p.getByRole("button", { name: "Entrenar modelo" }).click();
    await p.getByRole("button", { name: "Cancelar" }).click();
    await p.getByText("Entrenamiento cancelado").waitFor();
    assert.ok(await p.getByRole("button", { name: "Entrenar modelo" }).isEnabled());
    await c.close();
  },
  async "entrena de verdad en el navegador y coincide con la terminal"() {
    const { c, p, errores, pedidos } = await abrir({ viewport: { width: 390, height: 844 } });
    const inicio = Date.now();
    await p.getByRole("button", { name: "Entrenar modelo" }).click();
    await p.getByText(/configuración \d de 5/).waitFor({ timeout: 90_000 });
    await captura(p, "telefono-entrenando", false);
    await p.getByText("Entrenado recién en tu navegador").waitFor({ timeout: 120_000 });
    console.log(`  ${((Date.now() - inicio) / 1000).toFixed(1)} s con la descarga incluida; ${await p.innerText("#entrenar [role=status]")}`);
    assert.deepEqual(errores, []);
    const ajenos = new Set(pedidos.map((u) => new URL(u).origin));
    assert.deepEqual([...ajenos].sort(), ["http://127.0.0.1:4181", "https://api.bcra.gob.ar", "https://api.rss2json.com", "https://cdn.jsdelivr.net"]);
    const visto = Number((await p.innerText("#antes .cifra >> nth=0")).replace(/[^\d,]/g, "").replace(",", "."));
    assert.ok(Math.abs(visto - ejemplo.metodo_viejo["2w"].aciertos_pct) <= 2, `aciertos ${visto}`);
    await sinDesborde(p);
    await c.close();
  },
};

let fallas = 0;
await Promise.all(Object.entries(pruebas).map(async ([nombre, f]) => {
  try { await f(); console.log(`ok    ${nombre}`); } catch (e) { fallas++; console.error(`FALLA ${nombre}\n${e instanceof Error ? e.stack : e}`); }
}));
await navegador.close();
await servidor.close();
console.log(`${Object.keys(pruebas).length - fallas} de ${Object.keys(pruebas).length} pruebas bien`);
process.exit(fallas ? 1 : 0);
