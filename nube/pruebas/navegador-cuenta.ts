/**
 * «Mi cuenta» en un navegador real, con los emuladores de Firebase y un IOL simulado:
 * npm run test:cuenta (la inicia scripts/con-emuladores.mjs). CAPTURAS=carpeta guarda capturas.
 * Las cabeceras son las de firebase.json; solo cambian las direcciones de Firebase por las
 * del emulador. COOP=valor prueba otro Cross-Origin-Opener-Policy.
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { COMANDO } from "./comando.ts";
import { chromium, type BrowserContextOptions, type Page } from "playwright-core";
import { build, preview } from "vite";

const RAIZ = join(import.meta.dirname, ".."), CAPTURAS = process.env.CAPTURAS, PUERTO = 4182, BASE = `http://127.0.0.1:${PUERTO}/`;
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
const AUTH = "http://127.0.0.1:9399", DATOS = "http://127.0.0.1:8385/v1/projects/demo-inversionesarg/";
const configFile = join(RAIZ, "vite.config.ts"), outDir = join(RAIZ, "node_modules/.prueba-cuenta");
const cabeceras = Object.fromEntries(JSON.parse(readFileSync(join(RAIZ, "firebase.json"), "utf8")).hosting.headers[0].headers.map((c: { key: string; value: string }) => [c.key, c.value]));
const CSP = "Content-Security-Policy";
for (const [real, prueba] of [["https://inversiones-arg-73.firebaseapp.com/__/auth/iframe", `${AUTH}/emulator/auth/iframe`], ["https://identitytoolkit.googleapis.com/", `${AUTH}/identitytoolkit.googleapis.com/`],
  ["https://securetoken.googleapis.com/", `${AUTH}/securetoken.googleapis.com/`], ["https://firestore.googleapis.com/v1/projects/inversiones-arg-73/", DATOS]] as const) {
  assert.ok(cabeceras[CSP].includes(real), real);
  cabeceras[CSP] = cabeceras[CSP].replace(real, prueba);
}
if (process.env.COOP) cabeceras["Cross-Origin-Opener-Policy"] = process.env.COOP;
process.env.VITE_EMULADOR = "1";
await build({ root: RAIZ, configFile, logLevel: "error", build: { outDir, emptyOutDir: true } });
const servidor = await preview({ root: RAIZ, configFile, logLevel: "error", build: { outDir }, preview: { port: PUERTO, strictPort: true, headers: cabeceras } });
const navegador = await chromium.launch({ channel: process.env.CANAL ?? "msedge" });

// ---------- IOL y Banco Central simulados ----------
const TICKERS = ["GGAL", "BMA", "YPFD", "PAMP", "ECOG", "COME", "BYMA", "TGSU2", "TGNO4", "TECO2", "TXAR", "ALUA", "LOMA", "EDN", "SUPV", "BBAR", "CEPU", "CRES", "TRAN", "VALO"];
const PANEL = { titulos: TICKERS.map((simbolo) => ({ simbolo, descripcion: `Empresa simulada ${simbolo}`, ultimoPrecio: 1000, volumenNominal: 5000, variacion: 0.5 })) };
const dias = (n: number, paso = 1) => Array.from({ length: n }, (_, i) => new Date(Date.now() - (n - 1 - i) * paso * 86_400_000));
const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Papeles con tres años de historia, aunque se pidan diez. */
function serie(ticker: string, corridos = 1095) {
  let semilla = [...ticker].reduce((s, c) => s * 31 + c.charCodeAt(0), 7) >>> 0, precio = 500;
  const azar = () => (semilla = (semilla * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  return dias(corridos).filter((d) => d.getUTCDay() % 6).map((d) => {
    precio *= 1 + (azar() + azar() + azar() - 1.5) * 0.03;
    return { fechaHora: `${iso(d)}T17:00:00`, apertura: precio, maximo: precio * 1.01, minimo: precio * 0.99, ultimoPrecio: precio, volumenNominal: 1000 };
  }).reverse();
}
const VARIABLES: [number, string, number, number][] = [[4, "Tipo de cambio minorista (promedio vendedor)", 1000, 1], [27, "Inflación mensual (variación en %)", 2, 30], [28, "Inflación interanual (variación en % i.a.)", 30, 30],
  [30, "Coeficiente de Estabilización de Referencia (CER)", 500, 1], [1, "Reservas internacionales del BCRA", 40000, 1], [7, "Tasa BADLAR de bancos privados", 24, 1]];
function bcra(url: URL) {
  const id = Number(url.pathname.split("/").at(-1));
  if (!id) return { results: VARIABLES.map(([idVariable, descripcion, v]) => ({ idVariable, descripcion, ultValorInformado: v, ultFechaInformada: iso(new Date()) })) };
  const [, , valor, paso] = VARIABLES.find((v) => v[0] === id)!, filas = dias(Math.floor(3500 / paso), paso).map((d, i) => ({ fecha: iso(d), valor: valor * (1 + i / 5000) })).reverse();
  const desde = Number(url.searchParams.get("offset"));
  return { metadata: { resultset: { count: filas.length } }, results: [{ idVariable: id, detalle: filas.slice(desde, desde + 3000) }] };
}

let numero = 0;
const token = () => `TOKEN${++numero}SECRETO${"aB3-".repeat(20)}`;
/** Un número es un estado HTTP; un texto, el cuerpo tal cual con estado 200. */
type Iol = (ruta: string, token: string) => number | "corte" | { texto: string } | object;
const normal: Iol = (ruta) => ruta.includes("/merval/") ? PANEL : serie(ruta.split("/")[5]!);
const larga = (ruta: string) => { const [desde, hasta] = ruta.split("/").slice(8, 10); return Date.parse(hasta!) - Date.parse(desde!) > 1200 * 86_400_000; };
/** Como la sin ajustar de GGAL: con espacios y un día operación por operación hasta pasar los 8 MB. */
function pesada(ticker: string) {
  const filas = serie(ticker, 3500), dia = filas[1000]!, texto = JSON.stringify(filas, null, 4), una = JSON.stringify(dia, null, 4).length;
  return { texto: JSON.stringify([...filas, ...Array.from({ length: Math.ceil((8_000_000 - texto.length) / una) }, (_, i) => ({ ...dia, fechaHora: `${dia.fechaHora.slice(0, 10)}T11:00:00.${i}` }))], null, 4), ruedas: filas.length };
}
const HTML = { texto: "<html>Mantenimiento</html>" };
const conHistoria: Iol = (ruta, t) => !ruta.includes("/merval/") && larga(ruta) ? serie(ruta.split("/")[5]!, 3500) : normal(ruta, t);

async function abrir(iol: Iol = normal, contexto: BrowserContextOptions = {}) {
  const c = await navegador.newContext({ locale: "es-AR", viewport: { width: 1280, height: 900 }, ...contexto });
  // Anota lo que la página le pasa al trabajador, para buscar el token también ahí.
  await c.addInitScript(() => {
    const w = window as unknown as { enviado: string[] }, original = Worker.prototype.postMessage;
    w.enviado = [];
    // Copiar no toca el portapapeles de quien corre la prueba.
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => { (window as unknown as { copiado: string }).copiado = t; } } });
    Worker.prototype.postMessage = function (this: Worker, m: unknown) { w.enviado.push(JSON.stringify(m)); return original.call(this, m); } as typeof original;
  });
  const p = await c.newPage(), consola: string[] = [], ajeno: string[] = [], aIol: string[] = [];
  c.on("console", (m) => consola.push(`${m.type()}: ${m.text()}`));
  p.on("pageerror", (e) => consola.push(`error: ${e.stack}`));
  c.on("request", (r) => { if (new URL(r.url()).hostname !== "api.invertironline.com") ajeno.push([r.url(), JSON.stringify(r.headers()), r.postData() ?? ""].join(" ")); });
  const permitir = { "access-control-allow-origin": "*" };
  await c.route(/^https:\/\/(api\.|.*(google|gstatic))/, async (r) => {
    const pedido = r.request(), u = new URL(pedido.url());
    if (u.hostname === "api.bcra.gob.ar") return r.fulfill({ json: bcra(u), headers: permitir });
    if (u.hostname === "api.rss2json.com") return r.fulfill({ json: { status: "ok", items: [] }, headers: permitir });
    if (u.hostname !== "api.invertironline.com") return r.continue();
    aIol.push(`${pedido.method()} ${u.pathname}`);
    const x = iol(u.pathname, pedido.headers().authorization?.replace("Bearer ", "") ?? "");
    if (x === "corte") return r.abort();
    if (typeof x === "object" && "texto" in x) return r.fulfill({ body: x.texto as string, contentType: "text/html", headers: permitir });
    return typeof x === "number" ? r.fulfill({ status: x, json: { message: "Authorization has been denied for this request." }, headers: permitir }) : r.fulfill({ json: x, headers: permitir });
  });
  await p.goto(BASE);
  return { c, p, consola, ajeno, aIol };
}
type Sala = Awaited<ReturnType<typeof abrir>>;

