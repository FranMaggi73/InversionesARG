/** Lo que se calcula al publicar para comparar a cada papel. Ver scripts/referencias.ts. */
import type { Antecedente } from "./antecedentes.ts";
import type { Grupo, Medio } from "./valor.ts";

export const VERSION = 1;
export interface Referencias { version: number; /** De qué día son los precios. */ hasta: string; antecedentes: Record<"acciones" | "cedears", Antecedente[]>; medios: Record<Grupo, Medio | null> }
/** Una copia vacía, por si no se pudieron calcular. */
export const leerReferencias = (v: unknown): Referencias => ((v as Referencias)?.version === VERSION ? (v as Referencias) : { version: 0, hasta: "", antecedentes: { acciones: [], cedears: [] }, medios: { bancos: null, resto: null, cedears: null } });
