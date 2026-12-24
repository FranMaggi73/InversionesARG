const ZONA = "America/Argentina/Buenos_Aires";
const num = (d: number) => new Intl.NumberFormat("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d });
const n0 = num(0), n1 = num(1), n2 = num(2), n3 = new Intl.NumberFormat("es-AR", { maximumSignificantDigits: 3 }), nMillones = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const fFecha = new Intl.DateTimeFormat("es-AR", { timeZone: ZONA, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fDia = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, dateStyle: "short" });

export const entero = (v: number) => n0.format(v);
export const pesos = (v: number) => `$\u00a0${n2.format(v)}`;
/** Plata aproximada, con tres cifras: más detalle daría una precisión que estas cuentas no tienen. Desde un millón, siempre en millones y con un decimal como mucho. */
export const plata = (v: number) => {
  const r = Number(v.toPrecision(3));
  if (r < 1e6) return `$\u00a0${n3.format(r)}`;
  const m = Math.round(r / 1e5) / 10;
  return `$\u00a0${nMillones.format(m)}\u00a0${m === 1 ? "millón" : "millones"}`;
};
/** El monto tal como se escribió. */
export const monto = (v: number) => (v >= 1e7 && v % 1e5 === 0 ? `$\u00a0${new Intl.NumberFormat("es-AR").format(v / 1e6)}\u00a0millones` : `$\u00a0${n0.format(v)}`);
const conMenos = (v: number, t: string) => `${v < 0 && /[1-9]/.test(t) ? "−" : ""}${t}`;
export const pct = (v: number) => `${conMenos(v, n1.format(Math.abs(v)))}\u00a0%`;
export const puntos = (v: number) => conMenos(v, n1.format(Math.abs(v)));

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const nombreMes = (n: number) => MESES[n - 1]!;
/** "2018-01-02" → "enero de 2018" */
export const mes = (iso: string) => `${nombreMes(Number(iso.slice(5, 7)))} de ${iso.slice(0, 4)}`;
/** "2026-01-14" → "14/01/2026", sin pasar por zonas horarias. */
export const dia = (iso: string) => iso.split("-").reverse().join("/");
export const fechaHora = (iso: string) => fFecha.format(Date.parse(iso));
/** "24/12/2026 a las 17:59", en hora argentina. */
export const momento = (hora: number) => fFecha.format(hora).replace(", ", " a las ");

/** Tiempo entre dos fechas, como se dice hablando: "3 años y 5 meses". */
export function lapso(desde: string, hasta: string): string {
  const [a, b] = [desde, hasta].map((x) => x.split("-").map(Number) as [number, number, number]) as [[number, number, number], [number, number, number]];
  const meses = (b[0] - a[0]) * 12 + b[1] - a[1] - (b[2] < a[2] ? 1 : 0), anios = Math.floor(meses / 12), resto = meses % 12;
  if (meses < 1) { const d = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000); return `${d} ${d === 1 ? "día" : "días"}`; }
  return [anios && `${anios} ${anios === 1 ? "año" : "años"}`, resto && `${resto} ${resto === 1 ? "mes" : "meses"}`].filter(Boolean).join(" y ");
}
/** El día de hoy en la Argentina, AAAA-MM-DD. */
export const hoyAca = (ahora = Date.now()) => fDia.format(ahora);
/** Días de calendario (hora argentina) entre una fecha AAAA-MM-DD y ahora. */
export const diasDesde = (iso: string, ahora = Date.now()) => Math.max(0, Math.round((Date.parse(hoyAca(ahora)) - Date.parse(iso)) / 86_400_000));

/** Con más días que estos se avisa que los precios son viejos: un feriado largo no llega. */
const VIEJO = 7;
export const esViejo = (iso: string) => diasDesde(iso) > VIEJO;
/** Para que un precio de hace meses no pase por el de hoy. Vacío si es de estos días. */
export const avisoViejo = (iso: string) => (esViejo(iso) ? `Estos precios son del ${dia(iso)}, hace ${lapso(iso, hoyAca())}. Donde dice «hoy», es ese día.` : "");

export const MONTO_INICIAL = 100_000, MONTO_MAXIMO = 1_000_000_000, MONTO_MINIMO = 100;
/** Lee "100.000", "$ 100000" o "100000,50". null si no hay un número. */
export function leerMonto(t: string): number | null {
  const limpio = t.replace(/[$\s\u00a0]/g, "").replace(/[.,]\d{1,2}$/, "").replace(/[.,]/g, "");
  return /^\d+$/.test(limpio) ? Number(limpio) : null;
}
