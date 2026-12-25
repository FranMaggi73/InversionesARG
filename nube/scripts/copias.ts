/**
 * Arma las copias de precios de todos los apartados, una después de la otra para no apurar a data912. Si una falla, las demás
 * siguen. La que falla y no tenía una anterior queda vacía: ese apartado no aparece en el menú hasta que se pueda armar.
 * Sin la de Acciones no hay página, y ahí sí termina en error. Uso: node scripts/copias.ts [--forzar]
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const RAIZ = join(import.meta.dirname, "..");
export interface Apartado { id: string; guion: string; archivo: string; /** Cuánto puede tardar, si no son 5: la primera vez que baja todo, la CNV lleva unos 15. */ minutos?: number }
export const APARTADOS: readonly Apartado[] = [
  { id: "acciones", guion: "scripts/copia.ts", archivo: "src/copia/datos.json" },
  { id: "bonos", guion: "scripts/bonos.ts", archivo: "src/bonos/precios-bonos.json" },
  { id: "cedears", guion: "scripts/cedears.ts", archivo: "src/cedears/copia/cedears.json" },
];
/** Las cuentas de las empresas (scripts/valor.ts). No es un apartado: sin ellas, la página dice que no tiene ese dato. */
export const VALOR: Apartado = { id: "cuentas de las empresas", guion: "scripts/valor.ts", archivo: "src/copia/valor.json" };
/** Los balances de los últimos trimestres y los dividendos (scripts/cnv.ts). Usa las copias de arriba. */
export const CNV: Apartado = { id: "balances y dividendos", guion: "scripts/cnv.ts", archivo: "src/copia/cnv.json", minutos: 40 };
/** Los antecedentes y las del medio (scripts/referencias.ts): se calculan con las copias de arriba, sin pedir nada. */
export const REFERENCIAS: Apartado = { id: "referencias", guion: "scripts/referencias.ts", archivo: "src/copia/referencias.json" };
/** Una copia vacía tiene versión 0: ningún guion la toma por buena, y la próxima vez se vuelve a intentar. */
export function vacia(a: Apartado, raiz = RAIZ): boolean {
  try { return !JSON.parse(readFileSync(join(raiz, a.archivo), "utf8")).version; } catch { return true; }
}
/** Corre los guiones que haya. Devuelve los que no terminaron bien. */
export function armarTodas(apartados: readonly Apartado[], raiz = RAIZ, args: string[] = []): Apartado[] {
  return apartados.filter((a) => {
    const ruta = join(raiz, a.archivo);
    // Va antes de correr el guion: algunos importan código de la página que lee ese mismo archivo, y en una copia nueva del proyecto todavía no está
    if (!existsSync(ruta)) {
      mkdirSync(dirname(ruta), { recursive: true });
      writeFileSync(ruta, '{"version":0}');
    }
    return spawnSync(process.execPath, [join(raiz, a.guion), ...args], { stdio: "inherit", timeout: (a.minutos ?? 5) * 60_000 }).status !== 0;
  });
}

if (import.meta.main) {
  const fallaron = armarTodas([...APARTADOS, VALOR, CNV, REFERENCIAS], RAIZ, process.argv.slice(2));
  for (const a of fallaron) console.error(`ATENCIÓN: falló la copia de ${a.id} (${a.guion}). ${a.id === "acciones" || a === VALOR || a === CNV || a === REFERENCIAS || !vacia(a) ? "" : "Ese apartado no va a aparecer en el menú. "}Las demás siguieron.`);
  if (fallaron.some((a) => a.id === "acciones")) process.exitCode = 1;
}
