/** El apartado de las letras del Tesoro: cuánto cobro, qué día, y qué puede salir mal. */
import "./estilo.css";
import { banda, barra, boton, esperando, h, plegable, tabla } from "../dom.ts";
import * as f from "../formato.ts";
import { CONDICIONES, LICITACIONES, REVISADAS, type Condicion } from "./condiciones.ts";
import URL_COPIA from "./copia/letras.json?url&no-inline";
import { cobro, diasEntre, empate, interesMensual, pagoFinal, precioCon, seCompra, unPlazoFijo, venta } from "./cuentas.ts";
import { bajarCopia, guardados, pedir, vieja, type Datos } from "./precios.ts";
import { irA } from "../rutas.ts";

export const COMISION_INICIAL = 0.5, COMISION_MAXIMA = 5;
const FUENTE = "https://data912.com", NORMAS = "https://www.argentina.gob.ar/normativa/nacional/";
const enPesos = (v: number) => `$\u00a0${f.entero(v)}`;
/** "2027-01-29" → "29 de enero de 2027" */
const largo = (iso: string) => `${Number(iso.slice(8))} de ${f.mes(iso)}`;
const enlace = (url: string, texto: string) => h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, texto);
const lista = new Intl.ListFormat("es-AR"), dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

const tasaTexto = (v: number) => `${v.toLocaleString("es-AR", { maximumFractionDigits: 2 })}\u00a0%`;

/** Reemplaza el contenido, sin lo que no corresponde mostrar. */
const poner = (e: HTMLElement, ...hijos: (Node | false | null)[]) => e.replaceChildren(...hijos.filter((x) => !!x));
/** Lee "0,5", "0.5 %" o "1". null si no es un número. */
export function leerComision(t: string): number | null {
  const x = t.replace(/[%\s\u00a0]/g, "").replace(",", ".");
  return /^(\d+(\.\d*)?|\.\d+)$/.test(x) ? Number(x) : null;
}
/** La letra contra el plazo fijo, en plata. Menos de $ 1 cada $ 1.000 es casi lo mismo. */
export function comparar(monto: number, letra: number, plazo: number): string {
  const d = plazo - letra;
  return Math.abs(d) < monto / 1000 ? "casi lo mismo" : `${enPesos(Math.abs(d))} ${d > 0 ? "más" : "menos"}`;
}
/** Con cuál abre: la primera que vence a 30 días o más, lo mismo que dura el plazo fijo más corto. No mira cuánto paga. */
export const inicial = (vigentes: Condicion[], hoy: string) => vigentes.find((c) => diasEntre(hoy, c.vence) >= 30) ?? vigentes.at(-1)!;

const RIESGOS = () => h("section", { class: "seccion ancho", "aria-labelledby": "t-letras-riesgo" },
  h("h2", { id: "t-letras-riesgo" }, h("span", { class: "pregunta" }, "¿Qué puede salir mal?"), " Que el Estado pague tarde o cambie las reglas. Ya pasó."),
  h("ol", { class: "letras-antes" },
    h("li", {}, h("h3", {}, "Agosto de 2019: las letras"), h("p", {}, "Un decreto postergó los pagos de las letras del Tesoro. El día prometido pagó 15 %, a los 90 días otro 25 % y el resto a los 180. En algunas letras en pesos, todo el resto fue a los 90."),
      h("p", {}, "Las personas que ya las tenían el 31 de julio y no las vendieron cobraron en fecha. A la mayoría de los que compraron después, y a las empresas, les tocó esperar."),
      h("p", { class: "nota" }, enlace(`${NORMAS}norma-327357/actualizacion`, "Decreto 596/2019"), ", publicado el 29/08/2019.")),
    h("li", {}, h("h3", {}, "Febrero de 2020: un bono"), h("p", {}, "Otro decreto postergó hasta el 30 de septiembre el pago de un bono atado al dólar, y en ese tiempo no sumó intereses."),
      h("p", {}, "Cobraron en fecha las personas que lo tenían desde el 20 de diciembre de 2019, hasta US$\u00a020.000 cada una."),
      h("p", { class: "nota" }, enlace(`${NORMAS}norma-334379/texto`, "Decreto 141/2020"), ", publicado el 12/02/2020."))),
  h("p", { class: "aviso" }, h("strong", {}, "Si vuelve a pasar, podés cobrar más tarde o menos. "), "Nadie asegura que a las personas las vuelvan a dejar afuera."),
  h("p", { class: "letras-texto" }, "El plazo fijo tiene otro riesgo: que cierre el banco. Para eso hay un ", enlace("https://www.sedesa.com.ar/wp-content/uploads/2026/03/A8407.pdf", "seguro de hasta $\u00a050 millones por persona"), ", desde el 01/04/2026. Las letras no tienen ese seguro."));

