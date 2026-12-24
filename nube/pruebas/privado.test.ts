import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { Descarga, direccion, EXCLUIDOS, FallaIol, LARGA, revisarToken, SesionIol, type Consulta } from "../src/iol.ts";

const leer = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8");
const TOKEN = "SECRETO-".repeat(12), original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const jwt = (d: object) => ["{}", JSON.stringify(d), "firma"].map((x) => Buffer.from(x).toString("base64url")).join(".").padEnd(80, "x");
const sesion = (ms = 60_000) => new SesionIol(TOKEN, Date.now() + ms);
const motivo = (m: string) => (e: unknown) => e instanceof FallaIol && e.motivo === m && !JSON.stringify([e, e.message, e.stack]).includes(TOKEN);
/** Responde como IOL; `f` recibe la ruta y el número de pedido. */
function simular(f: (ruta: string, n: number) => Response | Promise<Response>) {
  const pedidos: string[] = [];
  globalThis.fetch = (async (url: string, o: RequestInit) => {
    assert.equal(o.method, "GET");
    assert.deepEqual([o.credentials, o.redirect, o.cache, o.referrerPolicy], ["omit", "error", "no-store", "no-referrer"]);
    pedidos.push(new URL(url).pathname);
    o.signal!.throwIfAborted();
    return f(pedidos.at(-1)!, pedidos.length);
  }) as typeof fetch;
  return pedidos;
}
const PANEL = { titulos: [..."BMA GGAL YPFD PAMP".split(" ").map((simbolo) => ({ simbolo })), { simbolo: "../operar" }, null] };
const FILA = [{ fechaHora: "2026-01-14T17:00:00", ultimoPrecio: 1 }];

test("IOL: solo existen las dos consultas de precios que usa el programa", () => {
  const serie = { tipo: "serie", ticker: "GGAL", desde: "2023-01-01", hasta: "2026-01-01", ajuste: "ajustada" } as const;
  assert.equal(direccion({ tipo: "panel" }), "https://api.invertironline.com/api/v2/Cotizaciones/acciones/merval/argentina");
  assert.equal(direccion(serie), "https://api.invertironline.com/api/v2/bCBA/Titulos/GGAL/Cotizacion/seriehistorica/2023-01-01/2026-01-01/ajustada");
  for (const x of [{ ticker: "../../operar" }, { ticker: "GGAL/x" }, { ticker: "" }, { ticker: ".." }, { desde: "2023-01-01/../x" }, { ajuste: "x" }, { tipo: "operar" }]) {
    assert.throws(() => direccion({ ...serie, ...x } as Consulta), /no permitida/, JSON.stringify(x));
  }
  const python = leer("../../modules/data_fetcher.py");
  assert.ok(python.includes("/api/v2/Cotizaciones/acciones/merval/argentina") && python.includes("/Cotizacion/seriehistorica/"));
  assert.deepEqual(EXCLUIDOS, [.../EXCLUDED_TICKERS = \[(.+)\]/.exec(leer("../../config.py"))![1]!.matchAll(/'(\w+)'/g)].map((m) => m[1]));
  const codigo = ["cuenta", "firebase", "iol", "reales"].map((a) => leer(`../src/${a}.ts`)).join("\n");
  assert.equal(codigo.split("fetch(").length, 2, "un solo lugar pide datos");
  assert.doesNotMatch(codigo, /innerHTML|insertAdjacentHTML|document\.write|console\.|Storage\.|document\.cookie|\/operar|\/portafolio|\/estadocuenta/i);
});

test("token: acepta el de acceso y explica qué se pegó mal", () => {
  const ahora = Date.now(), error = (t: string) => { const r = revisarToken(t, ahora); return "error" in r ? r.error : ""; };
  assert.deepEqual(revisarToken(` Bearer ${TOKEN}\n`, ahora), { token: TOKEN, vence: ahora + 900_000 });
  assert.match(error(""), /Pegá el token/);
  assert.match(error("MiClave123!"), /contraseña/);
  assert.match(error(`${TOKEN} otra cosa`), /no parece/);
  assert.match(error(`{"access_token":"${TOKEN}"}`), /respuesta completa/);
  assert.match(error(jwt({ typ: "Refresh" })), /renovación/);
  assert.match(error(jwt({ exp: 1 })), /ya venció/);
  const corto = revisarToken(jwt({ exp: Math.floor(ahora / 1000) + 60 }), ahora);
  assert.ok("vence" in corto && corto.vence <= ahora + 60_000);
  for (const t of ["MiClave123!", `{"access_token":"${TOKEN}"}`, `${TOKEN} x`]) assert.ok(!error(t).includes(t.slice(0, 11)), "el error no repite lo pegado");
});

