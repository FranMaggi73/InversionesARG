/** El Excel de un bono: las mismas cuentas y palabras que en pantalla, todos los pagos y su historia de precios. */
import { DATA912, redondo, type Analisis } from "../analisis.ts";
import { comparacion, corto, fuentesYLimites, lecturaDe, limitesComparacion, medidas, noTrae, pct, pesos, resumen, visto, type Fila } from "../excel.ts";
import * as f from "../formato.ts";
import type { Serie } from "../splits.ts";
import type { Dato, Libro } from "../xlsx.ts";
import { enDolares } from "./analisis.ts";
import { ANEXO_LOCAL, corte, pagos, porAnio, PROSPECTO, type Bono, type Momento } from "./condiciones.ts";
import { FALTA_BONOS } from "../falta.ts";
import { hojaSenales, LIMITES_SENALES } from "../perfiles.ts";
import { cuenta, dolares } from "./cuentas.ts";
import { perfilBono, REGLAS_BONOS, vender, VENTAS } from "./senales.ts";
import { REFERENCIA, type Copia, type Precios } from "./datos.ts";

/** Lo elegido, ya calculado. `x`: la peor caída. `supone`: lo que la página no pudo comprobar. */
export interface Eleccion { b: Bono; historia: Serie; p: Precios; monto: number; x: Momento | null; supone: string; oficial: Copia["oficial"]; motivo?: string }

