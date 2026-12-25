/**
 * «Dejarla andando»: qué ve quien entra dentro de 6 meses, 1 año y 2 años, sin volver a compilar. Usa la página compilada con sus
 * copias de verdad y adelanta el reloj. La red está simulada: el mercado sigue desde la copia, con una caída fuerte en el tramo que
 * la copia no tiene. Uso: npm run build && npm run test:futuro. CAPTURAS=carpeta guarda imágenes; SOLO="parte del nombre".
 */
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { preview } from "vite";
import { bono, corte, pagos, peorMomento, porCobrar } from "../src/bonos/condiciones.ts";
import { leerCopia as leerBonos } from "../src/bonos/datos.ts";
import { leerCopia as leerCedears } from "../src/cedears/copia.ts";
import { leerCopia, sumarMas } from "../src/copia.ts";
import { peorCaida, sumarDias } from "../src/cuentas.ts";
import * as f from "../src/formato.ts";
import type { Serie } from "../src/splits.ts";
import { leerExcel, revisarLibro, textoExcel } from "./leer-archivos.ts";

const RAIZ = join(import.meta.dirname, ".."), ASSETS = join(RAIZ, "dist/assets"), CAPTURAS = process.env.CAPTURAS, BASE = "http://127.0.0.1:4187/";
if (CAPTURAS) mkdirSync(CAPTURAS, { recursive: true });
const json = (que: RegExp) => JSON.parse(readFileSync(join(ASSETS, readdirSync(ASSETS).find((x) => que.test(x))!), "utf8"));
const acciones = leerCopia(json(/^datos-.*json$/)), cedears = leerCedears(json(/^cedears-.*json$/)), bonos = leerBonos(json(/^precios-bonos-.*json$/));
sumarMas(acciones, json(/^mas-.*json$/));
const HASTA = [acciones.hasta, cedears.hasta, bonos.hasta].sort().at(-1)!;
const servidor = await preview({ root: RAIZ, configFile: join(RAIZ, "vite.config.ts"), preview: { port: 4187, strictPort: true }, logLevel: "error" }), navegador = await chromium.launch({ channel: process.env.CANAL ?? "msedge" });

// ---------- El mercado después de la copia ----------
const MES = 30.4, INFLACION = 0.02, tick = (t: string) => [...t].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 13;
const habiles = (desde: string, hasta: string) => { const r: string[] = []; for (let d = sumarDias(desde, 1); d <= hasta; d = sumarDias(d, 1)) if (![0, 6].includes(new Date(d).getUTCDay())) r.push(d); return r; };
const dias = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
/** A la mitad del tramo se hunde de a poco hasta quedar en 1 de cada 10 y después vuelve: la peor caída de todas. */
const pozo = (x: number) => (x > 0.3 && x < 0.7 ? 0.1 ** Math.sin((x - 0.3) / 0.4 * Math.PI) : 1);
/** Cada una sube a su ritmo, además de la inflación: con los años se separan. */
const sigue = (s: Serie, t: string, hoy: string, hundida: boolean, infla = INFLACION): Serie => {
  const a = s.fechas.at(-1)!, p = s.cierres.at(-1)!, nuevas = habiles(a, hoy), T = dias(a, hoy);
  return { fechas: [...s.fechas, ...nuevas], cierres: [...s.cierres, ...nuevas.map((d) => p * Math.exp((infla + (tick(t) - 6) * 0.006) * dias(a, d) / MES) * (hundida ? pozo(dias(a, d) / T) : 1))] };
};
const partir = (s: Serie, dia: string, por: number): Serie => ({ fechas: s.fechas, cierres: s.cierres.map((c, i) => (s.fechas[i]! >= dia ? c / por : c)) });
const filas = (s: Serie) => s.fechas.map((date, i) => ({ date, o: s.cierres[i], h: s.cierres[i], l: s.cierres[i], c: s.cierres[i], v: 1000 }));
/** El precio en dólares de un bono: baja lo que paga, el día que deja de incluirlo. */
function bonoSigue(t: string, hoy: string): Serie {
  const s = bonos.dolares[t]!, lista = pagos(bono(t).vence), nuevas = habiles(bonos.hasta, hoy), T = dias(bonos.hasta, hoy);
  let limpio = s.cierres.at(-1)!, previo = bonos.hasta;
  const cierres = nuevas.map((d) => { limpio = (limpio - lista.reduce((a, p) => (corte(p.fecha) > previo && corte(p.fecha) <= d ? a + p.interes + p.capital : a), 0)) * 1.0003; previo = d; return limpio * Math.max(0.2, t === "AL30" ? pozo(dias(bonos.hasta, d) / T) : 1); });
  return { fechas: [...s.fechas, ...nuevas], cierres: [...s.cierres, ...cierres] };
}
const PARTIDA = "YPFD", OTRA_PROPORCION = "AAPL";
function mercado(hoy: string) {
  const medio = sumarDias(HASTA, Math.round(dias(HASTA, hoy) / 2)), infl = (s: Serie, mensual = INFLACION) => { const a = s.fechas.at(-1)!, d = Array.from({ length: Math.max(0, dias(a, hoy)) }, (_, i) => sumarDias(a, i + 1)); return d.map((x) => ({ fecha: x, valor: s.cierres.at(-1)! * Math.exp(mensual * dias(a, x) / MES) })); };
  const accion = (t: string) => { const s = sigue(acciones.series[t]!, t, hoy, t === "GGAL"); return t === PARTIDA ? partir(s, medio, 5) : s; };
  const ced = (t: string) => { const s = sigue(cedears.series[t]!, t, hoy, t === "KO"); return t === OTRA_PROPORCION ? partir(s, medio, 10) : s; };
  return { accion, ced, medio, dolar: cedears.dolar.cierres.at(-1)! * Math.exp(INFLACION * dias(cedears.hasta, hoy) / MES), mep: bonos.pesos.AL30! / bonos.dolares.AL30!.cierres.at(-1)! * Math.exp(INFLACION * dias(bonos.hasta, hoy) / MES), series: { 30: infl(acciones.cer), 4: infl(acciones.dolar), 1190: infl(acciones.tasa, 0) } as Record<number, { fecha: string; valor: number }[]> };
}

