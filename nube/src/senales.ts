/**
 * Señales: qué hay a favor y qué hay en contra de cada papel, con su número. Son reglas fijas, iguales para todos. No dicen qué hacer:
 * juntan en un lugar los datos que más pesan, sin suavizar los malos.
 */
import DATOS from "./copia/referencias.json" with { type: "json" };
import { comoViene, contraInflacion, TRES_MESES, type Antecedente, type Estado } from "./antecedentes.ts";
import { haceAnios, redondo } from "./analisis.ts";
import type { Balances } from "./balances.ts";
import { peorCaida, sumarDias } from "./cuentas.ts";
import * as f from "./formato.ts";
import { esperando, lugarDeHoy, medidoEn, movimiento, type Lugar, type Tramo } from "./pasado.ts";
import { periodoDe, type Repartido } from "./dividendos.ts";
import { leerReferencias } from "./referencias.ts";
import type { Serie } from "./splits.ts";
import { DEUDA_BANCO, enVeces, grupoDe, QUIENES, type Medio, type Valor } from "./valor.ts";

export const REFERENCIAS = leerReferencias(DATOS);
export type Lado = "en contra" | "a favor" | "neutra";
/** `cifra` es la que se ve; `peso`: de las que hay, cuáles se dicen primero (1 es la que más). */
export interface Senal { senal: string; lado: Lado; cifra: number; decimales: number; unidad: string; dato: string; periodo: string; fecha: string; porque: string; peso: number }

// ---------- Las reglas ----------
/** Los límites, para la página y el Excel. Se escribieron antes de ver a quién le tocaba cada señal. */
export const REGLAS: readonly [string, string][] = [
  ["Cómo viene en 12 meses, contra la inflación (y en CEDEARs, también en dólares)", "En contra si perdió más de 10 %. A favor si ganó más de 10 %."],
  ["Cómo le fue en 5 años, contra la inflación", "En contra si perdió más de 10 %. A favor si ganó más de 10 %."],
  ["Distancia a su precio más alto, contando la inflación", "En contra si está más de 50 % abajo. Si no, neutra."],
  ["Cuánto se mueve el precio, llevado a un año", "En contra con más de 60 %. A favor con menos de 30 %."],
  ["Ganancia del último año", "En contra si perdió plata o si ganó al menos 25 % menos que el año anterior. A favor si ganó al menos 25 % más."],
  ["Ventas del último año", "En contra si bajaron 10 % o más. A favor si subieron 10 % o más."],
  ["Años en que ganó plata", "En contra si perdió en la mitad de los años confirmados o más. A favor si ganó en todos."],
  ["Deudas", "En contra si debe más de dos tercios de lo que tiene. A favor si debe menos de la mitad. En un banco es neutra: los depósitos son deudas."],
  ["Precio contra la ganancia y contra lo que tiene la empresa", "Se compara con la del medio de su grupo: los bancos entre ellos. En contra si cuesta una vez y media eso o más. A favor si cuesta dos tercios o menos."],
  ["Dividendos", "A favor si en el año repartió 4 % del precio de hoy o más. Si no, neutra."],
  ["Se negocia poco", "En contra si en un día común se mueven menos de $ 100 millones."],
];
/** Las de las acciones: los mismos límites, sobre los últimos 4 trimestres y los dividendos del período elegido. */
const EN_ACCIONES: Readonly<Record<string, [string, string]>> = {
  "Ganancia del último año": ["Ganancia de los últimos 4 trimestres", "En contra si perdió plata o si ganó al menos 25 % menos que en los 4 anteriores. A favor si ganó al menos 25 % más."],
  "Ventas del último año": ["Ventas de los últimos 4 trimestres", "Contra los 4 anteriores: en contra si bajaron 10 % o más. A favor si subieron 10 % o más."],
  Dividendos: ["Dividendos", "A favor si en el período elegido repartió, por año, 4 % del precio de hoy o más. Si no, neutra. Si puede faltar algún pago, hay señal solo cuando los que encontramos ya llegan a 4 %."],
  "Se negocia poco": ["Se negocia poco", "En contra si por día se mueven menos de $ 100 millones, en promedio, en los últimos 3 meses de la copia."],
};
export const REGLAS_ACCIONES: readonly [string, string][] = REGLAS.map((r) => EN_ACCIONES[r[0]] ?? r);
const lado = (malo: boolean, bueno: boolean): Lado => (malo ? "en contra" : bueno ? "a favor" : "neutra");
const pct = (v: number) => ({ cifra: redondo(v), decimales: 1, unidad: "%" });
const dice = (v: number, menos: string, mas: string) => `${v < 0 ? menos : mas} ${f.pct(Math.abs(redondo(v)))}`;

