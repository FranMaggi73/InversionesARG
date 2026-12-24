/**
 * Lectura de cotizaciones en InvertirOnline con un token que pega la persona.
 *
 * El token vive en un campo privado de SesionIol, en memoria. Solo sale en la cabecera
 * Authorization de las dos consultas de `direccion`: ninguna opera ni lee la cuenta.
 */
const ORIGEN = "https://api.invertironline.com", MINUTO = 60_000;
export const DURACION_MS = 15 * MINUTO;
const EMPRESAS = 20, ANIOS_DIAS = 3 * 365, PAUSA_MS = 500;
/**
 * En caracteres, para no llenar la memoria. Diez años de GGAL sin ajustar midieron 7,8 millones el
 * 24/12/2026: IOL repite algunos días operación por operación. En memoria queda una fila por rueda.
 */
const MAXIMO = { panel: 5_000_000, serie: 25_000_000 };
/** Historia aparte para el plazo de 6 meses, con los mismos valores que config.py y fetch_long_history(). */
export const LARGA = { dias: 3650, ruedas: 2016, sondeo: "GGAL" };
/** Los que config.py excluye por datos dudosos: no hace falta bajarlos. */
export const EXCLUIDOS = ["BMA", "ECOG", "COME", "BYMA"];
/** El panel del 24/12/2026, con los nombres que da IOL. Solo se usa si IOL no lo entrega. */
export const PANEL_FIJO: Record<string, string> = {
  ALUA: "Aluar", BBAR: "Bbva", BMA: "Banco Macro", BYMA: "Bolsas Y Mercados Argentinos S.A.", CEPU: "Central Puerto Sa", COME: "Sociedad Comercial del Plata",
  CRES: "Cresud", ECOG: "Ecogas Inversiones S.A.", EDN: "Edenor", GGAL: "Grupo Financiero Galicia S.A", IRSA: "Irsa", METR: "Metrogas", PAMP: "Pampa Energía",
  SUPV: "Grupo Supervielle S.A.", TECO2: "Telecom Argentina", TGNO4: "Transportadora Gas del Norte", TGSU2: "Transportadora Gas del Sur", TRAN: "Transener", TXAR: "Ternium Argentina Sa", YPFD: "YPF",
};

export type Ajuste = "ajustada" | "sinAjustar";
export type Consulta = { tipo: "panel" } | { tipo: "serie"; ticker: string; desde: string; hasta: string; ajuste: Ajuste };
/** `estado`: HTTP distinto de 200. `interno`: el error es de esta página, no de IOL. */
export type Motivo = "vencido" | "rechazado" | "olvidado" | "sin-red" | "demora" | "limite" | "estado" | "vacio" | "no-json" | "forma" | "grande" | "interno";
interface Datos { consulta?: Consulta; estado?: number; tamano?: number; ms?: number; lugar?: string }
/** Lleva el motivo y medidas del pedido: nunca la respuesta, la cabecera ni el token. */
export class FallaIol extends Error {
  readonly motivo: Motivo;
  readonly datos: Datos;
  constructor(motivo: Motivo, datos: Datos = {}) { super(motivo); this.motivo = motivo; this.datos = datos; }
  get deToken() { return this.motivo === "vencido" || this.motivo === "rechazado" || this.motivo === "olvidado"; }
}
/** Un error nuestro. Del original quedan el tipo y el lugar: el mensaje podría citar la respuesta. */
function comoFalla(e: unknown, consulta?: Consulta): FallaIol {
  if (e instanceof FallaIol) return e;
  const lugar = e instanceof Error ? [e.name, /[\w.-]+\.[jt]s(?:\?[\w=&]*)?:\d+:\d+/.exec(e.stack ?? "")?.[0]].filter(Boolean).join(" en ") : typeof e;
  return new FallaIol("interno", { ...(consulta && { consulta }), lugar });
}

