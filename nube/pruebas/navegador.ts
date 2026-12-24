/**
 * Abre la página compilada en un navegador real (Edge o Chrome instalado), con las mismas
 * cabeceras de seguridad que Firebase Hosting. Uso: npm run build && npm run test:navegador
 * Los precios son los inventados de copia-fija.ts, y el reloj queda unos días después: no depende de la fecha ni de data912.
 * COPIA=src/copia/datos.json usa los reales, para probar una copia recién armada o sacar capturas para mostrar.
 * SOLO="parte del nombre" corre solo esas pruebas. CAPTURAS=carpeta guarda capturas. La red externa está simulada: nunca se molesta a data912.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";
import { preview } from "vite";
import { decodificar, distancias, fechasDe } from "../src/codigo.ts";
import { BALANCES, resumen } from "../src/balances.ts";
import { calibrar, esperar, juntar, peorCaida, plazoFijo, rango, sumarDias, valorAl, volatilidades } from "../src/cuentas.ts";
import { EMPRESAS, empresa, PRINCIPALES } from "../src/empresas.ts";
import * as f from "../src/formato.ts";
import type { Serie, Series } from "../src/splits.ts";
import { copiaBonos, listaBonos } from "./bonos-copia.ts";
import { copiaCedears } from "./cedears-copia.ts";
import { copiaFija } from "./copia-fija.ts";
import { COPIA_LETRAS, filasLetras } from "./letras-copia.ts";

const RAIZ = join(import.meta.dirname, ".."), CAPTURAS = process.env.CAPTURAS, URL_BASE = "http://127.0.0.1:4181/";
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
const leer = (ruta: string) => JSON.parse(readFileSync(ruta, "utf8")), { datos: cruda, mas: otras }: { datos: any; mas: any } = process.env.COPIA ? { datos: leer(process.env.COPIA), mas: leer(join(process.env.COPIA, "../mas.json")) } : copiaFija(), FECHAS = fechasDe(cruda.inicio, cruda.dias), HASTA = FECHAS.at(-1)!;
const armarSerie = (x: (number | null)[]): Serie => { const v = decodificar(x), con = v.flatMap((y, i) => (y === null ? [] : [i])); return { fechas: con.map((i) => FECHAS[i]!), cierres: con.map((i) => v[i]!) }; };
const series: Series = Object.fromEntries(Object.entries<any>({ ...cruda.precios, ...otras.precios }).map(([t, x]) => [t, armarSerie(x)])), cer = armarSerie(cruda.cer), dolar = armarSerie(cruda.dolar), tasa = armarSerie(cruda.tasa);
const grupo = (mas: boolean): Series => Object.fromEntries(EMPRESAS.filter((e) => !!e.mas === mas).map((e) => [e.ticker, series[e.ticker]!]));
const servidor = await preview({ root: RAIZ, configFile: join(RAIZ, "vite.config.ts"), preview: { port: 4181, strictPort: true }, logLevel: "error" });
const navegador: Browser = await chromium.launch({ channel: process.env.CANAL ?? "msedge" });

const BCRA = { results: [{ idVariable: 4, descripcion: "Tipo de cambio minorista (promedio vendedor)", ultFechaInformada: "2026-01-14", ultValorInformado: 1000 }] };
const RSS = { status: "ok", items: [{ title: "<img src=x onerror=\"window.pwned=1\">YPF sube &amp; baja", link: "https://example.com/nota-de-prueba", pubDate: "2026-01-15 12:00:00", description: "" },
  { title: "Peligrosa", link: "javascript:window.pwned=1", pubDate: "2026-01-15 12:00:00" }, ...Array.from({ length: 5 }, (_, i) => ({ title: `Nota ${i}`, link: `https://example.com/${i}`, pubDate: `2026-01-15 0${i}:00:00`, description: "" }))] };

const CEDEARS_FIJOS = copiaCedears();
type Data912 = "bien" | "caido" | "lento" | "roto" | "salto";
/** `raro`: YPF no viene, Edenor en cero, Aluar en texto y Galicia dividida por diez. */
type Vivo = "bien" | "caido" | "lento" | "roto" | "raro";
interface Opciones extends BrowserContextOptions { data912?: Data912; /** La lista de últimos precios; si no se dice, igual que la historia. */ vivo?: Vivo; sinRed?: boolean; /** El Banco Central manda todo menos la tasa del plazo fijo. */ sinTasa?: boolean; /** Horas de la copia. */ horas?: number; cambiar?: (c: any) => void; /** El archivo con las otras 25 no llega hasta que esto diga que sí. */ hayMas?: () => boolean; hash?: string; /** Qué día es; si no se dice, unos días después de la copia de Acciones. */ dia?: string }
/** Tres ruedas más que la copia, en precios de la fuente. */
function respuesta(t: string, modo: Data912) {
  const s = series[t]!, u = s.cierres.at(-1)!, nuevas = [1, 2, 3].map((i) => ({ date: sumarDias(HASTA, i), c: u * (modo === "salto" ? 0.2 : 1 + i / 100) }));
  return [...s.fechas.map((date, i) => ({ date, c: s.cierres[i]! })), ...nuevas].map((x) => ({ ...x, o: x.c, h: x.c, l: x.c, v: 1 }));
}
/** Todas subieron 4 % desde la copia. */
const lista = (modo: Vivo) => Object.entries(series).filter(([t]) => modo !== "raro" || t !== "YPFD").map(([symbol, s]) => {
  const c = s.cierres.at(-1)! * 1.04;
  return { symbol, v: 0, pct_change: 0, c: modo !== "raro" ? c : symbol === "EDN" ? 0 : symbol === "ALUA" ? String(c) : symbol === "GGAL" ? c / 10 : c };
});
async function abrir({ data912 = "bien", vivo = data912 === "salto" ? "bien" : data912, sinRed, sinTasa, horas = 1, cambiar, hayMas = () => true, hash = "", dia = sumarDias(HASTA, 4), ...contexto }: Opciones = {}) {
  const c = await navegador.newContext({ locale: "es-AR", viewport: { width: 1280, height: 900 }, ...contexto }), p = await c.newPage(), errores: string[] = [], pedidos: string[] = [];
  p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errores.push(m.text()); });
  p.on("pageerror", (e) => errores.push(String(e)));
  c.on("request", (r) => pedidos.push(r.url()));
  // El reloj queda unos días después de la copia, para que las ruedas nuevas no sean del futuro
  const ahora = Date.parse(`${dia}T15:00:00Z`), copia = { ...cruda, bajada: new Date(ahora - horas * 3_600_000).toISOString() };
  cambiar?.(copia);
  await p.clock.setFixedTime(ahora);
  const permitir = { "access-control-allow-origin": "*" };
  await c.route(/assets\/datos-.*\.json/, (r) => r.fulfill({ json: copia }));
  await c.route(/assets\/mas-.*\.json/, (r) => (hayMas() ? r.fulfill({ json: { ...otras, bajada: copia.bajada } }) : r.abort()));
  if (!process.env.COPIA) {
    await c.route(/assets\/letras-.*\.json/, (r) => r.fulfill({ json: COPIA_LETRAS }));
    await c.route(/assets\/cedears-.*\.json/, (r) => r.fulfill({ json: { ...CEDEARS_FIJOS, bajada: new Date(ahora - 3_600_000).toISOString() } }));
    await c.route(/assets\/precios-bonos-.*\.json/, (r) => r.fulfill({ json: copiaBonos() }));
  }
  await c.route((u) => u.origin !== new URL(URL_BASE).origin, async (r) => {
    const u = r.request().url();
    if (sinRed) return r.abort();
    if (u === "https://data912.com/live/arg_notes") return r.fulfill({ json: filasLetras, headers: permitir });
    if (u === "https://data912.com/live/arg_bonds") return r.fulfill({ json: listaBonos(1.02), headers: permitir });
    if (u.includes("rss2json")) return r.fulfill({ json: RSS, headers: permitir });
    if (u.includes("bcra")) {
      const id = Number(/monetarias\/(\d+)/.exec(u)?.[1]);
      if (id === 1190 && sinTasa) return r.fulfill({ status: 500, body: "", headers: permitir });
      return r.fulfill({ json: id ? { results: [{ idVariable: id, detalle: [1, 2, 3].map((i) => ({ fecha: sumarDias(dia, i - 4), valor: ({ 30: cer, 4: dolar, 1190: tasa } as Record<number, Serie>)[id]?.cierres.at(-1) ?? 1.5 })) }] } : BCRA, headers: permitir });
    }
    const esLista = u === "https://data912.com/live/arg_stocks", modo = esLista ? vivo : data912;
    if (!esLista && !u.startsWith("https://data912.com/historical/stocks/")) return r.abort();
    if (modo === "caido") return r.fulfill({ status: 503, body: "", headers: permitir });
    if (modo === "lento") return; // no contesta nunca
    if (modo === "roto") return r.fulfill({ body: "<html>mantenimiento</html>", headers: permitir });
    if (esLista) return r.fulfill({ json: lista(vivo), headers: permitir });
    return r.fulfill({ json: respuesta(u.split("/").at(-1)!, data912), headers: permitir });
  });
  await p.goto(URL_BASE + hash);
  await p.waitForSelector("#riesgo h1, #principal .banda, .letras h1, .bonos h1, .cedears h1");
  await p.waitForSelector("#noticias .titulares, #noticias .banda");
  return { c, p, errores, pedidos };
}
const captura = async (p: Page, nombre: string, entera = true) => { if (CAPTURAS) { await p.evaluate(() => document.fonts.ready); await p.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: entera }); } };
const sinDesborde = async (p: Page) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, "hay desplazamiento horizontal");
const texto = async (p: Page, donde: string) => (await p.innerText(donde)).replace(/[\u00a0\n]+/g, " "), n = (t: string) => t.replaceAll("\u00a0", " ");

