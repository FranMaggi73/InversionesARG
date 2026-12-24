const ZONA = "America/Argentina/Buenos_Aires";
const num = (d: number) => new Intl.NumberFormat("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d });
const n0 = num(0), n1 = num(1), n2 = num(2);
const fFecha = new Intl.DateTimeFormat("es-AR", { timeZone: ZONA, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fDia = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, dateStyle: "short" });

export const SIN_DATO = "sin dato";
export const entero = (v: number) => n0.format(v);
export const decimal = (v: number | null) => (v === null ? SIN_DATO : conMenos(v, n2.format(Math.abs(v))));
/** Sin decimales si es entero; para marcas de escala. */
export const decimalCorto = (v: number) => conMenos(v, Number.isInteger(v) ? n0.format(Math.abs(v)) : n1.format(Math.abs(v)));
/** Los precios altos no necesitan centavos. */
export const pesosCortos = (v: number) => (v >= 1000 ? `$\u00a0${n0.format(v)}` : pesos(v));
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const mes = (iso: string) => `${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
export const pesos = (v: number) => `$\u00a0${n2.format(v)}`;
const conMenos = (v: number, t: string, signo = false) => `${!/[1-9]/.test(t) ? "" : v < 0 ? "−" : signo ? "+" : ""}${t}`;

export const pct = (v: number | null, signo = true) => (v === null ? SIN_DATO : `${conMenos(v, n1.format(Math.abs(v)), signo)}\u00a0%`);
export const puntos = (v: number, signo = true) => conMenos(v, n1.format(Math.abs(v)), signo);

export const fechaHora = (iso: string) => fFecha.format(Date.parse(iso));
/** "2026-01-14" → "14/01/2026", sin pasar por zonas horarias. */
export const dia = (iso: string) => iso.split("-").reverse().join("/");

/** Días de calendario (hora argentina) entre una fecha AAAA-MM-DD y ahora. */
export const diasDesde = (iso: string, ahora = Date.now()) =>
  Math.max(0, Math.round((Date.parse(fDia.format(ahora)) - Date.parse(iso)) / 86_400_000));
export const haceDias = (n: number) => (n === 0 ? "hoy" : n === 1 ? "ayer" : `hace ${n0.format(n)} días`);
