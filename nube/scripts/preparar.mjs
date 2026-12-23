// Deja en public/motor/<version>/ lo que se sirve desde el mismo sitio: Pyodide y tres
// paquetes de PyPI, todo con la suma SHA-256 comprobada. Los paquetes grandes van por CDN.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(import.meta.dirname, "..");
const motor = JSON.parse(readFileSync(join(RAIZ, "motor.json"), "utf8"));
const origen = join(RAIZ, "node_modules/pyodide"), base = join(RAIZ, "public/motor"), destino = join(base, motor.pyodide);
const lock = JSON.parse(readFileSync(join(origen, "pyodide-lock.json"), "utf8"));
const suma = (b) => createHash("sha256").update(b).digest("hex");

if (JSON.parse(readFileSync(join(origen, "package.json"), "utf8")).version !== motor.pyodide) throw new Error("motor.json es de otra versión de pyodide: corré npm run fijar-motor");
if (!existsSync(destino)) rmSync(base, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
for (const f of ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip"]) copyFileSync(join(origen, f), join(destino, f));

// El índice de paquetes queda reducido a los que se usan.
const packages = Object.fromEntries(motor.paquetes.map((p) => {
  if (lock.packages[p.nombre].sha256 !== p.sha256) throw new Error(`${p.nombre}: motor.json y pyodide no coinciden`);
  return [p.nombre, lock.packages[p.nombre]];
}));
writeFileSync(join(destino, "pyodide-lock.json"), JSON.stringify({ ...lock, packages }));

await Promise.all(motor.ruedas.map(async (r) => {
  const archivo = join(destino, r.archivo);
  if (existsSync(archivo) && suma(readFileSync(archivo)) === r.sha256) return;
  const datos = Buffer.from(await (await fetch(r.url)).arrayBuffer());
  if (suma(datos) !== r.sha256) throw new Error(`${r.archivo}: la suma SHA-256 no coincide`);
  writeFileSync(archivo, datos);
}));