test("descarga: usa la serie sin ajustar si falta la otra y no pide excluidos ni nombres raros", async () => {
  const pedidos = simular((r) => r.includes("merval") ? Response.json(PANEL) : r.includes("GGAL") && r.endsWith("/ajustada") ? Response.json([]) : r.includes("PAMP") ? new Response("", { status: 404 }) : Response.json(FILA));
  const d = new Descarga(new Date(2026, 0, 14)), s = sesion();
  await d.seguir(s, () => {}, 0);
  assert.deepEqual(Object.keys(d.resultado!.series), ["GGAL/sinAjustar", "YPFD/ajustada"]);
  assert.equal(pedidos.length, 7, "la primera respuesta larga no alcanza y no se piden más");
  assert.match(pedidos[6]!, /GGAL\/Cotizacion\/seriehistorica\/2016-01-17\/2026-01-14\/ajustada$/);
  assert.equal(d.resultado!.largas, undefined);
  assert.match(pedidos[1]!, /GGAL\/Cotizacion\/seriehistorica\/2023-01-15\/2026-01-14\/ajustada$/);
  assert.ok(!JSON.stringify([d, d.resultado, s]).includes(TOKEN));
  s.olvidar();
});

test("descarga: si el token vence a mitad de camino, otro sigue desde ahí", async () => {
  const pedidos = simular((r, n) => n === 3 ? new Response("", { status: 401 }) : Response.json(r.includes("merval") ? PANEL : FILA));
  const d = new Descarga(), a = sesion(), b = sesion();
  await assert.rejects(d.seguir(a, () => {}, 0), motivo("vencido"));
  assert.deepEqual([a.activa, d.hechas, d.total, d.resultado], [false, 1, 3, null]);
  await d.seguir(b, () => {}, 0);
  b.olvidar();
  assert.equal(pedidos.length, 6, "no repite la lista ni la empresa ya bajada");
  assert.equal(Object.keys(d.resultado!.series).length, 3);
});

const larga = (n: number) => Array.from({ length: n }, (_, i) => ({ fechaHora: `${new Date(Date.UTC(2016, 0, 1 + i)).toISOString().slice(0, 10)}T17:00:00`, ultimoPrecio: 1 }));
const esLarga = (r: string) => /seriehistorica\/2016/.test(r);

test("historia larga: mismos valores que config.py y solo se baja entera si la primera alcanza", async () => {
  const config = leer("../../config.py"), dato = (n: string) => new RegExp(`${n} = (.+)`).exec(config)![1]!.trim();
  assert.deepEqual([`365 * ${LARGA.dias / 365}`, `'${LARGA.sondeo}'`], [dato("DIAS_HISTORIA_LARGA"), dato("SONDEO_HISTORIA")]);
  assert.equal(LARGA.ruedas, Math.ceil(Number(dato("MIN_PERIODOS_TEST")) * 126 / Number(dato("FRACCION_TEST"))) + 126);
  const probar = async (ruedas: number, falla?: (n: number) => Response | undefined) => {
    let n = 0;
    const pedidos = simular((r) => esLarga(r) ? falla?.(++n) ?? Response.json(larga(ruedas)) : Response.json(r.includes("merval") ? PANEL : FILA));
    const d = new Descarga(new Date(2026, 0, 14)), s = sesion(), vistos: number[] = [];
    await d.seguir(s, () => vistos.push(d.largasHechas), 0);
    s.olvidar();
    return { largas: d.resultado!.largas, pedidas: pedidos.filter(esLarga).length, vistos: Math.max(...vistos) };
  };
  const bien = await probar(LARGA.ruedas);
  assert.deepEqual([Object.keys(bien.largas!), bien.pedidas, bien.vistos], [["GGAL/ajustada", "YPFD/ajustada", "PAMP/ajustada"], 3, 3]);
  assert.deepEqual(await probar(LARGA.ruedas - 1), { largas: undefined, pedidas: 1, vistos: 0 });
  // Si se corta a mitad de camino, se entrena sin ese plazo en vez de con media historia
  for (const estado of [401, 429]) {
    assert.deepEqual(await probar(LARGA.ruedas, (n) => n === 2 ? new Response("", { status: estado }) : undefined), { largas: undefined, pedidas: 2, vistos: 1 });
  }
});

