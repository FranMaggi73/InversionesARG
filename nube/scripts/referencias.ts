/** Con las copias ya armadas, calcula lo que sirve para comparar: los antecedentes y las empresas del medio (las acciones, según sus últimos 4 trimestres; los CEDEARs, según su último año). No pide nada. Uso: node scripts/referencias.ts */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { medir } from "../src/antecedentes.ts";
import { leerCopia as leerCedears } from "../src/cedears/copia.ts";
import { CEDEARS } from "../src/cedears/lista.ts";
import { leerCopia, sumarMas } from "../src/copia.ts";
import { VERSION, type Referencias } from "../src/referencias.ts";
import { deAccion, deCedear, delMedio } from "../src/valor.ts";

const abrir = (ruta: string) => JSON.parse(readFileSync(join(import.meta.dirname, "../src", ruta), "utf8"));
const c = leerCopia(abrir("copia/datos.json")), cuentas = abrir("copia/valor.json").empresas ?? {}, trimestres = abrir("copia/cnv.json").empresas ?? {};
sumarMas(c, abrir("copia/mas.json"));
const valores = Object.entries(c.series).map(([t, s]) => deAccion(t, s.cierres.at(-1)!, c.hasta, c.cer, c.dolar, trimestres));
const r: Referencias = { version: VERSION, hasta: c.hasta, antecedentes: { acciones: medir(c.series, c.cer, "2010-01-01", c.hasta, "2019-01-01"), cedears: [] }, medios: { bancos: delMedio(valores.filter((v) => v?.c.banco)), resto: delMedio(valores.filter((v) => v && !v.c.banco)), cedears: null } };
try {
  const k = leerCedears(abrir("cedears/copia/cedears.json"));
  r.antecedentes.cedears = medir(k.series, k.cer, "2010-01-01", k.hasta);
  r.medios.cedears = delMedio(CEDEARS.map((x) => (k.series[x.ticker] ? deCedear(x.ticker, k.series[x.ticker]!.cierres.at(-1)! / k.dolar.cierres.at(-1)!, x.proporcion, cuentas) : null)));
} catch (e) { console.error(`ATENCIÓN: sin las referencias de CEDEARs: ${(e as Error).message}`); }
writeFileSync(join(import.meta.dirname, "../src/copia/referencias.json"), JSON.stringify(r));
console.log(`Antecedentes y empresas del medio, al ${c.hasta}.`);
