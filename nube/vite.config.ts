import { readFileSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "vite";
import { APARTADOS, vacia } from "./scripts/copias.ts";

// La vista previa local usa las mismas cabeceras que Firebase Hosting.
const { hosting } = JSON.parse(readFileSync(join(import.meta.dirname, "firebase.json"), "utf8"));
const headers = Object.fromEntries(hosting.headers[0].headers.map((c: { key: string; value: string }) => [c.key, c.value]));

export default defineConfig({
  base: "./",
  // Los apartados que no tienen precios que mostrar no van al menú: ver scripts/copias.ts
  define: { SIN_COPIA: JSON.stringify(APARTADOS.filter((a) => a.id !== "acciones" && vacia(a)).map((a) => a.id)) },
  build: { target: "es2023", modulePreload: { polyfill: false } },
  worker: { format: "es" },
  server: { host: "127.0.0.1", fs: { allow: [".."] } },
  preview: { host: "127.0.0.1", port: 4180, headers },
});
