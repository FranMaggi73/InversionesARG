/**
 * Lectura de cotizaciones en InvertirOnline con un token que pega la persona.
 *
 * El token vive en un campo privado de SesionIol, en memoria. Solo sale en la cabecera
 * Authorization de las dos consultas de `direccion`: ninguna opera ni lee la cuenta.
 */
const ORIGEN = "https://api.invertironline.com", MINUTO = 60_000;
export const DURACION_MS = 15 * MINUTO;
const EMPRESAS = 20, ANIOS_DIAS = 3 * 365, PAUSA_MS = 500, MAXIMO_RESPUESTA = 5_000_000;
/** Historia aparte para el plazo de 6 meses, con los mismos valores que config.py y fetch_long_history(). */
export const LARGA = { dias: 3650, ruedas: 2016, sondeo: "GGAL" };
const MAXIMO_LARGA = 40_000_000;
/** Los que config.py excluye por datos dudosos: no hace falta bajarlos. */
export const EXCLUIDOS = ["BMA", "ECOG", "COME", "BYMA"];

export type Ajuste = "ajustada" | "sinAjustar";
export type Consulta = { tipo: "panel" } | { tipo: "serie"; ticker: string; desde: string; hasta: string; ajuste: Ajuste };
export type Motivo = "vencido" | "rechazado" | "olvidado" | "sin-red" | "limite" | "respuesta";
/** Lleva solo el motivo: nunca la respuesta, la cabecera ni el token. */
export class FallaIol extends Error {
  readonly motivo: Motivo;
  constructor(motivo: Motivo) { super(motivo); this.motivo = motivo; }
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

