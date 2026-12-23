/** Corre el Python del repositorio con Pyodide, fuera del hilo de la página. */
import type { PyodideInterface } from "pyodide";
import motor from "../motor.json";
import type { Mensaje, Pedido } from "./mensajes.ts";

// Los mismos archivos que usa predictor.py, más el puente y los datos de ejemplo.
const FUENTES = {
  ...import.meta.glob<string>([
    "../../config.py", "../../modules/{__init__,feature_engineering,json_exporter,metrics,model_trainer,outlier_handler,walk_forward}.py",
  ], { query: "?raw", import: "default", eager: true }),
  ...import.meta.glob<string>("../python/*.py", { query: "?raw", import: "default", eager: true }),
};
const avisar = (m: Mensaje) => postMessage(m);

// Cuenta lo descargado al terminar cada archivo.
let bajados = 0;
const original = self.fetch.bind(self);
self.fetch = async (...args) => {
  const r = await original(...args);
  if (r.ok) void r.clone().arrayBuffer().then((b) => avisar({ tipo: "bajando", bytes: (bajados += b.byteLength) })).catch(() => {});
  return r;
};

async function bajar(base: string): Promise<PyodideInterface> {
  const { loadPyodide } = (await import(/* @vite-ignore */ `${base}pyodide.mjs`)) as typeof import("pyodide");
  const ruedas = motor.ruedas.map(async (r) => {
    const res = await fetch(base + r.archivo, { integrity: `sha256-${btoa(String.fromCharCode(...(r.sha256.match(/../g) ?? []).map((x) => parseInt(x, 16))))}` });
    if (!res.ok) throw new Error(`${r.archivo}: HTTP ${res.status}`);
    return res.arrayBuffer();
  });
  // El índice es propio y trae la suma SHA-256 de cada paquete; Pyodide la exige al bajarlo.
  const [py, ...archivos] = await Promise.all([loadPyodide({ indexURL: base, packageBaseUrl: motor.cdn }), ...ruedas]);
  const cargados = await py.loadPackage(motor.pedidos, { checkIntegrity: true, messageCallback: () => {}, errorCallback: () => {} });
  if (cargados.length < motor.paquetes.length) throw new Error("No se pudieron bajar todos los paquetes");
  for (const a of archivos) py.unpackArchive(a, "wheel");
  return py;
}

self.addEventListener("message", async ({ data }: MessageEvent<Pedido>) => {
  let etapa: "bajar" | "entrenar" = "bajar";
  try {
    const py = await bajar(data.base);
    etapa = "entrenar";
    avisar({ tipo: "preparando" });
    py.FS.mkdirTree("/app/modules");
    for (const [ruta, codigo] of Object.entries(FUENTES)) {
      py.FS.writeFile(`/app/${ruta.includes("/modules/") ? "modules/" : ""}${ruta.split("/").pop()}`, codigo);
    }
    py.runPython("import sys; sys.path.insert(0, '/app')");
    const json = py.pyimport("puente").entrenar_demo_json(data.intentos, (plazo: string, intentos: number) => avisar({ tipo: "avance", plazo, intentos }));
    avisar({ tipo: "listo", json });
  } catch (e) {
    avisar({ tipo: "error", etapa, detalle: e instanceof Error ? e.message.trim().split("\n").at(-1)!.slice(0, 300) : "" });
  }
});
