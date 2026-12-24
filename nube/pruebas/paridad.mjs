/**
 * Compara la terminal con el navegador sobre los mismos precios inventados.
 * Necesita un Python con pruebas/requisitos-paridad.txt: PYTHON=ruta npm run test:paridad
 *
 * Sin sorteo, todo tiene que dar igual: columnas, un modelo y la corrida completa.
 * Con sorteo, XGBoost elige filas y columnas con la biblioteca de cada sistema, así que se
 * acepta una tolerancia. La del método viejo es más ancha: en un mismo sistema, con 20
 * semillas, a 1 mes sus aciertos se movieron 3,9 puntos y su Sharpe 1,8.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { loadPyodide } from "pyodide";

const NUBE = join(import.meta.dirname, ".."), RAIZ = join(NUBE, "..");
const motor = JSON.parse(readFileSync(join(NUBE, "motor.json"), "utf8"));
const TOLERANCIA = { aciertos: 2, retorno: 3, error: 0.5, sharpe: 0.5, prediccion: 2, margen: 3, "aciertos viejo": 4, "sharpe viejo": 2, "error viejo": 0.5 };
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

  const comparar = (x0, y0) => {
    const peor = {};
    const medir = (k, donde, x, y) => {
      assert.equal(x === null, y === null);
      const d = x === null ? 0 : Math.abs(x - y);
      if (!peor[k] || d > peor[k].d) peor[k] = { d, donde };
    };
    for (const h of ["2w", "1m", "6m"]) {
      const x = x0.horizontes[h], y = y0.horizontes[h];
      assert.deepEqual([x.evaluable, x.motivo, x.periodo_prueba, x.n_periodos], [y.evaluable, y.motivo, y.periodo_prueba, y.n_periodos]);
      assert.deepEqual(x.comprar_y_mantener, y.comprar_y_mantener);
      medir("aciertos", h, x.modelo.accuracy_pct, y.modelo.accuracy_pct);
      medir("retorno", h, x.modelo.retorno_pct, y.modelo.retorno_pct);
      medir("sharpe", h, x.modelo.sharpe, y.modelo.sharpe);
      medir("error", h, x.error_medio_pp, y.error_medio_pp);
      // Los rangos no dependen del modelo: no llevan tolerancia
      const rx = x.fiabilidad?.rango ?? {}, ry = y.fiabilidad?.rango ?? {};
      for (const k of Object.keys(rx)) assert.ok(Math.abs(rx[k] - ry[k]) < 1e-3, `rango ${h} ${k}: ${rx[k]} y ${ry[k]}`);
      x0.predicciones.forEach((p, i) => { for (const k of ["pesimista", "optimista"]) assert.ok(Math.abs((p[h].rango_pct?.[k] ?? 0) - (y0.predicciones[i][h].rango_pct?.[k] ?? 0)) < 1e-3, `rango de ${p.ticker}`); });
      if (x.fiabilidad) {
        assert.deepEqual([x.fiabilidad.periodos.fechas, x.fiabilidad.periodos.siempre_sube], [y.fiabilidad.periodos.fechas, y.fiabilidad.periodos.siempre_sube]);
        medir("margen", h, x.fiabilidad.acierto_ic95_min_pct, y.fiabilidad.acierto_ic95_min_pct);
        medir("margen", h, x.fiabilidad.acierto_ic95_max_pct, y.fiabilidad.acierto_ic95_max_pct);
      }
      x0.predicciones.forEach((p, i) => medir("prediccion", h, p[h].retorno_pct, y0.predicciones[i][h].retorno_pct));
    }
    for (const h of ["2w", "1m"]) {
      const x = x0.metodo_viejo[h], y = y0.metodo_viejo[h];
      medir("aciertos viejo", h, x.aciertos_pct, y.aciertos_pct);
      medir("error viejo", h, x.error_medio_pp, y.error_medio_pp);
      medir("sharpe viejo", h, x.sharpe, y.sharpe);
    }
    return peor;
  };
  const exacta = comparar(a.completo_sin_azar, b.completo_sin_azar), peor = comparar(a.completo, b.completo);
  console.log("corrida completa sin sorteo, diferencia máxima:", Object.entries(exacta).map(([k, v]) => `${k} ${v.d}`).join(", "));
  console.log("corrida completa, diferencia máxima / tolerancia:", Object.entries(peor).map(([k, v]) => `${k} ${v.d.toFixed(2)}/${TOLERANCIA[k]} (${v.donde})`).join(", "));
  for (const [k, v] of Object.entries(exacta)) assert.ok(v.d < 1e-3, `sin sorteo, ${k}: ${v.d}`);
  for (const [k, v] of Object.entries(peor)) assert.ok(v.d <= TOLERANCIA[k], `${k}: ${v.d}`);
  console.log("paridad bien");
} finally {
  rmSync(carpeta, { recursive: true, force: true });
}
process.exit(0);
