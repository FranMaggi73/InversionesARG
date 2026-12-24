import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { APARTADOS, armarTodas, vacia } from "../scripts/copias.ts";
import { bajarLista, BONOS, olvidarLista } from "../src/listas.ts";

test("si falla la copia de un apartado, las demás se arman igual, y la que falló queda vacía o como estaba", () => {
  const raiz = mkdtempSync(join(tmpdir(), "copias-")), a = (id: string) => ({ id, guion: `${id}.mjs`, archivo: `src/${id}/c.json` });
  try {
    const guion = (id: string, bien: boolean) => writeFileSync(join(raiz, `${id}.mjs`), bien ? `import { mkdirSync, writeFileSync } from "node:fs"; mkdirSync(${JSON.stringify(join(raiz, "src", id))}, { recursive: true }); writeFileSync(${JSON.stringify(join(raiz, "src", id, "c.json"))}, JSON.stringify({ version: 1, args: process.argv.slice(2) }));` : "process.exit(1)");
    guion("rota", false); guion("tenia", false); guion("bien", true);
    mkdirSync(join(raiz, "src/tenia"), { recursive: true });
    writeFileSync(join(raiz, "src/tenia/c.json"), '{"version":7}');
    const todos = ["rota", "tenia", "bien"].map(a);
    assert.deepEqual(armarTodas(todos, raiz, ["--forzar"]).map((x) => x.id), ["rota", "tenia"]);
    assert.deepEqual(todos.map((x) => vacia(x, raiz)), [true, false, false]);
    assert.deepEqual(JSON.parse(readFileSync(join(raiz, "src/bien/c.json"), "utf8")), { version: 1, args: ["--forzar"] });
  } finally { rmSync(raiz, { recursive: true, force: true }); }
});
test("hay una copia por apartado, y cada una con su nombre: con el mismo se confundirían al compilar", () => {
  const nombres = APARTADOS.map((x) => x.archivo.split("/").at(-1));
  assert.equal(new Set(nombres).size, APARTADOS.length);
});
test("la lista de bonos se pide una sola vez por hora; si falló o no servía, se vuelve a pedir", async (t) => {
  let pedidos = 0, estado = 503, ahora = Date.parse("2026-12-24T15:00:00Z");
  t.mock.method(Date, "now", () => ahora);
  t.mock.method(globalThis, "fetch", async () => { pedidos++; return new Response("[1]", { status: estado }); });
  await assert.rejects(bajarLista(BONOS));
  estado = 200;
  const [a, b] = await Promise.all([bajarLista(BONOS), bajarLista(BONOS)]);
  assert.deepEqual([pedidos, a, b], [2, { hora: ahora, datos: [1] }, a]);
  ahora += 3_599_000; await bajarLista(BONOS); assert.equal(pedidos, 2);
  ahora += 2_000; await bajarLista(BONOS); assert.equal(pedidos, 3);
  olvidarLista(BONOS); await bajarLista(BONOS); assert.equal(pedidos, 4);
});
