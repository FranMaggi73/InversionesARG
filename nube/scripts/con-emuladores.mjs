// Uso: node scripts/con-emuladores.mjs <firestore|auth,firestore> <prueba.ts>
// Corre una prueba con los emuladores de Firebase, que necesitan Java 25 (JAVA_HOME o PATH).
// El proyecto "demo-" existe solo en esta computadora: no usa cuentas ni toca el proyecto real.
import { spawnSync } from "node:child_process";
import { delimiter, join } from "node:path";

const RAIZ = join(import.meta.dirname, ".."), [servicios, prueba] = process.argv.slice(2);
if (!process.env.npm_execpath) throw new Error("Usar con npm run test:reglas o npm run test:cuenta");
const env = { ...process.env };
if (env.JAVA_HOME) {
  const clave = Object.keys(env).find((k) => k.toLowerCase() === "path") ?? "PATH";
  env[clave] = join(env.JAVA_HOME, "bin") + delimiter + env[clave];
}
const r = spawnSync(process.execPath, [env.npm_execpath, "exec", "--yes", "--package=firebase-tools@16.0.1", "--",
  "firebase", "emulators:exec", "--project", "demo-inversionesarg", "--only", servicios, `node ${prueba}`], { cwd: RAIZ, env, stdio: "inherit" });
process.exitCode = r.status ?? 1;
