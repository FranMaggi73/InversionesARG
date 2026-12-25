/** Lo que ningún archivo trae, porque no hay de dónde sacarlo solo y de forma confiable. Se dice en «Fuentes y límites». */
export const FALTA_EMPRESA: readonly string[] = [
  "Las cuentas de los trimestres que vinieron después del último balance anual.", "Lo que se espera que las empresas ganen: ni pronósticos de analistas ni los planes de cada una.",
  "Las ventas, ganancias y deudas de las empresas que no presentan informes en Estados Unidos: esas columnas están vacías. En la Argentina, sus balances están en www.cnv.gov.ar.",
  "Los dividendos de las empresas cuyo informe no los separa: esas celdas están vacías, y eso no quiere decir que no repartan. Los cambios de precio tampoco los suman.",
  "Lo que está pasando en la política, la economía o cada empresa: hay que buscarlo en las noticias.",
];
/** Lo de las acciones. Sus cuentas salen de la CNV. */
export const FALTA_ACCION: readonly string[] = [
  "Los balances que las empresas presentaron después de que se publicó la página.", FALTA_EMPRESA[1]!,
  "Los dividendos que no pudimos confirmar: donde dice «al menos» puede faltar algún pago, y donde dice «sin confirmar» no encontramos ninguno. Eso no quiere decir que la empresa no reparta.",
  "La recompra de acciones propias: no tenemos un dato confiable de todas las empresas.", FALTA_EMPRESA[4]!,
];
export const FALTA_SIEMPRE: readonly string[] = [
  "Tu situación: para qué es la plata, cuándo la vas a necesitar, cuánto podés perder y qué otras inversiones o deudas tenés.", "Las comisiones de tu banco o agente y los impuestos.", "Cuánto rinden hoy otras opciones que no están en este archivo, como fondos comunes o bonos en pesos.",
];
export const FALTA_BONOS: readonly string[] = ["Cuánta plata tiene el Estado para pagar: reservas, vencimientos y acuerdos con el FMI.", "La probabilidad de que no pague. El rendimiento da una idea de cuánto desconfía la gente, pero no es una probabilidad.", "Los antecedentes de qué pasó después de una suba o una baja: estos bonos tienen poca historia para contarlo.", "Cuánto rinden hoy un plazo fijo o los bonos de Estados Unidos, para comparar."];
export const FALTA_FONDO: readonly string[] = ["Qué empresas tiene hoy cada fondo, cuánto pesa cada una y cuánto cobra el fondo por año."];
