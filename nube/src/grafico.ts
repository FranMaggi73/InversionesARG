/** Gráficos en SVG, sin librerías. Se redibujan con el ancho real para que el texto no se achique. */
import { h, svg, ubicar } from "./dom.ts";
import { escala } from "./escala.ts";
import * as f from "./formato.ts";
import type { Curva } from "./informe.ts";

const ANGOSTO = 640;
const camino = (puntos: [number, number][]) => puntos.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
const numero = (v: number) => f.decimalCorto(v);

/** Redibuja al cambiar el ancho del contenedor. */
function alMedir(caja: HTMLElement, pintar: (ancho: number) => void) {
  let ancho = 0;
  new ResizeObserver(([e]) => {
    const w = Math.round(e!.contentRect.width);
    if (w && w !== ancho) pintar(ancho = w);
  }).observe(caja);
}

const SERIES = [["modelo", "Modelo"], ["mantener", "Comprar y esperar"]] as const;

/** Rendimiento acumulado del modelo y de comprar y esperar. Se recorre con el puntero o las flechas. */
export function lineas(c: Curva, alto = 430): HTMLElement {
  const fin = c.fechas.length - 1, valores = (s: "modelo" | "mantener") => c[s];
  const caja = h("div", { class: "lineas" });
  const lienzo = h("div", { class: "lienzo", tabindex: 0, role: "img", "aria-label":
    `Rendimiento acumulado entre el ${f.dia(c.fechas[0]!)} y el ${f.dia(c.fechas[fin]!)}. El modelo terminó en ${f.pct(c.modelo[fin]!)} y comprar y esperar en ${f.pct(c.mantener[fin]!)}. Las flechas lo recorren.` });
  const lectura = h("p", { class: "oculto", "aria-live": "polite" });
  const leyenda = h("div", { class: "leyenda" }, ...SERIES.map(([s, nombre]) => h("div", { class: `serie ${s}` }, h("b", {}, f.pct(valores(s)[fin]!)), h("span", {}, nombre))));
  caja.append(leyenda, lienzo, lectura);

  const e = escala([...c.modelo, ...c.mantener]);
  let ancho = 0, elegido: number | null = null, X = (_: number) => 0;

  function pintar() {
    const chico = ancho < ANGOSTO, izq = 52, der = chico ? 12 : 190, arriba = 16, abajo = 34, H = chico ? 280 : alto;
    X = (i) => izq + (ancho - izq - der) * i / fin;
    const Y = (v: number) => arriba + (H - arriba - abajo) * (1 - e.pos(v) / 100);
    const puntos = (s: "modelo" | "mantener") => valores(s).map((v, i): [number, number] => [X(i), Y(v)]);
    const marcas = chico || fin < 4 ? [0, fin] : [0, Math.round(fin / 2), fin], activo = elegido ?? fin;
    leyenda.hidden = !chico;
    lienzo.replaceChildren(svg("svg", { width: ancho, height: H, "aria-hidden": "true" },
      ...e.ticks.flatMap((v) => [svg("line", { x1: izq, x2: ancho - der, y1: Y(v), y2: Y(v), class: v === 0 ? "cero" : "reja" }), svg("text", { x: izq - 10, y: Y(v) + 5, "text-anchor": "end" }, `${numero(v)} %`)]),
      svg("path", { d: `${camino(puntos("mantener"))}${camino(puntos("modelo").reverse()).replace("M", "L")}Z`, class: "brecha" }),
      svg("path", { d: camino(puntos("mantener")), class: "linea mantener" }), svg("path", { d: camino(puntos("modelo")), class: "linea modelo" }),
      ...marcas.map((i) => svg("text", { x: X(i), y: H - 8, "text-anchor": i === 0 ? "start" : i === fin ? "end" : "middle" }, f.mes(c.fechas[i]!))),
      elegido !== null && svg("line", { x1: X(elegido), x2: X(elegido), y1: arriba, y2: H - abajo, class: "cruz" }),
      ...(["mantener", "modelo"] as const).map((s) => svg("circle", { cx: X(activo), cy: Y(valores(s)[activo]!), r: 6, class: `punta ${s}` }))));

    if (!chico) {
      // Los rótulos van donde termina cada línea, separados si quedan muy juntos.
      const separacion = 66, medio = (Y(c.modelo[fin]!) + Y(c.mantener[fin]!)) / 2, juntos = Math.abs(Y(c.modelo[fin]!) - Y(c.mantener[fin]!)) < separacion;
      const modeloArriba = c.modelo[fin]! >= c.mantener[fin]!;
      const centro = Math.min(H - abajo - separacion, Math.max(separacion, medio));
      for (const [s, nombre] of SERIES) {
        const y = juntos ? centro + ((s === "modelo") === modeloArriba ? -1 : 1) * separacion / 2 : Math.min(H - abajo - 28, Math.max(28, Y(valores(s)[fin]!)));
        lienzo.append(ubicar(h("div", { class: `fin serie ${s}` }, h("b", {}, f.pct(valores(s)[fin]!)), h("span", {}, nombre)), { left: `${ancho - der + 18}px`, top: `${y}px` }));
      }
    }
    if (elegido !== null) {
      const i = elegido;
      lienzo.append(ubicar(h("div", { class: "globo" }, h("strong", {}, f.dia(c.fechas[i]!)), ...SERIES.map(([s, nombre]) => h("span", { class: `serie ${s}` }, `${nombre} ${f.pct(valores(s)[i]!)}`))),
        { left: `${Math.min(Math.max(X(i), 115), ancho - 115)}px` }));
    }
  }
  const mover = (i: number | null) => {
    const nuevo = i === null ? null : Math.max(0, Math.min(fin, i));
    if (nuevo === elegido) return;
    elegido = nuevo;
    pintar();
  };
  lienzo.addEventListener("pointermove", (ev) => mover(Math.round((ev.clientX - lienzo.getBoundingClientRect().left - X(0)) / (X(fin) - X(0)) * fin)));
  lienzo.addEventListener("pointerleave", () => mover(null));
  lienzo.addEventListener("blur", () => mover(null));
  lienzo.addEventListener("keydown", (ev) => {
    const paso = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (!paso) return;
    ev.preventDefault();
    mover((elegido ?? (paso > 0 ? -1 : fin + 1)) + paso);
    lectura.textContent = `${f.dia(c.fechas[elegido!]!)}: modelo ${f.pct(c.modelo[elegido!]!)}, comprar y esperar ${f.pct(c.mantener[elegido!]!)}`;
  });
  alMedir(lienzo, (w) => { ancho = w; pintar(); });
  return caja;
}