const PORQUE: Record<Motivo, string> = {
  vencido: "el token venció", rechazado: "IOL no aceptó el token", olvidado: "se borró el token", "sin-red": "no hubo conexión con IOL", demora: "IOL tardó demasiado",
  limite: "IOL pidió bajar el ritmo", estado: "IOL respondió con un error", vacio: "IOL la mandó vacía", "no-json": "IOL respondió algo que no son precios",
  forma: "IOL cambió el formato de la respuesta", grande: "la respuesta de IOL superó el tamaño que admite esta página", interno: "falló esta página",
};
export const porque = (f: FallaIol) => PORQUE[f.motivo] + (f.motivo === "estado" ? ` ${f.datos.estado}` : "");
const esLarga = (c: Consulta) => c.tipo === "serie" && Date.parse(c.hasta) - Date.parse(c.desde) > (ANIOS_DIAS + 5) * 86_400_000;
/** En qué paso de la descarga ocurrió, para la persona. */
export const paso = ({ datos: { consulta: c } }: FallaIol) => !c ? null : c.tipo === "panel" ? "la lista de empresas" : `${esLarga(c) ? "la historia larga" : "los tres años"} de ${c.ticker}, ${c.ajuste === "ajustada" ? "ajustada" : "sin ajustar"}`;
/** Una línea para pasarle a quien administra la página. */
export function detalle(f: FallaIol): string {
  const { consulta: c, estado, tamano, ms, lugar } = f.datos;
  return ["InversionesARG", c && (c.tipo === "panel" ? "panel" : `${esLarga(c) ? "historia larga" : "tres años"} ${c.ticker} ${c.ajuste} ${c.desde}/${c.hasta}`), f.motivo, lugar,
    estado !== undefined && `HTTP ${estado}`, tamano !== undefined && `${tamano} caracteres${f.motivo === "grande" ? " o más" : ""}`, ms !== undefined && `${ms} ms`].filter(Boolean).join(" · ");
}

const TICKER = /^[A-Z0-9]{1,12}$/, FECHA = /^\d{4}-\d{2}-\d{2}$/;
/** Lista cerrada: las mismas dos consultas de precios que hace modules/data_fetcher.py. */
export function direccion(c: Consulta): string {
  if (c.tipo === "panel") return `${ORIGEN}/api/v2/Cotizaciones/acciones/merval/argentina`;
  if (c.tipo === "serie" && TICKER.test(c.ticker) && FECHA.test(c.desde) && FECHA.test(c.hasta) && (c.ajuste === "ajustada" || c.ajuste === "sinAjustar")) {
    return `${ORIGEN}/api/v2/bCBA/Titulos/${c.ticker}/Cotizacion/seriehistorica/${c.desde}/${c.hasta}/${c.ajuste}`;
  }
  throw new Error("consulta no permitida");
}

