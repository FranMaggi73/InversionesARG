/** 2. ¿Cuánto puede doler? La peor caída de la historia mostrada. */
import { peorCaida, valorAl, type Caida } from "./cuentas.ts";
import type { Contexto, Seccion } from "./contexto.ts";
import type { Precios } from "./copia.ts";
import { alMedir, h, plegable, svg } from "./dom.ts";
import * as f from "./formato.ts";

/** La plata desde el día de la compra hasta que volvió, con el peor día marcado. */
function dibujo(fechas: string[], valores: number[], x: Caida, monto: number): HTMLElement {
  const fin = x.vuelta ?? valores.length - 1, v = valores.slice(x.pico, fin + 1).map((c) => c / valores[x.pico]! * monto), peor = x.fondo - x.pico;
  const volvio = x.vuelta === null ? `En ${f.mes(fechas[fin]!)} todavía no volvió.` : `Volvió en ${f.mes(fechas[x.vuelta]!)}.`;
  const lienzo = h("div", { class: "lienzo", role: "img", "aria-label": `Línea de la plata en el tiempo. Empieza en ${f.monto(monto)} en ${f.mes(fechas[x.pico]!)}, baja hasta ${f.plata(v[peor]!)} en ${f.mes(fechas[x.fondo]!)}. ${volvio}` });
  alMedir(lienzo, (W) => {
    const H = W < 640 ? 250 : 330, arriba = 34, abajo = 30, tope = Math.max(...v), ultimo = v.length - 1;
    const X = (i: number) => 8 + (W - 16) * i / ultimo, Y = (p: number) => arriba + (H - arriba - abajo) * (1 - p / tope);
    const paso = Math.max(1, Math.floor(v.length / (W * 1.5))), puntos = v.flatMap((p, i) => (i % paso === 0 || i === peor || i === ultimo ? [`${X(i).toFixed(1)} ${Y(p).toFixed(1)}`] : []));
    // El rótulo va al costado de la caída, donde menos pise la línea del precio y sin salirse
    const rotulo = `Quedan ${f.plata(v[peor]!)}`, ancho = rotulo.length * 10.5, xs = v.map((_, i) => X(i)), ys = v.map(Y);
    const lugares = [0.86, 0.74, 0.62, 0.5].flatMap((alto) => [1, -1].map((lado) => {
      const x = X(peor) + 12 * lado, y = Y(monto * alto), izq = lado > 0 ? x : x - ancho;
      return { x, y, ancla: lado > 0 ? "start" : "end", pisa: (izq < 0 || izq + ancho > W ? 1e6 : 0) + xs.filter((a, i) => a > izq - 4 && a < izq + ancho + 4 && ys[i]! > y - 26 && ys[i]! < y + 8).length };
    }));
    const lugar = lugares.reduce((a, b) => (b.pisa < a.pisa ? b : a));
    lienzo.replaceChildren(svg("svg", { width: W, height: H, "aria-hidden": "true" },
      svg("path", { d: `M${puntos.join("L")}L${X(ultimo)} ${Y(0)}L${X(0)} ${Y(0)}Z`, class: "relleno" }),
      svg("line", { x1: 0, x2: W, y1: Y(0), y2: Y(0), class: "piso" }), svg("line", { x1: X(0), x2: W, y1: Y(monto), y2: Y(monto), class: "inicio" }),
      svg("path", { d: `M${puntos.join("L")}`, class: "linea" }),
      svg("line", { x1: X(peor), x2: X(peor), y1: Y(monto), y2: Y(v[peor]!), class: "golpe" }),
      svg("circle", { cx: X(peor), cy: Y(v[peor]!), r: 7, class: "punta" }), svg("circle", { cx: X(0), cy: Y(monto), r: 6, class: "punta" }),
      svg("text", { x: 0, y: 20 }, `Ponés ${f.monto(monto)}`),
      svg("text", { x: lugar.x, y: lugar.y, "text-anchor": lugar.ancla, class: "cifra" }, rotulo),
      svg("text", { x: 0, y: H - 6 }, f.mes(fechas[x.pico]!)),
      svg("text", { x: W, y: H - 6, "text-anchor": "end" }, x.vuelta === null ? `${f.mes(fechas[fin]!)}: no volvió` : `${f.mes(fechas[x.vuelta]!)}: volvió`)));
  });
  return lienzo;
}