/** Lo que tiene que decir la página para una empresa, calculado aparte con las funciones ya probadas. */
function esperado(t: string, monto: number, ruedas: number, desde: string) {
  const s = series[t]!, r = rango(volatilidades(s.cierres).at(-1)!, ruedas, calibrar(grupo(!!empresa(t).mas), ruedas, sumarDias(HASTA, 1))), x = peorCaida(s.cierres)!, e = esperar(s, cer, dolar, desde, HASTA)!, y = peorCaida(s.cierres.map((v, i) => v / valorAl(cer, s.fechas[i]!)!))!;
  return { rango: [r.abajo, r.arriba].map((v) => n(f.plata(monto * (1 + v)))), caida: [n(f.plata(monto * (1 + x.cambio))), n(f.plata(-monto * x.cambio)), n(f.pct(-x.cambio * 100)), n(f.plata(-monto * y.cambio))],
    espera: [e.accion, e.inflacion, plazoFijo(tasa, e.desde, e.hasta), e.dolar].filter((v) => v !== null).sort((a, b) => b - a).map((v) => n(f.plata(monto * v))), real: n(f.plata(monto * e.accion / e.inflacion)), volvio: x.vuelta === null ? /no se recuperó/ : new RegExp(f.lapso(s.fechas[x.pico]!, s.fechas[x.vuelta]!)) };
}

