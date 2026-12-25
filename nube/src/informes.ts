/** Las cuentas que presentan las empresas ante la SEC: qué forma tienen y de quiénes son. Va aparte de los datos, para que scripts/valor.ts pueda armarlos. */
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
}
/** Las empresas de los CEDEARs: su número en la SEC. `por`: cuántas acciones hay en cada papel que cotiza en Estados Unidos, según la tapa del informe. */
export const AFUERA: Readonly<Record<string, { cik: number; por: number }>> = {
  AMZN: { cik: 1018724, por: 1 }, AMD: { cik: 2488, por: 1 }, AAPL: { cik: 320193, por: 1 }, KO: { cik: 21344, por: 1 }, GOOGL: { cik: 1652044, por: 1 }, IBM: { cik: 51143, por: 1 }, INTC: { cik: 50863, por: 1 }, MCD: { cik: 63908, por: 1 }, MELI: { cik: 1099590, por: 1 },
  META: { cik: 1326801, por: 1 }, MSFT: { cik: 789019, por: 1 }, NFLX: { cik: 1065280, por: 1 }, TSLA: { cik: 1318605, por: 1 }, V: { cik: 1403161, por: 1 }, BABA: { cik: 1577552, por: 8 }, PBR: { cik: 1119639, por: 2 }, VALE: { cik: 917851, por: 1 },
};
