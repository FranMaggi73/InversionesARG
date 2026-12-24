/**
 * Los 20 CEDEARs que se muestran. La regla no mira cómo les fue: de los que tienen al menos tres años de precios en data912,
 * los que más plata movieron (precio por cantidad) entre el 24/12/2025 y el 23/12/2026. Entre ellos hay tres fondos.
 * `proporcion` es cuántos CEDEARs equivalen a una acción, según los listados del 24/12/2026 de Banco Comafi y, los fondos, de Caja de Valores.
 */
export interface Cedear { ticker: string; nombre: string; que: string; proporcion: number; /** Si es un fondo, qué junta. */ fondo?: string }
export const CEDEARS: readonly Cedear[] = [
  { ticker: "BABA", nombre: "Alibaba", que: "ventas por internet, China", proporcion: 9 },
  { ticker: "AMZN", nombre: "Amazon", que: "ventas por internet", proporcion: 144 },
  { ticker: "AMD", nombre: "AMD", que: "chips", proporcion: 10 },
  { ticker: "AAPL", nombre: "Apple", que: "celulares", proporcion: 20 },
  { ticker: "KO", nombre: "Coca-Cola", que: "bebidas", proporcion: 5 },
  { ticker: "GOOGL", nombre: "Google", que: "internet", proporcion: 58 },
  { ticker: "IBM", nombre: "IBM", que: "informática", proporcion: 15 },
  { ticker: "INTC", nombre: "Intel", que: "chips", proporcion: 5 },
  { ticker: "MCD", nombre: "McDonald’s", que: "comida rápida", proporcion: 24 },
  { ticker: "MELI", nombre: "Mercado Libre", que: "ventas por internet", proporcion: 120 },
  { ticker: "META", nombre: "Meta", que: "Facebook e Instagram", proporcion: 24 },
  { ticker: "MSFT", nombre: "Microsoft", que: "programas y nube", proporcion: 30 },
  { ticker: "NFLX", nombre: "Netflix", que: "series y películas", proporcion: 48 },
  { ticker: "PBR", nombre: "Petrobras", que: "petróleo, Brasil", proporcion: 1 },
  { ticker: "TSLA", nombre: "Tesla", que: "autos eléctricos", proporcion: 15 },
  { ticker: "VALE", nombre: "Vale", que: "minería, Brasil", proporcion: 2 },
  { ticker: "V", nombre: "Visa", que: "tarjetas", proporcion: 18 },
  { ticker: "EWZ", nombre: "EWZ", que: "fondo: empresas de Brasil", proporcion: 2, fondo: "las empresas más grandes de Brasil" },
  { ticker: "QQQ", nombre: "QQQ", que: "fondo: 100 empresas del Nasdaq", proporcion: 20, fondo: "unas 100 empresas grandes del Nasdaq, una de las bolsas de Estados Unidos. Muchas son de tecnología" },
  { ticker: "SPY", nombre: "SPY", que: "fondo: 500 empresas de EE. UU.", proporcion: 60, fondo: "unas 500 de las empresas más grandes de Estados Unidos" },
];
export const cedear = (ticker: string): Cedear => {
  const c = CEDEARS.find((x) => x.ticker === ticker);
  if (!c) throw new Error("CEDEAR desconocido");
  return c;
};