  /** Texto JSON de la respuesta, o null si IOL no tiene ese dato. */
  async bajar(c: Consulta, espera = 20_000, reintento = true): Promise<string | null> {
    const url = direccion(c), token = this.#exigir();
    let estado: number, texto: string;
    try {
      const r = await fetch(url, {
        method: "GET", headers: { Authorization: `Bearer ${token}` }, credentials: "omit", referrerPolicy: "no-referrer",
        redirect: "error", cache: "no-store", signal: AbortSignal.any([this.#corte.signal, AbortSignal.timeout(espera)]),
      });
      estado = r.status;
      texto = r.ok ? await r.text() : "";
    } catch {
      this.#exigir();
      throw new FallaIol("sin-red");
    }
    this.#exigir();
    if (estado === 401 || estado === 403) {
      this.olvidar(this.#funciono ? "vencido" : "rechazado");
      this.#exigir();
    }
    if (estado === 429) throw new FallaIol("limite");
    if (estado >= 500 && reintento) {
      await this.pausa(PAUSA_MS * 2);
      return this.bajar(c, espera, false);
    }
    if (estado !== 200) return null;
    this.#funciono = true;
    if (texto.length > MAXIMO_RESPUESTA) throw new FallaIol("respuesta");
    try { JSON.parse(texto); } catch { throw new FallaIol("respuesta"); }
    return texto;
  }
}

/** Lo que recibe Python: respuestas de precios tal como llegaron, sin token. */
export interface Bajado { panel: string; series: Record<string, string>; /** Solo si alcanza para 6 meses. */ largas?: Record<string, string> }

const dia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const contarRuedas = (filas: unknown[]) => new Set(filas.map((x) => String((x as { fechaHora?: unknown } | null)?.fechaHora).slice(0, 10))).size;

/** Lo que se guarda en la PC: respuestas de precios y nada que identifique a la persona. */
export interface Archivo {
  formato: "precios-iol"; version: 1; bajado_en: string; completo: boolean; panel: unknown;
  series: { ticker: string; ajuste: Ajuste; desde: string; hasta: string; filas: unknown[] }[];
}

/** Descarga que se puede cortar y seguir con otro token sin repetir lo que ya bajó. */
export class Descarga {
  #panel: string | null = null;
  #tickers: string[] = [];
  readonly #series: Record<string, string> = {};
  readonly #vistos = new Set<string>();
  /** Todo lo pedido a diez años, sirva o no para el informe. null = IOL no lo tiene. */
  readonly #pedidas = new Map<string, string | null>();
  /** null = todavía no se intentó; false = no alcanza o no se pudo. */
  #largas: Record<string, string> | false | null = null;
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
  /** Empresas con historia larga ya pedida; 0 mientras no se sepa si alcanza. */
  get largasHechas() { return this.#largasHechas; }
  /** La historia de diez años de todas las empresas, ajustada y sin ajustar, para estudiarla. */
  get todo() { return this.#todo; }
  get historias() { return { hechas: this.#claves().filter((k) => this.#pedidas.has(k)).length, total: this.total * 2 }; }
  get completa() { const { hechas, total } = this.historias; return total > 0 && hechas === total; }
  pedirTodo(si: boolean) { this.#todo = si; }

  /** Con los precios de tres años ya se puede entrenar, aunque la historia larga no haya llegado. */
  get resultado(): Bajado | null {
    if (this.#panel === null || this.hechas < this.total) return null;
    return { panel: this.#panel, series: this.#series, ...(this.#largas && { largas: this.#largas }) };
  }

  /** Lo bajado hasta ahora, aunque falte una parte. null si no hay ningún precio. */
  archivo(): Archivo | null {
    if (this.#panel === null || !this.hechas) return null;
    const una = (clave: string, texto: string, desde: string) => {
      const [ticker, ajuste] = clave.split("/") as [string, Ajuste];
      return { ticker, ajuste, desde, hasta: this.#hasta, filas: JSON.parse(texto) as unknown[] };
    };
    return { formato: "precios-iol", version: 1, bajado_en: this.#inicio.toISOString(), completo: this.resultado !== null && (!this.#todo || this.completa), panel: JSON.parse(this.#panel),
      series: [...Object.entries(this.#series).map(([k, t]) => una(k, t, this.#desde)), ...[...this.#pedidas].flatMap(([k, t]) => t === null ? [] : [una(k, t, this.#desdeLarga)])] };
  }
  get nombreArchivo() { return `precios-iol-${this.#hasta}.json`; }

  async seguir(sesion: SesionIol, avisar: () => void, pausaMs = PAUSA_MS) {
    if (this.#panel === null) {
      const texto = await sesion.bajar({ tipo: "panel" });
      const titulos: unknown = texto === null ? null : (JSON.parse(texto) as { titulos?: unknown } | null)?.titulos;
      if (!Array.isArray(titulos)) throw new FallaIol("respuesta");
      const tickers = titulos.slice(0, EMPRESAS).map((t) => (t as { simbolo?: unknown } | null)?.simbolo)
        .filter((t): t is string => typeof t === "string" && TICKER.test(t) && !EXCLUIDOS.includes(t));
      if (!tickers.length) throw new FallaIol("respuesta");
      this.#tickers = [...new Set(tickers)];
      this.#panel = texto;
      avisar();
    }
    for (const ticker of this.#tickers) {
      if (this.#vistos.has(ticker)) continue;
      await sesion.pausa(pausaMs);
      for (const ajuste of ["ajustada", "sinAjustar"] as const) {
        const texto = await sesion.bajar({ tipo: "serie", ticker, desde: this.#desde, hasta: this.#hasta, ajuste });
        const filas: unknown = texto === null ? null : JSON.parse(texto);
        if (!Array.isArray(filas) || !filas.length) continue;
        this.#series[`${ticker}/${ajuste}`] = texto!;
        break;
      }
      this.#vistos.add(ticker);
      avisar();
    }
    if (this.#todo) {
      // Acá sí se avisa si el token vence: con otro se sigue desde la que falta.
      for (const clave of this.#claves()) { await this.#larga(sesion, clave, pausaMs); avisar(); }
      if (!this.#largas) this.#largas = this.#paraSeisMeses();
      return;
    }
    if (this.#largas !== null) return;
    try {
      this.#largas = await this.#bajarLargas(sesion, avisar, pausaMs);
    } catch (e) {
      // El informe sale igual, sin el plazo de 6 meses. Solo se corta si la persona borró el token.
      if (!(e instanceof FallaIol) || e.motivo === "olvidado") throw e;
      this.#largas = false;
    } finally {
      this.#largasHechas = 0;
    }
  }

  /** Primero la del papel de sondeo. */
  #orden() { return this.#tickers.toSorted((a, b) => Number(b === LARGA.sondeo) - Number(a === LARGA.sondeo)); }
  #claves() { return (["ajustada", "sinAjustar"] as const).flatMap((ajuste) => this.#orden().map((t) => `${t}/${ajuste}`)); }

  async #larga(sesion: SesionIol, clave: string, pausaMs: number): Promise<string | null> {
    const ya = this.#pedidas.get(clave);
    if (ya !== undefined) return ya;
    const [ticker, ajuste] = clave.split("/") as [string, Ajuste];
    await sesion.pausa(pausaMs);
    const texto = await sesion.bajar({ tipo: "serie", ticker, desde: this.#desdeLarga, hasta: this.#hasta, ajuste }, 40_000);
    const filas: unknown = texto === null ? null : JSON.parse(texto), r = Array.isArray(filas) && filas.length ? texto : null;
    this.#pedidas.set(clave, r);
    return r;
  }

  /** Las ajustadas ya bajadas, si la de sondeo llega al mínimo de ruedas. */
  #paraSeisMeses(): Record<string, string> | false {
    const claves = this.#orden().map((t) => `${t}/ajustada`), primera = this.#pedidas.get(claves[0]!);
    if (!primera || contarRuedas(JSON.parse(primera) as unknown[]) < LARGA.ruedas) return false;
    const hay = claves.flatMap((k) => { const t = this.#pedidas.get(k); return t ? [[k, t] as const] : []; });
    return hay.reduce((s, [, t]) => s + t.length, 0) > MAXIMO_LARGA ? false : Object.fromEntries(hay);
  }

  /** Pide primero la de un papel; si no llega al mínimo de ruedas, no baja el resto. */
  async #bajarLargas(sesion: SesionIol, avisar: () => void, pausaMs: number) {
    for (const ticker of this.#orden()) {
      await this.#larga(sesion, `${ticker}/ajustada`, pausaMs);
      if (!this.#largasHechas && !this.#paraSeisMeses()) return false;
      this.#largasHechas++;
      avisar();
    }
    return this.#paraSeisMeses();
  }
}