/** Para informes viejos, que solo traen el total: una barra por cada uno. */
export function barras(modelo: number, mantener: number): HTMLElement {
  const e = escala([modelo, mantener]);
  return h("div", { class: "barras" }, ...SERIES.map(([s, nombre]) => {
    const v = s === "modelo" ? modelo : mantener;
    return h("div", { class: `serie ${s}` }, h("div", { class: "rotulo" }, h("b", {}, f.pct(v)), h("span", {}, nombre)),
      h("div", { class: "pista", "aria-hidden": "true" }, ubicar(h("i", { class: "cero" }), { left: `${e.pos(0)}%` }),
        ubicar(h("div", { class: "relleno" }), { left: `${e.pos(Math.min(0, v))}%`, width: `${Math.abs(e.pos(v) - e.pos(0))}%` })));
  }));
}

/** Una barra por período, hacia arriba o abajo del cero. Un período igual deja una marca chata. */
export function periodos(fechas: string[], valores: number[], alternativo: string): HTMLElement {
  const lienzo = h("div", { class: "lienzo-periodos" }), max = Math.max(1, ...valores.map(Math.abs));
  alMedir(lienzo, (W) => {
    const H = 170, medio = H / 2, paso = W / valores.length, ancho = Math.max(2, Math.min(36, paso - 2));
    lienzo.replaceChildren(svg("svg", { width: W, height: H, "aria-hidden": "true" },
      svg("line", { x1: 0, x2: W, y1: medio, y2: medio, class: "cero" }),
      ...valores.map((v, i) => {
        const alto = v === 0 ? 5 : Math.max(6, Math.abs(v) / max * (medio - 4)), y = v === 0 ? medio - 2.5 : v > 0 ? medio - alto : medio;
        return svg("rect", { x: i * paso + (paso - ancho) / 2, y, width: ancho, height: alto, rx: 2, class: v > 0 ? "arriba" : v < 0 ? "abajo" : "plano" },
          svg("title", {}, `${f.dia(fechas[i]!)}: ${v === 0 ? "igual" : `${f.puntos(v)} puntos`}`));
      })));
  });
  return h("div", { class: "periodos", role: "img", "aria-label": alternativo }, h("span", {}, "Acertó más"), lienzo, h("span", {}, "Acertó menos"),
    h("div", { class: "lados" }, h("span", {}, f.mes(fechas[0]!)), h("span", {}, f.mes(fechas.at(-1)!))));
}

