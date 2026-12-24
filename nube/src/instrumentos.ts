/**
 * Los apartados de la página, en el orden del menú. Cada uno se baja recién al abrirlo.
 * Para sumar uno alcanza con que exista src/<id>/index.ts con `crear(): HTMLElement`: hasta entonces no aparece en el
 * menú. Dentro de un apartado, los id de las secciones empiezan con el suyo («letras-riesgo»): así no se repiten y un
 * enlace directo sabe cuál abrir.
 */
export interface Instrumento { id: "acciones" | "letras" | "bonos" | "cedears"; nombre: string; cargar: () => Promise<{ crear: () => HTMLElement }> }

/** Los que se compilaron sin precios: ver scripts/copias.ts. */
declare const SIN_COPIA: readonly string[];
const HAY = import.meta.glob<{ crear: () => HTMLElement }>(["./acciones/index.ts", "./letras/index.ts", "./bonos/index.ts", "./cedears/index.ts"]);
const NOMBRES: readonly [Instrumento["id"], string][] = [["acciones", "Acciones"], ["letras", "Letras"], ["bonos", "Bonos"], ["cedears", "CEDEARs"]];
export const INSTRUMENTOS: readonly Instrumento[] = NOMBRES.flatMap(([id, nombre]) => {
  const cargar = HAY[`./${id}/index.ts`];
  return cargar && !SIN_COPIA.includes(id) ? [{ id, nombre, cargar }] : [];
});