test("historia larga: borrar el token la corta y los tres años quedan listos", async () => {
  const s = sesion(), d = new Descarga(new Date(2026, 0, 14));
  simular((r) => { if (esLarga(r)) s.olvidar(); return Response.json(r.includes("merval") ? PANEL : FILA); });
  await assert.rejects(d.seguir(s, () => {}, 0), motivo("olvidado"));
  assert.equal(Object.keys(d.resultado!.series).length, 3);
});

test("historia larga de todas: se pide entera aunque no alcance, y otro token la sigue", async () => {
  let n = 0;
  const pedidos = simular((r) => esLarga(r) ? ++n === 3 ? new Response("", { status: 401 }) : r.includes("PAMP") && r.endsWith("/sinAjustar") ? Response.json([]) : Response.json(larga(50)) : Response.json(r.includes("merval") ? PANEL : FILA));
  const d = new Descarga(new Date(2026, 0, 14)), a = sesion(), b = sesion();
  d.pedirTodo(true);
  await assert.rejects(d.seguir(a, () => {}, 0), motivo("vencido"));
  assert.ok(d.resultado, "con los tres años ya se puede entrenar");
  assert.deepEqual([d.historias, d.completa, d.archivo()!.completo], [{ hechas: 2, total: 6 }, false, false]);
  await d.seguir(b, () => {}, 0);
  b.olvidar();
  assert.equal(pedidos.filter(esLarga).length, 7, "seis consultas y la que falló");
  assert.deepEqual([d.completa, d.resultado!.largas], [true, undefined], "50 ruedas no alcanzan para 6 meses");
  assert.equal(d.archivo()!.series.length, 3 + 5, "la que IOL no tiene no figura");
});

test("historia larga de todas: si alcanza, también sirve para el plazo de 6 meses", async () => {
  simular((r) => Response.json(esLarga(r) ? larga(LARGA.ruedas) : r.includes("merval") ? PANEL : FILA));
  const d = new Descarga(new Date(2026, 0, 14)), s = sesion();
  d.pedirTodo(true);
  await d.seguir(s, () => {}, 0);
  s.olvidar();
  assert.deepEqual(Object.keys(d.resultado!.largas!), ["GGAL/ajustada", "YPFD/ajustada", "PAMP/ajustada"], "la serie sin ajustar no entrena");
});

test("archivo de precios: lleva lo que respondió IOL, con fecha y ajuste, y nada de la persona", async () => {
  simular((r) => r.includes("merval") ? Response.json(PANEL) : r.includes("GGAL") && r.endsWith("/ajustada") ? Response.json([]) : Response.json(FILA));
  const d = new Descarga(new Date(2026, 0, 14)), s = sesion();
  assert.equal(d.archivo(), null);
  await d.seguir(s, () => {}, 0);
  s.olvidar();
  const a = d.archivo()!;
  assert.deepEqual(Object.keys(a), ["formato", "version", "bajado_en", "completo", "panel", "series"]);
  assert.deepEqual([a.panel, a.completo, d.nombreArchivo], [PANEL, true, "precios-iol-2026-01-14.json"]);
  assert.deepEqual(a.series[0], { ticker: "GGAL", ajuste: "sinAjustar", desde: "2023-01-15", hasta: "2026-01-14", filas: FILA });
  assert.ok(!JSON.stringify(a).includes(TOKEN));
  assert.match(leer("../../.gitignore"), /^precios-iol\*$/m, "el repositorio es público");
});

test("sesión: distingue token rechazado, vencido por hora, borrado, sin red y límite", async () => {
  const probar = async (s: SesionIol, r: () => Response | Promise<Response>, m: string, sigue: boolean) => {
    simular(r);
    await assert.rejects(s.bajar({ tipo: "panel" }), motivo(m));
    assert.equal(s.activa, sigue, m);
    s.olvidar();
  };
  await probar(sesion(), () => new Response("", { status: 401 }), "rechazado", false);
  await probar(sesion(-1), () => Response.json(PANEL), "vencido", false);
  await probar(sesion(), () => { throw new TypeError(`fallo ${TOKEN}`); }, "sin-red", true);
  await probar(sesion(), () => new Response("", { status: 429 }), "limite", true);
  await probar(sesion(), () => new Response("<html>"), "respuesta", true);
  const s = sesion();
  await probar(s, () => { s.olvidar(); return Response.json(PANEL); }, "olvidado", false);
  const pedidos = simular(() => Response.json(PANEL));
  await assert.rejects(s.bajar({ tipo: "panel" }), motivo("olvidado"));
  assert.equal(pedidos.length, 0);
});
