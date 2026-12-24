/**
 * El análisis general, las descargas y «Copiar para preguntarle a tu IA», en los cuatro apartados de la página compilada.
 * Uso: npm run build && npm run test:analisis. La red está simulada y los precios son inventados; REALES=1 usa las copias de
 * verdad. CAPTURAS=carpeta guarda imágenes, los archivos descargados y los textos copiados. SOLO="parte del nombre" corre esas.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type BrowserContextOptions, type Page } from "playwright-core";
import { preview } from "vite";
import { copiaBonos, listaBonos } from "./bonos-copia.ts";
import { copiaCedears } from "./cedears-copia.ts";
import { copiaFija } from "./copia-fija.ts";
import { COPIA_LETRAS, filasLetras } from "./letras-copia.ts";
import { celdasCsv, textoPdf } from "./leer-archivos.ts";

const RAIZ = join(import.meta.dirname, ".."), CAPTURAS = process.env.CAPTURAS, REALES = !!process.env.REALES, BASE = "http://127.0.0.1:4186/";
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
const servidor = await preview({ root: RAIZ, configFile: join(RAIZ, "vite.config.ts"), preview: { port: 4186, strictPort: true }, logLevel: "error" }), navegador = await chromium.launch({ channel: process.env.CANAL ?? "msedge" });

const APARTADOS = ["acciones", "letras", "bonos", "cedears"] as const;
type Id = (typeof APARTADOS)[number];
const { datos, mas } = copiaFija(), CEDEARS = copiaCedears(), BONOS = copiaBonos();
const NOTAS = [["=HYPERLINK(\"http://malo.example\";\"premio\")", "https://example.com/formula"], ["+54 11: la línea para \"consultas\"; atienden hoy", "https://example.com/mas"], ["-3 % cayó Galicia (GGAL)", "https://example.com/menos"], ["@medio: YPF sube &amp; baja", "https://example.com/arroba"], ["Mala", "javascript:alert(1)"], ["El dólar, sin cambios – según analistas", "https://example.com/dolar?a=1&b=(2)"], ["Otra nota de economía", "https://example.com/otra"]];
const rss = (u: string) => ({ status: "ok", items: NOTAS.map(([title, link], i) => ({ title, link: u.includes("ambito") ? link : link!.replace("example.com", "example.org"), pubDate: `2026-12-23 1${i}:00:00`, description: "RESUMEN DEL MEDIO que no se copia" })) });

/** `horas`: cuánto tiene la copia; con más de 24, la página pide la lista de hoy. */
interface Opciones extends BrowserContextOptions { horas?: number; noticias?: "bien" | "caido"; hayMas?: () => boolean; dia?: string; sinPortapapeles?: boolean }
async function abrir(id: Id, { horas = 1, noticias = "bien", hayMas = () => true, dia = "2026-12-24", sinPortapapeles, ...contexto }: Opciones = {}) {
  const c = await navegador.newContext({ locale: "es-AR", viewport: { width: 1280, height: 900 }, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"], ...contexto }), p = await c.newPage(), errores: string[] = [], pedidos: string[] = [], headers = { "access-control-allow-origin": "*" };
  p.on("console", (m) => { if (["error", "warning"].includes(m.type())) errores.push(m.text()); });
  p.on("pageerror", (e) => errores.push(String(e)));
  c.on("request", (r) => pedidos.push(r.url()));
  const ahora = Date.parse(`${dia}T21:00:00Z`), bajada = new Date(ahora - horas * 3_600_000).toISOString();
  await p.clock.setFixedTime(REALES ? Date.now() : ahora);
  if (sinPortapapeles) await p.addInitScript(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException("no", "NotAllowedError")); });
  if (!REALES) {
    await c.route(/assets\/datos-.*\.json/, (r) => r.fulfill({ json: { ...datos, bajada } }));
    await c.route(/assets\/letras-.*\.json/, (r) => r.fulfill({ json: { ...COPIA_LETRAS, bajada } }));
    await c.route(/assets\/cedears-.*\.json/, (r) => r.fulfill({ json: { ...CEDEARS, bajada } }));
    await c.route(/assets\/precios-bonos-.*\.json/, (r) => r.fulfill({ json: { ...BONOS, bajada } }));
  }
  await c.route(/assets\/mas-.*\.json/, (r) => (!hayMas() ? r.abort() : REALES ? r.continue() : r.fulfill({ json: { ...mas, bajada } })));
  await c.route((u) => u.origin !== new URL(BASE).origin, (r) => {
    const u = r.request().url(), id = Number(/monetarias\/(\d+)/.exec(u)?.[1]);
    if (u.includes("rss2json")) return noticias === "caido" ? r.fulfill({ status: 500, body: "", headers }) : r.fulfill({ json: rss(u), headers });
    if (u.includes("bcra")) return r.fulfill({ json: { results: id ? [{ idVariable: id, detalle: [] }] : [{ idVariable: 4, descripcion: "Tipo de cambio minorista", ultFechaInformada: "2026-12-23", ultValorInformado: 1500 }] }, headers });
    if (u.endsWith("arg_bonds")) return r.fulfill({ json: listaBonos(1.02), headers });
    if (u.endsWith("arg_notes")) return r.fulfill({ json: filasLetras, headers });
    return r.fulfill({ status: 503, body: "", headers });
  });
  await p.goto(`${BASE}#${id}`);
  await p.waitForSelector(`#${id}-ia-pregunta option`, { state: "attached" });
  await p.waitForSelector(noticias === "bien" ? "#noticias .titulares" : "#noticias .banda");
  await p.locator(`#${id}-analisis`).scrollIntoViewIfNeeded();
  await p.waitForSelector(`#${id}-analisis .conclusiones li`);
  return { c, p, errores, pedidos };
}
const n = (t: string) => t.replace(/[\u00a0\s]+/g, " ").trim();
const texto = async (p: Page, donde: string) => n(await p.innerText(donde));
const captura = async (p: Page, nombre: string, donde?: string) => {
  if (!CAPTURAS) return;
  await p.evaluate(() => document.fonts.ready);
  // La barra de arriba es fija y taparía la foto de una sección
  if (donde) await p.evaluate(() => { document.querySelector<HTMLElement>(".barra")!.style.position = "static"; });
  const path = join(CAPTURAS, `${nombre}.png`);
  await (donde ? p.locator(donde).screenshot({ path }) : p.screenshot({ path, fullPage: true }));
};
const guardar = (nombre: string, que: string | Uint8Array) => { if (CAPTURAS) writeFileSync(join(CAPTURAS, nombre), que); };
async function bajar(p: Page, boton: ReturnType<Page["locator"]>) {
  const [d] = await Promise.all([p.waitForEvent("download"), boton.click()]);
  return { nombre: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
}
/** Todas las pestañas del navegador de prueba comparten un portapapeles: se copia y se lee de a una por vez. */
let turno: Promise<unknown> = Promise.resolve();
const copiar = (p: Page, id: Id) => {
  const mio = turno.then(async () => { await p.locator(".ia button").click(); await p.locator(".ia .dice", { hasText: "Copiado" }).waitFor(); return { texto: await p.evaluate(() => navigator.clipboard.readText()), id }; });
  turno = mio.catch(() => {});
  return mio;
};
const abrirTodo = (p: Page) => p.locator("#principal details").evaluateAll((d) => d.forEach((x) => { (x as HTMLDetailsElement).open = true; }));
/** Las cifras de un texto: «102.107», «0,5», «23/12/2026». Una por una, para encontrarlas en la pantalla. */
const cifras = (t: string) => [...new Set(t.match(/\d[\d.,/:]*\d|\d/g) ?? [])];
const partes = (t: string) => { const [pregunta, reglas, datos, ojo, fuentes] = t.split(/^(?=CÓMO RESPONDERME|LOS DATOS|TENÉ EN CUENTA|DE DÓNDE Y DE CUÁNDO SON)/m); return { pregunta: pregunta!, reglas: reglas!, datos: datos!, ojo: ojo!, fuentes: fuentes! }; };

const pruebas: Record<string, () => Promise<void>> = {
  async "los cuatro, en computadora y teléfono: análisis a la vista, sin desborde ni errores de consola"() {
    for (const id of APARTADOS) await Promise.all(([["computadora", 1280, 900], ["telefono", 390, 844], ["angosto", 320, 640]] as const).map(async ([nombre, width, height]) => {
      const { c, p, errores, pedidos } = await abrir(id, { viewport: { width, height } }), zona = `#${id}-analisis`;
      const frases = await p.locator(`${zona} .conclusiones li`).count(), filas = await p.locator(`${zona} tbody tr`).count();
      assert.ok(frases >= 3 && frases <= 5, `${id}: ${frases} conclusiones`);
      if (!REALES) assert.equal(filas, { acciones: 41, letras: 10, bonos: 10, cedears: 20 }[id], id);
      assert.doesNotMatch(await texto(p, zona), /undefined|NaN|null|Infinity/);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${id} ${nombre}: hay desplazamiento horizontal`);
      const caja = (await p.locator(".ia button").boundingBox())!;
      assert.ok(caja.height >= 44 && caja.x >= 0 && caja.x + caja.width <= width, "el botón se puede tocar");
      if (nombre !== "angosto") { await captura(p, `${id}-${nombre}`); await captura(p, `${id}-analisis-${nombre}`, zona); await captura(p, `${id}-copiar-${nombre}`, ".ia"); }
      assert.deepEqual(errores, []);
      assert.ok(!pedidos.some((u) => u.includes("data912")), "el análisis no le pide nada a data912");
      assert.equal(await p.locator("h1").count(), 1);
      await c.close();
    }));
  },
  async "lo copiado coincide con la pantalla, cifra por cifra, con el monto y lo elegido"() {
    for (const [id, monto, cual, valores] of [["acciones", "#monto", "#empresa", ["GGAL", "CRES", "HAVA"]], ["letras", "#letras-monto", "#letras-cual", ["T15E7", "S16L7"]], ["bonos", "#bonos-monto", "#bonos-cual", ["AL30", "GD41"]], ["cedears", "#cedears-monto", "#cedears-cual", ["AAPL", "SPY"]]] as const) {
      const { c, p, errores } = await abrir(id);
      if (!REALES || CAPTURAS) guardar(`${id}-texto-copiado.txt`, (await copiar(p, id)).texto);
      await p.fill(monto, "250000");
      for (const v of valores) {
        await p.selectOption(cual, v);
        if (v === "HAVA") await p.waitForFunction(() => /en Havanna\. En las/.test(document.querySelector("#riesgo .respuesta")!.textContent!));
        assert.equal(await p.innerText(".ia .dice"), "", "al cambiar algo, lo copiado ya no es lo que se ve");
        await abrirTodo(p);
        const visto = n(await p.innerText("#principal")), opciones = await p.locator(".ia option").allInnerTexts();
        for (const pregunta of opciones) {
          await p.selectOption(".ia select", pregunta);
          const { texto: t } = await copiar(p, id), x = partes(t);
          assert.ok(t.includes("$ 250.000"), "lleva el monto");
          assert.match(x.reglas, /solo los datos de este mensaje[\s\S]*decime cuál falta[\s\S]*No me recomiendes comprar, vender[\s\S]*No inventes pronósticos/);
          assert.match(x.fuentes, /data912\.com[\s\S]*InversionesARG: https:\/\/inversiones-arg-73\.web\.app\/#/);
          assert.match(x.fuentes, /\d{2}\/\d{2}\/2026/, "dice de cuándo son los precios");
          assert.doesNotMatch(t, /undefined|NaN|null|\u00a0/);
          for (const k of cifras(x.datos)) assert.ok(visto.includes(k), `${id} ${v}: «${k}» no está en la pantalla`);
        }
        assert.ok(opciones.length >= 3 && opciones.length <= 4);
      }
      assert.deepEqual(errores, []);
      await c.close();
    }
  },
  async "se ofrecen solo las preguntas que los datos contestan, y van las advertencias propias"() {
    const { c, p } = await abrir("acciones"), opciones = async () => (await p.locator(".ia option").allInnerTexts()).join();
    assert.match(await opciones(), /balances/);
    await p.selectOption("#empresa", "CRES");
    assert.match((await copiar(p, "acciones")).texto, /Balance de 2017, sin confirmar\./);
    await p.selectOption("#empresa", "TXAR");
    await p.waitForFunction(() => /en Ternium\. En las/.test(document.querySelector("#riesgo .respuesta")!.textContent!)); // está entre las otras 25, que se bajan aparte
    assert.doesNotMatch(await opciones(), /balances/);
    assert.match((await copiar(p, "acciones")).texto, /De los balances de Ternium no tenemos datos/);
    assert.match(await opciones(), /plazo fijo/);
    await p.selectOption("#desde-anio", "2008");
    assert.doesNotMatch(await opciones(), /plazo fijo/, "antes de 2010 no hay tasa con qué comparar");
    await c.close();
  },
  async "si el portapapeles falla, el texto queda a la vista y seleccionado"() {
    const { c, p } = await abrir("bonos", { sinPortapapeles: true, viewport: { width: 390, height: 844 } });
    await p.focus(".ia button");
    await p.keyboard.press("Enter");
    await p.locator(".ia textarea").waitFor();
    assert.match(await texto(p, ".ia .dice"), /no nos dejó copiarlo/);
    assert.equal(await p.getAttribute(".ia .dice", "role"), "status");
    const [largo, elegido, foco] = await p.locator(".ia textarea").evaluate((e: HTMLTextAreaElement) => [e.value.length, e.selectionEnd - e.selectionStart, document.activeElement === e]);
    assert.ok((largo as number) > 1000 && largo === elegido && foco);
    await captura(p, "copiar-a-mano-telefono", ".ia");
    await p.selectOption("#bonos-cual", "GD35");
    assert.equal(await p.isVisible(".ia textarea"), false);
    await c.close();
  },
  async "un toque baja el PDF y la planilla, y dicen lo mismo que la pantalla"() {
    for (const id of APARTADOS) {
      const { c, p, errores, pedidos } = await abrir(id), zona = `#${id}-analisis`;
      if (!REALES) await p.fill({ acciones: "#monto", letras: "#letras-monto", bonos: "#bonos-monto", cedears: "#cedears-monto" }[id], "300000");
      assert.ok(!pedidos.some((u) => /informe-/.test(u)), "lo que arma los archivos se baja recién al tocar");
      const antes = pedidos.length, pdf = await bajar(p, p.locator(`${zona} .botones button`).first()), csv = await bajar(p, p.locator(`${zona} .botones button`).last());
      assert.match(pdf.nombre, new RegExp(`^inversionesarg-${id}-\\d{4}-\\d{2}-\\d{2}\\.pdf$`));
      assert.equal(csv.nombre, pdf.nombre.replace("pdf", "csv"));
      assert.match(await texto(p, `${zona} .dice`), new RegExp(csv.nombre));
      assert.ok(!pedidos.slice(antes).some((u) => !u.startsWith(BASE) && !u.startsWith("blob:")), "no manda nada afuera");
      guardar(`${id}-informe.pdf`, pdf.bytes);
      guardar(`${id}-tabla.csv`, csv.bytes);
      const doc = textoPdf(pdf.bytes), junto = doc.replace(/ /g, ""), esta = (t: string, que: string) => assert.ok(junto.includes(n(t).replace(/−/g, "–").replace(/ /g, "")), `${id}: falta en el PDF ${que}: ${t}`);
      for (const x of await p.locator(`${zona} .conclusiones li`).allInnerTexts()) esta(x, "la conclusión");
      esta(await p.innerText(`${zona} .bajada`), "el período y la fecha");
      for (const x of await p.locator(`${zona} .referencias dd`).allInnerTexts()) esta(x, "la referencia");
      const tabla = await p.locator(`${zona} table tr`).evaluateAll((l) => l.map((r) => [...r.children].map((x) => x.textContent!)));
      for (const f of tabla.slice(1)) for (const x of f) esta(x, "la celda");
      for (const x of await p.locator(`${zona} .banda li, ${zona} details li`).allTextContents()) esta(x, "el límite o la fuente");
      assert.match(junto, new RegExp(`inversiones-arg-73\\.web\\.app/#${id}-analisis`));
      assert.doesNotMatch(junto, /titularesdeesosdías|example\.com|undefined|NaN/);
      // La planilla: marca de UTF-8, punto y coma, y cada número con su signo y la coma decimal
      assert.deepEqual([...csv.bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
      const celdas = celdasCsv(csv.bytes.toString("utf8"));
      tabla.slice(1).forEach((f, i) => f.forEach((visto, j) => {
        const v = celdas[i + 1]![j]!, t = n(visto), num = /^([−-]?)[^\d]*([\d.]+(?:,\d+)?)/.exec(t);
        if (/^(US\$|\$)?\s?[−-]?[\d.,]+ ?(%|millones|millón|más|menos)?( más| menos)?$/.test(t) && num) {
          const esperado = Number(num[2]!.replaceAll(".", "").replace(",", ".")) * (/mill/.test(t) ? 1e6 : 1) * (num[1] || t.endsWith("menos") ? -1 : 1);
          assert.match(v, /^-?\d+(,\d+)?$/, `${id}: ${v} no es un número para Excel`);
          assert.ok(Math.abs(Number(v.replace(",", ".")) - esperado) < 1e-6 * Math.max(1, Math.abs(esperado)), `${id}: ${v} contra ${t}`);
        } else if (t === "casi lo mismo") assert.match(v, /^-?\d+$/); else if (t === "igual") assert.equal(v, "0,0"); else assert.equal(v, t);
      }));
      assert.deepEqual(errores, []);
      await c.close();
    }
  },
  async "el período cambia el análisis, y los que no tienen historia quedan aparte"() {
    for (const [id, corto, aparte] of [["acciones", "1", /Supervielle|Loma Negra|B-Gaming/], ["cedears", "1", /SPY: no tenemos precios anteriores/]] as const) {
      const { c, p } = await abrir(id), zona = `#${id}-analisis`, antes = await texto(p, `${zona} .bajada`);
      await p.locator(`${zona} input[value="10"]`).check({ force: true });
      assert.notEqual(await texto(p, `${zona} .bajada`), antes);
      if (!REALES) assert.match(await texto(p, `${zona} .banda`), aparte);
      const largo = await p.locator(`${zona} tbody tr`).count();
      await p.locator(`${zona} input[value="${corto}"]`).check({ force: true });
      assert.ok(await p.locator(`${zona} tbody tr`).count() >= largo);
      if (!REALES) assert.equal(await p.locator(`${zona} .banda li`).count(), 0);
      await c.close();
    }
  },
  async "si no llegan las otras 25, se analizan las que hay, se dice, y se puede reintentar"() {
    let hay = false;
    const { c, p } = await abrir("acciones", { hayMas: () => hay }), zona = "#acciones-analisis";
    assert.match(await texto(p, zona), /Faltan 25 empresas: no pudimos traer sus precios/);
    assert.equal(await p.locator(`${zona} tbody tr`).count(), 16);
    hay = true;
    await p.locator(`${zona} .enlace`).click();
    await p.waitForFunction(() => document.querySelectorAll("#acciones-analisis tbody tr").length === 41);
    assert.doesNotMatch(await texto(p, zona), /Faltan 25/);
    await c.close();
  },
  async "enlace directo al análisis, y desde la ficha con el teclado"() {
    for (const id of APARTADOS) {
      const { c, p } = await abrir(id, { viewport: { width: 390, height: 844 } }), cerca = () => p.waitForFunction((x) => Math.abs(document.getElementById(x)!.getBoundingClientRect().top) < 160, `${id}-analisis`, { timeout: 15_000 }).catch(async () => assert.fail(`${id}: quedó a ${await p.evaluate((x) => [document.getElementById(x)!.getBoundingClientRect().top, scrollY, location.hash, document.activeElement?.outerHTML.slice(0, 80)].join(), `${id}-analisis`)}`));
      await p.evaluate(() => scrollTo(0, 0));
      await p.focus(".al-analisis a");
      await p.keyboard.press("Enter");
      await cerca();
      await p.reload();
      await p.waitForSelector(`#${id}-analisis .conclusiones li`);
      await cerca();
      await p.focus(`#${id}-analisis .cuadro`);
      await c.close();
    }
  },
  async "noticias: PDF y planilla con todas las leídas, sin pedir nada nuevo ni ejecutar fórmulas"() {
    const { c, p, errores, pedidos } = await abrir("letras"), leidas = pedidos.filter((u) => u.includes("rss2json")).length;
    assert.equal(await p.locator("#noticias .titulares li").count(), 4, "hay plegadas");
    const pdf = await bajar(p, p.locator("#noticias .botones button").first()), csv = await bajar(p, p.locator("#noticias .botones button").last());
    guardar("noticias-informe.pdf", pdf.bytes);
    guardar("noticias-lista.csv", csv.bytes);
    assert.match(pdf.nombre, /^inversionesarg-noticias-\d{4}-\d{2}-\d{2}\.pdf$/);
    await p.getByRole("button", { name: /Ver \d+ más/ }).click();
    const titulos = (await p.locator("#noticias .titulares a").allInnerTexts()).map(n), doc = textoPdf(pdf.bytes).replace(/ /g, ""), celdas = celdasCsv(csv.bytes.toString("utf8"));
    assert.equal(titulos.length, 12);
    for (const [i, t] of titulos.entries()) {
      assert.ok(doc.includes(t.replace(/ /g, "")), t);
      const [titulo, medio, dia, hora, , enlace] = celdas[i + 1]!;
      assert.equal(titulo, /^[=+\-@]/.test(t) ? `'${t}` : t);
      assert.ok(["Ámbito", "La Nación"].includes(medio!) && /^\d{2}\/\d{2}\/2026$/.test(dia!) && /^\d{2}:\d{2}$/.test(hora!) && /^https:\/\/example\.(com|org)\//.test(enlace!), medio);
    }
    assert.match(doc, /Lapáginalosleyóel\d{2}\/\d{2}\/2026alas\d{2}:\d{2},delosRSSdeÁmbitoyLaNación\.Elcontenidodecadanotaesdelmedioquelapublicó\./);
    assert.match(doc, /MencionaaGalicia\(GGAL\)/);
    assert.doesNotMatch(doc + csv.bytes.toString("utf8"), /RESUMEN|javascript:/);
    assert.equal(pedidos.filter((u) => u.includes("rss2json")).length, leidas);
    // En el informe del apartado, solo si se marca la casilla
    await p.getByLabel("Incluir noticias en el PDF").check();
    const con = await bajar(p, p.locator("#letras-analisis .botones button").first()), t = textoPdf(con.bytes);
    guardar("letras-informe-con-noticias.pdf", con.bytes);
    assert.match(t.replace(/\s+/g, " "), /Son solo contexto\. No explican los precios/);
    for (const x of titulos) assert.ok(t.replace(/ /g, "").includes(x.replace(/ /g, "")));
    assert.deepEqual([pedidos.filter((u) => u.includes("rss2json")).length, errores], [leidas, []]);
    await c.close();
  },
  async "si las noticias no cargaron, no hay nada para descargar ni para incluir"() {
    const { c, p } = await abrir("letras", { noticias: "caido" });
    assert.deepEqual([await p.locator("#noticias .botones").count(), await p.getByText("Incluir noticias en el PDF").isVisible()], [0, false]);
    await c.close();
  },
};
let fallas = 0;
const elegidas = Object.entries(pruebas).filter(([nombre]) => nombre.includes(process.env.SOLO ?? ""));
// De a cuatro: cada una tiene su propio navegador limpio, y así no se cansa a la computadora
const cola = [...elegidas];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let x = cola.shift(); x; x = cola.shift()) {
    const [nombre, prueba] = x, inicio = Date.now();
    try { await prueba(); console.log(`ok    ${nombre} (${Math.round((Date.now() - inicio) / 1000)} s)`); } catch (e) { fallas++; console.error(`FALLA ${nombre}\n${e instanceof Error ? e.stack : e}`); }
  }
}));
await navegador.close();
await servidor.close();
console.log(`${elegidas.length - fallas} de ${elegidas.length} pruebas bien`);
process.exit(fallas ? 1 : 0);
