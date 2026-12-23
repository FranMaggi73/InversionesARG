// Recalcula motor.json a partir del pyodide instalado. Solo hace falta al cambiar de versión.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const RAIZ = new URL("..", import.meta.url);
const { version } = JSON.parse(readFileSync(new URL("node_modules/pyodide/package.json", RAIZ), "utf8"));
const lock = JSON.parse(readFileSync(new URL("node_modules/pyodide/pyodide-lock.json", RAIZ), "utf8"));
const PEDIDOS = ["pandas", "scikit-learn", "xgboost", "packaging", "tqdm", "pyyaml"];
const DE_PYPI = [["optuna", "5.1.0"], ["pandas-ta-classic", "0.9.0"], ["colorlog", "6.12.0"]];
const cdn = `https://cdn.jsdelivr.net/pyodide/v${version}/full/`;

const nombres = new Set();
const sumar = (n) => { if (!nombres.has(n)) { nombres.add(n); lock.packages[n].depends.forEach((d) => sumar(d.toLowerCase())); } };
PEDIDOS.forEach(sumar);

const paquetes = await Promise.all([...nombres].sort().map(async (n) => {
  const p = lock.packages[n], datos = Buffer.from(await (await fetch(cdn + p.file_name)).arrayBuffer());
  const sha256 = createHash("sha256").update(datos).digest("hex");
  if (sha256 !== p.sha256) throw new Error(`${n}: la suma no coincide con pyodide-lock.json`);
  return { nombre: n, version: p.version, archivo: p.file_name, sha256, bytes: datos.length };
}));
const ruedas = await Promise.all(DE_PYPI.map(async ([nombre, v]) => {
  const d = await (await fetch(`https://pypi.org/pypi/${nombre}/${v}/json`)).json();
  const u = d.urls.find((x) => x.filename.endsWith("-none-any.whl"));
  return { nombre, version: v, archivo: u.filename, sha256: u.digests.sha256, bytes: u.size, url: u.url };
}));
writeFileSync(new URL("motor.json", RAIZ), JSON.stringify({ pyodide: version, cdn, pedidos: PEDIDOS, paquetes, ruedas }, null, 2) + "\n");
console.log(`${paquetes.length} paquetes, ${(paquetes.reduce((s, p) => s + p.bytes, 0) / 1e6).toFixed(1)} MB del CDN`);
