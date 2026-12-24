/** 5. ¿La empresa gana plata? Un casillero por año. Los datos son fijos: los arma scripts/balances.ts y se revisan a mano. */
import DATOS from "./balances.json" with { type: "json" };
import type { Contexto, Seccion } from "./contexto.ts";
import { h, icono, plegable } from "./dom.ts";

/** Los mismos años para todas, aunque de alguna haya más. */
export const ANIOS = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024] as const;
/** El número de cada empresa en la SEC. Las demás no están. */
export const CIK: Readonly<Record<string, number>> = { BBAR: 913059, BMA: 1347426, CEPU: 1717161, CRES: 1034957, EDN: 1395213, GGAL: 1114700, IRSA: 933267, LOMA: 1711375, PAMP: 1469395, SUPV: 1517399, TECO2: 932470, TGSU2: 931427, YPFD: 904851 };
export type Signo = "gano" | "perdio" | "sin confirmar";
/** `campo`, `informe`, `presentado` y `cruce` dicen de qué informe salió; `motivo` y `fuente`, qué pasó si hubo que revisarlo a mano. */
export interface Anio { anio: number; signo: Signo; cierre?: string; campo?: string; informe?: string; presentado?: string; cruce?: string[]; motivo?: string; fuente?: string }
export type Balances = Record<string, Anio[]>;
export const BALANCES = DATOS as Balances;

const PRIMERO = ANIOS[0], ULTIMO = ANIOS.at(-1)!, VISTA = { gano: ["gano", "ok", "Ganó"], perdio: ["perdio", "no", "Perdió"], "sin confirmar": ["duda", "duda", "Sin confirmar"] } as const;
/** El titular cuenta solo los años confirmados. */
export function resumen(anios: readonly Pick<Anio, "signo">[]): string {
  const ciertos = anios.filter((a) => a.signo !== "sin confirmar").length, gano = anios.filter((a) => a.signo === "gano").length;
  if (!ciertos) return "No pudimos confirmar ningún año.";
  const cuales = ciertos < anios.length ? `${ciertos} años que pudimos confirmar` : `${ciertos} años`, lapso = `de ${PRIMERO} a ${ULTIMO}`;
  return gano === ciertos ? `Ganó plata en los ${cuales}, ${lapso}.` : gano ? `Ganó plata en ${gano} de los ${cuales}, ${lapso}.` : `Perdió plata en los ${cuales}, ${lapso}.`;
}

export function seccionBalances(): Seccion {
  const titular = h("h2", { id: "t-balances" }), cuerpo = h("div", {}), nodo = h("section", { class: "seccion ancho", id: "balances", "aria-labelledby": "t-balances" }, titular, cuerpo);
  const afuera = (href: string, texto: string) => h("a", { href, target: "_blank", rel: "noopener noreferrer" }, texto);
  function pintar({ empresa: { ticker, nombre } }: Contexto) {
    const anios = BALANCES[ticker], pregunta = h("span", { class: "pregunta" }, "¿La empresa gana plata?");
    if (!anios) {
      titular.replaceChildren(pregunta, ` De ${nombre} no tenemos ese dato.`);
      cuerpo.replaceChildren(h("p", { class: "bajada" }, "Que falte no dice nada malo de la empresa. Usamos los informes que algunas empresas argentinas presentan en Estados Unidos, y ahí no está."),
        h("p", {}, "Sus balances son públicos y se pueden leer en la ", afuera("https://www.cnv.gov.ar", "Comisión Nacional de Valores"), ", el organismo que controla la bolsa argentina."));
      return;
    }
    const dudas = anios.filter((a) => a.signo === "sin confirmar"), revisados = anios.filter((a) => a.fuente), junio = anios.at(-1)!.cierre?.slice(5, 7) === "06";
    titular.replaceChildren(pregunta, ` ${resumen(anios)}`);
    cuerpo.replaceChildren(
      h("p", { class: "bajada" }, `Es lo que le quedó a ${nombre} cada año después de pagar sus gastos y sus impuestos. No es lo que ganó o perdió quien tenía la acción.`),
      h("ol", { class: "anios", "aria-label": `${nombre}, año por año` }, ...anios.map((a) => { const [clase, dibujo, dice] = VISTA[a.signo]; return h("li", { class: clase }, h("b", {}, String(a.anio)), icono(dibujo), h("span", {}, dice)); })),
      ...dudas.map((a) => h("p", { class: "nota" }, h("strong", {}, `${a.anio}, sin confirmar. `), a.motivo)),
      ...(junio ? [h("p", { class: "nota" }, `${nombre} cierra sus cuentas en junio: su ${ULTIMO} va de julio de ${ULTIMO - 1} a junio de ${ULTIMO}.`)] : []),
      h("p", { class: "aviso" }, h("strong", {}, "Que gane plata no significa que la acción vaya a subir. "), "Un año malo tampoco la condena. El precio también depende de lo que la gente espera que pase."),
      h("div", { class: "detalles" }, plegable("De dónde sale esto", h("ul", { class: "puntos" },
        h("li", {}, "De los ", afuera(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${CIK[ticker]}&type=20-F`, `informes anuales de ${nombre}`), " ante la SEC, el organismo que controla la bolsa de Estados Unidos. Están en inglés."),
        h("li", {}, `Llega hasta ${ULTIMO} para mirar los mismos años en todas las empresas. De ${ULTIMO + 1} todavía nos falta el dato de la mayoría.`),
        h("li", {}, "Comprobamos cada año con otro dato del mismo informe. Si los informes se contradicen y no pudimos aclararlo, el año queda sin confirmar."),
        ...revisados.map((a) => h("li", {}, `${a.anio}: ${a.motivo} `, afuera(a.fuente!, `Ver el documento que usamos para ${a.anio}`))),
        h("li", {}, "La mayoría de estos informes descuenta la inflación. Por eso una empresa puede haber anunciado una ganancia en su momento y figurar acá con una pérdida.")))));
  }
  return { nodo, pintar };
}
