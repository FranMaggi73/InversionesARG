import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { type Archivo, Descarga, detalle, direccion, EXCLUIDOS, FallaIol, LARGA, PANEL_FIJO, paso, revisarToken, SesionIol, unaPorRueda, type Consulta } from "../src/iol.ts";

const leer = (ruta: string) => readFileSync(new URL(ruta, import.meta.url), "utf8");
const TOKEN = "SECRETO-".repeat(12), original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const jwt = (d: object) => ["{}", JSON.stringify(d), "firma"].map((x) => Buffer.from(x).toString("base64url")).join(".").padEnd(80, "x");
const sesion = (ms = 60_000) => new SesionIol(TOKEN, Date.now() + ms);
const motivo = (m: string) => (e: unknown) => e instanceof FallaIol && e.motivo === m && !JSON.stringify([e, e.message, e.stack]).includes(TOKEN);
const archivo = (d: Descarga) => JSON.parse(d.archivo()!.join("")) as Archivo;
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
const PRECIO = { apertura: 1, maximo: 1, minimo: 1, ultimoPrecio: 1, volumenNominal: 1 };
const FILA = [{ fechaHora: "2026-01-14T17:00:00", ...PRECIO }];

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

const larga = (n: number) => Array.from({ length: n }, (_, i) => ({ fechaHora: `${new Date(Date.UTC(2016, 0, 1 + i)).toISOString().slice(0, 10)}T17:00:00`, ...PRECIO }));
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
  // Si vence a mitad de camino, se entrena sin ese plazo en vez de con media historia
  const vencido = await probar(LARGA.ruedas, (n) => n === 2 ? new Response("", { status: 401 }) : undefined);
  assert.deepEqual([vencido.largas, vencido.pedidas, vencido.vistos], [undefined, 2, 1]);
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
  assert.deepEqual([d.historias, d.completa, archivo(d).completo], [{ hechas: 2, fallidas: 0, total: 6 }, false, false]);
  await d.seguir(b, () => {}, 0);
  b.olvidar();
  assert.equal(pedidos.filter(esLarga).length, 7, "seis consultas y la que falló");
  assert.deepEqual([d.completa, d.resultado!.largas], [true, undefined], "50 ruedas no alcanzan para 6 meses");
  const guardado = archivo(d);
  assert.equal(guardado.series.length, 3 + 5);
  assert.deepEqual([guardado.completo, guardado.faltan.map((x) => [x.ticker, x.ajuste, x.motivo])], [true, [["PAMP", "sinAjustar", "IOL no la tiene"]]]);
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
  const a = archivo(d);
  assert.deepEqual(Object.keys(a), ["formato", "version", "bajado_en", "completo", "panel_fijo", "faltan", "panel", "series"]);
  assert.deepEqual([a.panel, a.completo, d.nombreArchivo], [PANEL, true, "precios-iol-2026-01-14.json"]);
  assert.deepEqual(a.series[0], { ticker: "GGAL", ajuste: "sinAjustar", desde: "2023-01-15", hasta: "2026-01-14", recibidas: 1, filas: FILA });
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
  await probar(sesion(), () => new Response("<html>"), "no-json", true);
  const s = sesion();
  await probar(s, () => { s.olvidar(); return Response.json(PANEL); }, "olvidado", false);
  const pedidos = simular(() => Response.json(PANEL));
  await assert.rejects(s.bajar({ tipo: "panel" }), motivo("olvidado"));
  assert.equal(pedidos.length, 0);
});

// ---------- Cada causa de falla ----------
const HTML = "<html><title>Mantenimiento</title></html>";
const http = (status: number) => () => new Response(HTML, { status });
/** Rueda por rueda, como la manda IOL: con espacios, campos de más y un día operación por operación. */
function pesada(caracteres: number, dias = 2436) {
  const fila = (hora: string, x: number) => JSON.stringify({ ...PRECIO, ultimoPrecio: x, fechaHora: hora, variacion: 0, tendencia: "sube", cierreAnterior: 0, montoOperado: 403358702.55, precioPromedio: 0, moneda: "peso_Argentino",
    precioAjuste: 0, interesesAbiertos: 0, puntas: null, cantidadOperaciones: 0, descripcionTitulo: null, plazo: null, laminaMinima: 0, lote: 0 }, null, 4);
  const dia = (i: number) => new Date(Date.UTC(2016, 0, 17 + i)).toISOString().slice(0, 10);
  const partes = Array.from({ length: dias }, (_, i) => fila(`${dia(dias - 1 - i)}T17:00:00`, dias - i));
  let largo = partes.reduce((n, x) => n + x.length + 1, 2);
  for (let i = 0; largo < caracteres; i++) { const x = fila(`${dia(1900)}T1${i % 6}:${String(i % 60).padStart(2, "0")}:00.${i}`, 5); partes.push(x); largo += x.length + 1; }
  return { texto: `[${partes.join(",")}]`, filas: partes.length };
}
const correr = async (f: (ruta: string, n: number) => Response | Promise<Response>, todo = false) => {
  const pedidos = simular(f), d = new Descarga(new Date(2026, 0, 14)), s = sesion();
  d.pedirTodo(todo);
  let falla: FallaIol | null = null;
  try { await d.seguir(s, () => {}, 0); } catch (e) { falla = e as FallaIol; }
  s.olvidar();
  return { d, falla, pedidos };
};
const normal = (r: string) => Response.json(r.includes("merval") ? PANEL : FILA);