/** La peor caída en pesos y contando la inflación, hasta donde llega ese dato (`n` ruedas). */
export function caidas({ serie: { fechas, cierres }, cer }: Pick<Precios, "serie" | "cer">) {
  const n = fechas.findLastIndex((d) => d <= cer.fechas.at(-1)!) + 1;
  return { pesos: peorCaida(cierres), real: peorCaida(cierres.slice(0, n).map((p, i) => p / valorAl(cer, fechas[i]!)!)), n };
}

export function seccionCaida(): Seccion {
  const titular = h("h2", { id: "t-caida" }), cuerpo = h("div", {}), detalle = h("div", {});
  const nodo = h("section", { class: "seccion ancho", id: "caida", "aria-labelledby": "t-caida" }, titular, cuerpo, h("div", { class: "detalles" }, plegable("Las fechas exactas", detalle)));

  function pintar(c: Contexto) {
    const { fechas, cierres } = c.precios.serie, { pesos: x, real: y, n } = caidas(c.precios);
    titular.replaceChildren(h("span", { class: "pregunta" }, "¿Cuánto puede doler?"), " ", x ? `Tus ${f.monto(c.monto)} podrían haber quedado en ${f.plata(c.monto * (1 + x.cambio))}.` : "Todavía no hubo una caída para mostrar.");
    if (!x) return cuerpo.replaceChildren();
    const bloque = (rotulo: string, k: Caida, que: string) => h("div", { class: "medida" }, h("h3", {}, rotulo), h("b", {}, `−${f.plata(-c.monto * k.cambio)}`), h("p", {}, `Una baja de ${f.pct(-k.cambio * 100)}. ${que}`),
      h("p", { class: "vuelta" }, k.vuelta === null ? "Todavía no se recuperó." : `Tardó ${f.lapso(fechas[k.pico]!, fechas[k.vuelta]!)} en volver.`));
    cuerpo.replaceChildren(
      h("p", { class: "bajada" }, `Es la peor caída de ${c.empresa.nombre} desde ${f.mes(fechas[0]!)}${f.esViejo(fechas.at(-1)!) ? ` hasta ${f.mes(fechas.at(-1)!)}, el último precio que tenemos` : ""}. Le tocó a quien compró en ${f.mes(fechas[x.pico]!)}, justo antes de que empezara a bajar.`),
      dibujo(fechas, cierres, x, c.monto),
      h("div", { class: "pares" }, bloque("Mirando solo los pesos", x, `Bajó durante ${f.lapso(fechas[x.pico]!, fechas[x.fondo]!)}.`),
        y && bloque("Contando la inflación", y, `Mientras la acción baja, todo lo demás aumenta. Quien compró en ${f.mes(fechas[y.pico]!)} llegó a perder esto en poder de compra.`)));
    const fila = (que: string, k: Caida) => h("li", {}, `${que}: compra el ${f.dia(fechas[k.pico]!)}, peor día el ${f.dia(fechas[k.fondo]!)}${k.vuelta === null ? `, sin volver al ${f.dia(fechas[n - 1]!)}` : `, vuelta el ${f.dia(fechas[k.vuelta]!)}`}.`);
    detalle.replaceChildren(h("ul", { class: "puntos" }, fila("En pesos", x), y && fila("Contando la inflación", y),
      h("li", {}, "«Volver» es que el precio llegue otra vez a lo que se pagó. No cuenta dividendos, que son la parte de la ganancia que algunas empresas reparten."),
      h("li", {}, "Para la inflación usamos el CER, un índice oficial que publica el Banco Central. Sigue a los precios con un mes y medio de atraso."),
      h("li", {}, "Que esta haya sido la peor caída no quiere decir que no pueda haber una más grande.")));
  }
  return { nodo, pintar };
}
