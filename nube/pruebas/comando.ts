/** El texto exacto que copia el botón, leído del código de la página. */
import { registerHooks } from "node:module";

// Vite importa JSON sin atributos; Node los pide.
registerHooks({ load: (url, ctx, sig) => sig(url, url.endsWith(".json") ? { ...ctx, importAttributes: { type: "json" } } : ctx) });
export const { COMANDO } = await import("../src/reales.ts");
