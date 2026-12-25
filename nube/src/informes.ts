/** Las cuentas que presentan las empresas ante la SEC: qué forma tienen y de quiénes son. Va aparte de los datos, para que scripts/valor.ts pueda armarlos. */
import type { Codigo } from "./codigo.ts";

export const VERSION = 2;
/** Un año contable. Los montos van en la moneda del informe; null si el informe no lo trae o no pasó los controles. `debe`: todo lo que tiene menos lo que es de los dueños. */
export interface Ejercicio { cierre: string; ventas: number | null; ganancia: number | null; patrimonio: number | null; activos: number | null; debe: number | null; deudaLarga: number | null; caja: number | null; dividendos: number | null }
export interface Cuentas {
  informe: string; presentado: string; enlace: string; cierre: string; moneda: string;
  /** Cuántos dólares vale uno de la moneda del informe, según el propio informe. */
  enUsd?: number;
  /** El control de que los años se pueden comparar: lo que ganó el año anterior según el informe de entonces y según este. En pesos tiene que haber cambiado lo que la inflación; en otra moneda, nada. */
  control: { antes: number; ahora: number; esperado: number; pasa: boolean } | null;
  porAccion: number | null; acciones: number | null; banco: boolean;
  /** Del más viejo al último, todos en la misma plata. */
  ejercicios: Ejercicio[];
  /** Si no es un informe anual: los últimos 4 trimestres, de los balances de la CNV. */
  trimestres?: Trimestres;
}
/** Un balance de la CNV que se usó en la cuenta. */
export interface Parte { cierre: string; presentado: string; numero: string; enlace: string }
export interface Trimestres {
  /** El primer día de los 4 trimestres. El último es `cierre`. */
  desde: string; /** Balance de la empresa sola, porque no presenta uno con sus controladas. */ sola: boolean;
  partes: Parte[];
  /** La moneda en la que piensa la empresa. `cambio`: el día en que pasó de pesos a dólares, si fue hace poco. */
  cambio?: string;
  /** Qué quedó vacío, y por qué. */
  faltan: Partial<Record<"ganancia" | "ventas" | "patrimonio" | "acciones" | "variacion", string>>;
}
/** Un pago de dividendos por acción, en pesos de ese día y contando las divisiones de acciones que vinieron después. */
export interface Pago { fecha: string; pesos: number; /** En qué se pagó, si no fue en pesos. */ en?: "dólares" | "especie"; numero: string; enlace: string }
/** `desde`: a partir de qué día se pudo confirmar que la lista está completa. Antes puede faltar algo, y `motivo` dice qué. */
export interface Dividendos { desde: string; motivo?: string; pagos: Pago[] }
export const VERSION_CNV = 1;
export interface Cnv { version: number; bajada?: string; empresas: Record<string, Cuentas>; motivos: Record<string, string>; dividendos: Record<string, Dividendos>; /** El dólar de la bolsa (CCL), codificado como los precios. */ ccl?: { inicio: string; dias: number[]; valores: Codigo } }
/** Las empresas de los CEDEARs: su número en la SEC. `por`: cuántas acciones hay en cada papel que cotiza en Estados Unidos, según la tapa del informe. */
export const AFUERA: Readonly<Record<string, { cik: number; por: number }>> = {
  AMZN: { cik: 1018724, por: 1 }, AMD: { cik: 2488, por: 1 }, AAPL: { cik: 320193, por: 1 }, KO: { cik: 21344, por: 1 }, GOOGL: { cik: 1652044, por: 1 }, IBM: { cik: 51143, por: 1 }, INTC: { cik: 50863, por: 1 }, MCD: { cik: 63908, por: 1 }, MELI: { cik: 1099590, por: 1 },
  META: { cik: 1326801, por: 1 }, MSFT: { cik: 789019, por: 1 }, NFLX: { cik: 1065280, por: 1 }, TSLA: { cik: 1318605, por: 1 }, V: { cik: 1403161, por: 1 }, BABA: { cik: 1577552, por: 8 }, PBR: { cik: 1119639, por: 2 }, VALE: { cik: 917851, por: 1 },
};
