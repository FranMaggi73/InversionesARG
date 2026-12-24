/** Compila solo la página de prueba de CEDEARs, en node_modules/.cedears: no toca dist ni se publica. */
import { join } from "node:path";
import { defineConfig, mergeConfig } from "vite";
import base from "../vite.config.ts";

export default mergeConfig(base, defineConfig({ root: import.meta.dirname, publicDir: false, build: { outDir: join(import.meta.dirname, "../node_modules/.cedears"), emptyOutDir: true, rolldownOptions: { input: join(import.meta.dirname, "cedears.html") } } }));
