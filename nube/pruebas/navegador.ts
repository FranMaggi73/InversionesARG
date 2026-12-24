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

// ---------- Cada porcentaje a la vista sale de los datos ----------
const PORCENTAJE = /[+−]?\d[\d.]*(?:,\d+)?(?=\s?%)/g, sinSigno = (t: string) => t.replace(/^[+−]/, "");
/** Todos los números de un objeto, como los escribe la página: con un decimal y sin decimales. */
function escritos(v: unknown): Set<string> {
  const r = new Set<string>(), fijo = (x: number, d: number) => new Intl.NumberFormat("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(x));
  JSON.stringify(v, (_, x) => { if (typeof x === "number") { r.add(fijo(x, 1)); r.add(fijo(x, 0)); } return x; });
  return r;
}
/** Texto visible sin las marcas de las escalas, que son números redondos. */
const textoDe = (p: Page, donde: string) => p.locator(donde).evaluateAll((es) => es.map((e) => {
  const c = e.cloneNode(true) as HTMLElement;
  for (const x of c.querySelectorAll(".lienzo svg, .regla")) x.remove();
  return [c.textContent, ...[...c.querySelectorAll("[aria-label]")].map((x) => x.getAttribute("aria-label"))].join(" | ");
}).join(" | "));

interface Opciones extends BrowserContextOptions { notas?: number; sinRed?: boolean; corrupto?: boolean }
async function abrir({ notas, sinRed, corrupto, ...contexto }: Opciones = {}) {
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
    if (u.startsWith("https://api.rss2json.com/")) return r.fulfill({ json: notas ? { status: "ok", items: Array.from({ length: notas }, (_, i) => ({ title: `Nota ${i}`, link: `https://example.com/${i}`, pubDate: `2026-01-15 0${i}:00:00`, description: "" })) } : RSS, headers: permitir });
    if (corrupto && u.includes("numpy")) return r.fulfill({ body: Buffer.from("alterado"), headers: permitir });
    return r.continue();
  });
  await p.goto(URL_BASE);
  await p.waitForSelector("#noticias .titulares, #noticias .banda");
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
      for (const id of ["resultado", "fiabilidad", "entrenar", "predicciones", "historico", "correccion", "economia", "noticias"]) assert.ok(await p.isVisible(`#${id}`), id);
      assert.match(await p.innerText("#resultado .origen"), /Datos de ejemplo, con empresas inventadas/);
      assert.equal(await p.locator("#predicciones .pizarra tbody tr:visible").count(), n === "telefono" ? 4 : 8);
      assert.deepEqual(await p.evaluate(async () => { await document.fonts.ready; return [...document.fonts].filter((x) => x.status === "loaded").map((x) => x.family).sort(); }), ["Asap", "Saira"], "las letras son propias");
      assert.equal(await p.innerText("#economia dl"), "Dólar oficial (minorista)\nal 14/01/2026\n$\u00a01.000,00");
      await captura(p, `${n}-${colorScheme === "dark" ? "oscuro" : "claro"}`);
      await c.close();
    })));
  },
  async "el plazo cambia el titular, el gráfico y la tabla, y se llega con el teclado"() {
    const { c, p } = await abrir();
    const cifra = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1).replace(".", ",")}\u00a0%`, z = ejemplo.informe.horizontes;
    const titulo = (k: string) => z[k].modelo.retorno_pct > z[k].comprar_y_mantener.retorno_pct ? /El modelo ganó\.[\s\S]*Pudo ser suerte/ : /El modelo perdió\.[\s\S]*Y te lo decimos/;
    for (const [k, texto] of [["2w", "2 semanas"], ["1m", "1 mes"]] as const) {
      await p.locator("#resultado").getByLabel(texto).check({ force: true });
      assert.match(await p.innerText("h1:visible"), titulo(k));
      assert.equal(await p.innerText("#resultado .fin.modelo b"), cifra(z[k].modelo.retorno_pct));
      assert.equal(await p.innerText("#resultado .fin.mantener b"), cifra(z[k].comprar_y_mantener.retorno_pct));
      assert.ok(await p.locator("#predicciones").getByLabel(texto).isChecked(), "los dos selectores van juntos");
    }
    await p.locator("#resultado .lienzo").focus();
    await p.keyboard.press("ArrowRight");
    assert.match(await p.innerText("#resultado .globo"), /Modelo 0,0/);
    assert.equal(await p.getByText(/6 meses|No se pudo evaluar/).filter({ visible: true }).count(), 0);
    for (const s of ["Ver la prueba completa", "Qué supone la prueba"]) await p.getByText(s).click();
    assert.match(await p.innerText("#predicciones .detalles"), /Peor caída[\s\S]*No se midió el plazo de 6 meses/);
    assert.match((await p.getAttribute("#correccion .pendiente", "aria-label"))!, new RegExp(`1 mes: antes ${ejemplo.metodo_viejo["1m"].aciertos_pct.toFixed(1).replace(".", ",")}`));
    await c.close();
  },
  async "cada porcentaje a la vista sale del informe y nunca va sin su referencia"() {
    const { c, p } = await abrir(), z = ejemplo.informe.horizontes;
    for (const [k, texto] of [["2w", "2 semanas"], ["1m", "1 mes"]] as const) {
      await p.locator("#fiabilidad").getByLabel(texto, { exact: true }).check({ force: true });
      const valen = escritos([z[k], ejemplo.informe.predicciones.map((x: any) => x[k]), ejemplo.informe.comision_por_lado_pct]);
      valen.add("95"); // el nivel del intervalo de confianza, que solo se nombra en el detalle
      const vistos = (await textoDe(p, "#resultado, #fiabilidad, #predicciones")).match(PORCENTAJE)!;
      assert.ok(vistos.length > 25, `solo ${vistos.length} porcentajes`);
      assert.deepEqual(vistos.filter((t) => !valen.has(sinSigno(t))), [], `a ${texto}, porcentajes que no están en el informe`);
      const con1 = (v: number) => `${v.toFixed(1).replace(".", ",")}\u00a0%`;
      assert.deepEqual(await p.locator("#fiabilidad .medida b").allInnerTexts(), [con1(z[k].modelo.accuracy_pct), con1(z[k].siempre_sube_accuracy_pct)], "el acierto va con su referencia");
      assert.match(await p.innerText("#fiabilidad .medida.modelo"), /Acertó si subía o bajaba el[\s\S]*de las veces[\s\S]*Margen de error/);
      const puntos = [z[k].ventaja.pp, z[k].ventaja.ic95_min_pp, z[k].ventaja.ic95_max_pp].map((v: number) => v.toFixed(1).replace("-", "−").replace(".", ","));
      for (const x of puntos) assert.ok((await p.innerText("#fiabilidad .lectura")).includes(x.replace(/^−0,0$/, "0,0")), x);
      const reparto = (await p.locator("#fiabilidad .medicion .numeros b").allInnerTexts()).map(Number), r = z[k].fiabilidad.rango;
      assert.equal(reparto.reduce((a, b) => a + b), 100);
      reparto.forEach((v, i) => assert.ok(Math.abs(v - [r.abajo_pct, r.adentro_pct, r.arriba_pct][i]!) < 1));
      assert.equal(await p.locator("#fiabilidad .periodos rect").count(), z[k].fiabilidad.periodos.fechas.length);
    }
    await c.close();
  },
  async "lo inventado y lo real no se mezclan"() {
    const { c, p } = await abrir(), historico = () => p.innerText("#historico"), antes = await historico();
    for (const donde of ["#fiabilidad", "#predicciones"]) assert.equal(await p.innerText(`${donde} .sello`), "Empresas inventadas");
    assert.equal(await p.innerText("#historico .sello"), "Precios reales");
    assert.match(antes, /de 2010 a 2024[\s\S]*medición fija, hecha el 24\/12\/2026/);
    await p.locator("#fiabilidad").getByLabel("1 mes", { exact: true }).check({ force: true });
    assert.equal(await historico(), antes, "la medición histórica no depende del plazo elegido");
    const publicado = readFileSync(join(RAIZ, "../investigacion/RESULTADOS.md"), "utf8"), vistos = (await textoDe(p, "#historico")).match(PORCENTAJE)!;
    assert.ok(vistos.length >= 6);
    assert.deepEqual(vistos.filter((t) => !publicado.includes(sinSigno(t))), []);
    assert.equal(await p.locator("#fiabilidad [role=img]:not([aria-label]), #historico [role=img]:not([aria-label])").count(), 0, "cada gráfico tiene texto alternativo");
    await c.close();
  },
  async "en el teléfono se despliegan las empresas y las noticias"() {
    const { c, p } = await abrir({ viewport: { width: 390, height: 844 }, notas: 9 });
    await p.getByRole("button", { name: "Ver las 8 empresas" }).click();
    assert.equal(await p.locator("#predicciones .pizarra tbody tr:visible").count(), 8);
    assert.equal(await p.locator("#noticias .titulares li").count(), 4);
    await p.getByRole("button", { name: "Ver 5 más" }).click();
    assert.equal(await p.locator("#noticias .titulares li").count(), 9);
    await p.getByRole("button", { name: "Ver menos" }).click();
    assert.equal(await p.locator("#noticias .titulares li").count(), 4);
    await sinDesborde(p);
    await c.close();
  },
  async "sin internet, la demo funciona y lo explica"() {
    const { c, p } = await abrir({ sinRed: true });
    assert.equal(await p.locator("#predicciones .pizarra tbody tr").count(), 8);
    assert.match(await p.innerText("#noticias"), /no se pudieron leer/);
    await p.waitForSelector("#economia .banda");
    await p.locator("#noticias").getByRole("button", { name: "Probar de nuevo" }).click();
    await p.waitForSelector("#noticias .banda");
    await p.getByRole("button", { name: "Entrenar el modelo" }).click();
    await p.getByText("Falló la descarga").waitFor();
    assert.equal(await p.locator("#predicciones .pizarra tbody tr").count(), 8);
    await c.close();
  },
  async "las noticias son texto, con enlaces seguros, y se piden una sola vez por hora"() {
    const { c, p, pedidos } = await abrir();
    assert.equal(await p.evaluate(() => (window as { pwned?: number }).pwned), undefined);
    assert.equal(await p.locator("#noticias img, #noticias script").count(), 0);
    assert.deepEqual(await p.locator("#noticias a").evaluateAll((a) => a.map((x) => x.getAttribute("href"))), ["https://example.com/nota-de-prueba", "https://example.com/otra"]);
    assert.match(await p.textContent("#noticias") ?? "", /YPF sube & baja[\s\S]*Menciona a YPFD/);
    await p.reload();
    await p.waitForSelector("#noticias .titulares");
    assert.deepEqual(pedidos.filter((u) => u.includes("rss2json")).length, 2);
    assert.deepEqual(Object.keys(await p.evaluate(() => ({ ...localStorage }))), ["noticias"]);
    await c.close();
  },
  async "un paquete alterado se rechaza"() {
    const { c, p } = await abrir({ corrupto: true });
    await p.getByRole("button", { name: "Entrenar el modelo" }).click();
    await p.getByText("no coincidió con el esperado").waitFor({ timeout: 60_000 });
    await c.close();
  },
  async "se puede cancelar y volver a empezar"() {
    const { c, p } = await abrir();
    await p.getByRole("button", { name: "Entrenar el modelo" }).click();
    await p.getByRole("button", { name: "Cancelar" }).click();
    await p.getByText("Entrenamiento cancelado").waitFor();
    assert.ok(await p.getByRole("button", { name: "Entrenar el modelo" }).isEnabled());
    await c.close();
  },
  async "entrena de verdad en el navegador y coincide con la terminal"() {
    const { c, p, errores, pedidos } = await abrir({ viewport: { width: 390, height: 844 } });
    const inicio = Date.now();
    await p.getByRole("button", { name: "Entrenar el modelo" }).click();
    await p.getByText(/configuración \d de 5/).waitFor({ timeout: 90_000 });
    await captura(p, "telefono-entrenando", false);
    await p.getByText("Entrenado recién en tu navegador").waitFor({ timeout: 120_000 });
    console.log(`  ${((Date.now() - inicio) / 1000).toFixed(1)} s con la descarga incluida; ${await p.innerText("#entrenar [role=status]")}`);
    assert.deepEqual(errores, []);
    const ajenos = new Set(pedidos.map((u) => new URL(u).origin));
    assert.deepEqual([...ajenos].sort(), ["http://127.0.0.1:4181", "https://api.bcra.gob.ar", "https://api.rss2json.com", "https://cdn.jsdelivr.net"]);
    const visto = Number(/2 semanas: antes ([\d,]+)/.exec((await p.getAttribute("#correccion .pendiente", "aria-label"))!)![1]!.replace(",", "."));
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
