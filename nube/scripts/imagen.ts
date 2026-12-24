/**
 * Dibuja public/compartir.png, la imagen que muestran WhatsApp o LinkedIn al pegar el enlace. No lleva cifras:
 * los precios cambian y la imagen no. Uso, solo si cambia el diseño: node scripts/imagen.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const RAIZ = join(import.meta.dirname, ".."), fuente = (n: string) => `url(data:font/woff2;base64,${readFileSync(join(RAIZ, `src/fuentes/${n}.woff2`)).toString("base64")}) format("woff2")`;
const HTML = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Saira; src: ${fuente("saira")}; font-weight: 100 900; font-stretch: 50% 125%; }
* { margin: 0; box-sizing: border-box; }
body { position: relative; width: 1200px; height: 630px; overflow: hidden; background: #0e1f1a; color: #eef3ea; font-family: Saira; }
svg { position: absolute; inset: 0; }
b { position: absolute; left: 64px; top: 44px; font-weight: 700; font-stretch: 75%; font-size: 54px; line-height: 1; }
b i { font-style: normal; color: #f4c93b; }
h1 { position: absolute; left: 64px; top: 158px; font-weight: 800; font-stretch: 60%; font-size: 126px; line-height: 1; letter-spacing: -.005em; }
p { position: absolute; left: 64px; bottom: 44px; font-weight: 650; font-stretch: 75%; font-size: 56px; line-height: 1.1; color: #f4c93b; }
</style><svg viewBox="0 0 1200 630" fill="none" stroke-linejoin="round">
<path d="M790 210L850 150L890 178L950 84L1000 470L1050 418L1096 446L1200 300V630H790Z" fill="#5c4a14" opacity=".45"/>
<path d="M790 210L850 150L890 178L950 84L1000 470L1050 418L1096 446L1200 300" stroke="#f4c93b" stroke-width="12"/>
<circle cx="1000" cy="470" r="17" fill="#ff9c8c" stroke="#0e1f1a" stroke-width="6"/></svg>
<b>Inversiones<i>ARG</i></b><h1>¿Qué puede pasar<br>con tu plata?</h1><p>Acciones, letras, bonos y CEDEARs,<br>para quien nunca invirtió</p>`;
const navegador = await chromium.launch({ channel: process.env.CANAL ?? "msedge" }), p = await navegador.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(HTML);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: join(RAIZ, "public/compartir.png") });
await navegador.close();