async function ingresar({ c, p }: Sala, autorizar = true) {
  assert.ok(!(await p.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name))).some((n) => /cuenta|google/.test(n)), "Firebase no se baja antes de abrir la cuenta");
  await p.getByRole("link", { name: "Mi cuenta" }).click();
  const [ventana] = await Promise.all([c.waitForEvent("page"), p.getByRole("button", { name: "Entrar con Google" }).click()]);
  // La ventana del emulador muestra el botón antes de que responda.
  const generar = ventana.getByText("Auto-generate user information");
  for (let i = 0; i < 20 && !(await generar.isVisible()); i++) { await ventana.getByText("Add new account").click(); await ventana.waitForTimeout(500); }
  await generar.click();
  await ventana.getByRole("button", { name: /Sign in with Google/ }).click();
  await p.getByText("Tu cuenta todavía no está autorizada").waitFor({ timeout: 20_000 });
  const uid = await p.innerText("#uid");
  if (autorizar) {
    await admin(`autorizados/${uid}`, { method: "PATCH", body: "{}" });
    await p.getByRole("button", { name: "Ya me autorizaron" }).click();
    await p.getByText("Todavía no guardaste ninguno").waitFor();
  }
  return uid;
}
/** Toca «Descargar precios» y lee el archivo. */
async function precios(p: Page, boton = "Descargar precios"): Promise<[string, any]> {
  const [d] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: boton }).filter({ visible: true }).click()]), ruta = await d.path();
  const leido = JSON.parse(readFileSync(ruta, "utf8"));
  await d.delete();
  return [d.suggestedFilename(), leido];
}
async function admin(ruta: string, o: RequestInit = {}) {
  const r = await fetch(`${DATOS}databases/(default)/documents/${ruta}`, { ...o, headers: { authorization: "Bearer owner", "content-type": "application/json" } });
  assert.ok(r.ok, `${ruta}: ${r.status}`);
  return r.text();
}
const pegar = async (p: Page, t: string) => { const ya = p.getByRole("button", { name: "Ya tengo el token" }); await ya.or(p.getByLabel("Token de acceso de IOL")).waitFor(); if (await ya.isVisible()) await ya.click(); await p.getByLabel("Token de acceso de IOL").fill(t); await p.getByRole("button", { name: "Bajar precios y entrenar" }).click(); };

