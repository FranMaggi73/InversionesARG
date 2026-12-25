/** Lo que se elige de un CEDEAR, ya calculado: lo usan la pantalla y el Excel. */
import { peorCaida, valorAl, type Espera } from "../cuentas.ts";
import type { Serie } from "../splits.ts";
import type { Copia } from "./copia.ts";
import type { Cedear } from "./lista.ts";
import type { Nuevos } from "./precios.ts";

export interface Vista { que: Cedear; monto: number; copia: Copia; nuevos: Nuevos | null; x: Espera; plazo: number | null; /** Lo que cuesta uno, en pesos. */ precio: number; /** Los precios para buscar la peor caída. */ historia: Serie; /** Hay un precio de ahora. */ alDia: boolean; dolares: [antes: number, ahora: number] }
/** La peor caída con el precio en dólares. */
export const caidaEnDolares = (copia: Copia, ticker: string) => { const s = copia.series[ticker]!; return peorCaida(s.cierres.map((c, i) => c / valorAl(copia.dolar, s.fechas[i]!)!)); };