export interface Entrada { serie: Serie; cer: Serie; /** En CEDEARs, el de la bolsa. */ dolar?: Serie; hasta: string; valor: Valor | null; balances?: Balances[string]; /** Pesos por día, si se negocia poco. */ poco?: number | null; /** De las acciones: lo que pagó en el período elegido. */ reparto?: Repartido | null; medios?: Record<string, Medio | null> }
/** Todo lo que se mide de un papel, siempre igual. Los cambios son fracciones, contra la inflación. */
export interface Perfil { uno: number | null; tres: number | null; seis: number | null; doce: number | null; tresAnios: number | null; cinco: number | null; enDolares: number | null; lugar: Lugar; mueve: number | null; caida: number; tramos: Tramo[]; estado: Estado | null; senales: Senal[] }

export function perfil({ serie, cer, dolar, hasta, valor: v, balances, poco, reparto, medios = REFERENCIAS.medios }: Entrada): Perfil {
  const desde = (d: string) => contraInflacion(serie, cer, d, hasta), hace = (n: number) => desde(haceAnios(hasta, n)), real = medidoEn(serie, cer, true), lugar = lugarDeHoy(real), mueve = movimiento(serie.cierres), viene = comoViene(serie, cer, hasta), doce = hace(1), tres = desde(sumarDias(hasta, -TRES_MESES)), cinco = hace(5), s: Senal[] = [];
  // Es la misma cuenta, con el dólar en lugar de la inflación
  const enDolares = dolar ? contraInflacion(serie, dolar, haceAnios(hasta, 1), hasta) : null;
  if (doce !== null) {
    const l = lado(doce < -0.1, doce > 0.1), sigue = tres !== null && (l === "en contra" ? tres < 0 : tres > 0);
    s.push({ senal: l === "en contra" ? `Cuidado: viene perdiendo${sigue ? " y sigue bajando" : ""}` : l === "a favor" ? `Viene ganando${sigue ? " y sigue subiendo" : ""}` : "Viene parecido a la inflación", lado: l, ...pct(doce), dato: `${dice(doce, "perdió", "ganó")} contra la inflación en 12 meses${tres === null ? "" : `; en los últimos 3, ${dice(tres, "perdió", "ganó")}`}`, periodo: "Últimos 12 meses", fecha: hasta, porque: "Muestra para dónde viene el precio. No alcanza para saber qué va a hacer: ver los antecedentes.", peso: 2 });
  }
  if (enDolares !== null) s.push({ senal: enDolares < -0.1 ? "Viene perdiendo en dólares" : enDolares > 0.1 ? "Viene ganando en dólares" : "En dólares, viene parecido", lado: lado(enDolares < -0.1, enDolares > 0.1), ...pct(enDolares), dato: `${dice(enDolares, "bajó", "subió")} en dólares en 12 meses`, periodo: "Últimos 12 meses", fecha: hasta, porque: "Es lo que hizo la empresa o el fondo, sin el efecto del dólar.", peso: 3 });
  if (cinco !== null) s.push({ senal: cinco < -0.1 ? "En 5 años perdió contra la inflación" : cinco > 0.1 ? "En 5 años le ganó a la inflación" : "En 5 años empató con la inflación", lado: lado(cinco < -0.1, cinco > 0.1), ...pct(cinco), dato: `${dice(cinco, "perdió", "ganó")} contra la inflación en 5 años`, periodo: "Últimos 5 años", fecha: hasta, porque: "Con más años pesa menos la suerte de un momento.", peso: 6 });
  s.push({ senal: lugar.bajo < -0.5 ? "Muy lejos de su precio más alto" : "Distancia a su precio más alto", lado: lado(lugar.bajo < -0.5, false), ...pct(lugar.bajo), dato: lugar.bajo < -0.0005 ? `está ${f.pct(-redondo(lugar.bajo))} abajo del de ${f.mes(lugar.cuando)}, contando la inflación` : "está en su precio más alto, contando la inflación", periodo: `Desde ${f.mes(real.fechas[0]!)}`, fecha: hasta, porque: "Quien compró arriba todavía pierde. Puede volver o no: haber estado más alto no asegura nada.", peso: 8 });
  if (mueve !== null) s.push({ senal: mueve > 0.6 ? "Se mueve mucho" : mueve < 0.3 ? "Se mueve poco" : "Se mueve lo común", lado: lado(mueve > 0.6, mueve < 0.3), ...pct(mueve), dato: `su precio se mueve ${f.pct(redondo(mueve))}, llevado a un año`, periodo: "Últimos 3 meses", fecha: hasta, porque: "Cuanto más se mueve, más se puede perder en poco tiempo. Importa sobre todo si vas a necesitar la plata pronto.", peso: 7 });
  if (v) {
    const u = v.ultimo, cierre = v.c.cierre, cuatro = v.c.trimestres, periodo = cuatro ? `4 trimestres, del ${f.dia(cuatro.desde)} al ${f.dia(cierre)}` : `Año que cerró en ${f.mes(cierre)}`, anterior = cuatro ? "en los 4 trimestres anteriores" : "el año anterior", g = u.ganancia, medio = medios[grupoDe(v, !!dolar)] ?? null, quienes = QUIENES[grupoDe(v, !!dolar)];
    if (g !== null && g < 0) s.push({ senal: cuatro ? "Perdió plata en los últimos 4 trimestres" : "Perdió plata en su último año", lado: "en contra", cifra: Math.round(Number((g / 1e6).toPrecision(3))), decimales: 0, unidad: `millones, en la moneda de su informe (${v.c.moneda})`, dato: cuatro ? "sus últimos 4 trimestres juntos dan pérdida" : "su último balance dio pérdida", periodo, fecha: cierre, porque: "Una empresa que pierde plata tiene que achicarse, endeudarse o pedirles más a sus dueños.", peso: 1 });
    else if (v.ganancia !== null) s.push({ senal: v.ganancia <= -0.25 ? "Su ganancia cayó fuerte" : v.ganancia >= 0.25 ? "Su ganancia creció fuerte" : "Su ganancia cambió poco", lado: lado(v.ganancia <= -0.25, v.ganancia >= 0.25), ...pct(v.ganancia), dato: `ganó ${f.pct(Math.abs(redondo(v.ganancia)))} ${v.ganancia < 0 ? "menos" : "más"} que ${anterior}`, periodo, fecha: cierre, porque: "A la larga, el precio de una empresa depende de lo que gana.", peso: 1 });
    if (v.ventas !== null) s.push({ senal: v.ventas <= -0.1 ? "Vende menos" : v.ventas >= 0.1 ? "Vende más" : "Vende parecido", lado: lado(v.ventas <= -0.1, v.ventas >= 0.1), ...pct(v.ventas), dato: `vendió ${f.pct(Math.abs(redondo(v.ventas)))} ${v.ventas < 0 ? "menos" : "más"} que ${anterior}`, periodo, fecha: cierre, porque: "Las ventas cambian menos que la ganancia de un año a otro: muestran si el negocio crece. También suben si compró otra empresa.", peso: 9 });
    if (v.deudas !== null) s.push({ senal: v.c.banco ? (cuatro ? "Deudas de un banco o de la bolsa" : "Deudas de un banco") : v.deudas > 2 / 3 ? "Debe mucho" : v.deudas < 0.5 ? "Debe poco" : "Debe una parte intermedia", lado: v.c.banco ? "neutra" : lado(v.deudas > 2 / 3, v.deudas < 0.5), ...pct(v.deudas), dato: `debe ${f.pct(redondo(v.deudas))} de todo lo que tiene`, periodo: `Al ${f.dia(cierre)}`, fecha: cierre, porque: v.c.banco ? cuatro ? DEUDA_BANCO : "En un banco es normal que sea alto: los depósitos son deudas." : "Con mucha deuda, un mal año se siente más.", peso: 4 });
    for (const [k, senal, que, porque] of [["veces", "contra lo que gana", "lo que ganó en un año", "Si gana lo mismo, tarda esos años en juntar lo que cuesta. Cara puede ser porque se espera que crezca; barata, porque se espera que gane menos."], ["sobrePatrimonio", "contra lo que tiene", "lo que tiene, sin sus deudas", "Con menos de 1 se paga menos de lo que dicen sus cuentas. A veces es una oportunidad y a veces es que rinde poco."]] as const) {
      const x = v[k], m = k === "veces" ? medio?.veces : medio?.patrimonio;
      if (x === null || !m) continue;
      s.push({ senal: `${x >= m * 1.5 ? "Cara" : x <= m / 1.5 ? "Barata" : "Precio parecido al del medio"} ${senal}`, lado: lado(x >= m * 1.5, x <= m / 1.5), cifra: enVeces(x).valor as number, decimales: 1, unidad: "veces", dato: `cuesta ${enVeces(x).texto} ${que}; la del medio entre ${quienes}, ${enVeces(m).texto}`, periodo, fecha: hasta, porque, peso: k === "veces" ? 5 : 11 });
    }
    if (v.dividendo !== null) s.push({ senal: v.dividendo >= 0.04 ? "Reparte buenos dividendos" : "Reparte poco o nada", lado: lado(false, v.dividendo >= 0.04), ...pct(v.dividendo), dato: `repartió ${f.pct(redondo(v.dividendo))} de lo que cuesta hoy`, periodo, fecha: cierre, porque: "Es plata que se cobra sin vender. No es seguro que la repita.", peso: 12 });
  }
  // Si puede faltar un pago, solo vale lo que ya alcanza: que no llegue no quiere decir que reparta poco
  if (reparto && (reparto.confirmado || (reparto.piso && reparto.porAnio >= 0.04))) { const buenos = reparto.porAnio >= 0.04; s.push({ senal: buenos ? "Reparte buenos dividendos" : reparto.pagos.length ? "Reparte poco" : "No repartió dividendos", lado: lado(false, buenos), ...pct(reparto.porAnio), dato: reparto.pagos.length ? `pagó ${reparto.piso ? "al menos " : ""}${f.pct(redondo(reparto.porAnio))} por año de lo que cuesta hoy, en ${reparto.pagos.length} ${reparto.pagos.length === 1 ? "pago" : "pagos"}` : "no pagó dividendos en plata en ese tiempo", periodo: periodoDe(reparto), fecha: reparto.pagos.at(-1)?.fecha ?? hasta, porque: "Es plata que se cobra sin vender. No es seguro que la repita.", peso: 12 }); }
  const ciertos = balances?.filter((a) => a.signo !== "sin confirmar") ?? [];
  if (ciertos.length) { const gano = ciertos.filter((a) => a.signo === "gano").length, n = ciertos.length; s.push({ senal: n - gano >= n / 2 ? "Pierde plata seguido" : gano === n ? "Gana plata todos los años" : "Gana plata la mayoría de los años", lado: lado(n - gano >= n / 2, gano === n), cifra: gano, decimales: 0, unidad: `años de ${n}`, dato: `ganó plata en ${gano} de ${n} años`, periodo: `De ${ciertos[0]!.anio} a ${ciertos.at(-1)!.anio}`, fecha: ciertos.at(-1)!.cierre ?? hasta, porque: "Muestra si la ganancia es algo de siempre o de un año bueno.", peso: 10 }); }
  if (poco) s.push({ senal: "Se negocia poco", lado: "en contra", cifra: Math.round(poco / 1e5) / 10, decimales: 1, unidad: "millones de pesos por día", dato: `se mueven unos ${f.plata(poco)} por día, en promedio`, periodo: "Últimos 3 meses de la copia", fecha: hasta, porque: "Para vender rápido quizás haya que aceptar un precio más bajo.", peso: 6.5 });
  return { uno: desde(sumarDias(hasta, -30)), tres, seis: desde(sumarDias(hasta, -182)), doce, tresAnios: hace(3), cinco, enDolares, lugar, mueve, caida: -(peorCaida(real.cierres)?.cambio ?? 0), tramos: esperando(serie, cer, hasta), estado: viene?.estado ?? null, senales: ordenar(s) };
}
const LADOS: readonly Lado[] = ["en contra", "a favor", "neutra"];
export const ordenar = (s: Senal[]) => [...s].sort((a, b) => LADOS.indexOf(a.lado) - LADOS.indexOf(b.lado) || a.peso - b.peso);
export const de = (s: readonly Senal[], l: Lado) => s.filter((x) => x.lado === l);