test("días repetidos: queda la misma fila que elige Python", () => {
  const { filas, horas, cierres_validos } = JSON.parse(leer("repetidas.json"));
  const r = unaPorRueda(filas);
  assert.deepEqual([r.filas.map((x) => x.fechaHora), r.validas], [horas, 3]);
  for (const f of r.filas) if (Number(f.maximo)) assert.equal(f.ultimoPrecio, cierres_validos[f.fechaHora.slice(0, 10)]);
  assert.deepEqual(unaPorRueda(filas.toReversed()), r, "no depende del orden");
  assert.deepEqual(Object.keys(r.filas[0]!), ["fechaHora", "apertura", "maximo", "minimo", "ultimoPrecio", "volumenNominal"]);
  assert.deepEqual(unaPorRueda([null, 3, {}, { fechaHora: 5 }, { fechaHora: "ayer" }]), { filas: [], validas: 0 });
});

test("historia larga: los tamaños que midió IOL el 24/12/2026 entran, y se guarda una fila por rueda", async () => {
  // El dueño vio «IOL respondió algo inesperado» acá: la primera sin ajustar pasaba el límite de 5 millones
  const tamanos: Record<string, number> = { "GGAL/ajustada": 3_241_177, "GGAL/sinAjustar": 7_752_735, "YPFD/sinAjustar": 7_341_362, "PAMP/sinAjustar": 10_000_000 };
  const mandadas: Record<string, number> = {};
  const { d, falla } = await correr((r) => {
    if (!esLarga(r)) return normal(r);
    const p = r.split("/"), clave = `${p[5]}/${p.at(-1)}`, { texto, filas } = pesada(tamanos[clave] ?? 1_000_000);
    mandadas[clave] = filas;
    assert.ok(texto.length >= (tamanos[clave] ?? 0));
    return new Response(texto);
  }, true);
  assert.deepEqual([falla, d.completa, d.fallas], [null, true, []]);
  const a = archivo(d), g = a.series.find((x) => x.ticker === "GGAL" && x.ajuste === "sinAjustar")!;
  assert.deepEqual([g.filas.length, g.recibidas], [2436, mandadas["GGAL/sinAjustar"]]);
  assert.ok(g.recibidas > 10_000);
  assert.ok(d.archivo()!.join("").length < 3_000_000, "seis series de diez años, menos de medio millón de caracteres cada una");
  assert.ok(d.resultado!.largas);
});

test("lista de empresas: si falla o viene vacía, reintenta y sigue con la lista fija, avisando", async () => {
  assert.equal(Object.keys(PANEL_FIJO).length, 20);
  assert.ok(EXCLUIDOS.every((t) => t in PANEL_FIJO));
  const casos: [string, () => Response, RegExp][] = [["vacio", () => Response.json({ titulos: [] }), /vacía/], ["forma", () => Response.json({}), /formato/], ["forma", () => new Response("null"), /formato/], ["no-json", () => new Response(HTML), /no son precios/],
    ["estado", http(500), /error 500/], ["estado", http(404), /error 404/], ["sin-red", () => { throw new TypeError("x"); }, /conexión/]];
  for (const [m, r, aviso] of casos) {
    const { d, falla, pedidos } = await correr((ruta) => ruta.includes("merval") ? r() : normal(ruta));
    assert.deepEqual([falla, pedidos.filter((x) => x.includes("merval")).length, d.total, d.hechas], [null, 3, 16, 16], m);
    assert.equal(d.fallas[0]!.motivo, m);
    assert.match(d.resultado!.avisos[0]!, aviso);
    assert.match(d.resultado!.avisos[0]!, /24\/12\/2026/);
    assert.deepEqual([archivo(d).panel_fijo, archivo(d).completo], [true, true]);
  }
  let n = 0;
  const bien = await correr((ruta) => ruta.includes("merval") && ++n < 3 ? Response.json({ titulos: [] }) : normal(ruta));
  assert.deepEqual([bien.d.total, bien.d.resultado!.avisos], [3, []], "al tercer intento llegó");
});