/** Busca los tokens en todo lo que la página pudo dejar escrito o mandar. */
async function sinRastro({ p, consola, ajeno, c }: Sala, uid: string, ...tokens: string[]) {
  const guardado = await p.evaluate(async () => {
    const bases = await Promise.all((await indexedDB.databases()).map(async ({ name }) => {
      const db = await new Promise<IDBDatabase>((bien, mal) => { const r = indexedDB.open(name!); r.onsuccess = () => bien(r.result); r.onerror = mal; });
      const filas = await Promise.all([...db.objectStoreNames].map((t) => new Promise((bien) => { const r = db.transaction(t).objectStore(t).getAll(); r.onsuccess = () => bien(r.result); })));
      db.close();
      return [name, filas];
    }));
    return JSON.stringify([{ ...localStorage }, { ...sessionStorage }, bases, document.cookie, location.href, history.state, document.documentElement.outerHTML,
      [...document.querySelectorAll("input")].map((i) => i.value), (window as unknown as { enviado: string[] }).enviado, await caches.keys()]);
  });
  const donde = { guardado, consola: consola.join("\n"), ajeno: ajeno.join("\n"), cookies: JSON.stringify(await c.cookies()), firestore: await admin(`usuarios/${uid}/informes`) };
  for (const [lugar, texto] of Object.entries(donde)) for (const t of tokens) assert.ok(!texto.includes(t), `el token aparece en: ${lugar}`);
}
const captura = async (p: Page, nombre: string) => { if (CAPTURAS) await p.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage: true }); };
const sinDesborde = async (p: Page) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "hay desplazamiento horizontal");
/**
 * Edge anota en la consola cada respuesta 401 o corte; no lleva el token y es esperable. También
 * la telemetría que a veces intenta el botón de Google (gen_204) y que la CSP frena.
 */
const problemas = (consola: string[]) => consola.filter((x) => /^(error|warning)/.test(x) && !/Failed to load resource|apis\.google\.com\/js\/gen_204/.test(x));