function armar(raiz: HTMLElement, copia: Datos) {
  let datos = guardados() ?? copia, motivo: string | undefined, buscando = false, monto = f.MONTO_INICIAL, comision = COMISION_INICIAL, codigo = "";
  const campoMonto = h("input", { id: "letras-monto", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: 20, value: f.entero(monto), "aria-describedby": "letras-error" }) as HTMLInputElement;
  const campoComision = h("input", { id: "letras-comision", type: "text", inputmode: "decimal", autocomplete: "off", maxlength: 6, value: "0,5", "aria-describedby": "letras-error letras-ejemplo" }) as HTMLInputElement;
  const elegida = h("select", { id: "letras-cual" }) as HTMLSelectElement, error = h("p", { id: "letras-error", class: "error", role: "status" });
  const formulario = h("form", { class: "letras-elegir", autocomplete: "off" },
    h("div", { class: "campo" }, h("label", { for: "letras-monto" }, "Pongo"), h("div", { class: "con-signo" }, h("span", { "aria-hidden": "true" }, "$"), campoMonto)),
    h("div", { class: "campo letras-comision" }, h("label", { for: "letras-comision" }, "con una comisión de"), h("div", {}, campoComision, h("span", { "aria-hidden": "true" }, "%"))),
    h("div", { class: "campo" }, h("label", { for: "letras-cual" }, "en la letra que vence el"), elegida), error,
    h("p", { id: "letras-ejemplo", class: "nota" }, "La comisión es un ejemplo. Poné la que te cobra tu banco o tu bróker."));
  const titular = h("h1", { "aria-live": "polite" }), respuesta = h("div", {}), estado = h("p", { class: "nota estado", role: "status" }), detalle = h("div", {});
  const antes = h("div", {}), inflacion = h("div", {}), tInflacion = h("h2", { id: "t-letras-inflacion" }), otras = h("div", {});

  const vigentes = () => CONDICIONES.filter((c) => datos.precios[c.codigo] && seCompra(f.hoyAca(), c.vence)).sort((a, b) => (a.vence < b.vence ? -1 : 1));
  /** Todo lo que se dice de una letra sale de acá. */
  function cuenta(c: Condicion) {
    const { precio, negociada } = datos.precios[c.codigo]!, pago = pagoFinal(c), d = diasEntre(datos.dia, c.vence), cobra = cobro(monto, precio, pago, comision);
    return { precio, negociada, pago, d, cobra, sinComision: cobro(monto, precio, pago, 0), plazo: datos.tasa && unPlazoFijo(monto, datos.tasa.valor, d) };
  }

  function pintar() {
    const hay = vigentes();
    if (!hay.length) {
      raiz.replaceChildren(h("div", { class: "portada ancho" }, h("h1", {}, "No tenemos precios de letras que sigan en venta."),
        banda("mal", h("p", {}, buscando ? "Buscando precios nuevos…" : `Los últimos son del ${f.dia(datos.dia)}${motivo ? `, y data912 ${motivo}` : ""}.`), !buscando && boton("Probar de nuevo", traer))), RIESGOS());
      return;
    }
    if (!raiz.contains(titular)) raiz.replaceChildren(...paginas);
    const c = hay.find((x) => x.codigo === codigo) ?? inicial(hay, f.hoyAca());
    codigo = c.codigo;
    if ([...elegida.options].map((o) => o.value).join() !== hay.map((x) => x.codigo).join()) elegida.replaceChildren(...hay.map((x) => new Option(`${largo(x.vence)} (${x.codigo})`, x.codigo)));
    elegida.value = codigo;

    const x = cuenta(c), gana = x.cobra - monto, comisionPesos = x.sinComision - x.cobra, ganaSin = x.sinComision - monto;
    titular.replaceChildren(h("span", {}, `Si ponés ${f.monto(monto)} en esta letra,`), h("span", { class: "b" }, `cobrás ${enPesos(x.cobra)}`), h("span", {}, `el ${largo(c.vence)}.`));
    const tope = Math.max(gana, (x.plazo ?? monto) - monto, 1);
    poner(respuesta,
      h("p", { class: "bajada" }, !buscando && f.diasDesde(datos.dia) > 0 ? h("strong", {}, `Con los precios del ${f.dia(datos.dia)}, que no son de hoy. `) : null, gana < 0 ? `Es menos de lo que ponés: perderías ${enPesos(-gana)}, porque la comisión y el precio se comen el interés. ` : `Es tu plata más ${enPesos(gana)}, en ${dias(x.d)}. `,
        x.plazo ? `Un plazo fijo por los mismos días te daría ${comparar(monto, x.cobra, x.plazo)}.` : "No pudimos traer la tasa del plazo fijo para comparar."),
      h("p", { class: "guia" }, "Las barras muestran solo lo que se suma a tu plata."),
      h("div", { class: "barras" }, barra("accion", "Letra, ya descontada la comisión: cobrás", enPesos(x.cobra), Math.max(0, gana) / tope), x.plazo !== null && barra("plazo", "Plazo fijo por los mismos días: cobrás", enPesos(x.plazo), (x.plazo - monto) / tope)),
      comision > 0 && h("p", { class: "aviso" }, h("strong", {}, `La comisión se lleva ${enPesos(comisionPesos)}`), ganaSin > 0 ? ` de los ${enPesos(ganaSin)} que ganarías sin ella. ` : ". ", "Se paga entera aunque la letra dure pocos días: cuanto más corta, más pesa."),
      ...(x.plazo && x.d < 30 ? [h("p", { class: "letras-texto" }, "No hay plazos fijos comunes de menos de 30 días: en este caso es solo para comparar.")] : []),
      h("p", { class: "letras-texto" }, "Una letra es plata que le prestás al Estado. Cuando vence, te la devuelve con los intereses, todo junto. Si la comprás a este precio y el Estado cumple, cobrás eso."));

    const tarde = motivo ? [h("strong", {}, ` No pudimos traer los más nuevos: data912 ${motivo}. La cuenta es con los precios de ese día. `), boton("Probar de nuevo", traer, "enlace")] : [];
    estado.replaceChildren(`Precio que informaba `, enlace(FUENTE, "data912.com"), ` el ${f.momento(datos.hora)}. No es una fuente oficial, y puede ser de ese día o del último día de bolsa.`,
      x.negociada ? "" : ` Esta letra no figura con operaciones: su precio puede ser más viejo.`, ...(buscando ? [" Buscando si hay más nuevos…"] : tarde), !buscando && f.diasDesde(datos.dia) > 7 ? ` Ojo: tienen ${dias(f.diasDesde(datos.dia))}.` : "");
    const masCaro = cobro(monto, x.precio * 1.005, x.pago, comision);
    detalle.replaceChildren(plegable("Cómo hicimos la cuenta", h("ul", { class: "puntos" },
      h("li", {}, `${c.codigo} es el código para encontrarla. Por cada $\u00a0100 de letra se pagaban ${f.pesos(x.precio)} y al final se cobran ${f.pesos(x.pago)}.`),
      h("li", {}, `Ese pago final sale de las condiciones oficiales: ${tasaTexto(c.tem)} por mes, que se acumula desde el ${f.dia(c.emision)}, con meses de 30 días. Están en `, enlace(c.llamado, "las condiciones"), " y en ", enlace(c.resultado, `el resultado del ${f.dia(c.publicada)}`), "."),
      h("li", {}, `Usamos el precio de la última operación. El tuyo puede ser otro: si pagás 0,5\u00a0% más, cobrás ${enPesos(masCaro)}.`),
      h("li", {}, "La comisión se descuenta al comprar. Algunos lugares también cobran cuando la letra vence. No contamos impuestos."),
      datos.tasa && h("li", {}, `El plazo fijo es uno solo, por ${dias(x.d)}, a ${tasaTexto(datos.tasa.valor)} anual: el promedio que los bancos les pagaban a las personas el ${f.dia(datos.tasa.fecha)}, según el Banco Central. Junta plazos de distinta duración, y cada banco paga distinto.`),
      h("li", {}, "La página abre con la primera letra que vence dentro de 30 días o más. No mira cuál paga más."))));

    const i = interesMensual(x.precio, x.pago, datos.dia, c.vence), [sube, baja] = [0.01, -0.01].map((k) => venta(monto, x.precio, precioCon(i + k, x.pago, datos.dia, c.vence), comision)) as [number, number];
    antes.replaceChildren(
      h("p", { class: "bajada" }, "Hay que venderla en la bolsa, al precio de ese momento, y pagar comisión otra vez. Si los que compran letras empiezan a pedir más interés, la tuya vale menos. Podés recibir menos de lo que pusiste."),
      h("p", { class: "guia" }, `Un ejemplo: ponés ${f.monto(monto)}, el interés cambia y la vendés enseguida.`),
      h("div", { class: "pares letras-venta" }, medida("Si piden 1 punto más por mes, te quedan", sube), medida("Si piden 1 punto menos por mes, te quedan", baja)),
      h("p", { class: "letras-texto" }, "No es un pronóstico: puede cambiar más, menos o nada. Cuanto más falta para que venza, más se mueve el precio. También puede costar encontrar quién la compre."));

    const e = empate(monto, x.cobra, x.d), u = datos.ultimaInflacion;
    poner(inflacion,
      h("p", { class: "bajada" }, e.total > 0 ? `La letra paga los mismos pesos aumente lo que aumente todo. Con esta empatás si, hasta el ${f.dia(c.vence)}, los precios suben ${f.pct(e.total * 100)} en total${x.d >= 45 ? `, cerca de ${f.pct(e.mensual * 100)} por mes` : ""}. Si suben más, vas a poder comprar menos que hoy.`
        : "Con esta comisión cobrás menos pesos de los que ponés: pierde contra cualquier inflación."),
      u && h("p", { class: "letras-texto" }, `La última inflación mensual que informa el Banco Central es ${f.pct(u.valor)}, la de ${f.mes(u.fecha)}. Es la que ya pasó: no dice cuál va a ser la próxima.`));

    const filas = hay.map((y) => { const z = cuenta(y); return [`${f.dia(y.vence)} · ${y.codigo}`, dias(z.d), enPesos(z.cobra), z.plazo ? enPesos(z.plazo) : "sin dato"]; });
    const tipos = ([["Ajustadas por la inflación", datos.inflacion, "pagan según cuánto suban los precios"], ["Atadas al dólar oficial", datos.dolar, "pagan en pesos, según cuánto valga el dólar ese día"], ["De interés variable", datos.variable, "pagan según una tasa de los bancos que cambia todos los días"]] as const).filter(([, l]) => l.length);
    otras.replaceChildren(
      h("p", { class: "bajada" }, `Lo que cobrarías con ${f.monto(monto)} en cada una, por orden de vencimiento.`),
      h("div", { class: "letras-tabla" }, tabla("Letras de monto fijo, por fecha de vencimiento", ["Vence", "Dura", "Letra", "Plazo fijo"], filas)),
      h("p", { class: "nota" }, "Con la comisión ya descontada en las letras. Las que empiezan con T se llaman bonos, pero funcionan igual: un solo pago al final."),
      h("p", { class: "aviso" }, h("strong", {}, datos.nuevas.length ? `Hay ${datos.nuevas.length === 1 ? "una letra que esta página todavía no conoce" : "letras que esta página todavía no conoce"}: ${lista.format(datos.nuevas)}. ` : "El Tesoro saca letras nuevas cada pocas semanas. "),
        `${datos.nuevas.length ? "Nos falta cargar sus condiciones oficiales, así que no decimos cuánto pagan. " : "Si aparece una que no conocemos, la nombramos acá sin decir cuánto paga. "}Las que ves se revisaron el ${f.dia(REVISADAS)} contra `, enlace(LICITACIONES, "las páginas del Tesoro"), "."),
      ...(datos.sinPrecio.length ? [h("p", { class: "letras-texto" }, `Sin un precio en el que podamos confiar: ${lista.format(datos.sinPrecio)}.`)] : []),
      h("div", { class: "detalles" }, plegable("Las que no tienen un monto fijo", h("p", {}, "También se compran en la bolsa, pero nadie puede decirte hoy cuántos pesos vas a cobrar. Por eso no hacemos la cuenta."),
        h("ul", { class: "puntos" }, ...tipos.map(([n, l, que]) => h("li", {}, h("strong", {}, `${n}: `), `${que}. Códigos: ${lista.format(l)}.`)), datos.otras.length > 0 && h("li", {}, h("strong", {}, "Sin confirmar: "), `la misma lista de precios trae otros códigos que no verificamos: ${lista.format(datos.otras)}.`)))));
  }
  const medida = (texto: string, v: number) => h("div", { class: "medida" }, h("p", {}, texto), h("b", {}, enPesos(v)), h("p", { class: "vuelta" }, v < monto ? `${enPesos(monto - v)} menos de lo que pusiste` : `${enPesos(v - monto)} más de lo que pusiste`));

  const paginas = [h("section", { class: "portada ancho", "aria-label": "Cuánto cobro" }, h("div", { class: "letras-entrada" }, titular, formulario), respuesta, estado, h("div", { class: "detalles" }, detalle)),
    h("section", { class: "seccion ancho", "aria-labelledby": "t-letras-antes" }, h("h2", { id: "t-letras-antes" }, h("span", { class: "pregunta" }, "¿Y si necesito la plata antes?"), " Podés venderla, pero nadie sabe a cuánto."), antes),
    h("section", { class: "seccion ancho", "aria-labelledby": "t-letras-inflacion" }, tInflacion, inflacion), RIESGOS(),
    h("section", { class: "seccion ancho", "aria-labelledby": "t-letras-otras" }, h("h2", { id: "t-letras-otras" }, h("span", { class: "pregunta" }, "¿Qué otras letras hay?"), " Estas pagan un monto que se conoce desde hoy."), otras)];
  tInflacion.replaceChildren(h("span", { class: "pregunta" }, "¿Le gana a la inflación?"), " Todavía no lo sabe nadie.");

  function traer() {
    if (buscando) return;
    buscando = true;
    motivo = undefined;
    pintar();
    void pedir(copia).then((r) => {
      buscando = false;
      if ("motivo" in r) motivo = r.motivo; else datos = r;
      pintar();
    });
  }
  function leer() {
    const m = f.leerMonto(campoMonto.value), k = leerComision(campoComision.value), maloM = m === null || m < f.MONTO_MINIMO || m > f.MONTO_MAXIMO, maloK = k === null || k > COMISION_MAXIMA;
    monto = m === null || m < f.MONTO_MINIMO ? f.MONTO_INICIAL : Math.min(m, f.MONTO_MAXIMO);
    comision = k === null ? COMISION_INICIAL : Math.min(k, COMISION_MAXIMA);
    error.replaceChildren([maloM && (m !== null && m > f.MONTO_MAXIMO ? `El monto máximo es ${f.monto(f.MONTO_MAXIMO)}.` : `Escribí un monto desde ${f.monto(f.MONTO_MINIMO)}, solo con números.`), maloK && (k === null ? "Escribí la comisión con números, por ejemplo 0,5." : `La comisión máxima es ${COMISION_MAXIMA}\u00a0%.`),
      (maloM || maloK) && `Mientras tanto, la cuenta usa ${f.monto(monto)} y ${tasaTexto(comision)}.`].filter(Boolean).join(" "));
    campoMonto.setAttribute("aria-invalid", String(maloM));
    campoComision.setAttribute("aria-invalid", String(maloK));
    pintar();
  }
  formulario.addEventListener("submit", (e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); });
  elegida.addEventListener("change", () => { codigo = elegida.value; pintar(); });
  campoMonto.addEventListener("input", leer);
  campoComision.addEventListener("input", leer);
  campoMonto.addEventListener("blur", () => { const v = f.leerMonto(campoMonto.value); if (v !== null) campoMonto.value = f.entero(v); });
  if (vieja(datos)) traer(); else pintar();
}

export function crear(): HTMLElement {
  const raiz = h("div", { class: "letras" });
  const empezar = () => {
    raiz.replaceChildren(h("div", { class: "portada ancho" }, esperando("Abriendo los precios de las letras", 4)));
    bajarCopia(new URL(URL_COPIA, document.baseURI).href).then((d) => { armar(raiz, d); irA(raiz); }).catch((e) => {
      console.error(e);
      raiz.replaceChildren(h("div", { class: "portada ancho" }, h("h1", {}, "No pudimos abrir los precios de las letras."), banda("mal", h("p", {}, "Revisá la conexión a internet."), boton("Probar de nuevo", empezar))));
    });
  };
  empezar();
  return raiz;
}