test("lista de empresas: sin conexión no queda fijada, al seguir se vuelve a pedir", async () => {
  let red = false;
  simular((r) => { if (!red) throw new TypeError("x"); return normal(r); });
  const d = new Descarga(), s = sesion();
  await assert.rejects(d.seguir(s, () => {}, 0), motivo("sin-red"));
  red = true;
  await d.seguir(s, () => {}, 0);
  s.olvidar();
  assert.deepEqual([d.total, d.resultado!.avisos], [3, []]);
});

test("tres años: una empresa que falla se anota y se sigue; varias seguidas frenan y se reintentan", async () => {
  const una = await correr((r) => r.includes("YPFD") ? new Response(HTML) : normal(r));
  assert.deepEqual([una.falla, una.d.hechas, Object.keys(una.d.resultado!.series)], [null, 3, ["GGAL/ajustada", "PAMP/ajustada"]]);
  assert.match(una.d.resultado!.avisos[0]!, /^YPFD: falló la consulta de tres años .* Quedó sin predicción/);
  assert.deepEqual(archivo(una.d).faltan.map((x) => [x.ticker, x.ajuste]), [["YPFD", "ajustada"], ["YPFD", "sinAjustar"]]);
  const sin = await correr((r) => r.includes("YPFD") && r.endsWith("/ajustada") ? http(400)() : normal(r));
  assert.match(sin.d.resultado!.avisos[0]!, /error 400.*sin ajustar/);
  let mal = true;
  simular((r) => mal && !r.includes("merval") ? new Response(HTML) : normal(r));
  const d = new Descarga(new Date(2026, 0, 14)), s = sesion();
  await assert.rejects(d.seguir(s, () => {}, 0), (e: FallaIol) => e.motivo === "no-json" && paso(e) === "los tres años de PAMP, sin ajustar");
  assert.deepEqual([d.hechas, d.resultado, d.archivo()], [0, null, null]);
  mal = false;
  await d.seguir(s, () => {}, 0);
  s.olvidar();
  assert.deepEqual([d.hechas, d.fallas, archivo(d).completo], [3, [], true]);
});

test("historia larga: ninguna falla frena; dice cuál falta, por qué, y al seguir pide solo esa", async () => {
  const casos: [string, () => Response][] = [["no-json", () => new Response(HTML)], ["no-json", () => new Response('[{"fechaHora":')], ["estado", http(500)], ["estado", http(400)], ["forma", () => Response.json({ message: "x" })],
    ["grande", () => new Response(" ".repeat(25_000_001))], ["sin-red", () => { throw new TypeError("x"); }], ["limite", http(429)], ["demora", () => { throw new DOMException("x", "TimeoutError"); }]];
  for (const [m, r] of casos) {
    let mal = true;
    const pedidos = simular((ruta) => mal && esLarga(ruta) && ruta.includes("GGAL") && ruta.endsWith("/sinAjustar") ? r() : esLarga(ruta) ? Response.json(larga(LARGA.ruedas)) : normal(ruta));
    const d = new Descarga(new Date(2026, 0, 14)), s = sesion();
    d.pedirTodo(true);
    await d.seguir(s, () => {}, 0);
    assert.deepEqual([d.historias, d.fallas.map((f) => f.motivo)], [{ hechas: 5, fallidas: 1, total: 6 }, [m]], m);
    assert.deepEqual([Object.keys(d.resultado!.largas!).length, d.resultado!.avisos], [3, []], "una sin ajustar no toca el informe");
    const a = archivo(d);
    assert.deepEqual([a.completo, a.series.length, a.faltan.length, a.faltan[0]!.ticker, a.faltan[0]!.ajuste, a.faltan[0]!.desde], [false, 8, 1, "GGAL", "sinAjustar", "2016-01-17"]);
    mal = false;
    const antes = pedidos.length;
    await d.seguir(s, () => {}, 0);
    s.olvidar();
    assert.deepEqual([pedidos.length - antes, d.completa, d.fallas.length, archivo(d).completo], [1, true, 0, true]);
  }
});

