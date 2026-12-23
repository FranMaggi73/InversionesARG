/**
 * Compara la terminal con el navegador sobre los mismos precios inventados.
 * Necesita un Python con pruebas/requisitos-paridad.txt: PYTHON=ruta npm run test:paridad
 *
 * Columnas y modelo sin sorteo: iguales (hasta 1e-6). Corrida completa: XGBoost sortea
 * filas y columnas con la biblioteca de cada sistema, así que se acepta una tolerancia.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { loadPyodide } from "pyodide";

const NUBE = join(import.meta.dirname, ".."), RAIZ = join(NUBE, "..");
const motor = JSON.parse(readFileSync(join(NUBE, "motor.json"), "utf8"));
const TOLERANCIA = { aciertos: 2, retorno: 3, error: 0.5, sharpe: 0.5, prediccion: 2 };
const carpeta = mkdtempSync(join(tmpdir(), "paridad-"));

const terminal = () => new Promise((bien, mal) => {
  const salida = join(carpeta, "terminal.json");
  const p = spawn(process.env.PYTHON ?? "python", [join(NUBE, "pruebas/paridad.py"), salida],
    { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, PYTHONPATH: [RAIZ, join(NUBE, "python")].join(delimiter), PYTHONDONTWRITEBYTECODE: "1" } });
  p.on("error", mal);
  p.on("exit", (c) => (c ? mal(new Error(`python terminó con ${c}`)) : bien(JSON.parse(readFileSync(salida, "utf8")))));
});

async function navegador() {
  const py = await loadPyodide({ packageCacheDir: carpeta });
  await py.loadPackage(motor.pedidos, { messageCallback() {} });
  for (const r of motor.ruedas) py.unpackArchive(new Uint8Array(readFileSync(join(NUBE, "public/motor", motor.pyodide, r.archivo))), "wheel");
  py.FS.mkdirTree("/app/modules");
  for (const [de, a] of [[RAIZ, ""], [join(RAIZ, "modules"), "modules/"], [join(NUBE, "python"), ""], [join(NUBE, "pruebas"), ""]]) {
    for (const f of readdirSync(de)) if (f.endsWith(".py")) py.FS.writeFile(`/app/${a}${f}`, new Uint8Array(readFileSync(join(de, f))));
  }
  return JSON.parse(py.runPython("import sys; sys.path.insert(0, '/app')\nimport json, paridad\njson.dumps(paridad.calcular())"));
}

try {
  const [a, b] = await Promise.all([terminal(), navegador()]);
  const max = (x, y) => Math.max(...x.map((v, i) => Math.abs(v - y[i]) / Math.max(1, Math.abs(v))));
  assert.deepEqual(a.columnas, b.columnas);
  assert.equal(a.filas, b.filas);
  const columnas = max(a.datos.flat(), b.datos.flat()), sinAzar = max(a.sin_azar, b.sin_azar);
  console.log(`columnas: diferencia máxima ${columnas}; modelo sin sorteo: ${sinAzar}`);
  assert.ok(columnas < 1e-6 && sinAzar < 1e-6);

  const peor = Object.fromEntries(Object.keys(TOLERANCIA).map((k) => [k, 0]));
  const medir = (k, x, y) => { assert.equal(x === null, y === null); if (x !== null) peor[k] = Math.max(peor[k], Math.abs(x - y)); };
  for (const h of ["2w", "1m", "6m"]) {
    const x = a.completo.horizontes[h], y = b.completo.horizontes[h];
    assert.deepEqual([x.evaluable, x.motivo, x.periodo_prueba, x.n_periodos], [y.evaluable, y.motivo, y.periodo_prueba, y.n_periodos]);
    assert.deepEqual(x.comprar_y_mantener, y.comprar_y_mantener);
    medir("aciertos", x.modelo.accuracy_pct, y.modelo.accuracy_pct);
    medir("retorno", x.modelo.retorno_pct, y.modelo.retorno_pct);
    medir("sharpe", x.modelo.sharpe, y.modelo.sharpe);
    medir("error", x.error_medio_pp, y.error_medio_pp);
    a.completo.predicciones.forEach((p, i) => medir("prediccion", p[h].retorno_pct, b.completo.predicciones[i][h].retorno_pct));
  }
  for (const h of ["2w", "1m"]) {
    medir("aciertos", a.completo.metodo_viejo[h].aciertos_pct, b.completo.metodo_viejo[h].aciertos_pct);
    medir("error", a.completo.metodo_viejo[h].error_medio_pp, b.completo.metodo_viejo[h].error_medio_pp);
    medir("sharpe", a.completo.metodo_viejo[h].sharpe, b.completo.metodo_viejo[h].sharpe);
  }
  console.log("corrida completa, diferencia máxima / tolerancia:", Object.entries(peor).map(([k, v]) => `${k} ${v.toFixed(2)}/${TOLERANCIA[k]}`).join(", "));
  for (const [k, v] of Object.entries(peor)) assert.ok(v <= TOLERANCIA[k], `${k}: ${v}`);
  console.log("paridad bien");
} finally {
  rmSync(carpeta, { recursive: true, force: true });
}
process.exit(0);