const n = (t: string) => t.replace(/[\u00a0\s]+/g, " "), texto = async (p: Page, q: string) => n(await p.innerText(q));
async function abrir(id: "acciones" | "bonos" | "cedears", hoy: string, red: "bien" | "caida", ancho = 1280) {
  const c = await navegador.newContext({ locale: "es-AR", viewport: { width: ancho, height: 900 }, acceptDownloads: true }), p = await c.newPage(), errores: string[] = [], pedidos: string[] = [], headers = { "access-control-allow-origin": "*" }, m = mercado(hoy);
  p.on("console", (x) => { if (["error", "warning"].includes(x.type()) && !/Failed to load resource/.test(x.text())) errores.push(x.text()); });
  p.on("pageerror", (e) => errores.push(String(e)));
  await p.clock.setFixedTime(Date.parse(`${hoy}T21:00:00Z`));
  await c.route((u) => u.origin !== new URL(BASE).origin, (r) => {
    const u = r.request().url(), bcra = Number(/monetarias\/(\d+)/.exec(u)?.[1]), h = /historical\/(\w+)\/(\w+)$/.exec(u);
    pedidos.push(u);
    if (bcra) { const desde = new URL(u).searchParams.get("desde")!; return r.fulfill({ headers, json: { results: [{ idVariable: bcra, detalle: (m.series[bcra] ?? []).filter((x) => x.fecha >= desde).reverse() }] } }); }
    if (red === "caida" || !u.includes("data912")) return r.fulfill({ status: 503, body: "", headers });
    if (h) return r.fulfill({ headers, json: filas(h[1] === "stocks" ? m.accion(h[2]!) : h[1] === "cedears" ? m.ced(h[2]!) : bonoSigue(h[2]!.replace(/D$/, ""), hoy)) });
    if (u.endsWith("arg_stocks")) return r.fulfill({ headers, json: Object.keys(acciones.series).map((symbol) => ({ symbol, c: m.accion(symbol).cierres.at(-1), v: 1 })) });
    if (u.endsWith("arg_bonds")) return r.fulfill({ headers, json: Object.keys(bonos.dolares).flatMap((t) => { const d = bonoSigue(t, hoy).cierres.at(-1)!; return [{ symbol: t, c: d * m.mep, v: 1 }, { symbol: `${t}D`, c: d, v: 1 }]; }) });
    return r.fulfill({ headers, json: Object.keys(cedears.series).flatMap((t) => { const c = m.ced(t).cierres.at(-1)!; return [{ symbol: t, c, v: 1 }, { symbol: `${t}C`, c: c / m.dolar, v: 1 }]; }) });
  });
  await p.goto(`${BASE}#${id}`);
  await p.waitForSelector(".portada .descargas button");
  await quieto(p);
  return { c, p, m, errores, pedidos };
}
/** Hasta que no quede nada por llegar. */
const quieto = async (p: Page) => { await p.waitForLoadState("networkidle"); await p.waitForFunction(() => !/Buscando si hay|Trayendo/.test(document.querySelector("#principal")!.textContent!)); };
const bajar = async (p: Page, zona: string) => { const [d] = await Promise.all([p.waitForEvent("download"), p.click(`${zona} .descargas button`)]), x = leerExcel(readFileSync(await d.path())); revisarLibro(x); return { nombre: d.suggestedFilename(), libro: x, texto: textoExcel(x) }; };
/** Edge repite la imagen en las capturas de más de 16.384 píxeles de alto: las largas van en partes. */
const captura = async (p: Page, nombre: string) => {
  if (!CAPTURAS) return;
  const { ancho, alto } = await p.evaluate(() => ({ ancho: innerWidth, alto: document.documentElement.scrollHeight })), partes = Math.ceil(alto / 15_000);
  for (let i = 0; i < partes; i++) await p.screenshot({ path: join(CAPTURAS, `futuro-${nombre}${partes > 1 ? `-parte${i + 1}` : ""}.png`), fullPage: true, clip: { x: 0, y: i * 15_000, width: ancho, height: Math.min(15_000, alto - i * 15_000) } });
};
const FALSO = /undefined|\bNaN\b|\bnull\b|Infinity|Invalid|\[object/;
const PLAZOS = [["6 meses", 182], ["1 año", 365], ["2 años", 731]] as const;

const pruebas: Record<string, () => Promise<void>> = {
  async "data912 caída: se muestra la copia y su fecha se dice arriba, en el análisis y en los dos Excel"() {
    await Promise.all(PLAZOS.map(async ([nombre, d]) => { for (const id of ["acciones", "bonos", "cedears"] as const) {
      const hoy = sumarDias(HASTA, d), { c, p, errores } = await abrir(id, hoy, "caida", d === 731 ? 390 : 1280), copia = { acciones, bonos, cedears }[id].hasta, aviso = `Estos precios son del ${f.dia(copia)}, hace ${n(f.lapso(copia, hoy))}. Donde dice «hoy», es ese día.`;
      assert.equal(await texto(p, ".portada .viejo"), aviso);
      assert.match(await texto(p, ".estado"), /data912 no contestó/);
      await p.locator(`#${id}-analisis`).scrollIntoViewIfNeeded();
      await p.waitForSelector(`#${id}-analisis .conclusiones li`);
      assert.ok((await texto(p, `#${id}-analisis`)).includes(aviso), `${id}: el análisis lo dice`);
      for (const zona of [".portada", `#${id}-analisis`]) { const x = await bajar(p, zona); assert.ok(x.texto.includes(aviso) && x.nombre.endsWith(`-${copia}.xlsx`), `${id}: el Excel de ${zona} lo dice, y se llama ${x.nombre}`); }
      await p.locator("#principal details").evaluateAll((l) => l.forEach((y) => { (y as HTMLDetailsElement).open = true; }));
      assert.doesNotMatch(await texto(p, "#principal"), FALSO);
      if (id === "bonos") {
        const ya = pagos("2030").filter((y) => corte(y.fecha) > copia && corte(y.fecha) <= hoy);
        assert.match(await texto(p, ".estado"), ya.length === 1 ? /incluye el pago de enero de 2027, que quien compra hoy ya no cobra/ : new RegExp(`incluye ${ya.length} pagos, de enero de 2027 a ${n(f.mes(ya.at(-1)!.fecha))}, que quien compra hoy ya no cobra`));
      }
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${id} ${nombre}: se sale de la pantalla`);
      await captura(p, `${id}-${d}-caida`);
      assert.deepEqual(errores, []);
      await c.close();
    } }));
  },
  async "con precios nuevos: lo elegido está al día y su peor caída incluye el tramo que la copia no tiene"() {
    await Promise.all(PLAZOS.map(async ([, d]) => {
      const hoy = sumarDias(HASTA, d);
      for (const [id, ticker, lugar, peor] of [["acciones", "GGAL", "#caida", (s: Serie) => { const x = peorCaida(s.cierres)!; return [x.cambio, s.fechas[x.pico]!] as const; }], ["cedears", "KO", "#cedears-caida", (s: Serie) => { const x = peorCaida(s.cierres)!; return [x.cambio, s.fechas[x.pico]!] as const; }], ["bonos", "AL30", "#bonos-caida", (s: Serie) => { const x = peorMomento(s, "2030")!; return [x.queda - 1, x.compra] as const; }]] as const) {
        const { c, p, m, errores, pedidos } = await abrir(id, hoy, "bien");
        if (id === "cedears") { await p.selectOption("#cedears-cual", ticker); await quieto(p); }
        const serie = id === "acciones" ? m.accion(ticker) : id === "cedears" ? m.ced(ticker) : bonoSigue(ticker, hoy), [cambio, compra] = peor(serie), t = await texto(p, lugar);
        assert.ok(compra > HASTA || cambio < -0.8, "la simulación cae después de la copia");
        assert.equal(await p.isVisible(".portada .viejo"), false, `${id}: los precios son de estos días`);
        assert.ok(t.includes(n(f.pct(-cambio * 100))), `${id} a ${d} días: la peor caída es de ${f.pct(-cambio * 100)}, y dice: ${t.slice(0, 300)}`);
        assert.ok(t.includes(n(f.mes(compra))), `${id}: ${compra}`);
        assert.doesNotMatch(t, /el último precio que tenemos/);
        assert.doesNotMatch(await texto(p, "#principal"), FALSO);
        const historicos = pedidos.filter((u) => u.includes("historical")).length, enVivo = pedidos.filter((u) => u.includes("/live/")).length;
        assert.ok(historicos <= (id === "cedears" ? 2 : 1) && enVivo <= 1, `${id}: ${pedidos.filter((u) => u.includes("data912"))}`);
        // El Excel del elegido trae la historia nueva, y la misma caída
        const x = await bajar(p, ".portada"), ultima = x.libro.Precios!.filas.at(-1)![0] as { fecha: string };
        assert.equal(ultima.fecha, serie.fechas.at(-1));
        assert.ok(x.libro.Resumen!.filas.some((y) => y[1] === "Cuánto bajó" && y[2] === Number((-cambio * 100).toFixed(1))));
        await captura(p, `${id}-${d}-bien`);
        assert.deepEqual(errores, []);
        await c.close();
      }
    }));
  },
  async "los pagos ya hechos de los bonos se descuentan, en los diez y en el análisis"() {
    await Promise.all(PLAZOS.map(async ([, d]) => {
      const hoy = sumarDias(HASTA, d), { c, p } = await abrir("bonos", hoy, "bien");
      for (const t of Object.keys(bonos.dolares)) {
        await p.selectOption("#bonos-cual", t);
        const quedan = porCobrar(bono(t).vence, hoy);
        assert.match(await texto(p, ".bonos-respuesta"), new RegExp(`Son ${quedan.length} pagos en dólares, de ${f.mes(quedan[0]!.fecha)} a `), t);
        assert.match(await texto(p, "#bonos-t-cuando"), new RegExp(`En ${f.mes(quedan[0]!.fecha)}`));
      }
      const tabla = await p.locator("#bonos-analisis tbody tr").evaluateAll((l) => l.map((r) => [...r.children].map((x) => x.textContent!)));
      assert.equal(tabla.length, 10);
      for (const r of tabla) assert.equal(r[2], f.dia(porCobrar(bono(r[0]!.slice(0, 4)).vence, hoy)[0]!.fecha));
      const supone = `Damos por hecho que el Estado pagó en fecha desde ${f.mes(bonos.hasta)}: la página no puede comprobarlo.`;
      assert.ok((await texto(p, ".bonos-respuesta")).includes(supone) && (await bajar(p, ".portada")).texto.includes(supone) && n((await p.locator("#bonos-analisis details").textContent())!).includes(supone));
      if (d > 183) assert.match(await texto(p, "#bonos-analisis"), new RegExp(`entre septiembre de 2021 y ${f.mes(bonos.hasta)}`));
      await c.close();
    }));
  },
  async "los días de pago, con la copia vieja: se usa el último precio con fecha, no uno de hace dos años"() {
    const hoy = "2028-07-11", { c, p, errores } = await abrir("bonos", hoy, "bien"), quedan = porCobrar("2030", hoy);
    assert.equal(await p.isVisible(".portada .viejo"), false);
    assert.match(await texto(p, ".estado"), /Precio del AL30 al 11\/07\/2028.*No usamos el de hoy: en estos días los bonos están pagando/);
    assert.match(await texto(p, ".bonos-respuesta"), new RegExp(`Son ${quedan.length} pagos en dólares, de ${f.mes(quedan[0]!.fecha)}`));
    assert.deepEqual(errores, []);
    await c.close();
  },
  async "una división de acciones y un cambio de proporción nuevos: no se muestra una caída falsa"() {
    await Promise.all(PLAZOS.map(async ([, d]) => {
      const hoy = sumarDias(HASTA, d);
      for (const [id, ticker, lista, lugar, serie, porque] of [["acciones", PARTIDA, "#empresa", "#caida", acciones.series[PARTIDA]!, /un salto de precio sin explicación/], ["cedears", OTRA_PROPORCION, "#cedears-cual", "#cedears-caida", cedears.series[OTRA_PROPORCION]!, /un salto de precio sin explicación/]] as const) {
        const { c, p, errores } = await abrir(id, hoy, "bien"), copia = id === "acciones" ? acciones : cedears;
        await p.selectOption(lista, ticker);
        await p.waitForTimeout(600);
        await quieto(p);
        assert.match(await texto(p, ".portada .viejo"), new RegExp(`Estos precios son del ${f.dia(copia.hasta)}`));
        assert.match(await texto(p, ".portada .estado"), porque);
        const cambio = peorCaida(serie.cierres)!.cambio, t = await texto(p, lugar);
        assert.ok(t.includes(n(f.pct(-cambio * 100))), `${ticker}: la peor caída sigue siendo la de la copia`);
        assert.match(t, new RegExp(`hasta ${f.mes(copia.hasta)}, el último precio que tenemos`));
        await p.locator(`#${id}-analisis`).scrollIntoViewIfNeeded();
        await p.waitForSelector(`#${id}-analisis .principal tbody tr`);
        const fila = await p.locator(`#${id}-analisis .principal tbody tr`, { hasText: ticker }).allInnerTexts(), general = await texto(p, `#${id}-analisis`);
        // Hasta los seis meses la lista se usa, y el que saltó queda aparte; después, todos quedan a la fecha de la copia
        if (d <= 183) assert.ok(!fila.length && /cambió mucho más que el de l[ao]s demás y no sabemos por qué/.test(general)); else assert.ok(fila.length === 1 && general.includes(`Estos precios son del ${f.dia(copia.hasta)}`));
        assert.doesNotMatch(await texto(p, "#principal"), FALSO);
        assert.deepEqual(errores, []);
        await c.close();
      }
    }));
  },
};
let fallas = 0;
const cola = Object.entries(pruebas).filter(([x]) => x.includes(process.env.SOLO ?? "")), total = cola.length;
await Promise.all([0, 1].map(async () => {
  for (let x = cola.shift(); x; x = cola.shift()) { const t = Date.now(); try { await x[1](); console.log(`ok    ${x[0]} (${Math.round((Date.now() - t) / 1000)} s)`); } catch (e) { fallas++; console.error(`FALLA ${x[0]}\n${e instanceof Error ? e.stack : e}`); } }
}));
if (CAPTURAS) writeFileSync(join(CAPTURAS, "futuro-leeme.txt"), "Capturas simuladas: la página de hoy, vista a 182, 365 y 731 días. «caida» es data912 sin contestar; «bien», con precios inventados.\n");
await navegador.close();
await servidor.close();
console.log(`${total - fallas} de ${total} pruebas bien`);
process.exit(fallas ? 1 : 0);
