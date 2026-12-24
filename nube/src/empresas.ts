/** Las 16 empresas que mide el proyecto: el panel de config.py sin las excluidas. */
export interface Empresa { ticker: string; nombre: string; rubro: string }
export const EMPRESAS: readonly Empresa[] = [
  { ticker: "ALUA", nombre: "Aluar", rubro: "aluminio" },
  { ticker: "BBAR", nombre: "BBVA Argentina", rubro: "banco" },
  { ticker: "CEPU", nombre: "Central Puerto", rubro: "genera electricidad" },
  { ticker: "CRES", nombre: "Cresud", rubro: "campo" },
  { ticker: "EDN", nombre: "Edenor", rubro: "distribuye electricidad" },
  { ticker: "GGAL", nombre: "Galicia", rubro: "banco" },
  { ticker: "IRSA", nombre: "IRSA", rubro: "shoppings y edificios" },
  { ticker: "METR", nombre: "Metrogas", rubro: "distribuye gas" },
  { ticker: "PAMP", nombre: "Pampa Energía", rubro: "energía" },
  { ticker: "SUPV", nombre: "Supervielle", rubro: "banco" },
  { ticker: "TECO2", nombre: "Telecom", rubro: "telefonía e internet" },
  { ticker: "TXAR", nombre: "Ternium", rubro: "acero" },
  { ticker: "TRAN", nombre: "Transener", rubro: "transporta electricidad" },
  { ticker: "TGNO4", nombre: "Transportadora de Gas del Norte", rubro: "transporta gas" },
  { ticker: "TGSU2", nombre: "Transportadora de Gas del Sur", rubro: "transporta gas" },
  { ticker: "YPFD", nombre: "YPF", rubro: "petróleo" },
];
/** Las que más plata movieron en data912 (precio por cantidad) entre el 24/12/2025 y el 23/12/2026, de mayor a menor. */
export const MAS_NEGOCIADAS: readonly string[] = ["YPFD", "GGAL", "PAMP", "TRAN"];
export const empresa = (ticker: string): Empresa => {
  const e = EMPRESAS.find((x) => x.ticker === ticker);
  if (!e) throw new Error("empresa desconocida");
  return e;
};
