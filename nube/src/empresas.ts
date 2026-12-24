/**
 * Las 41 empresas de la página. Las 16 sin `mas` son las que mide el proyecto (el panel de config.py sin las excluidas) y
 * vienen con la primera carga. Las 25 con `mas` salieron de aplicar la regla de scripts/elegir.ts a todas las de data912, y
 * sus precios se bajan recién cuando hacen falta.
 */
export const GRUPOS = ["Bancos y bolsa", "Electricidad", "Gas y petróleo", "Campo y alimentos", "Construcción y propiedades", "Fábricas", "Telefonía, juegos y otras"] as const;
export interface Empresa { ticker: string; nombre: string; rubro: string; grupo: (typeof GRUPOS)[number]; mas?: true }
export const EMPRESAS: readonly Empresa[] = [
  { ticker: "AGRO", nombre: "Agrometal", rubro: "máquinas para el campo", grupo: "Campo y alimentos", mas: true },
  { ticker: "ALUA", nombre: "Aluar", rubro: "aluminio", grupo: "Fábricas" },
  { ticker: "GAMI", nombre: "B-Gaming", rubro: "máquinas de juego", grupo: "Telefonía, juegos y otras", mas: true },
  { ticker: "BHIP", nombre: "Banco Hipotecario", rubro: "banco", grupo: "Bancos y bolsa", mas: true },
  { ticker: "BMA", nombre: "Banco Macro", rubro: "banco", grupo: "Bancos y bolsa", mas: true },
  { ticker: "BPAT", nombre: "Banco Patagonia", rubro: "banco", grupo: "Bancos y bolsa", mas: true },
  { ticker: "BBAR", nombre: "BBVA Argentina", rubro: "banco", grupo: "Bancos y bolsa" },
  { ticker: "BOLT", nombre: "Boldt", rubro: "casinos y loterías", grupo: "Telefonía, juegos y otras", mas: true },
  { ticker: "BYMA", nombre: "BYMA", rubro: "la bolsa argentina", grupo: "Bancos y bolsa", mas: true },
  { ticker: "CVH", nombre: "Cablevisión Holding", rubro: "dueña de parte de Telecom", grupo: "Telefonía, juegos y otras", mas: true },
  { ticker: "CGPA2", nombre: "Camuzzi Gas Pampeana", rubro: "distribuye gas", grupo: "Gas y petróleo", mas: true },
  { ticker: "CAPX", nombre: "Capex", rubro: "petróleo, gas y electricidad", grupo: "Gas y petróleo", mas: true },
  { ticker: "CARC", nombre: "Carboclor", rubro: "productos químicos", grupo: "Fábricas", mas: true },
  { ticker: "CECO2", nombre: "Central Costanera", rubro: "genera electricidad", grupo: "Electricidad", mas: true },
  { ticker: "CEPU", nombre: "Central Puerto", rubro: "genera electricidad", grupo: "Electricidad" },
  { ticker: "COME", nombre: "Comercial del Plata", rubro: "dueña de varias empresas", grupo: "Telefonía, juegos y otras", mas: true },
  { ticker: "CTIO", nombre: "Consultatio", rubro: "barrios y edificios", grupo: "Construcción y propiedades", mas: true },
  { ticker: "CRES", nombre: "Cresud", rubro: "campo", grupo: "Campo y alimentos" },
  { ticker: "DGCU2", nombre: "Distribuidora de Gas Cuyana", rubro: "distribuye gas", grupo: "Gas y petróleo", mas: true },
  { ticker: "EDN", nombre: "Edenor", rubro: "distribuye electricidad", grupo: "Electricidad" },
  { ticker: "GGAL", nombre: "Galicia", rubro: "banco", grupo: "Bancos y bolsa" },
  { ticker: "OEST", nombre: "Grupo Concesionario del Oeste", rubro: "autopista", grupo: "Telefonía, juegos y otras", mas: true },
  { ticker: "HAVA", nombre: "Havanna", rubro: "alfajores y cafeterías", grupo: "Campo y alimentos", mas: true },
  { ticker: "HARG", nombre: "Holcim Argentina", rubro: "cemento", grupo: "Construcción y propiedades", mas: true },
  { ticker: "INVJ", nombre: "Inversora Juramento", rubro: "campo y carne", grupo: "Campo y alimentos", mas: true },
  { ticker: "IRSA", nombre: "IRSA", rubro: "shoppings y edificios", grupo: "Construcción y propiedades" },
  { ticker: "LEDE", nombre: "Ledesma", rubro: "azúcar y papel", grupo: "Campo y alimentos", mas: true },
  { ticker: "LOMA", nombre: "Loma Negra", rubro: "cemento", grupo: "Construcción y propiedades", mas: true },
  { ticker: "METR", nombre: "Metrogas", rubro: "distribuye gas", grupo: "Gas y petróleo" },
  { ticker: "MIRG", nombre: "Mirgor", rubro: "electrónica y autopartes", grupo: "Fábricas", mas: true },
  { ticker: "MOLA", nombre: "Molinos Agro", rubro: "exporta granos", grupo: "Campo y alimentos", mas: true },
  { ticker: "MORI", nombre: "Morixe", rubro: "alimentos", grupo: "Campo y alimentos", mas: true },
  { ticker: "PAMP", nombre: "Pampa Energía", rubro: "energía", grupo: "Electricidad" },
  { ticker: "RICH", nombre: "Richmond", rubro: "remedios", grupo: "Fábricas", mas: true },
  { ticker: "SUPV", nombre: "Supervielle", rubro: "banco", grupo: "Bancos y bolsa" },
  { ticker: "TECO2", nombre: "Telecom", rubro: "telefonía e internet", grupo: "Telefonía, juegos y otras" },
  { ticker: "TXAR", nombre: "Ternium", rubro: "acero", grupo: "Fábricas" },
  { ticker: "TRAN", nombre: "Transener", rubro: "transporta electricidad", grupo: "Electricidad" },
  { ticker: "TGNO4", nombre: "Transportadora de Gas del Norte", rubro: "transporta gas", grupo: "Gas y petróleo" },
  { ticker: "TGSU2", nombre: "Transportadora de Gas del Sur", rubro: "transporta gas", grupo: "Gas y petróleo" },
  { ticker: "YPFD", nombre: "YPF", rubro: "petróleo", grupo: "Gas y petróleo" },
];
/** Las 16 de la primera carga. */
export const PRINCIPALES = EMPRESAS.filter((e) => !e.mas);
/** Las que más plata movieron en data912 (precio por cantidad) entre el 24/12/2025 y el 23/12/2026, de mayor a menor, entre las 41. */
export const MAS_NEGOCIADAS: readonly string[] = ["YPFD", "GGAL", "PAMP", "BMA", "TRAN"];
export const empresa = (ticker: string): Empresa => {
  const e = EMPRESAS.find((x) => x.ticker === ticker);
  if (!e) throw new Error("empresa desconocida");
  return e;
};
/** Las que cumplen, juntas por rubro y en el orden de la lista. */
export const porGrupo = (sirve: (ticker: string) => boolean) => GRUPOS.map((grupo) => ({ grupo, empresas: EMPRESAS.filter((e) => e.grupo === grupo && sirve(e.ticker)) })).filter((x) => x.empresas.length);
