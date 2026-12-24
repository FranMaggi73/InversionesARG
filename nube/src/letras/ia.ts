/** Lo que se copia de una letra: las mismas cuentas y palabras que en pantalla. */
import * as f from "../formato.ts";
import { EXPLICAR, RIESGOS, type Ficha } from "../ia.ts";
import type { Condicion } from "./condiciones.ts";
import { comparar, cuenta, dias, empate, enPesos, largo, siCambia, tasaTexto } from "./cuentas.ts";
import type { Datos } from "./precios.ts";

export function ficha(c: Condicion, datos: Datos, monto: number, comision: number, motivo?: string): Ficha {
  const x = cuenta(c, datos, monto, comision), gana = x.cobra - monto, e = empate(monto, x.cobra, x.d), [sube, baja] = siCambia(c, datos, monto, comision), puse = f.monto(monto), u = datos.ultimaInflacion;
  const contra = (v: number) => (v < monto ? `${enPesos(monto - v)} menos de lo que puse` : `${enPesos(v - monto)} más de lo que puse`);
  return {
    id: "letras", que: `una letra del Tesoro argentino (plata que le presto al Estado), código ${c.codigo}. Pongo ${puse}`,
    datos: [
      `Si el Estado cumple, cobro ${enPesos(x.cobra)} el ${largo(c.vence)}, todo junto, dentro de ${dias(x.d)}. ${gana < 0 ? `Es menos de lo que pongo: perdería ${enPesos(-gana)}` : `Es mi plata más ${enPesos(gana)}`}, con la comisión ya descontada.`,
      `Comisión: ${tasaTexto(comision)}. Se lleva ${enPesos(x.sinComision - x.cobra)}.`,
      `Por cada $ 100 de letra se pagaban ${f.pesos(x.precio)} y al final se cobran ${f.pesos(x.pago)}. Las condiciones oficiales son ${tasaTexto(c.tem)} por mes desde el ${f.dia(c.emision)}.`,
      ...(x.plazo && datos.tasa ? [`Un solo plazo fijo por los mismos días daría ${enPesos(x.plazo)}: ${comparar(monto, x.cobra, x.plazo)}. Es a ${tasaTexto(datos.tasa.valor)} anual, el promedio del ${f.dia(datos.tasa.fecha)}.`] : []),
      `Si la vendo enseguida: con 1 punto más de interés por mes me quedan ${enPesos(sube)} (${contra(sube)}); con 1 punto menos, ${enPesos(baja)} (${contra(baja)}). Es un ejemplo, no un pronóstico.`,
      ...(e.total > 0 ? [`Empato con la inflación si hasta ese día los precios suben ${f.pct(e.total * 100)} en total${x.d >= 45 ? `, cerca de ${f.pct(e.mensual * 100)} por mes` : ""}. Si suben más, voy a poder comprar menos que hoy.`] : ["Con esta comisión cobro menos pesos de los que pongo: pierde contra cualquier inflación."]),
      ...(u ? [`La última inflación mensual informada es ${f.pct(u.valor)}, la de ${f.mes(u.fecha)}. Ya pasó: no dice cuál va a ser la próxima.`] : []),
    ],
    advertencias: [
      "El Estado ya postergó pagos de sus letras en agosto de 2019 y de un bono en febrero de 2020. Puede volver a pagar tarde o menos.", "Las letras no tienen el seguro que tienen los plazos fijos.",
      ...(x.plazo && x.d < 30 ? ["No hay plazos fijos comunes de menos de 30 días: en este caso es solo para comparar."] : []), ...(x.plazo ? [] : ["Falta la tasa del plazo fijo, así que con eso no se puede comparar."]),
      ...(x.negociada ? [] : ["Esta letra no figura con operaciones: su precio puede ser más viejo."]), "La comisión es un ejemplo, y el precio al que compre puede ser otro. No cuenta impuestos.",
      ...(motivo ? [`No se pudieron traer precios más nuevos: data912 ${motivo}.`] : []),
    ],
    fuentes: [`Precio que informaba data912.com el ${f.momento(datos.hora)}. No es una fuente oficial, y puede ser de ese día o del último día de bolsa.`, `Condiciones de la letra: Tesoro argentino, ${c.resultado}`, "Tasa del plazo fijo e inflación: Banco Central."],
    preguntas: [EXPLICAR, RIESGOS, ...(x.plazo ? [{ rotulo: "Comparala con un plazo fijo", pedido: "Compará esta letra con un plazo fijo por los mismos días: cuánto se cobra con cada uno, qué riesgo tiene cada uno y qué pasa si necesito la plata antes." }] : []), { rotulo: "¿Y si necesito la plata antes?", pedido: "¿Qué pasa si necesito la plata antes de que venza? Explicame por qué podría recibir menos de lo que puse, con los ejemplos de estos datos." }],
  };
}
