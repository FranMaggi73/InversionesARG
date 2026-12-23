/** Resultado de nube/python/puente.py: el informe actual más la evaluación vieja. */
import { InformeInvalido, validar, type Informe } from "./informe.ts";

export type PlazoViejo = "2w" | "1m";
export interface NotaVieja { aciertos_pct: number; error_medio_pp: number; sharpe: number }
export interface Resultado { semilla: number; intentos: number; informe: Informe; metodo_viejo: Partial<Record<PlazoViejo, NotaVieja>> }

export function leerResultado(v: unknown): Resultado {
  const d = v as Record<string, unknown>;
  const numero = (x: unknown, donde: string) => { if (typeof x !== "number" || !Number.isFinite(x)) throw new InformeInvalido(`${donde}: debe ser un número`); return x; };
  const viejo = d.metodo_viejo as Record<string, Record<string, unknown>>;
  return {
    semilla: numero(d.semilla, "semilla"), intentos: numero(d.intentos, "intentos"), informe: validar(d.informe),
    metodo_viejo: Object.fromEntries((["2w", "1m"] as const).filter((k) => viejo[k]).map((k) => [k, {
      aciertos_pct: numero(viejo[k]!.aciertos_pct, k), error_medio_pp: numero(viejo[k]!.error_medio_pp, k), sharpe: numero(viejo[k]!.sharpe, k),
    }])),
  };
}