test("historia larga: sin contacto con IOL deja de insistir y se entrena igual", async () => {
  const { d, falla, pedidos } = await correr((r) => { if (esLarga(r)) throw new TypeError("x"); return normal(r); }, true);
  assert.deepEqual([falla, pedidos.filter(esLarga).length, d.fallas.length], [null, 3, 3]);
  assert.match(d.resultado!.avisos[0]!, /Falta el plazo de 6 meses.*conexión/);
  assert.deepEqual(archivo(d).faltan.map((x) => x.motivo), [...Array(3).fill("no hubo conexión con IOL"), ...Array(3).fill("no se llegó a pedir")]);
});

test("historia larga: si falla una ajustada, los 6 meses se entrenan sin esa empresa y se dice", async () => {
  const responder = (cuales: string[]) => (r: string) => esLarga(r) ? cuales.some((t) => r.includes(t)) ? http(400)() : Response.json(larga(LARGA.ruedas)) : normal(r);
  const una = await correr(responder(["YPFD"]));
  assert.deepEqual(Object.keys(una.d.resultado!.largas!), ["GGAL/ajustada", "PAMP/ajustada"]);
  assert.match(una.d.resultado!.avisos[0]!, /6 meses se entrenó sin YPFD.*error 400/);
  const muchas = await correr(responder(["YPFD", "PAMP"]));
  assert.equal(muchas.d.resultado!.largas, undefined, "con menos de la mitad no");
  assert.match(muchas.d.resultado!.avisos[0]!, /^Falta el plazo de 6 meses/);
  const vence = await correr((r) => esLarga(r) && r.includes("YPFD") ? http(401)() : responder([])(r));
  assert.deepEqual([vence.falla, vence.d.resultado!.largas, vence.d.fallas], [null, undefined, []]);
  assert.match(vence.d.resultado!.avisos[0]!, /el token venció/);
});

test("un error nuestro no se confunde con uno de IOL ni impide usar lo que ya bajó", async () => {
  simular((r) => esLarga(r) ? Response.json(larga(LARGA.ruedas)) : normal(r));
  let d = new Descarga(new Date(2026, 0, 14)), s = sesion();
  await assert.rejects(d.seguir(s, () => { if (d.hechas === 1) throw new RangeError(`cuerpo ${TOKEN}`); }, 0), (e: FallaIol) => motivo("interno")(e) && /RangeError en privado\.test\.ts:\d+/.test(detalle(e)) && !detalle(e).includes("SECRETO"));
  assert.equal(archivo(d).series.length, 1, "lo bajado se puede guardar");
  await d.seguir(s, () => {}, 0);
  assert.ok(d.resultado!.largas);
  d = new Descarga(new Date(2026, 0, 14));
  d.pedirTodo(true);
  await d.seguir(s, () => { if (d.historias.hechas) throw new Error("x"); }, 0);
  s.olvidar();
  assert.deepEqual([d.fallas.map((f) => f.motivo), d.resultado !== null, archivo(d).completo], [["interno"], true, false]);
});

test("detalle técnico: paso, estado HTTP y tamaño, sin token ni respuesta", async () => {
  const secreto = "DATO-DE-LA-CUENTA";
  const probar = async (r: () => Response, esperado: RegExp) => {
    simular(() => r());
    const s = sesion();
    await assert.rejects(s.bajar({ tipo: "serie", ticker: "GGAL", desde: "2016-12-26", hasta: "2026-12-24", ajuste: "sinAjustar" }), (e: FallaIol) => {
      assert.match(detalle(e), esperado);
      assert.equal(paso(e), "la historia larga de GGAL, sin ajustar");
      return ![TOKEN, secreto, "Bearer", "<html"].some((x) => (detalle(e) + JSON.stringify(e) + e.stack).includes(x));
    });
    s.olvidar();
  };
  const inicio = String.raw`^InversionesARG · historia larga GGAL sinAjustar 2016-12-26\/2026-12-24 · `;
  await probar(() => new Response(`<html>${secreto}`), new RegExp(`${inicio}no-json · HTTP 200 · 23 caracteres · \\d+ ms$`));
  await probar(() => new Response(secreto, { status: 400, headers: { "x-cuenta": secreto } }), new RegExp(`${inicio}estado · HTTP 400 · \\d+ ms$`));
  await probar(() => new Response(secreto.repeat(1_600_000)), new RegExp(`${inicio}grande · HTTP 200 · 2\\d{7} caracteres o más · \\d+ ms$`));
  let leidos = 0;
  await probar(() => new Response(new ReadableStream({ pull(c) { leidos++; c.enqueue(new Uint8Array(1_000_000).fill(32)); } })), /grande/);
  assert.ok(leidos < 35, "corta sin bajar el resto");
});