export function libro({ b, historia, p, monto, x, supone, oficial, motivo }: Eleccion, todos: Analisis): Libro {
  const c = cuenta(b, monto, p), puse = f.monto(monto), primero = c.pagos[0]!, ultimo = c.pagos.at(-1)!, devuelve = c.pagos.find((y) => y.capital > 0)!, usd = (v: number) => visto(enDolares(v)), { fechas } = historia, n = c.pagos.length, hoy = f.hoyAca(), pasados = p.hora ? [] : c.pagos.filter((y) => corte(y.fecha) <= hoy);
  const promesa = "Lo que te prometen", caida = "Peor caída, en dólares", hasta = fechas.at(-1)!;
  const filas: Fila[] = [
    [promesa, "Lo que ponés hoy, en dólares", usd(c.hoy), "US$", `${puse} al dólar de la bolsa de ese día.`],
    [promesa, "Lo que cobrarías si pagan todo", usd(c.total), "US$", `Por ${puse} de hoy, te prometen ${dolares(c.total)}. Es una promesa, no una ganancia segura: vale solo si el Estado paga todo y en fecha, y ya incumplió varias veces.`],
    [promesa, "De eso, devolución de lo prestado", usd(c.capital), "US$", ""], [promesa, "De eso, intereses", usd(c.intereses), "US$", ""],
    [promesa, "Todos los pagos, al dólar de hoy", pesos(c.total * p.dolar), "pesos", "Cuántos pesos van a ser cuando los cobres no lo sabe nadie."],
    ...(supone ? [[promesa, "Sin comprobar", null, "", supone] as Fila] : []), ...(pasados.length ? [[promesa, "Pagos que ya pasaron", pasados.length, "pagos", "La cuenta es la de quien compró el día de los precios. Quien compra hoy ya no cobra esos pagos."] as Fila] : []),
    ["¿Cuándo me pagan?", "Cantidad de pagos", n, "pagos", `Paga dos veces por año, en enero y en julio${n === 1 ? "" : `, de ${f.mes(primero.fecha)} a ${f.mes(ultimo.fecha)}`}. Todos están en la hoja «Pagos».`],
    ["¿Cuándo me pagan?", "Próximo pago", { dia: primero.fecha }, "fecha", ""], ["¿Cuándo me pagan?", "Cuánto cobrás ese día", usd(primero.interes + primero.capital), "US$", ""], ["¿Cuándo me pagan?", "Primer pago que devuelve lo prestado", { dia: devuelve.fecha }, "fecha", ""], ["¿Cuándo me pagan?", "Último pago", { dia: ultimo.fecha }, "fecha", ""],
    ...porAnio(c.pagos).map((y): Fila => ["Cobros por año", `En ${y.anio}`, usd(y.interes + y.capital), "US$", `${dolares(y.capital)} de devolución y ${dolares(y.interes)} de intereses.`]),
    ...(x ? [[caida, "Cuánto bajó", pct(1 - x.queda), "%", `El peor par de días para comprar y vender, desde ${f.mes(fechas[0]!)} hasta ${f.mes(hasta)}, en dólares y sumando los pagos cobrados. ${x.vuelta ? `Tardó ${f.lapso(x.compra, x.vuelta)} en volver.` : "Todavía no se recuperó."}`],
      [caida, "Cuánto quedaba en el peor momento", pesos(monto * x.queda), "pesos", `De cada ${puse} puestos.`], [caida, "De eso, pagos ya cobrados", pesos(monto * x.cobrado), "pesos", ""], [caida, "Cuánto se perdía en el peor momento", pesos(monto * (1 - x.queda)), "pesos", ""],
      [caida, "Día de la compra", { dia: x.compra }, "fecha", ""], [caida, "Peor día", { dia: x.fondo }, "fecha", ""], [caida, "Día en que volvió a lo pagado", x.vuelta ? { dia: x.vuelta } : null, "fecha", x.vuelta ? "" : `Al ${f.dia(hasta)} no había vuelto.`]] as Fila[] : [[caida, "Cuánto bajó", null, "%", "Todavía no hubo una caída para mostrar."]] as Fila[]),
    ["Precios que se usaron", "Dólar de la bolsa (MEP)", { n: Number(p.dolar.toFixed(2)), decimales: 2 }, "pesos", `Lo que cuesta el ${REFERENCIA} en pesos dividido por lo que cuesta en dólares.`],
    ["Precios que se usaron", "Precio por cada dólar del préstamo original", { n: Number((p.pesos[b.ticker]! / 100).toFixed(2)), decimales: 2 }, "pesos", ""], ["Precios que se usaron", "Dólar oficial, para comparar", { n: Number(oficial.valor.toFixed(2)), decimales: 2 }, "pesos", `El ${f.dia(oficial.fecha)}.`],
  ];
  const perfil = perfilBono(b, p, historia, x), { tir: tasa, precio, debe } = perfil, hoyTema = "El bono, al precio de hoy", cambio = (t: string, v: number | null): Fila[] => (v === null ? [] : [[hoyTema, `Cambio en ${t}, en dólares y con los pagos cobrados`, pct(v), "%", ""]]);
  // Cada pago va en el primer día de la lista en que el precio ya no lo incluye
  const cortes = pagos(b.vence).map((y) => ({ dia: corte(y.fecha), monto: y.interes + y.capital })), descuenta = (i: number) => cortes.reduce((a, y) => (i && y.dia > fechas[i - 1]! && y.dia <= fechas[i]! ? a + y.monto : a), 0);
  // Los pagos van sin redondear: redondear dos veces cambiaría algún centavo contra la pantalla
  let suma = 0;
  return {
    nombre: `bono-${b.ticker.toLowerCase()}-${p.dia}`, titulo: `Bono ${b.ticker}`,
    hojas: [
      resumen(`El bono ${b.ticker}, un préstamo en dólares al Estado argentino con ley ${b.ley === "argentina" ? "argentina" : "de Nueva York"}, que termina en ${b.vence}: las cuentas de InversionesARG para ${puse}. Los pagos y la historia de precios están en las otras hojas.`, p.dia, `${p.hora ? `Con el último precio que informaba data912.com el ${f.momento(p.hora)}. Puede ser de ese día o del último día de bolsa.` : `Precio del ${b.ticker} al ${f.dia(p.dia)}, de data912.com.`}${motivo ? ` No se usaron precios más nuevos: ${motivo}.` : ""}`, monto, filas, lecturaDe(perfil.senales, [])),
      hojaSenales([{ nombre: b.ticker, ticker: b.ticker, senales: perfil.senales }]),
      medidas([
        ...(tasa === null ? [] : [[hoyTema, "Rendimiento por año, si pagan todo (TIR)", pct(tasa), "%", "En dólares. Un rendimiento alto suele ser lo que pide la gente por más riesgo."] as Fila]),
        [hoyTema, "Precio cada 100 dólares de préstamo original", { n: Number(precio.toFixed(2)), decimales: 2 }, "US$", ""], [hoyTema, "Lo que todavía falta devolver, cada 100 dólares de préstamo original", { n: Number(debe.toFixed(2)), decimales: 2 }, "US$", "Sin contar los intereses."],
        [hoyTema, "Precio contra lo que falta devolver", pct(precio / debe), "%", "Con menos de 100 se paga menos de lo que el Estado debe por ese papel. No cuenta los intereses que ya corrieron."],
        ...(perfil.anios !== null ? [[hoyTema, "Tiempo promedio que se tarda en cobrar (duración)", { n: Number(perfil.anios.toFixed(1)), decimales: 1 }, "años", "Cada pago cuenta según lo que vale hoy."], [hoyTema, "Lo que baja el precio si el rendimiento que pide la gente sube 1 punto", pct(perfil.porPunto!), "%", "Aproximado. Sirve para cambios chicos."]] as Fila[] : []),
        ...cambio("3 meses", perfil.tres), ...cambio("6 meses", perfil.seis), ...cambio("12 meses", perfil.doce),
      ]),
      ...(tasa === null ? [] : [{ nombre: "Si vendés antes", columnas: [{ titulo: "Años hasta que vendés", decimales: 1, ancho: 14 }, { titulo: "Cambio del rendimiento que pide la gente (puntos)", decimales: 0, ancho: 22 }, { titulo: "Rendimiento que se pediría ese día (%)", decimales: 1, ancho: 22 }, { titulo: "Resultado, con lo cobrado hasta ese día (% en dólares)", decimales: 1, ancho: 24 }],
        filas: VENTAS.anios.flatMap((a) => VENTAS.saltos.flatMap((s): Dato[][] => { const r = vender(perfil, p.dia, a, s); return r === null ? [] : [[a, s, redondo(tasa + s / 100), redondo(r)]]; })) }]),
      { nombre: "Si dejan de pagar", columnas: [{ titulo: "Pagos que llegaste a cobrar", decimales: 0, ancho: 14 }, { titulo: "Fecha del último cobrado", ancho: 14 }, { titulo: "Lo que juntaste (US$)", decimales: 2, ancho: 16 }, { titulo: "De lo que pusiste, cuánto juntaste (%)", decimales: 1, ancho: 20 }],
        filas: c.pagos.map((y, i): Dato[] => { const junto = c.pagos.slice(0, i + 1).reduce((a, z) => a + z.interes + z.capital, 0); return [i + 1, { dia: y.fecha }, Number(junto.toFixed(2)), redondo(junto / c.hoy)]; }) },
      ...comparacion(todos), ...(todos.hojas?.() ?? []).filter((y) => y.nombre === "Medidas de cada uno"),
      { nombre: "Pagos", columnas: [{ titulo: "Fecha de pago", ancho: 13 }, { titulo: "Devolución de lo prestado (US$)", decimales: 2, ancho: 20 }, { titulo: "Intereses (US$)", decimales: 2, ancho: 14 }, { titulo: "Total del pago (US$)", decimales: 2, ancho: 14 }, { titulo: "Suma cobrada hasta ese día (US$)", decimales: 2, ancho: 20 }],
        filas: c.pagos.map((y) => { const total = y.interes + y.capital; suma += total; return [{ dia: y.fecha }, y.capital, y.interes, total, suma]; }) },
      { nombre: "Precios", columnas: [{ titulo: "Fecha", ancho: 12 }, { titulo: "Precio cada 100 dólares de préstamo original (US$)", decimales: 2, ancho: 24 }, { titulo: "Pago que el precio deja de incluir ese día, cada 100 dólares de préstamo original (US$)", decimales: 4, ancho: 34 }],
        filas: fechas.map((dia, i) => [{ dia }, corto(historia.cierres[i]!), corto(descuenta(i)) || null]) },
      fuentesYLimites([["Precios: data912.com, el proyecto gratuito de una persona. No es una fuente oficial y puede tener errores.", DATA912], b.ley === "argentina" ? ["Pagos: las condiciones que publicó el Estado en el Decreto 676/2020, anexo IV.", ANEXO_LOCAL] : ["Pagos: el prospecto que publicó el Estado en el Decreto 676/2020, páginas S-64 a S-69, en inglés.", PROSPECTO]], `Precios del ${f.dia(fechas[0]!)} al ${f.dia(hasta)}. Pagos de ${f.mes(primero.fecha)} a ${f.mes(ultimo.fecha)}.`, [
        ...(supone ? [["Dato sin confirmar", supone] as [string, string]] : []),
        ["Hoja «Si vendés antes»", "Son cuentas, no un pronóstico: muestran qué pasaría con cada cambio, si hasta entonces pagan todo. No dicen cuál es más probable."], ["Hoja «Si dejan de pagar»", "Supone que después de ese pago no se cobra nada más. En 2020 el Estado cambió los bonos por otros, y algo se recuperó."], ...limitesComparacion(todos), ...LIMITES_SENALES(REGLAS_BONOS),
        ["Riesgo", "El Estado ya incumplió varias veces. En 2020 dejó de pagar bonos en dólares de las dos leyes y los cambió por otros, que son los de ahora."], ["Riesgo", "Si vendés antes del final, te toca el precio de ese día, que puede ser mucho menor."],
        ["Qué cuenta y qué no", "Cuando el bono paga, su precio baja: es la plata que pasó a tu cuenta, no una pérdida. Esos días están marcados en la hoja «Precios»."], ["Qué cuenta y qué no", "Si la fecha de un pago cae en feriado o fin de semana, se paga el siguiente día hábil."],
        ["Qué cuenta y qué no", "Falta el primer año de estos bonos, que salieron en septiembre de 2020: no tenemos esos precios."], ["Qué cuenta y qué no", "No cuenta comisiones ni impuestos. Se compran unidades enteras: con montos chicos puede sobrar algo."], ["Qué cuenta y qué no", "Que esta haya sido la peor caída no quiere decir que no pueda haber una más grande."],
        ...noTrae(FALTA_BONOS),
      ], "bonos"),
    ],
  };
}
