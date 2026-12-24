/** 3. ¿Y si hubiera comprado y esperado? Contra la inflación y el dólar oficial, para las 16 empresas. */
import { comienzos, esperar, perdidas, sumarDias } from "./cuentas.ts";
import type { Contexto, Seccion } from "./contexto.ts";
import { h, icono, plegable, ubicar } from "./dom.ts";
import { empresa } from "./empresas.ts";
import * as f from "./formato.ts";
import { conUltimo } from "./ultimos.ts";

const veredicto = (v: number) => (v < 1 ? `Habrías perdido${v >= 0.95 ? " por poco" : ""} contra la inflación.` : `Le habrías ganado${v < 1.05 ? " por poco" : ""} a la inflación.`);

function barras(filas: { clase: string; rotulo: string; valor: number }[]): HTMLElement {
  const max = Math.max(...filas.map((x) => x.valor));
  return h("div", { class: "barras" }, ...filas.map((x) => h("div", { class: `barra-h ${x.clase}` }, h("span", {}, x.rotulo), h("b", {}, f.plata(x.valor)),
    h("div", { class: "pista", "aria-hidden": "true" }, ubicar(h("i", {}), { width: `${Math.max(0.5, x.valor / max * 100)}%` })))));
}

/** Todas las empresas desde el mismo día, de la peor a la mejor. */
function todas(filas: { ticker: string; valor: number }[], monto: number, actual: string): HTMLElement {
  const max = Math.max(monto, ...filas.map((x) => x.valor));
  return h("ol", { class: "todas" }, ...filas.map((x) => {
    const perdio = x.valor < monto;
    return h("li", { class: `${perdio ? "perdio" : "gano"}${x.ticker === actual ? " actual" : ""}` }, icono(perdio ? "no" : "ok"), h("span", { class: "quien" }, empresa(x.ticker).nombre),
      h("b", {}, f.plata(x.valor)), h("span", { class: "oculto" }, perdio ? "perdió contra la inflación" : "le ganó a la inflación"),
      h("div", { class: "pista", "aria-hidden": "true" }, ubicar(h("i", {}), { width: `${x.valor / max * 100}%` }), ubicar(h("em", {}), { left: `${monto / max * 100}%` })));
  }));
}

/** Cambia las opciones solo si son otras, para no cerrarle la lista a quien la tiene abierta. */
function opciones(s: HTMLSelectElement, lista: [valor: string, texto: string][], elegida: string) {
  if (lista.map((x) => x[0]).join() !== [...s.options].map((o) => o.value).join()) s.replaceChildren(...lista.map(([v, t]) => new Option(t, v)));
  s.value = elegida;
}
const juntas = new Intl.ListFormat("es-AR");

