/** Los balances de los últimos 4 trimestres y los dividendos de las 41 empresas, de la Comisión Nacional de Valores. Los trae scripts/cnv.ts al publicar. Los CEDEARs no usan nada de esto. */
import DATOS from "./copia/cnv.json" with { type: "json" };
import { decodificar, fechasDe } from "./codigo.ts";
import { VERSION_CNV, type Cnv, type Cuentas, type Dividendos } from "./informes.ts";
import type { Serie } from "./splits.ts";

export interface DeLaCnv { empresas: Readonly<Record<string, Cuentas>>; /** Por qué no están las cuentas de una. */ motivos: Readonly<Record<string, string>>; dividendos: Readonly<Record<string, Dividendos>>; /** El dólar de la bolsa (CCL). Vacío si no se pudo traer. */ ccl: Serie; /** Cuándo se bajó. */ bajada?: string }
export function leerCnv(v: unknown): DeLaCnv {
  const x = v as Cnv;
  if (x?.version !== VERSION_CNV) return { empresas: {}, motivos: {}, dividendos: {}, ccl: { fechas: [], cierres: [] } };
  return { empresas: x.empresas, motivos: x.motivos, dividendos: x.dividendos, ccl: x.ccl ? { fechas: fechasDe(x.ccl.inicio, x.ccl.dias), cierres: decodificar(x.ccl.valores) as number[] } : { fechas: [], cierres: [] }, ...(x.bajada && { bajada: x.bajada }) };
}
export const CNV = leerCnv(DATOS);