const pruebas: Record<string, () => Promise<void>> = {
  async "se ve completa en teléfono y computadora, claro y oscuro, con contraste AA"() {
    await Promise.all(([["computadora", 1280, 900], ["telefono", 390, 844]] as const).flatMap(([nombre, width, height]) => (["light", "dark"] as const).map(async (colorScheme) => {
      const { c, p, errores, pedidos } = await abrir({ viewport: { width, height }, colorScheme }), tema = colorScheme === "dark" ? "oscuro" : "claro";
      for (const id of ["riesgo", "caida", "esperar", "repartir", "balances", "adivinar", "ideas", "noticias", "economia"]) assert.ok(await p.isVisible(`#${id}`), id);
      assert.ok((await p.locator("#riesgo .casillas").boundingBox())!.y + 40 < height, "la respuesta entra en la primera pantalla");
      await captura(p, `${nombre}-${tema}-primera`, false);
      await captura(p, `${nombre}-${tema}`);
      await p.locator("details").evaluateAll((d) => d.forEach((x) => { (x as HTMLDetailsElement).open = true; }));
      await sinDesborde(p);
      await captura(p, `${nombre}-${tema}-detalles`);
      assert.deepEqual(errores, []);
      assert.ok(!pedidos.some((u) => u.includes("data912")), "con la copia del día no pide nada");
      assert.deepEqual([...new Set(pedidos.map((u) => new URL(u).origin))].sort(), ["http://127.0.0.1:4181", "https://api.bcra.gob.ar", "https://api.rss2json.com"]);
      const malos = await p.evaluate(() => {
        const lienzo = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true })!;
        const rgb = (color: string) => { lienzo.clearRect(0, 0, 1, 1); lienzo.fillStyle = color; lienzo.fillRect(0, 0, 1, 1); return [...lienzo.getImageData(0, 0, 1, 1).data]; };
        const luz = (v: number[]) => v.slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i]!, 0);
        const r: string[] = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let t = w.nextNode(); t; t = w.nextNode()) {
          const e = t.parentElement!;
          if (!t.textContent!.trim() || !e.checkVisibility() || e.closest(".oculto, .saltar, noscript")) continue;
          const s = getComputedStyle(e), tam = parseFloat(s.fontSize), grande = tam >= 24 || (tam >= 18.66 && Number(s.fontWeight) >= 700);
          let q: Element | null = e;
          while (q && rgb(getComputedStyle(q).backgroundColor)[3]! < 255) q = q.parentElement;
          const [a, b] = [luz(rgb(e instanceof SVGElement ? s.fill : s.color)), luz(rgb(getComputedStyle(q ?? document.body).backgroundColor))].sort((x, y) => y - x) as [number, number];
          if ((a + 0.05) / (b + 0.05) < (grande ? 3 : 4.5)) r.push(`${t.textContent!.trim().slice(0, 30)}: ${((a + 0.05) / (b + 0.05)).toFixed(2)}`);
        }
        return r;
      });
      assert.deepEqual(malos, [], `contraste, ${tema}`);
      assert.equal(await p.locator("[role=img]:not([aria-label])").count(), 0, "cada gráfico tiene texto alternativo");
      await c.close();
    })));
  },
  async "cada cifra sale de los datos, en las 41 empresas, los dos plazos y otro monto"() {
    const { c, p, errores } = await abrir();
    await p.fill("#monto", "250000");
    for (const { ticker, nombre } of EMPRESAS) {
      await p.selectOption("#empresa", ticker);
      await p.waitForFunction((x) => document.querySelector("#riesgo .respuesta")!.textContent!.includes(` en ${x}. En las`), nombre);
      for (const [ruedas, plazo] of [[10, "2 semanas"], [21, "1 mes"]] as const) {
        await p.getByLabel(plazo, { exact: true }).check({ force: true });
        const anio = await p.inputValue("#desde-anio"), mes = await p.inputValue("#desde-mes"), e = esperado(ticker, 250_000, ruedas, `${anio}-${mes}-01`);
        assert.match(await texto(p, "h1"), new RegExp(`${ruedas === 21 ? "En un mes" : "En dos semanas"}.*entre ${e.rango.join(" y ").replace(/[$.]/g, "\\$&")}\\.$`), nombre);
        assert.match(await texto(p, "#riesgo .aviso"), ruedas === 21 ? /De cada 100 veces, 22 / : empresa(ticker).mas ? /De cada 100 veces, 18 / : /De cada 100 veces, 17 /);
        const caida = await texto(p, "#caida");
        for (const v of e.caida) assert.ok(caida.includes(v), `${nombre}: falta ${v}`);
        assert.match(caida, e.volvio);
        assert.deepEqual((await p.locator("#esperar .barra-h b").allInnerTexts()).map(n), e.espera, nombre);
        assert.ok((await texto(p, "#esperar .bajada")).includes(`serían ${e.real}`));
      }
    }
    assert.deepEqual(errores, []);
    await c.close();
  },
  async "comprar y esperar: cambia con la fecha, muestra pérdidas y no inventa el dólar viejo"() {
    const { c, p } = await abrir();
    await p.selectOption("#desde-anio", "2018");
    await p.selectOption("#desde-mes", "01");
    assert.match(await texto(p, "#t-esperar"), /Galicia y el plazo fijo perdieron contra la inflación/);
    const valores = await p.locator("#esperar .todas li").evaluateAll((l) => l.map((x) => [x.classList.contains("perdio"), x.querySelector(".quien")!.textContent]));
    assert.equal(valores.length, 16);
    const perdieron = Object.values(grupo(false)).filter((s) => { const x = esperar(s, cer, dolar, "2018-01-01", HASTA)!; return x.accion < x.inflacion; }).length;
    assert.equal(valores.filter(([v]) => v).length, perdieron);
    assert.ok(perdieron > 0 && (await texto(p, "#esperar summary h3")).includes(`De 16 empresas, ${perdieron} perdieron`));
    // Con las otras 25: la lista crece sin perder el foco, y dice cuántas faltaban
    await p.locator("#esperar summary").first().click();
    await p.getByRole("button", { name: "Sumar las otras 25 empresas" }).click();
    await p.waitForFunction(() => document.querySelectorAll("#esperar .todas li").length === 39);
    const todas = Object.values(series).filter((s) => s.fechas[0]! < "2018-02").map((s) => esperar(s, cer, dolar, "2018-01-01", HASTA)!), pierden = todas.filter((x) => x.accion < x.inflacion).length;
    assert.ok((await texto(p, "#esperar summary h3")).includes(`De 39 empresas, ${pierden} perdieron`));
    assert.match(await texto(p, "#esperar > .nota"), /Faltan 2 empresas que todavía no estaban en la bolsa/);
    assert.deepEqual([await p.getByRole("button", { name: /Sumar las otras/ }).count(), await p.evaluate(() => document.activeElement!.tagName)], [0, "SUMMARY"]);
    await captura(p, "computadora-las-41");
    await p.selectOption("#desde-anio", "2009");
    assert.equal(await p.locator("#esperar .barra-h").count(), 2);
    assert.match(await texto(p, "#esperar"), /publica esa tasa para personas desde enero de 2010.*publica ese dato desde junio de 2010/);
    assert.doesNotMatch(await texto(p, "#t-esperar"), /plazo fijo/);
    // El plazo fijo empieza antes que el dólar
    await p.selectOption("#desde-anio", "2010");
    await p.selectOption("#desde-mes", "01");
    assert.equal(await p.locator("#esperar .plazo").count(), 1);
    assert.equal(await p.locator("#esperar .dolar").count(), 0);
    // Una empresa que empezó después: ofrece sus propios años
    await p.selectOption("#empresa", "SUPV");
    assert.equal(await p.locator("#desde-anio option").first().innerText(), series.SUPV!.fechas[0]!.slice(0, 4));
    await c.close();
  },
  async "repartir: cada cifra sale de los datos, con cualquier empresa, fecha y cantidad"() {
    const { c, p, errores } = await abrir(), listas = ["Segunda empresa", "Tercera empresa", "Cuarta empresa"];
    const revisar = async (todas: string[], desde: string) => {
      const j = juntar(todas.map((t) => series[t]!), desde)!, filas = [j.repartido, ...j.solas], valor = valorAl(cer, HASTA)! / valorAl(cer, j.fechas[0]!)!;
      assert.deepEqual((await p.locator("#repartir figure:nth-child(1) .barra-h b").allInnerTexts()).map(n), filas.map((v) => n(`−${f.pct(-(peorCaida(v)?.cambio ?? 0) * 100)}`)), todas.join());
      assert.deepEqual((await p.locator("#repartir figure:nth-child(2) .barra-h b").allInnerTexts()).map(n), [...filas.map((v) => v.at(-1)!), valor].map((v) => n(f.plata(100_000 * v))), todas.join());
      assert.ok((await texto(p, "#repartir .nota")).includes(`del ${f.dia(j.fechas[0]!)} al ${f.dia(HASTA)}`));
      const finales = todas.map((t, i) => [j.solas[i]!.at(-1)!, EMPRESAS.find((e) => e.ticker === t)!.nombre] as const).sort((a, b) => b[0] - a[0]);
      assert.ok((await texto(p, "#repartir .medio")).includes(`con todo en ${finales[0]![1]} hoy tendrías más, y con todo en ${finales.at(-1)![1]}, menos`));
      return j.fechas[0]!;
    };
    const fecha = async () => `${await p.inputValue("#desde-anio")}-${await p.inputValue("#desde-mes")}-01`;
    await revisar(["GGAL", "YPFD", "PAMP"], await fecha());
    // La empresa elegida arriba da lo mismo en las dos secciones
    assert.equal(await p.locator("#esperar .accion b").innerText(), await p.locator("#repartir figure:nth-child(2) .accion b").first().innerText());
    // Cambia la fecha arriba: cambia acá
    await p.selectOption("#desde-anio", "2018");
    await p.selectOption("#desde-mes", "01");
    await revisar(["GGAL", "YPFD", "PAMP"], "2018-01-01");
    await p.getByLabel(listas[2]!).selectOption("SUPV");
    await revisar(["GGAL", "YPFD", "PAMP", "SUPV"], "2018-01-01");
    // Con dos, y sin poder repetir una empresa
    await p.getByLabel(listas[2]!).selectOption("");
    await p.getByLabel(listas[1]!).selectOption("");
    await revisar(["GGAL", "YPFD"], "2018-01-01");
    assert.equal(await p.getByLabel(listas[2]!).isVisible(), false, "la cuarta no se ofrece sin tercera");
    assert.equal(await p.getByLabel(listas[1]!).locator("option[value=YPFD], option[value=GGAL]").count(), 0);
    // La elegida arriba pasa a ser una que ya estaba: no se repite
    await p.selectOption("#empresa", "YPFD");
    await revisar(["YPFD", "GGAL", "PAMP"], "2018-01-01");
    // Una con menos historia corre el comienzo de todas, y se dice
    await p.selectOption("#desde-anio", "2009");
    await p.getByLabel(listas[0]!).selectOption("SUPV");
    const inicio = await revisar(["YPFD", "SUPV", "PAMP"], "2009-01-01");
    assert.ok(inicio > "2015" && /no tenemos precios anteriores de Supervielle/.test(await texto(p, "#repartir")));
    assert.deepEqual(errores, []);
    await c.close();
  },
  async "repartir: muestra también cuando no ayudó, y se maneja con el teclado"() {
    const { c, p } = await abrir({ viewport: { width: 390, height: 844 } }), vistos = new Set<string>();
    for (const { ticker, nombre } of PRINCIPALES) {
      await p.selectOption("#empresa", ticker);
      const cifras = (await p.locator("#repartir figure:nth-child(1) .barra-h b").allInnerTexts()).map((x) => Number(x.replace(/[^\d,]/g, "").replace(",", "."))), t = await texto(p, "#t-repartir");
      if (Math.abs(cifras[1]! - cifras[0]!) > 2.1) assert.match(t, cifras[0]! < cifras[1]! ? /caída habría sido menor/ : /caída habría sido mayor/, nombre);
      vistos.add(/(menor|mayor|casi igual)/.exec(t)![1]!).add(/(más plata|menos plata|casi lo mismo)/.exec(t)![1]!);
      await sinDesborde(p);
    }
    for (const x of ["menor", "mayor", "más plata", "menos plata"]) assert.ok(vistos.has(x), `aparece «${x}»`);
    await p.selectOption("#empresa", "GGAL");
    const antes = await texto(p, "#repartir figure");
    await p.focus("#desde-anio");
    for (let i = 0; i < 12 && await p.evaluate(() => document.activeElement!.getAttribute("aria-label")) !== "Segunda empresa"; i++) await p.keyboard.press("Tab");
    await p.keyboard.press("ArrowUp"); // YPF es la última de su rubro
    assert.notEqual(await texto(p, "#repartir figure"), antes);
    await c.close();
  },
  async "¿la empresa gana plata?: las 41, con y sin datos, en teléfono y computadora"() {
    await Promise.all(([["computadora", 1280, 900], ["telefono", 390, 844], ["angosto", 320, 640]] as const).flatMap(([nombre, width, height]) => (["light", "dark"] as const).map(async (colorScheme) => {
      const { c, p, errores, pedidos } = await abrir({ viewport: { width, height }, colorScheme }), tema = colorScheme === "dark" ? "oscuro" : "claro";
      for (const { ticker, nombre: quien } of EMPRESAS) {
        await p.selectOption("#empresa", ticker);
        await p.waitForFunction((x) => document.querySelector("#riesgo .respuesta")!.textContent!.includes(` en ${x}. En las`), quien);
        const anios = BALANCES[ticker], t = await texto(p, "#balances"), casillas = p.locator("#balances .anios li");
        assert.ok(t.startsWith("¿La empresa gana plata?"), t);
        assert.equal(await casillas.count(), anios ? 8 : 0, quien);
        if (anios) {
          assert.ok(t.includes(resumen(anios)), quien);
          // Cada casillero lo dice con palabras y con un dibujo distinto, no solo con color
          assert.deepEqual((await casillas.allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim()), anios.map((a) => `${a.anio} ${{ gano: "Ganó", perdio: "Perdió", "sin confirmar": "Sin confirmar" }[a.signo]}`));
          assert.equal(await casillas.locator("path").evaluateAll((l) => new Set(l.map((x) => x.getAttribute("d"))).size), new Set(anios.map((a) => a.signo)).size);
          for (const a of anios) if (a.signo === "sin confirmar") assert.ok(t.includes(`${a.anio}, sin confirmar. ${a.motivo}`), quien);
          assert.ok(await casillas.evaluateAll((l) => l.every((x) => x.scrollWidth <= x.clientWidth)), `${quien}: el texto entra en el casillero a ${width}`);
          assert.match(t, /no significa que la acción vaya a subir.*Un año malo tampoco la condena/);
          assert.equal(/cierra sus cuentas en junio/.test(t), ticker === "CRES" || ticker === "IRSA");
        } else assert.match(t, new RegExp(`De ${quien} no tenemos ese dato\\. Que falte no dice nada malo de la empresa`));
        assert.doesNotMatch(t, /\$|millones|undefined|false/);
        await sinDesborde(p);
        if (CAPTURAS && ["GGAL", "YPFD", "CRES", "TXAR", "BMA", "HAVA"].includes(ticker)) { await p.evaluate(() => document.fonts.ready); await p.locator("#balances").screenshot({ path: join(CAPTURAS, `balances-${ticker}-${nombre}-${tema}.png`) }); }
      }
      // Con el teclado: del resumen a los enlaces
      await p.selectOption("#empresa", "EDN");
      await p.focus("#balances summary");
      await p.keyboard.press("Enter");
      await p.keyboard.press("Tab");
      assert.match(await p.evaluate(() => (document.activeElement as HTMLAnchorElement).href), /sec\.gov.*CIK=1395213/);
      assert.equal(await p.locator("#balances details a").count(), 4);
      await sinDesborde(p);
      assert.ok(!pedidos.some((u) => u.includes("sec.gov")), "la página no le pide nada a la SEC");
      assert.deepEqual(errores, []);
      await c.close();
    })));
  },
  async "si no llega la tasa, el plazo fijo no se muestra y se explica; lo demás sigue"() {
    // La copia termina hace dos meses para el plazo fijo: sin tasa nueva no se sabe a cuánto se renovó
    const { c, p } = await abrir({ horas: 24 * 20, sinTasa: true, cambiar: (x) => { x.tasa = x.tasa.map((v: number | null, i: number) => (FECHAS[i]! > sumarDias(HASTA, -60) ? null : v)); } });
    await p.locator("#esperar > .nota", { hasText: "último precio que informaba data912" }).waitFor();
    assert.match(await texto(p, "#esperar"), /El plazo fijo no aparece porque no pudimos traer la tasa de estos días/);
    assert.deepEqual([await p.locator("#esperar .plazo").count(), await p.locator("#esperar .dolar").count()], [0, 1]);
    assert.doesNotMatch(await texto(p, "#t-esperar"), /plazo fijo/);
    await c.close();
  },
  async "monto vacío, con letras, chico o enorme: se explica y la cuenta sigue"() {
    const { c, p } = await abrir({ viewport: { width: 390, height: 844 } }), error = () => texto(p, "#error-monto");
    for (const [v, dice, usa] of [["", /Escribí un monto.*usa \$ 100\.000/, "$ 100.000"], ["hola", /solo con números/, "$ 100.000"], ["5", /El mínimo es \$ 100\./, "$ 100.000"], ["99999999999999", /El máximo es \$ 1\.000 millones/, "$ 1.000 millones"]] as const) {
      await p.fill("#monto", v);
      assert.match(await error(), dice);
      assert.equal(await p.getAttribute("#monto", "aria-invalid"), "true");
      assert.ok((await texto(p, "#riesgo .respuesta")).includes(`Eso si ponés ${usa} en`), v);
      await sinDesborde(p);
    }
    await captura(p, "telefono-monto-enorme");
    await p.fill("#monto", "$ 1500000");
    await p.keyboard.press("Enter");
    assert.deepEqual([await p.inputValue("#monto"), await p.innerText("#error-monto")], ["1.500.000", ""]);
    await c.close();
  },
  async "se usa entera con el teclado"() {
    const { c, p } = await abrir();
    const antes = await p.innerText("h1");
    await p.focus("#monto");
    await p.keyboard.press("Tab");
    assert.equal(await p.evaluate(() => document.activeElement!.id), "empresa");
    await p.keyboard.press("ArrowDown");
    assert.notEqual(await p.innerText("h1"), antes);
    await p.keyboard.press("Tab");
    await p.keyboard.press("ArrowLeft");
    assert.match(await p.innerText("h1"), /En dos semanas/);
    await p.keyboard.press("Tab");
    await p.keyboard.press("Enter");
    assert.ok(await p.locator("#riesgo details").evaluate((d) => (d as HTMLDetailsElement).open));
    await c.close();
  },
  async "copia vieja: pide solo la empresa elegida, una vez, y la guarda un día"() {
    const { c, p, pedidos, errores } = await abrir({ horas: 24 * 20 }), a912 = () => pedidos.filter((u) => u.includes("data912.com/historical")).map((u) => u.split("/").at(-1));
    const nueva = f.dia(sumarDias(HASTA, 3));
    await p.getByText(`Precios de Galicia al ${nueva}`).waitFor();
    assert.deepEqual(a912(), ["GGAL"]);
    // Pasar rápido por varias pide solo la última
    await p.locator("#empresa").evaluate((e: HTMLSelectElement) => { for (const t of ["ALUA", "BBAR", "YPFD"]) { e.value = t; e.dispatchEvent(new Event("change")); } });
    await p.getByText(`Precios de YPF al ${nueva}`).waitFor();
    await p.selectOption("#empresa", "GGAL");
    await p.getByText(`Precios de Galicia al ${nueva}`).waitFor();
    assert.deepEqual(a912(), ["GGAL", "YPFD"]);
    await p.reload();
    await p.getByText(`Precios de Galicia al ${nueva}`).waitFor();
    assert.deepEqual([a912(), errores], [["GGAL", "YPFD"], []]);
    await c.close();
  },
  async "al entrar con copia vieja, la lista entera usa el último precio, con un pedido por hora"() {
    for (const [nombre, width, height] of [["computadora", 1280, 900], ["telefono", 390, 844]] as const) {
      const { c, p, pedidos, errores } = await abrir({ horas: 24 * 20, viewport: { width, height } }), vivos = () => pedidos.filter((u) => u.includes("/live/")).length, series30 = () => pedidos.filter((u) => /monetarias\/\d/.test(u)).length;
      await p.locator("#esperar .nota", { hasText: "último precio que informaba data912" }).first().waitFor();
      await p.getByText(`Precios de Galicia al ${f.dia(sumarDias(HASTA, 3))}`).waitFor();
      const desde = `${await p.inputValue("#desde-anio")}-${await p.inputValue("#desde-mes")}-01`, hoy = sumarDias(HASTA, 4), nota = await texto(p, "#esperar > .nota");
      assert.ok(nota.includes(`el ${f.dia(hoy)} a las 12:00, que puede ser de ese día o del último día de bolsa.`), nota);
      assert.doesNotMatch(nota, /Las otras empresas|Con un precio anterior|No pudimos/);
      const valores = Object.fromEntries(await p.locator("#esperar .todas li").evaluateAll((l) => l.map((x) => [x.querySelector(".quien")!.textContent, x.querySelector("b")!.textContent])));
      for (const { ticker, nombre: quien } of PRINCIPALES) {
        const e = esperar(series[ticker]!, cer, dolar, desde, HASTA);
        if (e && series[ticker]!.fechas[0]!.slice(0, 7) <= desde.slice(0, 7)) assert.equal(n(valores[quien] ?? "falta"), n(f.plata(100_000 * 1.04 * e.accion / e.inflacion)), quien);
      }
      assert.ok((await texto(p, "#esperar .bajada")).includes(`serían ${n(valores.Galicia!)}`), "la elegida dice lo mismo arriba y en la lista");
      await sinDesborde(p);
      await captura(p, `${nombre}-lista-al-dia`);
      await p.selectOption("#empresa", "YPFD");
      await p.getByText(`Precios de YPF al ${f.dia(sumarDias(HASTA, 3))}`).waitFor();
      assert.deepEqual([vivos(), series30()], [1, 3]);
      await p.reload();
      await p.locator("#esperar > .nota", { hasText: "último precio" }).waitFor();
      await p.selectOption("#empresa", "PAMP");
      await p.getByText(`Precios de Pampa Energía al ${f.dia(sumarDias(HASTA, 3))}`).waitFor();
      assert.deepEqual([vivos(), series30(), errores], [1, 3, []]);
      await c.close();
    }
  },
  async "la lista trae precios raros: esas empresas siguen con el anterior y se avisa"() {
    const { c, p } = await abrir({ horas: 24 * 20, vivo: "raro", viewport: { width: 390, height: 844 } });
    await p.getByText(`Precios de Galicia al ${f.dia(sumarDias(HASTA, 3))}`).waitFor();
    await p.locator("#esperar > .nota", { hasText: "Con un precio anterior" }).waitFor();
    const nota = await texto(p, "#esperar > .nota");
    for (const [t, dia] of [["YPFD", HASTA], ["EDN", HASTA], ["ALUA", HASTA], ["GGAL", sumarDias(HASTA, 3)]] as const) assert.ok(nota.includes(`${EMPRESAS.find((e) => e.ticker === t)!.nombre} (${f.dia(dia)})`), `${t}: ${nota}`);
    assert.match(nota, /el nuevo no llegó bien.*no sabemos por qué/);
    // En el reparto, si una sola quedó con el precio anterior, quedan todas
    assert.match(await texto(p, "#repartir .nota"), new RegExp(`usa los precios del ${f.dia(HASTA)}`));
    await sinDesborde(p);
    await captura(p, "telefono-lista-rara");
    await c.close();
  },
  async "si solo falla la lista, queda la copia con su fecha; lento, la página se usa igual"() {
    await Promise.all((["caido", "roto", "lento"] as const).map(async (vivo) => {
      const { c, p } = await abrir({ horas: 24 * 20, vivo });
      await p.getByText(`Precios de Galicia al ${f.dia(sumarDias(HASTA, 3))}`).waitFor();
      assert.match(await texto(p, "#esperar > .nota"), new RegExp(`Las otras empresas, con precios al ${f.dia(HASTA)}`));
      const dice = { caido: "data912 no contestó", roto: "data912 contestó algo que no se entiende", lento: "data912 tardó demasiado" }[vivo];
      await p.locator("#esperar > .nota", { hasText: `No pudimos traer los últimos precios de todas: ${dice}.` }).waitFor({ timeout: 15_000 });
      await c.close();
    }));
  },
  async "data912 caído, roto o con un salto raro: queda la copia, con su fecha y el motivo"() {
    await Promise.all((["caido", "roto", "salto"] as const).map(async (data912) => {
      const { c, p, pedidos } = await abrir({ data912, horas: 30 }), estado = p.locator("#riesgo .estado");
      await estado.getByText("No pudimos traer los más nuevos").waitFor();
      assert.match(n(await estado.innerText()), new RegExp(`Precios de Galicia al ${f.dia(HASTA)}.*${{ caido: "no contestó", roto: "contestó algo que no se entiende", salto: "un salto de precio sin explicación" }[data912]}`));
      assert.ok((await texto(p, "h1")).includes(esperado("GGAL", 100_000, 21, "2017-01-01").rango[0]!));
      if (data912 === "caido") await captura(p, "computadora-data912-caido", false);
      await p.getByRole("button", { name: "Probar de nuevo" }).first().click();
      await p.waitForTimeout(300);
      for (const [que, veces] of [["historical", 2], ["live", data912 === "salto" ? 1 : 2]] as const) assert.equal(pedidos.filter((u) => u.includes(`data912.com/${que}`)).length, veces, `${que}: solo insiste si se lo piden`);
      await c.close();
    }));
  },
  async "data912 lento: la página se usa igual y a los 12 segundos lo dice"() {
    const { c, p } = await abrir({ data912: "lento", horas: 30 });
    assert.match(await texto(p, "#riesgo .estado"), /Buscando si hay más nuevos/);
    await p.fill("#monto", "200000");
    assert.match(await texto(p, "#riesgo .respuesta"), /\$ 200\.000/);
    await p.locator("#riesgo .estado", { hasText: "tardó demasiado" }).waitFor({ timeout: 15_000 });
    await c.close();
  },
  async "sin internet: precios de la copia, y lo demás se explica"() {
    const { c, p } = await abrir({ sinRed: true, horas: 24 * 30 });
    await p.getByText("No pudimos traer los más nuevos").waitFor();
    assert.match(await texto(p, "#noticias"), /no se pudieron leer/);
    await p.waitForSelector("#economia .banda");
    assert.ok(await p.isVisible("#caida .lienzo svg"));
    await c.close();
  },
  async "empresa con historia corta o recién llegada, y copia ilegible"() {
    const cortar = (n: number) => (x: any) => { x.precios = { ...x.precios, SUPV: x.precios.SUPV.map((v: number | null, i: number) => (i < FECHAS.length - n ? null : i === FECHAS.length - n ? Math.round(Math.log(series.SUPV!.cierres.at(-n)!) * 2000) : v)) }; };
    const a = await abrir({ cambiar: cortar(20) });
    await a.p.selectOption("#empresa", "SUPV");
    assert.match(await texto(a.p, "h1"), /muy poca historia/);
    assert.match(await texto(a.p, "#t-esperar"), /lleva muy poco tiempo/);
    assert.deepEqual(a.errores, []);
    await a.p.selectOption("#empresa", "YPFD");
    assert.match(await texto(a.p, "h1"), /lo más común/);
    await a.c.close();
    const b = await abrir({ cambiar: (x) => { x.version = 9; } });
    assert.match(await texto(b.p, "#principal"), /No pudimos abrir los precios.*Probar de nuevo/);
    await b.c.close();
  },
  async "una empresa suspendida no viene en la copia: no se ofrece y lo demás sigue"() {
    const { c, p, errores } = await abrir({ horas: 24 * 20, cambiar: (x) => { x.precios = { ...x.precios }; delete x.precios.YPFD; } });
    await p.getByText(`Precios de Galicia al ${f.dia(sumarDias(HASTA, 3))}`).waitFor();
    await p.locator("#esperar > .nota", { hasText: "último precio que informaba data912" }).waitFor();
    assert.deepEqual([await p.locator("#empresa option").count(), await p.locator("option[value=YPFD]").count()], [40, 0]);
    await p.selectOption("#desde-anio", "2018");
    assert.match(await texto(p, "#esperar summary h3"), /^De 15 empresas/);
    assert.match(await texto(p, "#repartir .bajada"), /entre Galicia, Pampa Energía y Transener/);
    assert.deepEqual(errores, []);
    await c.close();
  },
  async "el menú: Acciones por defecto, enlaces a secciones, atrás y teclado, y cada apartado se baja recién al abrirlo"() {
    for (const [width, height] of [[1280, 900], [390, 844], [320, 640]] as const) {
      const { c, p, pedidos } = await abrir({ viewport: { width, height }, hash: "#adivinar" }), actual = () => p.evaluate(() => document.querySelector("#menu [aria-current]")?.textContent ?? "Acciones");
      await p.waitForFunction(() => scrollY > 1000);
      assert.equal(await actual(), "Acciones");
      const enlaces = await p.locator("#menu a").evaluateAll((l) => l.map((x) => [x.getAttribute("href")!.slice(1), x.textContent!] as const));
      assert.equal(enlaces[0]![0], "acciones");
      assert.equal(await p.isVisible("#menu"), enlaces.length > 1, "con un solo apartado no hay menú");
      await sinDesborde(p);
      if (enlaces.length > 1) {
        assert.ok(await p.locator("#menu a").evaluateAll((l) => l.every((x) => { const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height >= 44 && r.top >= 0; })), "el menú entra entero a " + width);
        await p.selectOption("#empresa", "YPFD");
        for (const [id, nombre] of enlaces.slice(1)) {
          const antes = pedidos.length;
          await p.focus(`#menu a[href="#${id}"]`);
          await p.keyboard.press("Enter");
          await p.waitForFunction((x) => document.title.startsWith(x), nombre);
          await p.waitForFunction(() => document.activeElement?.id === "contenido" && scrollY === 0);
          assert.ok(pedidos.slice(antes).some((u) => u.endsWith(".js")), `${nombre} se baja recién ahora`);
          assert.deepEqual([await actual(), await p.locator("#riesgo").count()], [nombre, 0]);
          assert.ok(await p.isVisible("#noticias"));
          await sinDesborde(p);
          await captura(p, `menu-${id}-${width}`, false);
        }
        await p.goBack();
        for (let i = 2; i < enlaces.length; i++) await p.goBack();
        await p.waitForSelector("#riesgo h1");
        assert.equal(await p.inputValue("#empresa"), "YPFD", "al volver está como se lo dejó");
        await p.goto(`${URL_BASE}#${enlaces.at(-1)![0]}`);
        await p.waitForFunction(() => !document.querySelector("#riesgo"));
      }
      await p.evaluate(() => { location.hash = "#esperar"; });
      await p.waitForFunction(() => Math.abs(document.querySelector("#esperar")?.getBoundingClientRect().top ?? 1e4) < 200);
      await p.click(".marca");
      await p.waitForFunction(() => scrollY === 0 && !location.hash);
      await c.close();
    }
  },
  async "letras, bonos y CEDEARs dentro del menú: enlace directo, ida y vuelta, tema, un solo pedido de bonos y nadie pisa a nadie"() {
    // La copia de cada uno tiene más de un día: los dos piden la lista de bonos
    const dia = "2026-12-28", medir = (p: Page) => p.evaluate(() => Object.fromEntries(["#riesgo h1", "#monto", "#empresa", "#riesgo .elegir, #riesgo form", "#riesgo .casillas", "#esperar h2", "#esperar .barras", "#noticias", "footer", "#menu", ".marca"].flatMap((q) => { const e = document.querySelector(q)!, s = getComputedStyle(e); return [[`${q} ancho`, e.getBoundingClientRect().width], ...[...s].map((k) => [`${q} ${k}`, s.getPropertyValue(k)])]; })));
    for (const [nombre, width, height] of [["computadora", 1280, 900], ["telefono", 390, 844], ["angosto", 320, 640]] as const) {
      const { c, p, pedidos, errores } = await abrir({ viewport: { width, height }, dia }), van = (que: RegExp) => pedidos.filter((u) => que.test(u)).length;
      const repetidos = () => p.evaluate(() => { const l = [...document.querySelectorAll("[id]")].map((e) => e.id); return l.filter((x, i) => l.indexOf(x) !== i); });
      assert.equal(van(/letras|bonos|cedears|arg_notes|arg_bonds/), 0, "abrir Acciones no baja nada de los otros");
      await p.fill("#monto", "250000");
      // Elegido a mano, como va a quedar después
      await p.click("#tema");
      await p.click("#tema");
      await p.evaluate(() => { (document.activeElement as HTMLElement).blur(); });
      const antes = await medir(p);
      const ir = async (id: string) => { await p.focus(`#menu a[href="#${id}"]`); await p.keyboard.press("Enter"); await p.waitForSelector(id === "acciones" ? "#riesgo h1" : `.${id} h1`); await p.waitForFunction(() => scrollY === 0 && document.activeElement?.id === "contenido"); assert.deepEqual(await repetidos(), []); await sinDesborde(p); };
      await ir("letras");
      await p.locator(".letras .nota", { hasText: /28\/12|28 de diciembre/ }).first().waitFor();
      await p.fill("#letras-monto", "300000");
      await captura(p, `menu-letras-${nombre}`);
      await ir("bonos");
      await p.locator(".bonos .estado", { hasText: "Con el último precio" }).waitFor();
      await p.fill("#bonos-monto", "400000");
      await captura(p, `menu-bonos-${nombre}`);
      assert.deepEqual([van(/arg_bonds/), van(/arg_notes/), van(/assets\/letras-.*json/), van(/assets\/precios-bonos/)], [1, 1, 1, 1]);
      // El tema vale para todos
      await p.click("#tema");
      const oscuro = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
      await p.goBack();
      await p.waitForSelector(".letras h1");
      assert.deepEqual([await p.inputValue("#letras-monto"), await p.evaluate(() => getComputedStyle(document.body).backgroundColor)], ["300.000", oscuro]);
      await captura(p, `menu-letras-${nombre}-oscuro`, false);
      await p.click("#tema");
      await p.goBack();
      await p.waitForSelector("#riesgo h1");
      assert.equal(await p.inputValue("#monto"), "250.000", "cada apartado conserva su monto");
      await p.goForward();
      await p.goForward();
      await p.waitForSelector(".bonos h1");
      assert.equal(await p.inputValue("#bonos-monto"), "400.000");
      await ir("cedears");
      await p.fill("#cedears-monto", "500000");
      await captura(p, `menu-cedears-${nombre}`);
      await ir("bonos");
      await ir("cedears");
      assert.deepEqual([await p.inputValue("#cedears-monto"), van(/assets\/cedears-.*json/), van(/arg_cedears/)], ["500.000", 1, 0], "con la copia del día no pide nada");
      await ir("acciones");
      await p.evaluate(() => { (document.activeElement as HTMLElement).blur(); });
      const despues = await medir(p);
      assert.deepEqual(Object.entries(antes).filter(([k, v]) => despues[k] !== v).map(([k, v]) => [k, v, despues[k]]), [], "los estilos de los otros no cambian Acciones");
      assert.deepEqual([van(/arg_bonds/), errores], [1, []]);
      await c.close();
    }
    for (const [hash, donde, titulo] of [["#letras", ".letras h1", "Letras"], ["#bonos", ".bonos h1", "Bonos"], ["#cedears", ".cedears h1", "CEDEARs"], ["#bonos-caida", "#bonos-caida h2", "Bonos"], ["#cedears-separar", "#cedears-separar h2", "CEDEARs"]] as const) {
      const { c, p, pedidos, errores } = await abrir({ hash, dia, viewport: { width: 390, height: 844 } });
      await p.waitForSelector(donde);
      await p.waitForFunction((x) => Math.abs(document.querySelector(x)!.getBoundingClientRect().top) < 500, donde);
      assert.equal(await p.evaluate(() => scrollY > 300), hash.includes("-"), hash);
      assert.deepEqual([await p.title(), await p.innerText("#menu [aria-current]"), await p.locator("#riesgo").count()], [`${titulo}: InversionesARG`, titulo, 0]);
      assert.ok(!pedidos.some((u) => /assets\/(datos|mas)-/.test(u)), "no baja los precios de las acciones");
      assert.deepEqual(errores, []);
      await c.close();
    }
  },
  async "las otras 25: están en la lista por rubro, se bajan una sola vez al elegir una y dicen si se negocian poco"() {
    for (const [nombre, width, height] of [["computadora", 1280, 900], ["telefono", 390, 844], ["angosto", 320, 640]] as const) {
      const { c, p, pedidos, errores } = await abrir({ viewport: { width, height }, horas: 24 * 20 }), bajadas = () => pedidos.filter((u) => /assets\/mas-/.test(u)).length, lista = () => pedidos.filter((u) => u.includes("/live/")).length;
      await p.getByText(`Precios de Galicia al ${f.dia(sumarDias(HASTA, 3))}`).waitFor();
      assert.deepEqual([bajadas(), await p.locator("#empresa option").count(), await p.locator("#empresa optgroup").count()], [0, 41, 7], "la primera carga no las trae");
      await p.focus("#empresa");
      await p.keyboard.type("Havanna");
      await p.waitForFunction(() => /en Havanna\. En las/.test(document.querySelector("#riesgo .respuesta")!.textContent!));
      assert.match(await texto(p, "#riesgo"), /Se negocia poco\. En un día común, entre todos compran y venden unos \$ 12 millones en acciones de Havanna/);
      await p.getByText(`Precios de Havanna al ${f.dia(sumarDias(HASTA, 3))}`).waitFor();
      // La lista del último precio ya la tenía: no se vuelve a pedir
      assert.match(await texto(p, "#esperar > .nota"), /último precio que informaba data912/);
      assert.doesNotMatch(await texto(p, "#esperar > .nota"), /Con un precio anterior|Las otras empresas/);
      assert.equal(await p.getByText("Trayendo").count(), 0);
      await captura(p, `${nombre}-se-negocia-poco`, false);
      await sinDesborde(p);
      await p.locator("#riesgo details summary").click();
      assert.match(await texto(p, "#riesgo details"), /con 25 empresas.*La prueba junta a 25 empresas.*a 1 mes, la que menos acertó quedó adentro 72 de cada 100 veces, y la que más, 85/);
      await p.selectOption("#empresa", "BMA");
      await p.waitForFunction(() => /en Banco Macro\. En las/.test(document.querySelector("#riesgo .respuesta")!.textContent!));
      assert.equal(await p.getByText("Se negocia poco").isVisible(), false);
      await p.reload();
      await p.waitForSelector("#riesgo h1");
      await p.getByLabel("Segunda empresa").selectOption("LOMA");
      await p.locator("#repartir .bajada", { hasText: "Loma Negra" }).waitFor();
      assert.match(await texto(p, "#repartir .bajada"), /entre Galicia, Loma Negra y Pampa Energía en noviembre de 2018.*no tenemos precios anteriores de Loma Negra/);
      assert.deepEqual([bajadas(), lista(), errores], [2, 1, []], "una vez por visita");
      await sinDesborde(p);
      await c.close();
    }
  },
  async "si las otras 25 no llegan: sigue la anterior, se dice y se puede probar de nuevo"() {
    let hay = false;
    const { c, p } = await abrir({ viewport: { width: 390, height: 844 }, hayMas: () => hay }), antes = await p.innerText("h1");
    await p.selectOption("#empresa", "LOMA");
    await p.getByText("No pudimos traer los precios de Loma Negra. Seguís viendo Galicia.").waitFor();
    assert.deepEqual([await p.inputValue("#empresa"), await p.innerText("h1")], ["GGAL", antes]);
    await captura(p, "telefono-sin-las-otras", false);
    await sinDesborde(p);
    await p.getByLabel("Tercera empresa").selectOption("HAVA");
    await p.locator("#repartir .trayendo", { hasText: "No pudimos traer los precios de Havanna" }).waitFor();
    assert.equal(await p.getByLabel("Tercera empresa").inputValue(), "PAMP");
    await p.locator("#esperar summary").first().click();
    await p.getByRole("button", { name: "Sumar las otras 25 empresas" }).click();
    await p.getByText("No pudimos traer las otras empresas. Probá de nuevo.").waitFor();
    hay = true;
    await p.locator("#riesgo .trayendo button").click();
    await p.waitForFunction(() => /en Loma Negra\. En las/.test(document.querySelector("#riesgo .respuesta")!.textContent!));
    assert.equal(await p.locator("#riesgo .trayendo").innerText(), "");
    await c.close();
  },
  async "direcciones viejas: #cuenta lleva al inicio sin romperse"() {
    for (const hash of ["#cuenta", "#demo", "#fiabilidad"]) {
      const { c, p, errores } = await abrir({ hash });
      assert.equal(await p.evaluate(() => scrollY), 0);
      if (hash !== "#fiabilidad") assert.equal(await p.evaluate(() => location.hash), "");
      assert.ok(await p.isVisible("h1"));
      assert.deepEqual(errores, []);
      await c.close();
    }
  },
  async "las noticias son texto, con enlaces seguros, y se piden una sola vez por hora"() {
    const { c, p, pedidos } = await abrir();
    assert.equal(await p.evaluate(() => (window as { pwned?: number }).pwned), undefined);
    assert.equal(await p.locator("#noticias img, #noticias script, #noticias a[href^=javascript]").count(), 0);
    assert.match(await p.textContent("#noticias") ?? "", /YPF sube & baja[\s\S]*Menciona a YPFD/);
    assert.equal(await p.locator("#noticias .titulares li").count(), 4);
    await p.getByRole("button", { name: /Ver \d+ más/ }).click();
    assert.ok(await p.locator("#noticias .titulares li").count() > 4);
    await p.reload();
    await p.waitForSelector("#noticias .titulares");
    assert.equal(pedidos.filter((u) => u.includes("rss2json")).length, 2);
    await c.close();
  },
};
assert.deepEqual(distancias(FECHAS), cruda.dias);

let fallas = 0;
const elegidas = Object.entries(pruebas).filter(([nombre]) => nombre.includes(process.env.SOLO ?? ""));
await Promise.all(elegidas.map(async ([nombre, prueba]) => {
  try { await prueba(); console.log(`ok    ${nombre}`); } catch (e) { fallas++; console.error(`FALLA ${nombre}\n${e instanceof Error ? e.stack : e}`); }
}));
await navegador.close();
await servidor.close();
console.log(`${elegidas.length - fallas} de ${elegidas.length} pruebas bien`);
process.exit(fallas ? 1 : 0);