/** Reparte alturas para que los rótulos de un mismo lado no se pisen. Recibe y devuelve en el mismo orden. */
export function separar(ys: number[], minimo: number): number[] {
  const orden = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y), r = [...ys];
  for (let j = 1; j < orden.length; j++) {
    const falta = minimo - (orden[j]!.y - orden[j - 1]!.y);
    if (falta > 0) { orden[j - 1]!.y -= falta / 2; orden[j]!.y += falta / 2; }
  }
  for (const { y, i } of orden) r[i] = y;
  return r;
}

/** Dos momentos y una recta por cada plazo. */
export function pendiente(filas: { nombre: string; antes: number; ahora: number }[], rotulos: [string, string]): HTMLElement {
  const caja = h("div", { class: "pendiente", role: "img", "aria-label": filas.map((x) => `${x.nombre}: ${rotulos[0].toLowerCase()} ${f.pct(x.antes, false)}, ${rotulos[1].toLowerCase()} ${f.pct(x.ahora, false)}`).join(". ") });
  const todos = filas.flatMap((x) => [x.antes, x.ahora]), min = Math.min(...todos), max = Math.max(...todos, min + 1);
  alMedir(caja, (W) => {
    const chico = W < 480, H = chico ? 300 : 360, lado = chico ? 96 : 150, x1 = lado, x2 = W - lado, arriba = 34, abajo = 62;
    const Y = (v: number) => arriba + (H - arriba - abajo) * (max - v) / (max - min);
    const minimo = chico ? 46 : 58, a = separar(filas.map((x) => Y(x.antes)), minimo), b = separar(filas.map((x) => Y(x.ahora)), minimo);
    caja.replaceChildren(svg("svg", { width: W, height: H, "aria-hidden": "true" },
      ...[x1, x2].map((x) => svg("line", { x1: x, x2: x, y1: 6, y2: H - 40, class: "eje" })),
      ...filas.flatMap((x, i) => [svg("line", { x1, x2, y1: Y(x.antes), y2: Y(x.ahora), class: "recta" }),
        svg("circle", { cx: x1, cy: Y(x.antes), r: 8 }), svg("circle", { cx: x2, cy: Y(x.ahora), r: 8 }),
        svg("text", { x: x1 - 18, y: a[i]! + 5, class: "cifra", "text-anchor": "end" }, f.pct(x.antes, false)), svg("text", { x: x1 - 18, y: a[i]! + 24, "text-anchor": "end" }, x.nombre),
        svg("text", { x: x2 + 18, y: b[i]! + 5, class: "cifra" }, f.pct(x.ahora, false)), svg("text", { x: x2 + 18, y: b[i]! + 24 }, x.nombre)]),
      ...rotulos.map((t, i) => svg("text", { x: i ? x2 : x1, y: H - 14, "text-anchor": "middle", class: "momento" }, t))));
  });
  return caja;
}