const pruebas: Record<string, () => Promise<void>> = {
  async "camino completo: ingresar, bajar, entrenar, guardar, abrir y borrar"() {
    const sala = await abrir(), { p, c, consola, aIol } = sala, uid = await ingresar(sala), t = token();
    await p.getByRole("button", { name: "Copiar comando" }).click();
    await p.getByText("Copiado.", { exact: true }).waitFor();
    assert.equal(await p.evaluate(() => (window as unknown as { copiado: string }).copiado), COMANDO, "el botón copia el texto que se prueba en PowerShell");
    assert.equal(await p.locator("#precios-reales pre").textContent(), COMANDO);
    await pegar(p, t);
    await p.getByText(/Precios de \d+ de 16 empresas/).waitFor();
    await captura(p, "cuenta-bajando");
    await p.getByRole("heading", { name: "Entrenando" }).waitFor({ timeout: 30_000 });
    assert.equal(aIol.length, 18, "lista, 16 empresas y una sola consulta de historia larga");
    assert.ok(aIol.every((x) => /^GET \/api\/v2\/(Cotizaciones\/acciones\/merval\/argentina|bCBA\/Titulos\/[A-Z0-9]+\/Cotizacion\/seriehistorica\/[\d-]{10}\/[\d-]{10}\/ajustada)$/.test(x)), aIol.join("\n"));
    const inicio = Date.now();
    await p.getByText("Este informe no está guardado").waitFor({ timeout: 170_000 });
    console.log(`  entrenó con 16 empresas simuladas en ${Math.round((Date.now() - inicio) / 1000)} s`);
    assert.equal(await p.locator("#mio-predicciones .pizarra tbody tr").count(), 16);
    assert.ok(await p.isVisible("#mio-fiabilidad .diferencia") && await p.isVisible("#mio-historico"));
    // En estos precios simulados el modelo le gana a «sube» pero no a «baja», y hay que explicarlo
    const gana = Number((await p.innerText("#mio-fiabilidad .lectura")).match(/entre ([+−]?)([\d,]+)/)![1] === "+"), explicado = await p.locator("#mio-fiabilidad .otra-regla, #mio-fiabilidad .lectura .juicio.bien").count();
    assert.equal(explicado, gana);
    const [archivo, bajado] = await precios(p);
    assert.match(archivo, /^precios-iol-\d{4}-\d{2}-\d{2}\.json$/);
    assert.deepEqual([bajado.completo, bajado.series.length, bajado.panel], [true, 17, PANEL], "16 empresas y la consulta larga que no alcanzó");
    for (const secreto of [t, uid, "@", "Bearer"]) assert.ok(!JSON.stringify(bajado).includes(secreto), secreto);
    await p.getByText("Economía al generar el informe").click();
    assert.match(await p.innerText("#informe .economia"), /Tasa BADLAR[\s\S]*Inflación|Inflación[\s\S]*Tasa BADLAR/);
    assert.doesNotMatch(await p.innerText("#informe"), /FALTANTE/);
    await p.getByRole("button", { name: "Guardar informe" }).click();
    await p.getByText("Lo volvimos a leer de la base y está completo.").waitFor();
    assert.equal(await p.getByRole("button", { name: "Guardar informe" }).count(), 0);
    await sinDesborde(p);
    await captura(p, "cuenta-informe-escritorio-claro");
    await p.emulateMedia({ colorScheme: "dark" });
    await captura(p, "cuenta-informe-escritorio-oscuro");
    await p.setViewportSize({ width: 390, height: 844 });
    await sinDesborde(p);
    await captura(p, "cuenta-informe-telefono-oscuro");
    await p.emulateMedia({ colorScheme: "light" });
    await captura(p, "cuenta-informe-telefono-claro");
    await sinRastro(sala, uid, t);
    await p.setViewportSize({ width: 1280, height: 900 });

    await p.reload();
    await p.getByRole("button", { name: /^Abrir el informe/ }).click();
    await p.locator("#mio-predicciones").waitFor();
    p.once("dialog", (d) => void d.accept());
    await p.getByRole("button", { name: /^Borrar el informe/ }).click();
    await p.getByText("Informe borrado.").waitFor();
    assert.deepEqual(JSON.parse(await admin(`usuarios/${uid}/informes`)), {});
    await p.getByRole("link", { name: "Demo" }).click();
    assert.ok(await p.isVisible("#predicciones") && !(await p.isVisible("#cuenta")));
    assert.deepEqual(problemas(consola), []);
    await c.close();
  },
  async "con diez años de historia aparece el plazo de 6 meses"() {
    const sala = await abrir(conHistoria), { p, c, aIol, consola } = sala, uid = await ingresar(sala), t = token();
    await pegar(p, t);
    await p.getByText(/Hay historia para el plazo de 6 meses: \d+ de 16/).waitFor({ timeout: 60_000 });
    await p.getByRole("heading", { name: "Entrenando" }).waitFor({ timeout: 60_000 });
    assert.equal(aIol.length, 33);
    const inicio = Date.now();
    await p.getByText(/6 meses: configuración/).waitFor({ timeout: 200_000 });
    const larga = Date.now();
    await p.getByText("Este informe no está guardado").waitFor({ timeout: 400_000 });
    console.log(`  con historia larga entrenó en ${Math.round((Date.now() - inicio) / 1000)} s, ${Math.round((Date.now() - larga) / 1000)} s para 6 meses`);
    await p.locator("#mio-predicciones").getByLabel("6 meses").check({ force: true });
    await captura(p, "cuenta-seis-meses");
    assert.equal(await p.locator("#mio-predicciones .pizarra tbody tr").count(), 16);
    assert.doesNotMatch(await p.innerText("#informe"), /Sin estimación|No se midió/);
    await sinRastro(sala, uid, t);
    assert.deepEqual(problemas(consola), []);
    await c.close();
  },
  async "un informe viejo se abre con su plazo real y sin lo que no se midió"() {
    const sala = await abrir(), { p, c, consola } = sala, uid = await ingresar(sala), ms = Date.UTC(2026, 0, 10);
    const { informe } = JSON.parse(readFileSync(join(RAIZ, "src/ejemplo/resultado.json"), "utf8"));
    for (const [k, ruedas] of [["2w", 14], ["1m", 30], ["6m", 180]] as const) { informe.horizontes[k].ruedas = ruedas; delete informe.horizontes[k].curva; delete informe.horizontes[k].fiabilidad; }
    informe.predicciones.forEach((x: any, i: number) => { for (const k of ["2w", "1m"]) x[k].retorno_pct = i / 10; }); // antes siempre había un número
    informe.generado_en = new Date(ms).toISOString();
    const guardar = (id: number, contenido: object) => admin(`usuarios/${uid}/informes/${id}`, { method: "PATCH", body: JSON.stringify({ fields: { version: { integerValue: 2 },
      generado_en: { timestampValue: new Date(id).toISOString() }, datos_hasta: { stringValue: informe.datos_hasta }, contenido: { stringValue: JSON.stringify(contenido) } } }) });
    await guardar(ms, informe);
    const nada = structuredClone(informe);
    for (const z of Object.values<any>(nada.horizontes)) { z.evaluable = false; z.motivo = "historia insuficiente"; }
    nada.generado_en = new Date(ms - 86_400_000).toISOString();
    await guardar(ms - 86_400_000, nada);
    await p.reload();
    await p.getByRole("button", { name: /^Abrir el informe/ }).first().click();
    assert.deepEqual(await p.locator("#mio-resultado .selector label").allInnerTexts(), ["3 semanas", "6 semanas"]);
    assert.equal(await p.locator("#mio-resultado .barras .serie").count(), 2, "sin la curva muestra los totales");
    assert.equal(await p.locator("#mio-fiabilidad .medida").count(), 2);
    assert.equal(await p.locator("#mio-fiabilidad .comparado, #mio-fiabilidad .periodos, #mio-fiabilidad .medida small").count(), 0, "lo que no traía no se dibuja");
    assert.match(await p.innerText("#mio-fiabilidad"), /informe anterior: no guardó/);
    assert.equal(await p.locator("#mio-predicciones .sin-senal").count(), 0);
    await captura(p, "cuenta-informe-viejo");
    await p.getByRole("button", { name: /^Abrir el informe/ }).nth(1).click();
    await p.getByText("no se pudo medir el modelo").waitFor();
    assert.equal(await p.locator("#mio-predicciones, #informe .selector").count(), 0);
    assert.deepEqual(problemas(consola), []);
    await c.close();
  },
  async "token vencido a mitad de descarga: otro sigue sin repetir"() {
    const a = token(), b = token();
    let n = 0;
    const sala = await abrir((ruta, t) => (t === a && ++n > 4 ? 401 : normal(ruta, t))), { p, c, aIol, consola } = sala, uid = await ingresar(sala);
    await pegar(p, a);
    await p.getByText("El token venció").waitFor();
    assert.match(await p.innerText("#precios-reales"), /Ya bajaron 3 de 16 empresas/);
    await captura(p, "cuenta-vencido");
    await pegar(p, b);
    await p.getByRole("heading", { name: "Entrenando" }).waitFor({ timeout: 30_000 });
    assert.equal(aIol.length, 19, "18 consultas y la que falló");
    await p.getByRole("button", { name: "Cancelar" }).click();
    await p.getByText("Los precios ya están bajados").waitFor();
    assert.equal((await precios(p))[1].series.length, 17, "se pueden guardar aunque se cancele");
    await sinRastro(sala, uid, a, b);
    assert.deepEqual(problemas(consola), []);
    await c.close();
  },
  async "la historia larga de todas se suma después, con otro token, y se guarda en la PC"() {
    const a = token(), b = token(), d = token();
    let n = 0;
    const sala = await abrir((ruta, t) => (t === b && ++n > 5 ? 401 : conHistoria(ruta, t))), { p, c, aIol, consola } = sala, uid = await ingresar(sala);
    const bajar = async (t: string) => { await p.getByLabel("Token de acceso de IOL").fill(t); await p.getByRole("button", { name: "Bajar la historia larga" }).click(); };
    await pegar(p, a);
    await p.getByRole("button", { name: "Cancelar" }).click({ timeout: 60_000 });
    await p.getByRole("button", { name: "Sumar la historia larga" }).click();
    await bajar(b);
    await p.getByText("El token venció").waitFor({ timeout: 60_000 });
    await p.getByText(/Ya bajaron 21 de 32 consultas/).waitFor();
    await captura(p, "cuenta-historia-larga");
    await p.getByRole("button", { name: "Seguir con la historia larga" }).click();
    await bajar(d);
    await p.getByText("Ya está la historia larga").waitFor({ timeout: 60_000 });
    assert.equal(aIol.length, 33 + 16 + 1, "no repite lo que ya bajó");
    const [, x] = await precios(p);
    assert.deepEqual([x.completo, x.series.length], [true, 48]);
    assert.equal(new Set(x.series.map((s: any) => `${s.ticker}/${s.ajuste}/${s.desde}`)).size, 48);
    await sinRastro(sala, uid, a, b, d);
    assert.deepEqual(problemas(consola), []);
    await c.close();
  },
  async "historia larga sin ajustar: 8 MB entran, y las que fallan no frenan y se anotan"() {
    const t = token(), b = token();
    let mal = true;
    const falla: Record<string, number | object> = { YPFD: HTML, PAMP: 404, ALUA: 500 };
    const sala = await abrir((ruta, x) => {
      const ticker = ruta.split("/")[5]!;
      if (!ruta.endsWith("/sinAjustar")) return conHistoria(ruta, x);
      return ticker === "GGAL" ? pesada(ticker) : (mal && falla[ticker]) || conHistoria(ruta, x);
    }), { p, c, aIol, consola } = sala, uid = await ingresar(sala);
    await p.getByRole("button", { name: "Ya tengo el token" }).click();
    await p.getByLabel(/Bajar también la historia larga/).check();
    await pegar(p, t);
    await p.getByRole("heading", { name: "Entrenando" }).waitFor({ timeout: 90_000 });
    await p.getByRole("button", { name: "Cancelar" }).click();
    await p.getByText("Fallaron 2 consultas a IOL").waitFor();
    await captura(p, "cuenta-historia-con-fallas");
    await sinDesborde(p);
    let [, x] = await precios(p);
    const ggal = x.series.find((s: any) => s.ticker === "GGAL" && s.ajuste === "sinAjustar");
    assert.deepEqual([ggal.filas.length, ggal.recibidas > 20_000, x.completo, x.series.length], [pesada("GGAL").ruedas, true, false, 16 + 32 - 3]);
    assert.deepEqual(x.faltan.map((f: any) => [f.ticker, f.motivo]).sort(), [["ALUA", "IOL respondió con un error 500"], ["PAMP", "IOL no la tiene"], ["YPFD", "IOL respondió algo que no son precios"]]);
    mal = false;
    const antes = aIol.length;
    await p.getByRole("button", { name: "Seguir con la historia larga" }).click();
    await p.getByLabel("Token de acceso de IOL").fill(b);
    await p.getByRole("button", { name: "Bajar la historia larga" }).click();
    await p.getByText("Ya está la historia larga").waitFor({ timeout: 30_000 });
    assert.equal(aIol.length - antes, 2, "pide solo las que fallaron");
    [, x] = await precios(p);
    assert.deepEqual([x.completo, x.series.length], [true, 47]);
    await sinRastro(sala, uid, t, b);
    assert.deepEqual(problemas(consola), []);
    await c.close();
  },
  async "si IOL no da la lista de empresas, entrena con la fija y el último cierre, y lo dice"() {
    const sala = await abrir((ruta, x) => ruta.includes("/merval/") ? { titulos: [] } : normal(ruta, x)), { p, c, consola } = sala, uid = await ingresar(sala), t = token();
    await pegar(p, t);
    await p.getByText("Este informe no está guardado").waitFor({ timeout: 170_000 });
    const informe = await p.innerText("#informe");
    assert.match(informe, /No se pudo leer la lista de empresas de IOL \(IOL la mandó vacía\)/);
    assert.match(informe, /IOL no dio el precio del momento\. Se muestra el último cierre de: .*GGAL \(\d\d\/\d\d\/\d{4}\)/);
    assert.match(informe, /Grupo Financiero Galicia/);
    assert.equal(await p.locator("#mio-predicciones .pizarra tbody tr").count(), 16);
    const [, x] = await precios(p);
    assert.deepEqual([x.panel_fijo, x.panel.titulos.length], [true, 20]);
    await captura(p, "cuenta-lista-fija");
    await sinRastro(sala, uid, t);
    assert.deepEqual(problemas(consola), []);
    await c.close();
  },
  async "cada causa tiene su aviso, con el paso, el detalle para copiar y lo ya bajado a mano"() {
    let responder: Iol = normal, n = 0;
    const sala = await abrir((ruta, x) => (ruta.includes("/merval/") || ++n <= 2 ? normal(ruta, x) : responder(ruta, x)), { viewport: { width: 390, height: 844 } }), { p, c, consola } = sala, uid = await ingresar(sala), t = token();
    responder = () => HTML;
    await pegar(p, t);
    const alerta = p.locator("#precios-reales [role=alert]");
    const revisar = async (titulo: RegExp, donde: RegExp, detalle: RegExp) => {
      await alerta.getByText(titulo).waitFor({ timeout: 30_000 });
      assert.match(await alerta.innerText(), donde);
      await alerta.getByRole("button", { name: "Copiar detalle" }).click();
      await alerta.getByText("Copiado.").waitFor();
      const copiado = await p.evaluate(() => (window as unknown as { copiado: string }).copiado);
      assert.match(copiado, detalle);
      assert.doesNotMatch(copiado, /SECRETO|Bearer|html|Mantenimiento/);
      assert.equal((await precios(p, "Descargar lo que ya bajó"))[1].series.length, 2);
      await sinDesborde(p);
    };
    await revisar(/no son precios/, /los tres años de TGNO4, sin ajustar \(estado HTTP 200\)/, /^InversionesARG · tres años TGNO4 sinAjustar .* · no-json · HTTP 200 · 26 caracteres · \d+ ms$/);
    await captura(p, "cuenta-pausa-telefono");
    responder = () => 500;
    await p.getByRole("button", { name: "Seguir" }).click();
    await revisar(/IOL respondió con un error/, /estado HTTP 500/, /· estado · HTTP 500 ·/);
    // Un error nuestro, al guardar en memoria lo que llegó bien
    responder = normal;
    await p.evaluate(() => {
      const w = window as unknown as { romper: boolean }, original = JSON.stringify;
      w.romper = true;
      JSON.stringify = ((x: any, ...r: []) => { if (w.romper && x?.[0]?.fechaHora) throw new RangeError("cuerpo SECRETO"); return original(x, ...r); }) as typeof JSON.stringify;
    });
    await p.getByRole("button", { name: "Seguir" }).click();
    await revisar(/Falló esta página, no IOL/, /TGNO4/, /· interno · RangeError/);
    await p.evaluate(() => { (window as unknown as { romper: boolean }).romper = false; });
    responder = () => 401;
    await p.getByRole("button", { name: "Seguir" }).click();
    await alerta.or(p.locator("#precios-reales [role=status]")).getByText("El token venció").waitFor();
    assert.equal((await precios(p, "Descargar lo que ya bajó"))[1].series.length, 2, "también sin token");
    responder = normal;
    await pegar(p, token());
    await p.getByRole("heading", { name: "Entrenando" }).waitFor({ timeout: 40_000 });
    await sinRastro(sala, uid, t);
    assert.deepEqual(problemas(consola), []);
    await c.close();
  },
  async "si guardar falla o no se puede releer, lo dice junto al botón y no lo da por guardado"() {
    const sala = await abrir(normal, { viewport: { width: 390, height: 844 } }), { p, c } = sala, uid = await ingresar(sala);
    await pegar(p, token());
    const falta = p.getByText("Este informe no está guardado"), guardar = p.locator(".cabecera-informe").getByRole("button", { name: /Guardar informe|Reintentar/ });
    await falta.waitFor({ timeout: 170_000 });
    await captura(p, "cuenta-sin-guardar");
    // Sigue a la vista al final del informe, no solo arriba
    await p.evaluate(() => scrollTo(0, document.querySelector("#mio-predicciones")!.getBoundingClientRect().top + scrollY));
    await p.waitForTimeout(700);
    const caja = (await guardar.boundingBox())!;
    assert.ok(caja.y >= 0 && caja.y + caja.height <= 844, "el botón queda a la vista");
    let commit: "corte" | "niega" | "pasa" = "corte", lectura = true;
    await c.route(/127\.0\.0\.1:8385/, (r) => {
      const u = r.request().url();
      if (u.includes(":commit") && commit !== "pasa") return commit === "corte" ? r.abort() : r.fulfill({ status: 403, json: { error: { code: 403, status: "PERMISSION_DENIED", message: "x" } }, headers: { "access-control-allow-origin": "*" } });
      if (/:(batchGet|runQuery)/.test(u) && !lectura) return r.abort();
      return r.continue();
    });
    const intentar = async (error: RegExp) => {
      await guardar.click();
      const aviso = p.locator(".cabecera-informe [role=alert]");
      await aviso.getByText(error).waitFor();
      const y = (await aviso.boundingBox())!.y;
      assert.ok(y >= 0 && y < 844, "el error queda a la vista");
      assert.ok(await falta.isVisible() && !(await p.getByText("Informe guardado").isVisible()));
    };
    await intentar(/No se pudo hablar con Firebase/);
    commit = "niega";
    await intentar(/Firebase no permitió/);
    await captura(p, "cuenta-error-al-guardar");
    assert.deepEqual(JSON.parse(await admin(`usuarios/${uid}/informes`)), {});
    commit = "pasa"; lectura = false;
    await intentar(/no se pudo comprobar que haya quedado guardado/);
    lectura = true;
    await guardar.click();
    await p.getByText("Lo volvimos a leer de la base y está completo.").waitFor();
    assert.equal(JSON.parse(await admin(`usuarios/${uid}/informes`)).documents.length, 1, "reintentar no duplica");
    await c.close();
  },
  async "con un informe sin guardar, salir y cerrar la pestaña preguntan"() {
    const sala = await abrir(), { p, c } = sala;
    await ingresar(sala);
    await pegar(p, token());
    await p.getByText("Este informe no está guardado").waitFor({ timeout: 170_000 });
    p.once("dialog", (d) => { assert.match(d.message(), /sin guardar/); void d.dismiss(); });
    await p.getByRole("button", { name: "Salir" }).click();
    assert.ok(await p.isVisible("#mio-fiabilidad"));
    const aviso = p.waitForEvent("dialog");
    void p.close({ runBeforeUnload: true });
    const d = await aviso;
    assert.equal(d.type(), "beforeunload");
    await d.accept();
    await c.close();
  },
  async "vence por hora: avisa, corta y borra el token sin esperar a IOL"() {
    const sala = await abrir(), { p, c } = sala, uid = await ingresar(sala);
    const t = ["{}", JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 5 }), "f".repeat(60)].map((x) => Buffer.from(x).toString("base64url")).join(".");
    await pegar(p, t);
    await p.getByText("El token está por vencer").waitFor();
    await p.getByText("El token venció").waitFor({ timeout: 10_000 });
    assert.match(await p.innerText("#precios-reales"), /Ya bajaron \d+ de 16/);
    await sinRastro(sala, uid, t);
    await c.close();
  },
  async "token inválido, contraseña y token de renovación"() {
    const sala = await abrir(() => 401), { p, c, aIol } = sala, uid = await ingresar(sala), t = token();
    await pegar(p, "MiContraseña123");
    await p.getByText("Eso no parece un token de acceso").waitFor();
    await pegar(p, `{"access_token":"${t}","refresh_token":"${t}"}`);
    await p.getByText("también trae el token de renovación").waitFor();
    assert.equal(aIol.length, 0);
    await pegar(p, t);
    await p.getByText("IOL no aceptó el token").waitFor();
    assert.equal(aIol.length, 1);
    await sinRastro(sala, uid, t, "MiContraseña123");
    await c.close();
  },
  async "sin conexión con IOL: pausa, sigue y se puede olvidar el token"() {
    let corte = true;
    const sala = await abrir((ruta, t) => (corte ? "corte" : normal(ruta, t))), { p, c, aIol } = sala, uid = await ingresar(sala), t = token();
    await pegar(p, t);
    await p.getByText("No hay conexión con IOL").waitFor();
    corte = false;
    await p.getByRole("button", { name: "Seguir" }).click();
    await p.getByText(/Precios de [2-9] de 16/).waitFor();
    await p.getByRole("button", { name: "Olvidar token" }).click();
    await p.getByText("Token borrado").waitFor();
    const pedidos = aIol.length;
    await p.waitForTimeout(1500);
    assert.equal(aIol.length, pedidos, "sin token no hay más pedidos");
    await sinRastro(sala, uid, t);
    await c.close();
  },
  async "salir borra el token y corta la descarga; quien no está autorizado no ve el panel"() {
    const sala = await abrir(), { p, c, aIol } = sala, uid = await ingresar(sala, false), t = token();
    assert.equal(await p.locator("#token-iol").count(), 0);
    await captura(p, "cuenta-sin-permiso");
    await admin(`autorizados/${uid}`, { method: "PATCH", body: "{}" });
    await p.getByRole("button", { name: "Ya me autorizaron" }).click();
    await pegar(p, t);
    await p.getByText(/Precios de [2-9] de 16/).waitFor();
    await p.getByRole("button", { name: "Salir" }).click();
    await p.getByRole("button", { name: "Entrar con Google" }).waitFor();
    const pedidos = aIol.length;
    await p.waitForTimeout(1500);
    assert.equal(aIol.length, pedidos);
    await sinRastro(sala, uid, t);
    await c.close();
  },
  async "se ve bien en teléfono y escritorio, claro y oscuro"() {
    await Promise.all([["escritorio", 1280, 900], ["telefono", 390, 844]].flatMap(([n, width, height]) => (["light", "dark"] as const).map(async (colorScheme) => {
      const sala = await abrir(normal, { viewport: { width: width as number, height: height as number }, colorScheme }), { p, c, consola } = sala;
      const modo = colorScheme === "dark" ? "oscuro" : "claro";
      await p.goto(`${BASE}#cuenta`);
      await p.getByRole("button", { name: "Entrar con Google" }).waitFor();
      await captura(p, `ingreso-${n}-${modo}`);
      await p.goto("about:blank");
      await p.goto(BASE);
      await ingresar(sala);
      await sinDesborde(p);
      await captura(p, `cuenta-${n}-${modo}`);
      assert.deepEqual(problemas(consola), []);
      await c.close();
    })));
  },
};

const elegidas = Object.entries(pruebas).filter(([n]) => !process.env.SOLO || n.includes(process.env.SOLO));
let fallas = 0;
await Promise.all(elegidas.map(async ([nombre, f]) => {
  try { await f(); console.log(`ok    ${nombre}`); } catch (e) { fallas++; console.error(`FALLA ${nombre}\n${e instanceof Error ? e.stack : e}`); }
}));
await navegador.close();
await servidor.close();
rmSync(outDir, { recursive: true, force: true });
console.log(`${elegidas.length - fallas} de ${elegidas.length} pruebas de la cuenta bien`);
process.exit(fallas ? 1 : 0);