// ---------- La lectura directa ----------
const cuantas = (n: number, l: string) => `${n} ${n === 1 ? "señal" : "señales"} ${l}`;
export function titularSenales(s: readonly Senal[]): string {
  const c = de(s, "en contra").length, a = de(s, "a favor").length;
  if (!c && !a) return "No hay señales claras para ningún lado.";
  return c > a ? `Cuidado: ${cuantas(c, "en contra")} y ${a || "ninguna"} a favor.` : c === a ? `Está dividido: ${cuantas(c, "en contra")} y ${a} a favor.` : `${cuantas(a, "a favor")} y ${c || "ninguna"} en contra.`;
}
/** Las tres que más pesan del lado que manda; si está dividido, de los dos. */
export function principales(s: readonly Senal[]): Senal[] {
  const c = de(s, "en contra"), a = de(s, "a favor");
  return c.length > a.length ? c.slice(0, 3) : a.length > c.length ? a.slice(0, 3) : [...c.slice(0, 2), ...a.slice(0, 1)];
}
export const enFrase = (x: Senal) => `${x.senal}: ${x.dato}.`;

// ---------- Los antecedentes ----------
const VENIA: Record<Estado, string> = { perdiendo: "había perdido más de 25 % contra la inflación en 12 meses y seguía perdiendo en los últimos 3", ganando: "había ganado más de 25 % contra la inflación en 12 meses y seguía ganando en los últimos 3" };
export const venia = (e: Estado) => VENIA[e];
const de100 = (v: number) => f.entero(Math.round(v)), pts = (v: number) => f.puntos(Math.round(v * 10) / 10);
/** Un antecedente en palabras. `uno`: «una acción». */
export const contado = (a: Antecedente, uno: string) => `Cuando ${uno} ${VENIA[a.estado]}, a los ${a.meses} meses terminó por debajo de la inflación ${de100(a.de100)} de cada 100 veces. En los demás casos, ${de100(a.otras100)} de cada 100.`;
export const inclina = (a: Antecedente) => (a.claro ? `La diferencia es clara: ${pts(a.diferencia)} puntos, con un margen de ${pts(a.margen[0])} a ${pts(a.margen[1])}, y se repite en las dos mitades de la historia.` : `La diferencia es de ${pts(a.diferencia)} puntos, pero su margen va de ${pts(a.margen[0])} a ${pts(a.margen[1])}: no es clara y no inclina la balanza para ningún lado.`);
/** Lo que se puede decir de este papel hoy, según cómo viene. */
export function probabilidad(estado: Estado | null, todos: readonly Antecedente[], uno: string): string[] {
  if (!todos.length) return ["No hay historia suficiente para contar qué pasó las otras veces."];
  if (!estado) { const x = [3, 12].flatMap((m) => todos.find((a) => a.meses === m) ?? []); return [`Hoy no viene ni muy bien ni muy mal. Mirando todos los casos, ${x.map((a) => `a los ${a.meses} meses ${uno} terminó por debajo de la inflación ${de100((a.casos * a.de100 + a.otros * a.otras100) / (a.casos + a.otros))} de cada 100 veces`).join(", y ")}. Es casi tirar una moneda.`]; }
  return todos.filter((a) => a.estado === estado).map((a) => `${contado(a, uno)} ${inclina(a)}`);
}
