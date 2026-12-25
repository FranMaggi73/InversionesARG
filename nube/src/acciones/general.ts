/** El análisis general de las acciones. Necesita los precios de las 41: los que no vinieron con la página se bajan recién al acercarse. */
import { irAlAnalisis, PERIODOS, vistaAnalisis, type Analisis } from "../analisis.ts";
import type { Contexto, Seccion } from "../contexto.ts";
import { bajarMas, type Copia } from "../copia.ts";
import { boton, esperando, h, selector } from "../dom.ts";
import { analizar } from "./analisis.ts";

export const enlaceGeneral = () => irAlAnalisis("acciones", "Ver todas las empresas juntas: el análisis general");
/** `alElegir`: avisa cuántos años se miran, porque la ficha cuenta los dividendos del mismo período. Tiene que volver a pintar esta sección. */
export function seccionGeneral(urlMas: string, alElegir: (anios: number) => void): Seccion & { /** El análisis con todas, para el Excel de una sola: si faltan precios, los trae. */ completo: (c: Contexto) => Promise<Analisis> } {
  let anios = "5", ultimo: Contexto | null = null, cerca = false, pedido: Promise<void> | undefined, fallo = false, entera: Copia | null = null;
  const vista = vistaAnalisis("acciones", "Todas las empresas, en las mismas fechas.", h("div", { class: "periodo" }, h("span", { "aria-hidden": "true" }, "Mirando"), selector("acciones-periodo", "Cuánto tiempo mirar", PERIODOS, anios, (v) => { anios = v; alElegir(Number(v)); })));
  /** Una copia aparte, para no cambiar lo que se ve en las otras secciones. */
  function traer(c: Contexto) {
    const nueva: Copia = { ...c.copia, series: { ...c.copia.series }, plata: { ...c.copia.plata } };
    fallo = false;
    pedido = bajarMas(urlMas, nueva).then(() => { entera = nueva; }, (e) => { console.error(e); fallo = true; }).then(() => { pedido = undefined; dibujar(); });
  }
  async function completo(c: Contexto) {
    const faltan = c.copia.mas.some((t) => !c.copia.series[t]);
    if (faltan && !entera) { if (!pedido) traer(c); await pedido; }
    return analizar(c, faltan ? entera ?? c.copia : c.copia, Number(anios));
  }
  function dibujar() {
    const c = ultimo;
    if (!c || !cerca) return;
    const faltan = c.copia.mas.filter((t) => !c.copia.series[t]).length, copia = !faltan ? c.copia : entera;
    if (!copia && !fallo) {
      if (!pedido) traer(c);
      vista.avisar(esperando("Trayendo los precios de todas las empresas", 4));
      return;
    }
    vista.avisar(...(copia ? [] : [h("p", { class: "aviso" }, `Faltan ${faltan} empresas: no pudimos traer sus precios. `, boton("Probar de nuevo", () => { fallo = false; dibujar(); }, "enlace"))]));
    vista.pintar(analizar(c, copia ?? c.copia, Number(anios)));
  }
  new IntersectionObserver((e) => { if (!cerca && e.some((x) => x.isIntersecting)) { cerca = true; dibujar(); } }, { rootMargin: "300px" }).observe(vista.nodo);
  return { completo, nodo: vista.nodo, pintar(c) { ultimo = c; dibujar(); } };
}
