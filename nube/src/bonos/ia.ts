/** Lo que se copia de un bono: las mismas cuentas y palabras que en pantalla. */
import * as f from "../formato.ts";
import { EXPLICAR, RIESGOS, type Ficha } from "../ia.ts";
import { porAnio, type Bono, type Momento } from "./condiciones.ts";
import { cuenta, dolares } from "./cuentas.ts";
import { REFERENCIA, type Precios } from "./datos.ts";
import type { Serie } from "../splits.ts";

/** null si ya no le quedan pagos. */
export function ficha(b: Bono, historia: Serie, p: Precios, monto: number, x: Momento | null, motivo?: string, supone = ""): Ficha | null {
  const c = cuenta(b, monto, p), primero = c.pagos[0], ultimo = c.pagos.at(-1), puse = f.monto(monto), devuelve = c.pagos.find((y) => y.capital > 0);
  if (!primero || !ultimo || !devuelve) return null;
  return {
    id: "bonos", dia: p.dia, que: `el bono ${b.ticker}, un préstamo en dólares al Estado argentino, con ley ${b.ley}. Pongo ${puse}`,
    datos: [
      `Lo que pongo hoy son ${dolares(c.hoy)}. Si pagan todo, cobraría ${dolares(c.total)}: ${dolares(c.capital)} de devolución y ${dolares(c.intereses)} de intereses.`,
      `${c.pagos.length === 1 ? "Es 1 pago" : `Son ${c.pagos.length} pagos`} en dólares. El primero, en ${f.mes(primero.fecha)}: ${dolares(primero.interes + primero.capital)}. El último, en ${f.mes(ultimo.fecha)}. Empieza a devolver lo prestado en ${f.mes(devuelve.fecha)}.`,
      `Lo que cobraría cada año: ${porAnio(c.pagos).map((y) => `${y.anio}, ${dolares(y.interes + y.capital)}`).join("; ")}.`,
      `Al dólar de hoy, todos los pagos suman unos ${f.plata(c.total * p.dolar)}. Cuántos pesos van a ser cuando los cobre no lo sabe nadie.`,
      ...(x ? [`Peor caída desde ${f.mes(historia.fechas[0]!)}${f.esViejo(historia.fechas.at(-1)!) ? ` hasta ${f.mes(historia.fechas.at(-1)!)}` : ""}, en dólares y sumando los pagos cobrados: una baja de ${f.pct((1 - x.queda) * 100)}, de ${f.mes(x.compra)} a ${f.mes(x.fondo)}. ${puse} habrían quedado en ${f.plata(monto * x.queda)}. ${x.vuelta ? `Tardó ${f.lapso(x.compra, x.vuelta)} en volver.` : "Todavía no se recuperó."}`] : []),
    ],
    advertencias: [
      ...(supone ? [supone] : []),
      "Es una promesa, no una ganancia segura: vale solo si el Estado paga todo y en fecha.", "El Estado ya incumplió varias veces. En 2020 dejó de pagar bonos en dólares de las dos leyes y los cambió por otros, que son los de ahora.",
      "Si vendo antes del final, me toca el precio de ese día, que puede ser mucho menor.", "Cuando el bono paga, su precio baja: no es una pérdida.", "No cuenta comisiones ni impuestos.",
      ...(motivo ? [`No se usaron precios más nuevos: ${motivo}.`] : []),
    ],
    fuentes: [p.hora ? `Precio que informaba data912.com el ${f.momento(p.hora)}. Puede ser de ese día o del último día de bolsa, y no es una fuente oficial.` : `Precio del ${b.ticker} al ${f.dia(p.dia)}, de data912.com, que no es una fuente oficial.`,
      `Dólar de la bolsa (MEP), sacado del ${REFERENCIA}: ${f.pesos(p.dolar)}.`, "Pagos: condiciones del Decreto 676/2020."],
    preguntas: [EXPLICAR, RIESGOS, { rotulo: "¿Qué pasa si el Estado no paga?", pedido: "¿Qué pasa con mi plata si el Estado deja de pagar este bono? Contame, con las fechas y los montos de estos datos, cuánto habría cobrado hasta distintos momentos." },
      { rotulo: "¿Cuándo y cuánto me pagan?", pedido: "¿Cuándo y cuánto me pagan? Explicame la diferencia entre la devolución y los intereses, y por qué lo que cobro cambia de un año a otro." }],
  };
}
