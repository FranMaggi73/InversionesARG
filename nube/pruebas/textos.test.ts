/** Las respuestas en palabras: también cuando repartir no ayudó o el plazo fijo ganó. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EMPRESAS, empresa, GRUPOS, porGrupo } from "../src/empresas.ts";
import { veredicto } from "../src/esperar.ts";
import { respuesta, sugeridas } from "../src/repartir.ts";

test("quién le ganó a la inflación", () => {
  for (const [a, p, dice] of [
    [2, null, "YPF le ganó a la inflación."], [0.5, null, "YPF perdió contra la inflación."], [0.97, null, "YPF perdió por poco contra la inflación."],
    [2, 0.5, "YPF le ganó a la inflación. El plazo fijo perdió."], [0.5, 1.2, "YPF perdió contra la inflación. El plazo fijo ganó."],
    [0.5, 0.6, "YPF y el plazo fijo perdieron contra la inflación."], [2, 1.5, "YPF y el plazo fijo le ganaron a la inflación."],
    [1.02, 1.01, "YPF y el plazo fijo le ganaron por poco a la inflación."], [0.5, 0.99, "YPF perdió contra la inflación. El plazo fijo perdió por poco."],
  ] as const) assert.equal(veredicto("YPF", a, p), dice);
});

test("repartir: dice cuando no ayudó y cuando una sola dio más", () => {
  const r = (caida: number, hoy: number) => respuesta({ caida: 0.5, hoy: 10 }, { caida, hoy });
  assert.equal(r(0.4, 20), "La peor caída habría sido menor y hoy tendrías más plata.");
  assert.equal(r(0.4, 5), "La peor caída habría sido menor, pero hoy tendrías menos plata.");
  assert.equal(r(0.6, 5), "La peor caída habría sido mayor y hoy tendrías menos plata.");
  assert.equal(r(0.6, 20), "La peor caída habría sido mayor, pero hoy tendrías más plata.");
  assert.equal(r(0.51, 10.2), "La peor caída habría sido casi igual y hoy tendrías casi lo mismo.");
  assert.equal(r(0.51, 5), "La peor caída habría sido casi igual y hoy tendrías menos plata.");
});

test("las empresas del comienzo salen de una regla fija: las más negociadas de otro rubro", () => {
  assert.deepEqual(["GGAL", "YPFD", "PAMP", "SUPV"].map((t) => sugeridas(t, () => true)), [["YPFD", "PAMP"], ["GGAL", "PAMP"], ["YPFD", "GGAL"], ["YPFD", "PAMP"]]);
  for (const { ticker, rubro } of EMPRESAS) {
    const s = sugeridas(ticker, () => true);
    assert.equal(new Set([rubro, ...s.map((t) => empresa(t).rubro)]).size, 3, ticker);
  }
  assert.deepEqual(sugeridas("GGAL", (t) => t !== "PAMP"), ["YPFD", "TRAN"], "Macro también es un banco: si una no se puede mostrar, sigue la próxima");
});

test("la lista agrupa a todas por rubro, sin perder ni repetir ninguna", () => {
  const g = porGrupo(() => true);
  assert.deepEqual(g.map((x) => x.grupo), GRUPOS);
  assert.deepEqual(g.flatMap((x) => x.empresas.map((e) => e.ticker)).sort(), EMPRESAS.map((e) => e.ticker).sort());
  const nombres = EMPRESAS.map((e) => e.nombre);
  assert.deepEqual(nombres, [...nombres].sort((a, b) => a.localeCompare(b, "es")), "en orden alfabético");
  assert.deepEqual(porGrupo((t) => t === "LOMA").map((x) => x.empresas.length), [1], "un rubro vacío no aparece");
});

test("vista previa del enlace: etiquetas completas, dirección absoluta e imagen de 1200 × 630", () => {
  const raiz = join(import.meta.dirname, ".."), html = readFileSync(join(raiz, "index.html"), "utf8"), sitio = "https://inversiones-arg-73.web.app/";
  const dice = (n: string) => new RegExp(`<meta (?:property|name)="${n}" content="([^"]+)">`).exec(html)?.[1] ?? assert.fail(n);
  assert.deepEqual([dice("og:url"), dice("og:image"), dice("twitter:image"), dice("twitter:card")], [sitio, `${sitio}compartir.png`, `${sitio}compartir.png`, "summary_large_image"]);
  for (const n of ["og:title", "og:description", "twitter:title", "twitter:description", "og:image:alt"]) assert.doesNotMatch(dice(n), /\d/, "sin cifras que envejezcan");
  const png = readFileSync(join(raiz, "public/compartir.png"));
  assert.deepEqual([png.toString("latin1", 1, 4), String(png.readUInt32BE(16)), String(png.readUInt32BE(20))], ["PNG", dice("og:image:width"), dice("og:image:height")]);
  assert.ok(png.length < 300_000, "WhatsApp no muestra imágenes pesadas");
});