export function seccionEsperar(): Seccion {
  const titular = h("h2", { id: "t-esperar", "aria-live": "polite" }), cuerpo = h("div", {}), panel = h("div", { class: "panel" }), nota = h("p", { class: "nota" });
  const selMes = h("select", { id: "desde-mes", "aria-label": "Mes de la compra" }) as HTMLSelectElement, selAnio = h("select", { id: "desde-anio", "aria-label": "Año de la compra" }) as HTMLSelectElement;
  let ultimo: Contexto | null = null, elegido: string | null = null;
  for (const s of [selMes, selAnio]) s.addEventListener("change", () => { elegido = `${selAnio.value}-${selMes.value}`; if (ultimo) pintar(ultimo); });
  const nodo = h("section", { class: "seccion ancho", id: "esperar", "aria-labelledby": "t-esperar" }, titular,
    h("div", { class: "desde" }, h("span", {}, "Si compraba en"), selMes, selAnio), cuerpo, panel, nota,
    h("div", { class: "detalles" }, plegable("Qué cuenta y qué no", h("ul", { class: "puntos" },
      h("li", {}, "Compara el primer día de bolsa del mes elegido con el último precio que tenemos. No cuenta comisiones ni impuestos."),
      h("li", {}, "La inflación sale del CER, un índice oficial que publica el Banco Central. Entre 2007 y 2015 la inflación oficial fue muy cuestionada por marcar menos que otras mediciones: en compras de esos años, ganarle era más fácil de lo que parece."),
      h("li", {}, "El dólar es el oficial para el público que informa el Banco Central, desde junio de 2010. No suma lo que esos dólares podrían haber rendido."),
      h("li", {}, "Son 16 empresas que hoy siguen en la bolsa. Las que quebraron o se fueron no están, y eso hace ver la historia mejor de lo que fue.")))));

  function pintar(c: Contexto) {
    ultimo = c;
    const u = c.ultimos, { cer, dolar } = u ?? c.precios, propio = u?.precios[c.empresa.ticker], serie = u && propio ? conUltimo(c.precios.serie, u.dia, propio) : c.precios.serie;
    const hasta = u && propio ? u.dia : [serie, cer, dolar].map((s) => s.fechas.at(-1)!).sort()[0]!;
    // Los diez años se cuentan desde hoy, para que el mes no cambie solo cuando llegan precios nuevos
    const inicios = comienzos(serie.fechas, hasta).filter((d) => d <= c.copia.hasta), quiere = elegido ?? sumarDias(f.hoyAca(), -3652).slice(0, 7);
    if (!inicios.length) {
      titular.replaceChildren(h("span", { class: "pregunta" }, "¿Y si hubiera comprado y esperado?"), ` ${c.empresa.nombre} lleva muy poco tiempo en la bolsa para saberlo.`);
      for (const x of [cuerpo, panel, nota]) x.replaceChildren();
      return;
    }
    const desde = inicios.find((d) => d.slice(0, 7) >= quiere) ?? inicios.at(-1)!, x = esperar(serie, cer, dolar, desde, hasta)!;
    const anios = [...new Set(inicios.map((d) => d.slice(0, 4)))];
    opciones(selAnio, anios.map((a) => [a, a]), desde.slice(0, 4));
    opciones(selMes, inicios.filter((d) => d.startsWith(desde.slice(0, 4))).map((d) => [d.slice(5, 7), f.nombreMes(Number(d.slice(5, 7)))]), desde.slice(5, 7));

    titular.replaceChildren(h("span", { class: "pregunta" }, "¿Y si hubiera comprado y esperado?"), ` ${veredicto(x.accion / x.inflacion)}`);
    const p = perdidas(serie, cer, hasta);
    cuerpo.replaceChildren(
      barras([{ clase: "accion", rotulo: `En ${c.empresa.nombre}, hoy tendrías`, valor: c.monto * x.accion }, { clase: "inflacion", rotulo: "Para comprar lo mismo que entonces, hoy hacen falta", valor: c.monto * x.inflacion },
        ...(x.dolar ? [{ clase: "dolar", rotulo: "Con dólares al precio oficial, hoy tendrías", valor: c.monto * x.dolar }] : [])]),
      h("p", { class: "bajada" }, `Tener muchos más pesos no alcanza, porque todo aumentó. En poder de compra, tus ${f.monto(c.monto)} de ${f.mes(desde)} hoy serían ${f.plata(c.monto * x.accion / x.inflacion)}.`),
      h("p", {}, "No cuenta los dividendos, la parte de la ganancia que algunas empresas reparten: con ellos, a la acción le habría ido algo mejor. ",
        x.dolar ? "Y durante el cepo, cuando comprar dólares estaba limitado, no cualquiera conseguía el dólar oficial." : "El dólar oficial no aparece porque el Banco Central publica ese dato desde junio de 2010."),
      h("p", { class: "aviso" }, h("strong", {}, "El momento cambia todo. "), `Probamos comprar ${c.empresa.nombre} al empezar cada mes desde ${f.mes(inicios[0]!)}. De ${p.total} comienzos, en ${p.perdio} hoy estarías perdiendo contra la inflación.`));

    // Las demás salen de la copia, con el último precio si llegó y se pudo comprobar
    const otras = Object.entries(c.copia.series).flatMap(([t, s]) => {
      const propia = t === c.empresa.ticker, p = u?.precios[t], y = s.fechas[0]!.slice(0, 7) > desde.slice(0, 7) ? null : propia ? x : u && p ? esperar(conUltimo(s, u.dia, p), cer, dolar, desde, u.dia) : esperar(s, c.copia.cer, c.copia.dolar, desde, c.copia.hasta);
      return y ? [{ ticker: t, valor: c.monto * y.accion / y.inflacion }] : [];
    }).sort((a, b) => a.valor - b.valor), perdieron = otras.filter((o) => o.valor < c.monto).length, faltan = Object.keys(c.copia.series).length - otras.length;
    panel.replaceChildren(h("h3", {}, `De ${otras.length} empresas, ${perdieron === 0 ? "ninguna perdió" : perdieron === 1 ? "1 perdió" : `${perdieron} perdieron`} contra la inflación.`),
      h("p", {}, `Así quedaría el poder de compra de ${f.monto(c.monto)} puestos en cada una en ${f.mes(desde)}. La línea marca ${f.monto(c.monto)}: a la izquierda, se perdió.`), todas(otras, c.monto, c.empresa.ticker));
    const consulta = u && `el último precio que informaba data912 el ${f.momento(u.hora)}, que puede ser de ese día o del último día de bolsa`;
    const quedan = (que: string, porque: string) => {
      const t = otras.filter((o) => u?.afuera[o.ticker] === que).map((o) => `${empresa(o.ticker).nombre} (${f.dia(o.ticker === c.empresa.ticker ? x.hasta : c.copia.hasta)})`);
      return t.length ? ` Con un precio anterior: ${juntas.format(t)}, porque ${porque}.` : "";
    };
    nota.replaceChildren(`Comprando el ${f.dia(x.desde)} y mirando ${propio ? consulta : `el ${f.dia(x.hasta)}`}.`,
      u ? `${propio ? "" : ` Las otras empresas, con ${consulta}.`}${quedan("sin precio", "el nuevo no llegó bien")}${quedan("salto", "el nuevo cambió mucho más que el de las demás y no sabemos por qué")}`
        : `${c.copia.hasta < hasta && otras.length > 1 ? ` Las otras empresas, con precios al ${f.dia(c.copia.hasta)}.` : ""}${c.motivo ? ` No pudimos traer los últimos precios de todas: ${c.motivo}.` : ""}`,
      faltan ? ` ${faltan === 1 ? "Falta 1 empresa que todavía no estaba" : `Faltan ${faltan} empresas que todavía no estaban`} en la bolsa.` : "");
  }
  return { nodo, pintar };
}