/** Lo que dice un JWT de sí mismo, solo como pista. Los tokens opacos dan null. */
function datosJwt(t: string): Record<string, unknown> | null {
  const partes = t.split(".");
  if (partes.length !== 3) return null;
  try {
    const d: unknown = JSON.parse(atob(partes[1]!.replaceAll("-", "+").replaceAll("_", "/")));
    return typeof d === "object" && d !== null ? d as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** Revisa la forma de lo pegado. No puede saber si IOL lo va a aceptar. */
export function revisarToken(pegado: string, ahora = Date.now()): { token: string; vence: number } | { error: string } {
  const t = pegado.trim().replace(/^bearer\s+/i, "");
  if (!t) return { error: "Pegá el token de acceso." };
  if (/refresh_token|access_token|^\{/.test(t)) return { error: "Pegaste la respuesta completa de IOL, que también trae el token de renovación. Pegá solo el valor de access_token." };
  if (t.length < 60 || t.length > 8000 || !/^[\w.~+/=-]+$/.test(t)) return { error: "Eso no parece un token de acceso. Si era tu contraseña, no la pegues acá: esta página no la necesita." };
  const d = datosJwt(t);
  if (d && [d.typ, d.token_use, d.token_type, d.tokenType].some((x) => typeof x === "string" && /refresh|renov/i.test(x))) return { error: "Ese es el token de renovación, que sirve para pedir accesos nuevos durante más tiempo. Pegá el de acceso (access_token)." };
  const fin = typeof d?.exp === "number" ? d.exp * 1000 : Infinity;
  if (fin <= ahora) return { error: "Ese token ya venció. Pedí uno nuevo." };
  return { token: t, vence: Math.min(fin, ahora + DURACION_MS) };
}

export class SesionIol {
  #token: string | null;
  #corte = new AbortController();
  #motivo: Motivo = "olvidado";
  #funciono = false;
  readonly vence: number;
  readonly #reloj: ReturnType<typeof setTimeout>;

  constructor(token: string, vence: number) {
    this.#token = token;
    this.vence = vence;
    this.#reloj = setTimeout(() => this.olvidar("vencido"), Math.max(0, vence - Date.now()));
  }

  get activa() { return this.#token !== null; }

  /** Borra el token y corta el pedido en curso. */
  olvidar(motivo: Motivo = "olvidado") {
    if (this.#token === null) return;
    this.#token = null;
    this.#motivo = motivo;
    clearTimeout(this.#reloj);
    this.#corte.abort();
  }

  #exigir(): string {
    // Con el equipo suspendido el reloj se atrasa: la hora manda.
    if (Date.now() >= this.vence) this.olvidar("vencido");
    if (this.#token === null) throw new FallaIol(this.#motivo);
    return this.#token;
  }

  async pausa(ms: number) {
    this.#exigir();
    await new Promise<void>((bien) => {
      const fin = () => { clearTimeout(r); this.#corte.signal.removeEventListener("abort", fin); bien(); };
      const r = setTimeout(fin, ms);
      this.#corte.signal.addEventListener("abort", fin);
    });
    this.#exigir();
  }

  /** Lo que respondió IOL, o null si no tiene ese dato (404). */
  async bajar(c: Consulta, espera = 20_000, reintento = true): Promise<{ dato: unknown; datos: Datos } | null> {
    const url = direccion(c), token = this.#exigir(), inicio = performance.now(), datos: Datos = { consulta: c };
    const falla = (m: Motivo) => new FallaIol(m, { ...datos, ms: Math.round(performance.now() - inicio) });
    let texto = "";
    try {
      const r = await fetch(url, {
        method: "GET", headers: { Authorization: `Bearer ${token}` }, credentials: "omit", referrerPolicy: "no-referrer",
        redirect: "error", cache: "no-store", signal: AbortSignal.any([this.#corte.signal, AbortSignal.timeout(espera)]),
      });
      datos.estado = r.status;
      if (r.ok) texto = await leerHasta(r, MAXIMO[c.tipo], (n) => { datos.tamano = n; });
      else void r.body?.cancel().catch(() => {});
    } catch (e) {
      this.#exigir();
      if (e instanceof DOMException && e.name === "TimeoutError") throw falla("demora");
      // El navegador avisa con TypeError tanto un corte como una respuesta que el navegador no deja leer.
      throw e instanceof TypeError || e instanceof DOMException ? falla("sin-red") : comoFalla(e, c);
    }
    this.#exigir();
    if (datos.estado === 401 || datos.estado === 403) {
      const m = this.#funciono ? "vencido" : "rechazado";
      this.olvidar(m);
      throw falla(m);
    }
    if (datos.estado === 429) throw falla("limite");
    if (datos.estado! >= 500 && reintento) {
      await this.pausa(PAUSA_MS * 2);
      return this.bajar(c, espera, false);
    }
    if (datos.estado === 404) return null;
    if (datos.estado !== 200) throw falla("estado");
    this.#funciono = true;
    if (datos.tamano! > MAXIMO[c.tipo]) throw falla("grande");
    try { return { dato: JSON.parse(texto), datos }; } catch { throw falla("no-json"); }
  }
}

/** Lee el cuerpo y corta apenas pasa el máximo, sin bajar el resto. */
async function leerHasta(r: Response, maximo: number, medir: (n: number) => void): Promise<string> {
  const lector = r.body?.pipeThrough(new TextDecoderStream()).getReader(), partes: string[] = [];
  let n = 0;
  medir(0);
  while (lector) {
    const { done, value } = await lector.read();
    if (done) break;
    medir(n += value.length);
    if (n > maximo) { void lector.cancel().catch(() => {}); return ""; }
    partes.push(value);
  }
  return partes.join("");
}

/** Los campos que leen modules/data_fetcher.py e investigacion/precios_iol.py. */
const PRECIOS = ["apertura", "maximo", "minimo", "ultimoPrecio"] as const;
type Fila = { fechaHora: string } & Record<typeof PRECIOS[number] | "volumenNominal", unknown>;
/**
 * Una fila por rueda, de la más vieja a la más nueva. IOL repite días, a veces operación por
 * operación. Igual que Python: primero se descartan las filas con algún precio en cero y de las
 * que quedan vale la de la última hora. Si no queda ninguna, va la última, que Python descarta.
 */
export function unaPorRueda(filas: unknown[]): { filas: Fila[]; validas: number } {
  const mejores = new Map<string, { fila: Fila; valida: boolean }>();
  for (const x of filas as (Partial<Fila> | null)[]) {
    const fechaHora = x?.fechaHora;
    if (typeof fechaHora !== "string" || !FECHA.test(fechaHora.slice(0, 10))) continue;
    const dia = fechaHora.slice(0, 10), valida = PRECIOS.every((k) => Number(x![k]) > 0), ya = mejores.get(dia);
    if (ya && (ya.valida !== valida ? ya.valida : ya.fila.fechaHora > fechaHora)) continue;
    const { apertura = null, maximo = null, minimo = null, ultimoPrecio = null, volumenNominal = null } = x!;
    mejores.set(dia, { fila: { fechaHora, apertura, maximo, minimo, ultimoPrecio, volumenNominal }, valida });
  }
  const orden = [...mejores].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, m]) => m);
  return { filas: orden.map((m) => m.fila), validas: orden.filter((m) => m.valida).length };
}

/** Lo que recibe Python: el panel y las series como texto JSON, sin token. */
export interface Bajado {
  panel: string; series: Record<string, string>;
  /** Solo si alcanza para 6 meses. */
  largas?: Record<string, string>;
  /** Lo que falló y cambia el informe. */
  avisos: string[];
}

const dia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const AJUSTES = ["ajustada", "sinAjustar"] as const;
/** Fallas seguidas sin contacto con IOL, o de empresas sin precios, que cortan ese paso. */
const SEGUIDAS = 3;

/** Lo que se guarda en la PC: precios y nada que identifique a la persona. */
export interface Archivo {
  formato: "precios-iol"; version: 1; bajado_en: string; completo: boolean;
  /** true si IOL no dio la lista de empresas y se usó PANEL_FIJO. */
  panel_fijo: boolean;
  faltan: { ticker: string; ajuste: Ajuste; desde: string; hasta: string; motivo: string; detalle?: string }[];
  panel: unknown;
  /** Una fila por rueda. `recibidas` cuenta las que mandó IOL. */
  series: { ticker: string; ajuste: Ajuste; desde: string; hasta: string; recibidas: number; filas: unknown[] }[];
}
interface Serie { texto: string; validas: number; recibidas: number }

/** Descarga que se puede cortar y seguir con otro token sin repetir lo que ya bajó. */
export class Descarga {
  #panel: string | null = null;
  /** Por qué se usa la lista fija, si se usa. */
  #sinPanel: FallaIol | null = null;
  #tickers: string[] = [];
  /** Empresas con los tres años resueltos, con precios o sin ellos. */
  readonly #vistos = new Set<string>();
  readonly #cortas = new Map<string, Serie>();
  /** Todo lo pedido a diez años, sirva o no para el informe. null = IOL no lo tiene. */
  readonly #largas = new Map<string, Serie | null>();
  /** Por consulta (`corta/GGAL/ajustada`). Se borra cuando esa consulta sale bien. */
  readonly #fallas = new Map<string, FallaIol>();
  /** Lo que cortó la historia larga antes de terminar. */
  #corte: FallaIol | null = null;
  #largasHechas = 0;
  #todo = false;
  readonly #inicio: Date;
  readonly #desde: string;
  readonly #desdeLarga: string;
  readonly #hasta: string;

  constructor(ahora = new Date()) {
    this.#inicio = ahora;
    this.#hasta = dia(ahora);
    const hace = (dias: number) => dia(new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - dias));
    this.#desde = hace(ANIOS_DIAS);
    this.#desdeLarga = hace(LARGA.dias);
  }

  get total() { return this.#tickers.length; }
  get hechas() { return this.#vistos.size; }
  get hayPrecios() { return this.#cortas.size > 0; }
  /** Empresas con historia larga ya pedida; 0 mientras no se sepa si alcanza. */
  get largasHechas() { return this.#largasHechas; }
  /** La historia de diez años de todas las empresas, ajustada y sin ajustar, para estudiarla. */
  get todo() { return this.#todo; }
  get historias() {
    const claves = this.#claves();
    return { hechas: claves.filter((k) => this.#largas.has(k)).length, fallidas: claves.filter((k) => this.#fallas.has(`larga/${k}`)).length, total: claves.length };
  }
  get completa() { const { hechas, total } = this.historias; return total > 0 && hechas === total; }
  /** Lo que falló sin contar el token, y sin repetir lo que cortó la historia larga. */
  get fallas(): FallaIol[] { return [...new Set([this.#sinPanel, ...this.#fallas.values(), this.#corte])].filter((f) => f !== null && !f.deToken) as FallaIol[]; }
  pedirTodo(si: boolean) { this.#todo = si; }

  /** Con los precios de tres años ya se puede entrenar, aunque la historia larga no haya llegado. */
  get resultado(): Bajado | null {
    if (this.#panel === null || !this.hayPrecios || this.hechas < this.total) return null;
    const largas = this.#paraSeisMeses();
    return { panel: this.#panel, series: Object.fromEntries([...this.#cortas].map(([k, s]) => [k, s.texto])), ...(largas && { largas }), avisos: this.#avisos(largas !== null) };
  }

  #avisos(seisMeses: boolean): string[] {
    const avisos: string[] = [], larga = (t: string) => this.#fallas.get(`larga/${t}/ajustada`), fallaron = this.#orden().filter(larga);
    if (this.#sinPanel) avisos.push(`No se pudo leer la lista de empresas de IOL (${porque(this.#sinPanel)}). Se usaron las que integraban el panel el 24/12/2026: puede haber cambiado.`);
    for (const t of this.#tickers) {
      const f = this.#fallas.get(`corta/${t}/ajustada`) ?? this.#fallas.get(`corta/${t}/sinAjustar`);
      if (f) avisos.push(`${t}: falló la consulta de tres años (${porque(f)}). ${this.#cortas.has(`${t}/sinAjustar`) ? "Se usaron precios sin ajustar por divisiones de acciones." : "Quedó sin predicción."}`);
    }
    const f = this.#corte ?? (fallaron[0] === undefined ? null : larga(fallaron[0])!);
    // Si la de sondeo llegó y es corta, el plazo no falta por una falla.
    const corta = this.#largas.has(`${this.#orden()[0]}/ajustada`) && !this.#alcanza();
    if (f && !seisMeses && !corta) avisos.push(`Falta el plazo de 6 meses: no se pudo bajar toda la historia larga (${porque(f)}).`);
    else if (seisMeses && fallaron.length) avisos.push(`El plazo de 6 meses se entrenó sin ${fallaron.join(", ")}: falló la consulta de su historia larga (${porque(larga(fallaron[0]!)!)}).`);
    return avisos;
  }

  /** Qué falta y por qué. Lo que IOL no tiene también figura, aunque no sea una falla. */
  #faltan(): Archivo["faltan"] {
    const una = (cual: "corta" | "larga", ticker: string, ajuste: Ajuste, si: string) => {
      const f = this.#fallas.get(`${cual}/${ticker}/${ajuste}`);
      return { ticker, ajuste, desde: cual === "corta" ? this.#desde : this.#desdeLarga, hasta: this.#hasta, motivo: f ? porque(f) : si, ...(f && { detalle: detalle(f) }) };
    };
    const cortas = this.#tickers.flatMap((t) => AJUSTES.some((a) => this.#fallas.has(`corta/${t}/${a}`)) ? AJUSTES.filter((a) => this.#fallas.has(`corta/${t}/${a}`)).map((a) => una("corta", t, a, ""))
      : AJUSTES.some((a) => this.#cortas.has(`${t}/${a}`)) ? [] : [una("corta", t, "ajustada", this.#vistos.has(t) ? "IOL no la tiene" : "no se llegó a pedir")]);
    const largas = this.#claves().filter((k) => !this.#largas.get(k) && (this.#todo || this.#largas.has(k) || this.#fallas.has(`larga/${k}`) || (this.#corte && k.endsWith("/ajustada"))));
    return [...cortas, ...largas.map((k) => { const [t, a] = k.split("/") as [string, Ajuste]; return una("larga", t, a, this.#largas.has(k) ? "IOL no la tiene" : "no se llegó a pedir"); })];
  }

  /** El archivo con lo bajado hasta ahora, en partes para no armarlo dos veces en memoria. null si no hay ningún precio. */
  archivo(): string[] | null {
    if (this.#panel === null || !this.hayPrecios) return null;
    const cabeza: Omit<Archivo, "panel" | "series"> = { formato: "precios-iol", version: 1, bajado_en: this.#inicio.toISOString(),
      completo: this.resultado !== null && (!this.#todo || this.completa) && !this.#fallas.size && !this.#corte, panel_fijo: this.#sinPanel !== null, faltan: this.#faltan() };
    const una = (clave: string, { texto, recibidas }: Serie, desde: string) => {
      const [ticker, ajuste] = clave.split("/");
      return `${JSON.stringify({ ticker, ajuste, desde, hasta: this.#hasta, recibidas }).slice(0, -1)},"filas":${texto}}`;
    };
    const series = [...[...this.#cortas].map(([k, s]) => una(k, s, this.#desde)), ...[...this.#largas].flatMap(([k, s]) => s ? [una(k, s, this.#desdeLarga)] : [])];
    return [`${JSON.stringify(cabeza).slice(0, -1)},"panel":${this.#panel},"series":[`, ...series.map((x, i) => (i ? "," : "") + x), "]}"];
  }
  get nombreArchivo() { return `precios-iol-${this.#hasta}.json`; }

  /** Lanza siempre una FallaIol. La historia larga nunca impide usar los tres años. */
  async seguir(sesion: SesionIol, avisar: () => void, pausaMs = PAUSA_MS) {
    try {
      await this.#lista(sesion, pausaMs);
      avisar();
      await this.#tresAnios(sesion, avisar, pausaMs);
    } catch (e) {
      throw comoFalla(e);
    }
    this.#corte = null;
    try {
      await this.#historia(sesion, avisar, pausaMs);
    } catch (e) {
      const f = this.#corte = comoFalla(e);
      // Para el informe alcanza sin ella. Si se pidió para guardarla, con otro token se sigue desde la que falta.
      if (f.motivo === "olvidado" || (this.#todo && f.deToken)) throw f;
    } finally {
      this.#largasHechas = 0;
    }
  }

  async #lista(sesion: SesionIol, pausaMs: number) {
    if (this.#panel !== null && !(this.#sinPanel && !this.hechas)) return;
    this.#sinPanel = null;
    for (const espera of [2, 6, 0]) {
      try {
        this.#usar(await sesion.bajar({ tipo: "panel" }, 20_000, false));
        return;
      } catch (e) {
        const f = comoFalla(e, { tipo: "panel" });
        if (f.deToken || f.motivo === "limite") throw f;
        if (!espera) this.#sinPanel = f;
      }
      if (espera) await sesion.pausa(pausaMs * espera);
    }
    this.#panel = JSON.stringify({ titulos: Object.entries(PANEL_FIJO).map(([simbolo, descripcion]) => ({ simbolo, descripcion })) });
    this.#tickers = Object.keys(PANEL_FIJO).filter((t) => !EXCLUIDOS.includes(t));
  }

  #usar(r: { dato: unknown; datos: Datos } | null) {
    if (r === null) throw new FallaIol("estado", { consulta: { tipo: "panel" }, estado: 404 });
    const titulos = (r.dato as { titulos?: unknown } | null)?.titulos;
    if (!Array.isArray(titulos)) throw new FallaIol("forma", r.datos);
    const tickers = titulos.slice(0, EMPRESAS).map((t) => (t as { simbolo?: unknown } | null)?.simbolo)
      .filter((t): t is string => typeof t === "string" && TICKER.test(t) && !EXCLUIDOS.includes(t));
    if (!tickers.length) throw new FallaIol("vacio", r.datos);
    this.#tickers = [...new Set(tickers)];
    this.#panel = JSON.stringify(r.dato);
  }

  /** null = IOL no tiene esa serie. */
  async #serie(sesion: SesionIol, ticker: string, ajuste: Ajuste, desde: string, espera: number): Promise<Serie | null> {
    const consulta: Consulta = { tipo: "serie", ticker, desde, hasta: this.#hasta, ajuste };
    try {
      const r = await sesion.bajar(consulta, espera);
      if (r === null || r.dato === null || (Array.isArray(r.dato) && !r.dato.length)) return null;
      const { filas, validas } = unaPorRueda(Array.isArray(r.dato) ? r.dato : []);
      if (!filas.length) throw new FallaIol("forma", r.datos);
      return { texto: JSON.stringify(filas), validas, recibidas: (r.dato as unknown[]).length };
    } catch (e) {
      throw comoFalla(e, consulta);
    }
  }

  async #tresAnios(sesion: SesionIol, avisar: () => void, pausaMs: number) {
    const fallidas: string[] = [];
    let seguidas = 0, ultima: FallaIol | null = null;
    for (const ticker of this.#tickers) {
      if (this.#vistos.has(ticker)) continue;
      await sesion.pausa(pausaMs);
      let falla: FallaIol | null = null, serie: Serie | null = null;
      for (const ajuste of AJUSTES) this.#fallas.delete(`corta/${ticker}/${ajuste}`);
      for (const ajuste of AJUSTES) {
        const clave = `${ticker}/${ajuste}`;
        try {
          serie = await this.#serie(sesion, ticker, ajuste, this.#desde, 20_000);
        } catch (e) {
          falla = comoFalla(e);
          if (falla.deToken || falla.motivo === "sin-red" || falla.motivo === "limite") throw falla;
          this.#fallas.set(`corta/${clave}`, falla);
        }
        if (serie) { this.#cortas.set(clave, serie); break; }
      }
      if (falla && !serie) {
        // Una empresa suelta se anota y se sigue. Varias seguidas son un problema de IOL o nuestro: se frena y se reintentan.
        ultima = falla;
        if (++seguidas === SEGUIDAS) throw falla;
        fallidas.push(ticker);
      } else {
        seguidas = 0;
        this.#vistos.add(ticker);
      }
      avisar();
    }
    if (!this.hayPrecios) { this.#vistos.clear(); throw ultima ?? new FallaIol("vacio"); }
    for (const t of fallidas) this.#vistos.add(t);
  }

  /** Primero la del papel de sondeo. */
  #orden() { return this.#tickers.toSorted((a, b) => Number(b === LARGA.sondeo) - Number(a === LARGA.sondeo)); }
  #claves() { return AJUSTES.flatMap((ajuste) => this.#orden().map((t) => `${t}/${ajuste}`)); }
  #alcanza() { return (this.#largas.get(`${this.#orden()[0]}/ajustada`)?.validas ?? 0) >= LARGA.ruedas; }

  /** Las ajustadas, si la de sondeo llega al mínimo, se pidieron todas y no falló más de la mitad. */
  #paraSeisMeses(): Record<string, string> | null {
    const claves = this.#orden().map((t) => `${t}/ajustada`), fallidas = claves.filter((k) => this.#fallas.has(`larga/${k}`)).length;
    if (!this.#alcanza() || fallidas * 2 > claves.length || !claves.every((k) => this.#largas.has(k) || this.#fallas.has(`larga/${k}`))) return null;
    return Object.fromEntries(claves.flatMap((k) => { const s = this.#largas.get(k); return s ? [[k, s.texto]] : []; }));
  }

  /**
   * Una consulta que falla se anota y se sigue con las demás; solo se corta sin token o si IOL deja
   * de contestar. Para el informe pide primero la de un papel y, si no alcanza, no baja el resto.
   */
  async #historia(sesion: SesionIol, avisar: () => void, pausaMs: number) {
    let seguidas = 0;
    for (const clave of this.#claves().filter((k) => this.#todo || k.endsWith("/ajustada"))) {
      if (!this.#largas.has(clave)) {
        const [ticker, ajuste] = clave.split("/") as [string, Ajuste];
        await sesion.pausa(pausaMs * (seguidas ? 10 : 1));
        this.#fallas.delete(`larga/${clave}`);
        try {
          this.#largas.set(clave, await this.#serie(sesion, ticker, ajuste, this.#desdeLarga, 40_000));
          seguidas = 0;
        } catch (e) {
          const f = comoFalla(e);
          if (f.deToken) throw f;
          this.#fallas.set(`larga/${clave}`, f);
          seguidas = ["sin-red", "demora", "limite"].includes(f.motivo) ? seguidas + 1 : 0;
          if (seguidas === SEGUIDAS) throw f;
        }
      }
      if (!this.#todo) {
        if (!this.#largasHechas && !this.#alcanza()) return;
        this.#largasHechas++;
      }
      avisar();
    }
  }
}
