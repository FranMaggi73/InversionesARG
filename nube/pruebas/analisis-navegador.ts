/**
 * El análisis general y «Descargar Excel», en los tres apartados de la página compilada.
 * Uso: npm run build && npm run test:analisis. La red está simulada y los precios son inventados; REALES=1 usa las copias de
 * verdad. CAPTURAS=carpeta guarda imágenes y los archivos descargados. SOLO="parte del nombre" corre esas.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type BrowserContextOptions, type Page } from "playwright-core";
import { preview } from "vite";
import { copiaBonos, listaBonos } from "./bonos-copia.ts";
import { copiaCedears } from "./cedears-copia.ts";
import { copiaFija } from "./copia-fija.ts";
import { leerCopia as leerBonos } from "../src/bonos/datos.ts";
import { leerCopia as leerCedears } from "../src/cedears/copia.ts";
import { leerCopia, sumarMas } from "../src/copia.ts";
import { mes } from "../src/formato.ts";
import type { Serie } from "../src/splits.ts";
import { leerExcel, revisarLibro, textoExcel, type Celda } from "./leer-archivos.ts";

const RAIZ = join(import.meta.dirname, ".."), CAPTURAS = process.env.CAPTURAS, REALES = !!process.env.REALES, BASE = "http://127.0.0.1:4186/";
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
const servidor = await preview({ root: RAIZ, configFile: join(RAIZ, "vite.config.ts"), preview: { port: 4186, strictPort: true }, logLevel: "error" }), navegador = await chromium.launch({ channel: process.env.CANAL ?? "msedge" });

const APARTADOS = ["acciones", "bonos", "cedears"] as const;
type Id = (typeof APARTADOS)[number];
const { datos, mas } = copiaFija(), CEDEARS = copiaCedears(), BONOS = copiaBonos(undefined, "2026-12-23");
const NOTAS = [["=HYPERLINK(\"http://malo.example\";\"premio\")", "https://example.com/formula"], ["+54 11: la línea para \"consultas\"; atienden hoy", "https://example.com/mas"], ["-3 % cayó Galicia (GGAL)", "https://example.com/menos"], ["@medio: YPF sube &amp; baja", "https://example.com/arroba"], ["Mala", "javascript:alert(1)"], ["El dólar, sin cambios – según analistas", "https://example.com/dolar?a=1&b=(2)"], ["Otra nota de economía", "https://example.com/otra"]];
const rss = (u: string) => ({ status: "ok", items: NOTAS.map(([title, link], i) => ({ title, link: u.includes("ambito") ? link : link!.replace("example.com", "example.org"), pubDate: `2026-12-23 1${i}:00:00`, description: "RESUMEN DEL MEDIO que no se baja" })) });

/** `horas`: cuánto tiene la copia; con más de 24, la página pide la lista de hoy. */
interface Opciones extends BrowserContextOptions { horas?: number; noticias?: "bien" | "caido"; hayMas?: () => boolean; dia?: string }
async function abrir(id: Id, { horas = 1, noticias = "bien", hayMas = () => true, dia = "2026-12-24", ...contexto }: Opciones = {}) {
  const c = await navegador.newContext({ locale: "es-AR", viewport: { width: 1280, height: 900 }, acceptDownloads: true, ...contexto }), p = await c.newPage(), errores: string[] = [], pedidos: string[] = [], headers = { "access-control-allow-origin": "*" };
  p.on("console", (m) => { if (["error", "warning"].includes(m.type())) errores.push(m.text()); });
  p.on("pageerror", (e) => errores.push(String(e)));
  c.on("request", (r) => pedidos.push(r.url()));
  const ahora = Date.parse(`${dia}T21:00:00Z`), bajada = new Date(ahora - horas * 3_600_000).toISOString();
  await p.clock.setFixedTime(REALES ? Date.now() : ahora);
  if (!REALES) {
    await c.route(/assets\/datos-.*\.json/, (r) => r.fulfill({ json: { ...datos, bajada } }));
    await c.route(/assets\/cedears-.*\.json/, (r) => r.fulfill({ json: { ...CEDEARS, bajada } }));
    await c.route(/assets\/precios-bonos-.*\.json/, (r) => r.fulfill({ json: { ...BONOS, bajada } }));
  }
  await c.route(/assets\/mas-.*\.json/, (r) => (!hayMas() ? r.abort() : REALES ? r.continue() : r.fulfill({ json: { ...mas, bajada } })));
  await c.route((u) => u.origin !== new URL(BASE).origin, (r) => {
    const u = r.request().url(), id = Number(/monetarias\/(\d+)/.exec(u)?.[1]);
    if (u.includes("rss2json")) return noticias === "caido" ? r.fulfill({ status: 500, body: "", headers }) : r.fulfill({ json: rss(u), headers });
    if (u.includes("bcra")) return r.fulfill({ json: { results: id ? [{ idVariable: id, detalle: [] }] : [{ idVariable: 4, descripcion: "Tipo de cambio minorista", ultFechaInformada: "2026-12-23", ultValorInformado: 1500 }] }, headers });
    if (u.endsWith("arg_bonds")) return r.fulfill({ json: listaBonos(1.02), headers });
    return r.fulfill({ status: 503, body: "", headers });
  });
  await p.goto(`${BASE}#${id}`);
  await p.waitForSelector(".portada .descargas button");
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
/** Toca «Descargar Excel» y lee el archivo. De paso revisa que esté sano y que no se haya pedido nada afuera. */
async function bajar(p: Page, zona: string, como: "click" | "tap" = "click") {
  const afuera: string[] = [], anotar = (r: { url(): string }) => { if (!r.url().startsWith(BASE) && !r.url().startsWith("blob:")) afuera.push(r.url()); };
  p.on("request", anotar);
  const [d] = await Promise.all([p.waitForEvent("download"), p.locator(`${zona} .descargas button`)[como]()]), nombre = d.suggestedFilename();
  await p.locator(`${zona} .dice`, { hasText: `Listo. Buscá ${nombre} en tus descargas.` }).waitFor();
  p.off("request", anotar);
  assert.deepEqual(afuera, [], "no pide ni manda nada afuera");
  const bytes = readFileSync(await d.path()), libro = leerExcel(bytes);
  revisarLibro(libro);
  return { nombre, bytes, libro };
}
/** Como lo escribe la página: «$ 2,8 millones», «12,5», «23/12/2026». */
const comoSeVe = (v: Celda, unidad: string, formato: string) => {
  if (v && typeof v === "object") return v.fecha.split("-").reverse().join("/");
  const decimales = /\.(0+)$/.exec(formato)?.[1]!.length ?? 0;
  return unidad === "pesos" && (v as number) >= 1e6 && !decimales ? ((v as number) / 1e6).toLocaleString("es-AR", { maximumFractionDigits: 1 }) : (v as number).toLocaleString("es-AR", { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).replace("-", "−");
};
const de = (libro: ReturnType<typeof leerExcel>, dato: string) => libro.Resumen!.filas.find((f) => f[1] === dato)?.[2];
/** Los precios de la hoja, contra la copia: todos los días, sin que falte ninguno. */
const igualSerie = (filas: Celda[][], s: Serie, que: string) => { assert.deepEqual(filas.map((f) => (f[0] as { fecha: string }).fecha), s.fechas, que); filas.forEach((f, i) => assert.ok(Math.abs(f[1] as number / s.cierres[i]! - 1) < 1e-6, `${que}, ${s.fechas[i]}: ${f[1]} contra ${s.cierres[i]}`)); };
const abrirTodo = (p: Page) => p.locator("#principal details").evaluateAll((d) => d.forEach((x) => { (x as HTMLDetailsElement).open = true; }));

const pruebas: Record<string, () => Promise<void>> = {
  async "los tres, en computadora y teléfono: análisis a la vista, sin desborde ni errores de consola"() {
    for (const id of APARTADOS) await Promise.all(([["computadora", 1280, 900], ["telefono", 390, 844], ["angosto", 320, 640]] as const).map(async ([nombre, width, height]) => {
      const { c, p, errores, pedidos } = await abrir(id, { viewport: { width, height } }), zona = `#${id}-analisis`;
      const frases = await p.locator(`${zona} .conclusiones li`).count(), filas = await p.locator(`${zona} .principal tbody tr`).count();
      assert.ok(frases >= 3 && frases <= 6, `${id}: ${frases} conclusiones`);
      if (!REALES) assert.equal(filas, { acciones: 41, bonos: 10, cedears: 20 }[id], id);
      assert.doesNotMatch(await texto(p, zona), /undefined|NaN|null|Infinity/);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${id} ${nombre}: hay desplazamiento horizontal`);
      const caja = (await p.locator(".portada .descargas button").boundingBox())!;
      assert.ok(caja.height >= 44 && caja.x >= 0 && caja.x + caja.width <= width, "el botón se puede tocar");
      if (nombre !== "angosto") { await captura(p, `${id}-${nombre}`); await captura(p, `${id}-analisis-${nombre}`, zona); await captura(p, `${id}-excel-${nombre}`, ".portada .descargas"); }
      assert.deepEqual(errores, []);
      assert.ok(!pedidos.some((u) => u.includes("data912")), "el análisis no le pide nada a data912");
      assert.equal(await p.locator("h1").count(), 1);
      await c.close();
    }));
  },
  async "los dividendos de la ficha, en el teléfono: la fecha, el monto y cómo se pagó entran sin deslizar"() {
    await Promise.all(([[1280, 900], [390, 844], [320, 640]] as const).map(async ([width, height]) => {
      const { c, p, errores } = await abrir("acciones", { viewport: { width, height } });
      // Una paga en pesos y la otra en bonos, que es el texto más largo
      for (const [ticker, anio] of [["GGAL", "5"], ["BBAR", "5"]] as const) {
        await p.selectOption("#empresa", ticker); await p.locator(`#acciones-analisis input[value="${anio}"]`).check({ force: true });
        await p.waitForSelector("#dividendos tbody tr");
        const { mide, entra, celdas } = await p.locator("#dividendos .cuadro").evaluate((x) => ({ mide: x.clientWidth, entra: x.scrollWidth, celdas: [...x.querySelectorAll("th, td")].map((y) => { const r = document.createRange(); r.selectNodeContents(y); const b = r.getBoundingClientRect(); return [b.left, b.right]; }) }));
        assert.ok(entra <= mide, `${ticker} a ${width}: la tabla mide ${entra} y entran ${mide}`);
        assert.ok(celdas.length >= 6 && celdas.every(([a, b]) => a! >= 0 && b! <= width), `${ticker} a ${width}: hay algo fuera de la pantalla`);
      }
      if (width === 390) await captura(p, "acciones-dividendos-telefono", "#dividendos");
      assert.deepEqual(errores, []);
      await c.close();
    }));
  },
  async "el Excel de lo elegido coincide con la pantalla, número por número y fecha por fecha"() {
    const acciones = leerCopia({ ...datos }), deCedears = leerCedears(CEDEARS), deBonos = leerBonos(BONOS);
    sumarMas(acciones, mas);
    // Lo que la página muestra de otra forma: en palabras, solo con el mes o en otra sección. Se revisa aparte
    const APARTE = /^(Precio ese día|Último precio|Años que se pudieron confirmar|Años con ganancia|.*cuántas veces se multiplicó|Primer pago que devuelve lo prestado|Próximo pago)$/;
    await Promise.all(([["acciones", "#monto", "#empresa", ["GGAL", "CRES", "HAVA"]], ["bonos", "#bonos-monto", "#bonos-cual", ["AL30", "GD41"]], ["cedears", "#cedears-monto", "#cedears-cual", ["AAPL", "SPY"]]] as const).map(async ([id, monto, cual, valores]) => {
      const { c, p, errores, pedidos } = await abrir(id);
      assert.ok(!pedidos.some((u) => /(xlsx|excel)-/.test(u)), "lo que arma el archivo se baja recién al tocar");
      if (REALES) { await p.selectOption(cual, valores[0]); const x = await bajar(p, ".portada"); guardar(x.nombre, x.bytes); return c.close(); }
      await p.fill(monto, "250000");
      if (id === "cedears") await p.selectOption("#cedears-anio", "2022");
      if (id === "acciones") await p.selectOption("#desde-anio", "2019");
      for (const v of valores) {
        await p.selectOption(cual, v);
        if (v === "HAVA") await p.waitForFunction(() => /en Havanna\. En las/.test(document.querySelector("#riesgo .respuesta")!.textContent!));
        assert.equal(await p.innerText(".portada .dice"), "", "al cambiar algo, lo bajado ya no es lo que se ve");
        await abrirTodo(p);
        const { nombre, libro } = await bajar(p, ".portada"), visto = n(await p.innerText("#principal")), { filas, formatos } = libro.Resumen!;
        assert.match(nombre, { GGAL: /^inversionesarg-galicia-2026-12-23\.xlsx$/, CRES: /-cresud-/, HAVA: /-havanna-/, AL30: /^inversionesarg-bono-al30-2026-12-23\.xlsx$/, GD41: /-bono-gd41-/, AAPL: /^inversionesarg-cedear-apple-2026-12-23\.xlsx$/, SPY: /-cedear-spy-/ }[v]);
        assert.equal(de(libro, "Plata que ponés"), 250000);
        let revisados = 0;
        filas.forEach(([tema, dato, valor, unidad], i) => {
          if (valor === null || APARTE.test(dato as string) || (/en dólares/.test(tema as string) && id === "cedears" && typeof valor === "object")) return;
          assert.notEqual(typeof valor, "string", `${dato}: tiene que ser un número o una fecha`);
          // En CEDEARs, de la compra la página dice solo el mes
          const t = id === "cedears" && tema === "¿Cuánto tendrías hoy?" && typeof valor === "object" ? n(mes(valor!.fecha)) : comoSeVe(valor!, unidad as string, formatos[`C${i + 2}`]!);
          assert.ok(new RegExp(`(?<![\\d.,])${t.replace(/[.]/g, "\\.")}(?![\\d]|[.,]\\d)`).test(visto), `${id} ${v}: «${tema} / ${dato}» dice ${t}, y no está en la pantalla`);
          revisados++;
        });
        assert.ok(revisados >= 15, `solo ${revisados}`);
        const precios = libro.Precios!;
        if (id === "acciones") {
          igualSerie(precios.filas, acciones.series[v]!, v);
          const dia = de(libro, "Día de la compra") as { fecha: string }, compra = libro.Resumen!.filas.find((f) => f[0] === "Si comprabas y esperabas" && f[1] === "Día de la compra")![2] as { fecha: string };
          assert.ok(dia && precios.filas.find((f) => (f[0] as { fecha: string }).fecha === compra.fecha)![1] === de(libro, "Precio ese día") && precios.filas.at(-1)![1] === de(libro, "Último precio"));
          const casillas = (await p.locator("#balances .anios li").allInnerTexts()).map((x) => n(x).toLowerCase());
          assert.deepEqual((libro.Balances?.filas ?? []).map((f) => `${f[0]} ${f[1]}`), casillas);
          assert.equal(de(libro, "Años con ganancia"), casillas.length ? casillas.filter((x) => x.endsWith("ganó")).length : null);
          assert.equal(precios.filas[0]![3], null, "antes de 2010 no hay dólar, y no se inventa");
        } else if (id === "cedears") {
          igualSerie(precios.filas, deCedears.series[v]!, v);
          for (const f of precios.filas) assert.ok(Math.abs((f[1] as number) / (f[2] as number) / (f[3] as number) - 1) < 1e-6);
        } else {
          igualSerie(precios.filas, deBonos.dolares[v]!, v);
          const tabla = await p.locator("#bonos-cuando tbody tr").evaluateAll((l) => l.map((x) => [...x.children].map((y) => y.textContent!)));
          assert.deepEqual(libro.Pagos!.filas.map((f) => [comoSeVe(f[0]!, "", ""), ...[1, 2, 3].map((i) => comoSeVe(f[i]!, "US$", "#,##0.00"))]), tabla.slice(0, -1));
          assert.equal(comoSeVe(libro.Pagos!.filas.at(-1)![4]!, "US$", "0.00"), tabla.at(-1)![3], "el total");
          assert.deepEqual([de(libro, "Próximo pago"), de(libro, "Cantidad de pagos")], [libro.Pagos!.filas[0]![0], tabla.length - 1]);
        }
      }
      assert.deepEqual(errores, []);
      assert.ok(!pedidos.some((u) => u.includes("data912")));
      await c.close();
    }));
  },
  async "si falta un dato, el Excel lo dice: balances sin confirmar, sin balances, sin plazo fijo"() {
    const { c, p } = await abrir("acciones"), limites = async () => (await bajar(p, ".portada")).libro;
    await p.selectOption("#empresa", "CRES");
    assert.ok((await limites())["Fuentes y límites"]!.filas.some((f) => f[0] === "Dato sin confirmar" && /^Balance de 2017\./.test(f[1] as string)));
    await p.selectOption("#empresa", "TXAR");
    await p.waitForFunction(() => /en Ternium\. En las/.test(document.querySelector("#riesgo .respuesta")!.textContent!)); // está entre las otras 25, que se bajan aparte
    const sin = await limites();
    assert.ok(!sin.Balances && /Los balances de Ternium\./.test(textoExcel(sin)));
    assert.equal(typeof de(sin, "Plazo fijo renovado cada 30 días: hoy tendrías"), "number");
    await p.selectOption("#desde-anio", "2008");
    const viejo = await limites();
    assert.deepEqual([de(viejo, "Plazo fijo renovado cada 30 días: hoy tendrías"), de(viejo, "Dólares al precio oficial: hoy tendrías")], [null, null]);
    await c.close();
  },
  async "en un teléfono, con el dedo: baja los tres tipos"() {
    const { c, p, errores } = await abrir("bonos", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    for (const zona of [".portada", "#bonos-analisis", "#noticias"]) {
      assert.match(await texto(p, `${zona} .descargas .nota`), /Podés abrirlo en Excel o Google Sheets, o subirlo a la IA que uses\./);
      await bajar(p, zona, "tap");
    }
    assert.deepEqual(errores, []);
    await c.close();
  },
  async "no queda nada de copiar para una IA, del PDF ni del CSV"() {
    for (const id of APARTADOS) {
      const { c, p } = await abrir(id);
      await abrirTodo(p);
      assert.doesNotMatch(await texto(p, "body"), /Copiar para|PDF|CSV|Incluir noticias/);
      assert.deepEqual(await p.getByRole("button", { name: /^Descargar/ }).evaluateAll((l) => l.map((b) => b.textContent)), [`Descargar Excel ${{ acciones: "de esta empresa", bonos: "de este bono", cedears: "de este CEDEAR" }[id]}`, "Descargar Excel con todos juntos", "Descargar Excel de las noticias"]);
      await c.close();
    }
  },
  async "si no se puede armar el archivo, se dice y se puede reintentar"() {
    const { c, p } = await abrir("cedears");
    await c.route(/assets\/xlsx-/, (r) => r.abort());
    await p.click(".portada .descargas button");
    await p.locator(".portada .dice", { hasText: "No pudimos armar el archivo" }).waitFor();
    assert.equal(await p.isEnabled(".portada .descargas button"), true);
    await c.close();
  },
  async "el Excel del análisis general dice lo mismo que la pantalla"() {
    await Promise.all(APARTADOS.map(async (id) => {
      const { c, p, errores } = await abrir(id), zona = `#${id}-analisis`;
      if (!REALES) await p.fill({ acciones: "#monto", bonos: "#bonos-monto", cedears: "#cedears-monto" }[id], "300000");
      const { nombre, bytes, libro } = await bajar(p, zona), h = libro["Comparación"]!, t = textoExcel(libro), esta = (x: string, que: string) => assert.ok(t.includes(n(x)), `${id}: falta ${que}: ${x}`);
      assert.match(nombre, new RegExp(`^inversionesarg-${id}-tod[ao]s-\\d{4}-\\d{2}-\\d{2}\\.xlsx$`));
      guardar(nombre, bytes);
      for (const x of await p.locator(`${zona} .conclusiones li`).allInnerTexts()) esta(x, "la conclusión");
      esta(await p.innerText(`${zona} .bajada`).then((x) => n(x).split(". ")[0]!), "el período");
      for (const x of await p.locator(`${zona} .banda li, ${zona} details li`).allTextContents()) esta(x, "el límite o la fuente");
      const referencias = await p.locator(`${zona} .referencias > div`).evaluateAll((l) => l.map((x) => [x.children[0]!.textContent!, x.children[1]!.textContent!]));
      for (const [k, v] of referencias) esta(`${n(k!)}: ${n(v!)}`, "la referencia");
      // Cada celda de la pantalla, contra la columna del mismo título: signo, unidad y tipo
      const tabla = await p.locator(`${zona} .principal tr`).evaluateAll((l) => l.map((r) => [...r.children].map((x) => x.textContent!))), titulos = tabla[0]!.map(n), donde = titulos.map((x) => h.encabezados.findIndex((y) => y.startsWith(x)));
      assert.ok(donde.every((x) => x >= 0), `${titulos} contra ${h.encabezados}`);
      assert.equal(h.filas.length, tabla.length - 1);
      tabla.slice(1).forEach((f, i) => f.forEach((crudo, j) => {
        const visto = n(crudo).replace(/ \(solo precio\)$|^(al menos|como mucho) /g, ""), v = h.filas[i]![donde[j]!]!, k = `${id}, ${f[0]}, ${titulos[j]}: ${JSON.stringify(v)} contra ${visto}`;
        if (!j) return assert.ok(visto.startsWith(v as string) && visto.includes(h.filas[i]![h.encabezados.indexOf("Código")] as string), k);
        if (["sin dato", "ni cobrando todo", "perdió plata", "sin confirmar", "sin total"].includes(visto)) return assert.equal(v, null, k);
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(visto)) return assert.deepEqual(v, { fecha: visto.split("/").reverse().join("-") }, k);
        const anios = /^(\d+) de (\d+)$/.exec(visto);
        if (anios) return assert.deepEqual([v, h.filas[i]!.at(-1)], [Number(anios[1]), Number(anios[2])], k);
        const num = /([−-]?)([\d.]+(?:,\d+)?)/.exec(visto), esperado = visto === "igual" || visto === "no pagó" ? 0 : Number(num![2]!.replaceAll(".", "").replace(",", ".")) * (/mill/.test(visto) ? 1e6 : 1) * (num![1] || visto.endsWith("menos") ? -1 : 1);
        assert.ok(typeof v === "number" && Math.abs(v - esperado) < 1e-6 * Math.max(1, Math.abs(esperado)), k);
      }));
      assert.deepEqual(errores, []);
      await c.close();
    }));
  },
  async "el período cambia el análisis, y los que no tienen historia quedan aparte"() {
    for (const [id, corto, aparte] of [["acciones", "1", /Supervielle|Loma Negra|B-Gaming/], ["cedears", "1", /SPY: no tenemos precios anteriores/]] as const) {
      const { c, p } = await abrir(id), zona = `#${id}-analisis`, antes = await texto(p, `${zona} .bajada`);
      await p.locator(`${zona} input[value="10"]`).check({ force: true });
      assert.notEqual(await texto(p, `${zona} .bajada`), antes);
      if (!REALES) assert.match(await texto(p, `${zona} .banda`), aparte);
      const largo = await p.locator(`${zona} .principal tbody tr`).count();
      await p.locator(`${zona} input[value="${corto}"]`).check({ force: true });
      assert.ok(await p.locator(`${zona} .principal tbody tr`).count() >= largo);
      if (!REALES) assert.equal(await p.locator(`${zona} .banda li`).count(), 0);
      await c.close();
    }
  },
  async "si no llegan las otras 25, se analizan las que hay, se dice, y se puede reintentar"() {
    let hay = false;
    const { c, p } = await abrir("acciones", { hayMas: () => hay }), zona = "#acciones-analisis";
    assert.match(await texto(p, zona), /Faltan 25 empresas: no pudimos traer sus precios/);
    assert.equal(await p.locator(`${zona} .principal tbody tr`).count(), 16);
    hay = true;
    await p.locator(`${zona} .enlace`).click();
    await p.waitForFunction(() => document.querySelectorAll("#acciones-analisis .principal tbody tr").length === 41);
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
  async "noticias: están todas las leídas, sin pedir nada nuevo ni ejecutar fórmulas"() {
    const { c, p, errores, pedidos } = await abrir("bonos"), leidas = pedidos.filter((u) => u.includes("rss2json")).length;
    assert.equal(await p.locator("#noticias .titulares li").count(), 4, "hay plegadas");
    const { nombre, bytes, libro } = await bajar(p, "#noticias"), { filas, enlaces } = libro.Noticias!;
    assert.match(nombre, /^inversionesarg-noticias-\d{4}-\d{2}-\d{2}\.xlsx$/);
    if (!REALES) guardar(nombre, bytes);
    await p.getByRole("button", { name: /Ver \d+ más/ }).click();
    const enPantalla = await p.locator("#noticias .titulares a").evaluateAll((l) => l.map((a) => [a.textContent!, (a as HTMLAnchorElement).href]));
    assert.equal(enPantalla.length, 12);
    assert.deepEqual(filas.map((f) => [f[0], f[4]]), enPantalla.map(([t, u]) => [n(t!), u]));
    filas.forEach((f, i) => { assert.ok(["Ámbito", "La Nación"].includes(f[1] as string)); assert.match((f[2] as { fecha: string }).fecha, /^2026-12-23T\d{2}:00$/); assert.equal(enlaces[`E${i + 2}`], f[4]); });
    assert.ok(filas.some((f) => f[3] === "Galicia (GGAL)"));
    assert.doesNotMatch(textoExcel(libro), /RESUMEN DEL|javascript:/);
    assert.deepEqual([pedidos.filter((u) => u.includes("rss2json")).length, errores], [leidas, []]);
    await c.close();
  },
  async "si las noticias no cargaron, no hay nada para descargar"() {
    const { c, p } = await abrir("bonos", { noticias: "caido" });
    assert.equal(await p.locator("#noticias .descargas").count(), 0);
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
