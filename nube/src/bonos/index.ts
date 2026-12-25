/** Bonos en dólares del Estado: qué prometen pagar, cuándo, y cuánto se podía perder en el medio. */
import "./estilo.css";
import { peorCaida } from "../cuentas.ts";
import { irAlAnalisis, vistaAnalisis } from "../analisis.ts";
import { descargas } from "../descargas.ts";
import { alMedir, banda, barra, boton, esperando, h, plegable, svg, tabla, ubicar } from "../dom.ts";
import * as f from "../formato.ts";
import { ANEXO_LOCAL, bono, BONOS, corte, DECRETO, peorMomento, porAnio, PROSPECTO, type Bono, type Momento, type Pago } from "./condiciones.ts";
import { seccionSenales } from "../seccion-senales.ts";
import { analizar } from "./analisis.ts";
import { perfilBono, REGLAS_BONOS } from "./senales.ts";
import type { Eleccion } from "./excel.ts";
import { cuenta, dolares, nDolar } from "./cuentas.ts";
import { bajarCopia, copiaVieja, deHistoria, deLaCopia, guardados, pedir, pedirHistoria, REFERENCIA, sinComprobar, type Copia } from "./datos.ts";
import { faltaHistoria, motivoDe } from "../copia.ts";
import type { Serie } from "../splits.ts";
import URL_COPIA from "./precios-bonos.json?url";
import { irA } from "../rutas.ts";

const MINIMO = 10_000, INICIAL = "AL30", FUENTE = "https://data912.com";
const enlace = (texto: string, url: string) => h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, texto);
const pregunta = (t: string) => h("span", { class: "pregunta" }, t);

/** Un renglón por año: lo liso es devolución y lo rayado, intereses. */
function calendario(pagos: Pago[]): HTMLElement {
  const anios = porAnio(pagos), max = Math.max(...anios.map((x) => x.interes + x.capital)), parte = (v: number) => ({ width: `${v / max * 100}%` });
  return h("ol", { class: "bonos-anios" }, ...anios.map((x) => h("li", {}, h("span", {}, x.anio),
    h("div", { class: "bonos-pista", "aria-hidden": "true" }, x.capital > 0 && ubicar(h("i", { class: "bonos-capital" }), parte(x.capital)), ubicar(h("i", { class: "bonos-interes" }), parte(x.interes))),
    h("b", {}, dolares(x.interes + x.capital)), h("span", { class: "oculto" }, `${dolares(x.capital)} de devolución y ${dolares(x.interes)} de intereses`))));
}

/** Lo que se tenía cada día, con los pagos cobrados sumados, desde la compra hasta que volvió. */
function dibujo(x: Momento, monto: number): HTMLElement {
  const v = x.valores.map((c) => c * monto), peor = x.fechas.indexOf(x.fondo), ultimo = v.length - 1, final = x.vuelta ? `${f.mes(x.vuelta)}: volvió` : `${f.mes(x.fechas.at(-1)!)}: no volvió`;
  const lienzo = h("div", { class: "lienzo", role: "img", "aria-label": `Línea de la plata en el tiempo. Empieza en ${f.monto(monto)} en ${f.mes(x.compra)}, baja hasta ${f.plata(v[peor]!)} en ${f.mes(x.fondo)}. ${final}.` });
  alMedir(lienzo, (W) => {
    const H = W < 640 ? 250 : 330, arriba = 34, abajo = 30, tope = Math.max(...v), X = (i: number) => 8 + (W - 16) * i / ultimo, Y = (p: number) => arriba + (H - arriba - abajo) * (1 - p / tope);
    const linea = v.map((p, i) => `${X(i).toFixed(1)} ${Y(p).toFixed(1)}`).join("L"), rotulo = `Quedan ${f.plata(v[peor]!)}`, ancho = rotulo.length * 11;
    // Al costado de la caída, sin salirse de ninguno de los dos lados
    const xRotulo = Math.max(0, Math.min(X(peor) + 6, W - ancho));
    lienzo.replaceChildren(svg("svg", { width: W, height: H, "aria-hidden": "true" },
      svg("path", { d: `M${linea}L${X(ultimo)} ${Y(0)}L${X(0)} ${Y(0)}Z`, class: "relleno" }), svg("line", { x1: 0, x2: W, y1: Y(0), y2: Y(0), class: "piso" }),
      svg("line", { x1: X(0), x2: W, y1: Y(monto), y2: Y(monto), class: "inicio" }), svg("path", { d: `M${linea}`, class: "linea" }),
      svg("line", { x1: X(peor), x2: X(peor), y1: Y(monto), y2: Y(v[peor]!), class: "golpe" }), svg("circle", { cx: X(peor), cy: Y(v[peor]!), r: 7, class: "punta" }), svg("circle", { cx: X(0), cy: Y(monto), r: 6, class: "punta" }),
      svg("text", { x: 0, y: 20 }, `Ponés ${f.monto(monto)}`), svg("text", { x: xRotulo, y: Y(v[peor]!) + 36, class: "cifra" }, rotulo),
      svg("text", { x: 0, y: H - 6 }, f.mes(x.compra)), svg("text", { x: W, y: H - 6, "text-anchor": "end" }, final)));
  });
  return lienzo;
}

/** Hechos fijos, cada uno con su fuente oficial. */
const seccionHistoria = () => {
  const hecho = (cuando: string, que: string, fuente: string, url: string) => h("li", {}, h("h3", {}, cuando), h("p", {}, que, " ", enlace(fuente, url)));
  return h("section", { class: "seccion ancho", id: "bonos-historia", "aria-labelledby": "bonos-t-historia" },
    h("h2", { id: "bonos-t-historia" }, pregunta("¿Y si el Estado no paga?"), " Ya pasó varias veces."),
    h("p", { class: "bajada" }, "Puede pagar tarde, pagar menos o no pagar. Estas son algunas de las veces en que no cumplió lo que había prometido:"),
    h("ol", { class: "bonos-hechos" },
      hecho("Fines de 2001 y 2002", "Dejó de pagar parte de su deuda. En abril de 2002, una resolución postergó pagos hasta fin de ese año.", "Resolución 73/2002", "https://www.argentina.gob.ar/normativa/nacional/norma-73913/texto"),
      hecho("Agosto de 2019", "Postergó hasta seis meses el pago de sus letras, que son préstamos cortos. Quedaron afuera las personas que ya las tenían desde antes.", "Decreto 596/2019", "https://www.argentina.gob.ar/normativa/nacional/norma-327357/texto"),
      hecho("5 de abril de 2020", "Postergó pagos de bonos en dólares con ley argentina hasta fin de ese año.", "Decreto 346/2020", "https://www.argentina.gob.ar/normativa/nacional/norma-336084/texto"),
      hecho("22 de abril de 2020", "No pagó los intereses de tres bonos en dólares con ley extranjera.", "Prospecto del canje, página S-42", PROSPECTO),
      hecho("Septiembre de 2020", "Cambió aquellos bonos por otros nuevos, con otras fechas y otros intereses. Son los de esta página.", "Decreto 676/2020", DECRETO)),
    h("p", { class: "aviso" }, h("strong", {}, "La ley no te asegura el cobro. "), "Con ley argentina, un reclamo va a tribunales de acá, y el Estado puede cambiar sus propias leyes. Con ley de Nueva York, va a tribunales de allá. En 2020 el Estado dejó de pagar bonos de las dos."));
};

function armar(copia: Copia): Node[] {
  const lista = BONOS.filter((b) => copia.dolares[b.ticker]), momentos = new Map<string, Momento | null>();
  let ticker = copia.dolares[INICIAL] ? INICIAL : lista[0]!.ticker, monto = f.MONTO_INICIAL, precios = guardados(copia), motivo: string | undefined, buscando = false, dolarSolo: number | undefined, eleccion: Eleccion | null = null;
  /** Con una copia de hace más de un mes, la historia de cada uno que se elige: se pide una vez. */
  const historias = new Map<string, Serie | "pedida" | { motivo: string }>(), nueva = () => { const x = historias.get(ticker); return x && x !== "pedida" && "cierres" in x ? x : null; };

  const campo = h("input", { id: "bonos-monto", type: "text", inputmode: "numeric", autocomplete: "off", maxlength: 20, value: f.entero(monto), "aria-describedby": "bonos-error" }) as HTMLInputElement, error = h("p", { id: "bonos-error", class: "error", role: "status" });
  const elegir = h("select", { id: "bonos-cual" }, ...lista.map((b) => h("option", { value: b.ticker, ...(b.ticker === ticker && { selected: "" }) }, `${b.ticker}: ${b.vence}, ley ${b.ley}`))) as HTMLSelectElement;
  const formulario = h("form", { class: "bonos-elegir", autocomplete: "off" },
    h("div", { class: "campo" }, h("label", { for: "bonos-monto" }, "Pongo"), h("div", { class: "con-signo" }, h("span", { "aria-hidden": "true" }, "$"), campo)),
    h("div", { class: "campo" }, h("label", { for: "bonos-cual" }, "en el bono"), elegir), error);
  const titular = h("h1", { id: "bonos-t-promesa", "aria-live": "polite" }), viejo = h("p", { class: "viejo" }), respuesta = h("div", { class: "bonos-respuesta" }), estado = h("p", { class: "nota estado", role: "status" });
  const tCuando = h("h2", { id: "bonos-t-cuando" }), cuando = h("div", {}), cada = h("div", {}), tCaida = h("h2", { id: "bonos-t-caida" }), caida = h("div", {}), fechas = h("div", {}), cuentas = h("div", {}), excel = descargas("de este bono", () => { const x = eleccion!, todos = analizar(copia, precios, x.monto, (y) => momento(y)); return import("./excel.ts").then((m) => m.libro(x, todos)); }), general = vistaAnalisis("bonos", "Todos los bonos, lado a lado."), datos = seccionSenales("bonos-senales", REGLAS_BONOS);
  /** Se calcula una sola vez por bono: compara todos los días entre sí. */
  function momento(b: Bono, s = copia.dolares[b.ticker]!): Momento | null {
    const clave = `${b.ticker} ${s.fechas.length}`;
    if (!momentos.has(clave)) momentos.set(clave, peorMomento(s, b.vence));
    return momentos.get(clave)!;
  }

  function pintar() {
    const b = bono(ticker), larga = nueva(), historia = larga ?? copia.dolares[ticker]!, p = (precios && !precios.afuera.includes(ticker) ? precios : deHistoria(b, larga, precios?.dolar ?? dolarSolo)) ?? deLaCopia(copia), deCopia = !p.hora && p.dia === copia.hasta, c = cuenta(b, monto, p), primero = c.pagos[0], ultimo = c.pagos.at(-1), supone = sinComprobar(b, copia.hasta, p.dia);
    eleccion = { b, historia, p, monto, x: momento(b, historia), supone, oficial: copia.oficial, ...(motivo && { motivo }) };
    general.pintar(analizar(copia, precios, monto, (y) => momento(y)));
    viejo.replaceChildren(f.avisoViejo(p.dia));
    viejo.hidden = !viejo.textContent;
    excel.nodo.hidden = !primero;
    excel.limpiar();
    datos.nodo.hidden = !primero;
    if (primero) datos.pintar(perfilBono(b, p, historia, eleccion.x).senales, []);
    if (!primero || !ultimo) {
      titular.replaceChildren(pregunta(`El ${ticker} ya terminó.`), " No le quedan pagos por delante.");
      for (const x of [viejo, respuesta, tCuando, cuando, cada, tCaida, caida, fechas, cuentas]) x.replaceChildren();
      return;
    }
    titular.replaceChildren(pregunta(`Por ${f.monto(monto)} de hoy,`), " ", h("span", { class: "b" }, `te prometen ${dolares(c.total)}.`));
    const mayor = Math.max(c.hoy, c.total), n = c.pagos.length;
    respuesta.replaceChildren(
      h("div", { class: "barras" }, barra("plazo", "Lo que ponés hoy, en dólares", dolares(c.hoy), c.hoy / mayor), barra("accion", "Lo que cobrarías si pagan todo", dolares(c.total), c.total / mayor)),
      h("div", {}, h("p", {}, `Son ${n} ${n === 1 ? "pago" : "pagos"} en dólares${n === 1 ? ` en ${f.mes(ultimo.fecha)}` : `, de ${f.mes(primero.fecha)} a ${f.mes(ultimo.fecha)}`}. Al dólar de hoy, suman unos ${f.plata(c.total * p.dolar)}.`),
        h("p", { class: "aviso" }, h("strong", {}, "Es una promesa, no una ganancia segura. "), "Vale solo si el Estado paga todo y en fecha, y ya incumplió ", h("a", { href: "#bonos-historia" }, "varias veces"), ".")));
    if (supone) respuesta.append(h("p", { class: "aviso supone" }, supone));
    respuesta.append(h("dl", { class: "bonos-ficha" }, ...([["Paga en", "Dólares"], ["Ley", b.ley === "argentina" ? "Argentina" : "Nueva York"], ["Último pago", f.mes(ultimo.fecha)]] as const).map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v)))));

    tCuando.replaceChildren(pregunta("¿Cuándo me pagan?"), ` En ${f.mes(primero.fecha)}, ${dolares(primero.interes + primero.capital)}.`);
    const conDevolucion = c.pagos.find((x) => x.capital > 0)!;
    cuando.replaceChildren(
      h("p", { class: "bajada" }, `Paga dos veces por año, en enero y en julio. ${conDevolucion === primero ? "Cada pago trae intereses y una parte de lo prestado." : `Primero paga solo intereses. Desde ${f.mes(conDevolucion.fecha)} también devuelve lo prestado, de a partes.`}`),
      h("p", { class: "bonos-referencia" }, h("span", {}, h("i", { class: "bonos-capital" }), `Devolución de lo prestado: ${dolares(c.capital)}`), h("span", {}, h("i", { class: "bonos-interes" }), `Intereses: ${dolares(c.intereses)}`)),
      calendario(c.pagos), h("p", { class: "nota" }, "Cuánto cobrarías cada año si el Estado paga todo."),
      h("p", { class: "aviso" }, h("strong", {}, "Cuando paga, el precio baja. "), "Es la plata que pasó del bono a tu cuenta: no es una pérdida."));
    // Con montos grandes los centavos no dicen nada, y en un teléfono no entran
    const centavos = c.total < 10_000 ? (v: number) => nDolar.format(v) : f.entero;
    cada.replaceChildren(tabla(`Pagos prometidos del ${ticker}, en dólares`, ["En dólares", "Devolución", "Intereses", "Total"], [...c.pagos.map((x) => [f.dia(x.fecha), centavos(x.capital), centavos(x.interes), centavos(x.capital + x.interes)]), ["Total", centavos(c.capital), centavos(c.intereses), centavos(c.total)]]),
      h("p", { class: "nota" }, "Si la fecha cae en feriado o fin de semana, se paga el siguiente día hábil. Tu banco o agente puede tardar algo más en acreditarlo."));

    const x = momento(b, historia), ultima = historia.fechas.at(-1)!, precio = peorCaida(historia.cierres);
    tCaida.replaceChildren(pregunta("¿Cuánto puedo perder en el medio?"), x ? ` Tus ${f.monto(monto)} podrían haber quedado en ${f.plata(monto * x.queda)}.` : " Todavía no hubo una caída para mostrar.");
    caida.replaceChildren(...(x ? [
      h("p", { class: "bajada" }, `Es lo peor que pasó con el ${ticker} desde ${f.mes(historia.fechas[0]!)}${f.esViejo(ultima) ? ` hasta ${f.mes(ultima)}, el último precio que tenemos` : ""}. Le tocó a quien compró en ${f.mes(x.compra)} y tuvo que vender en ${f.mes(x.fondo)}. La cuenta es en dólares y suma los pagos cobrados.`),
      dibujo(x, monto),
      h("div", { class: "pares bonos-pares" },
        h("div", { class: "medida" }, h("h3", {}, "En el peor momento"), h("b", {}, `−${f.plata(monto * (1 - x.queda))}`), h("p", {}, `Una baja de ${f.pct((1 - x.queda) * 100)} en ${f.lapso(x.compra, x.fondo)}.`), h("p", { class: "vuelta" }, x.vuelta ? `Tardó ${f.lapso(x.compra, x.vuelta)} en volver.` : "Todavía no se recuperó.")),
        h("div", { class: "medida" }, h("h3", {}, "¿Y si no vendo?"), h("p", {}, "Mientras el Estado pague, seguís cobrando lo mismo aunque el precio baje. Si necesitás la plata antes, te toca el precio de ese día, y puede ser mucho menor.")))] : []));
    fechas.replaceChildren(h("ul", { class: "puntos" },
      x && h("li", {}, `Compra el ${f.dia(x.compra)}, peor día el ${f.dia(x.fondo)}${x.vuelta ? `, vuelta el ${f.dia(x.vuelta)}` : `, sin volver al ${f.dia(ultima)}`}. De lo que quedaba, ${f.plata(monto * x.cobrado)} eran pagos ya cobrados.`),
      h("li", {}, `Miramos precios hasta el ${f.dia(ultima)}. Estos bonos salieron en septiembre de 2020: falta su primer año, porque no tenemos esos precios.`),
      h("li", {}, "«Volver» es que el precio más lo cobrado llegue otra vez a lo que se pagó, en dólares."),
      h("li", {}, "En pesos la baja se nota menos, porque el dólar también sube. Por eso medimos en dólares."),
      precio && h("li", {}, `Mirando solo el precio, sin sumar los pagos, la mayor baja fue de ${f.pct(-precio.cambio * 100)}.`),
      h("li", {}, "Que esta haya sido la peor caída no quiere decir que no pueda haber una más grande.")));

    cuentas.replaceChildren(h("ul", { class: "puntos" },
      h("li", {}, `Usamos el dólar que sale de la bolsa (se lo llama MEP): lo que cuesta el ${REFERENCIA} en pesos dividido por lo que cuesta en dólares. Da ${f.pesos(p.dolar)}.`),
      h("li", {}, `Es el que corresponde porque el bono se compra en pesos y paga en dólares, y su precio en pesos se mueve con ese dólar. El oficial estaba a ${f.pesos(copia.oficial.valor)} el ${f.dia(copia.oficial.fecha)}.`),
      h("li", {}, "Los pagos son en dólares. Cuántos pesos van a ser cuando los cobres depende del dólar de ese día, que nadie sabe."),
      h("li", {}, `El ${ticker} cuesta ${f.pesos(p.pesos[ticker]! / 100)} por cada dólar del préstamo original. Se compran unidades enteras: con montos chicos puede sobrar algo.`)));

    const hoy = f.hoyAca(), pasados = p.hora ? [] : c.pagos.filter((y) => corte(y.fecha) <= hoy), h1 = historias.get(ticker), esperando = buscando || h1 === "pedida";
    estado.replaceChildren(p.hora ? `Con el último precio que informaba data912.com el ${f.momento(p.hora)}. Puede ser de ese día o del último día de bolsa, y no es una fuente oficial.`
      : `Precio del ${ticker} al ${f.dia(p.dia)}, de data912.com, que no es una fuente oficial.${precios && deCopia ? " El nuevo no llegó o cambió mucho más que el de los otros bonos, y no sabemos por qué." : ""}`,
      ...(esperando ? [" Buscando si hay más nuevos…"] : motivo ? [h("strong", {}, ` No usamos ${deCopia ? "precios más nuevos" : "el de hoy"}: ${motivo}. ${deCopia ? "Esta es la copia que guarda la página. " : ""}`), boton("Probar de nuevo", () => void traer(), "enlace")] : []),
      pasados.length ? ` La cuenta es la de quien compró ese día: incluye ${pasados.length === 1 ? `el pago de ${f.mes(primero.fecha)}` : `${pasados.length} pagos, de ${f.mes(primero.fecha)} a ${f.mes(pasados.at(-1)!.fecha)}`}, que quien compra hoy ya no cobra.` : "", !buscando && !p.hora && f.diasDesde(p.dia) > 7 ? ` Ojo: ese precio tiene ${f.diasDesde(p.dia)} días.` : "");
  }

  /** Una vez por visita, y solo si la copia ya tiene un día. */
  async function traer() {
    buscando = true;
    // «Probar de nuevo» vuelve a pedir también la historia que falló
    for (const [t, x] of historias) if (x !== "pedida" && "motivo" in x) historias.delete(t);
    traerHistoria();
    pintar();
    const r = await pedir(copia);
    buscando = false;
    if ("motivo" in r) { motivo = r.motivo; dolarSolo = r.dolar; }
    else { precios = r; motivo = undefined; }
    pintar();
  }

  /** La del elegido, si la copia quedó atrás. */
  function traerHistoria() {
    const t = ticker;
    if (!faltaHistoria(copia.hasta) || historias.has(t)) return;
    historias.set(t, "pedida");
    void pedirHistoria(copia, bono(t)).catch((e: unknown) => ({ motivo: motivoDe(e) })).then((x) => { historias.set(t, x); if (t === ticker) pintar(); });
  }

  formulario.addEventListener("submit", (e) => { e.preventDefault(); campo.blur(); });
  elegir.addEventListener("change", () => { ticker = elegir.value; traerHistoria(); pintar(); });
  campo.addEventListener("input", () => {
    const v = f.leerMonto(campo.value), malo = v === null || v < MINIMO || v > f.MONTO_MAXIMO;
    monto = v === null || v < MINIMO ? f.MONTO_INICIAL : Math.min(v, f.MONTO_MAXIMO);
    error.replaceChildren(!malo ? "" : v !== null && v > f.MONTO_MAXIMO ? `El máximo es ${f.monto(f.MONTO_MAXIMO)}. Hacemos la cuenta con eso.`
      : `${v === null ? "Escribí un monto en pesos, solo con números." : `El mínimo es ${f.monto(MINIMO)}.`} Mientras tanto, la cuenta usa ${f.monto(f.MONTO_INICIAL)}.`);
    campo.setAttribute("aria-invalid", String(malo));
    pintar();
  });
  campo.addEventListener("blur", () => { const v = f.leerMonto(campo.value); if (v !== null) campo.value = f.entero(v); });

  traerHistoria();
  if (!precios && copiaVieja(copia)) void traer(); else pintar();
  return [
    h("section", { class: "portada ancho", id: "bonos-promesa", "aria-labelledby": "bonos-t-promesa" },
      h("p", { class: "entrada" }, "Un bono es un préstamo. Vos ponés la plata y el Estado promete devolverla de a partes, con intereses. Elegí cuánto y en cuál:"), formulario, titular, viejo, respuesta, estado, excel.nodo, irAlAnalisis("bonos", "Ver todos los bonos juntos: el análisis general")),
    datos.nodo,
    h("section", { class: "seccion ancho", id: "bonos-cuando", "aria-labelledby": "bonos-t-cuando" }, tCuando, cuando, h("div", { class: "detalles" }, plegable("Ver cada pago", cada))),
    h("section", { class: "seccion ancho", id: "bonos-caida", "aria-labelledby": "bonos-t-caida" }, tCaida, caida, h("div", { class: "detalles" }, plegable("Las fechas exactas", fechas))),
    seccionHistoria(), general.nodo,
    h("section", { class: "seccion ancho", id: "bonos-fuentes", "aria-labelledby": "bonos-t-fuentes" }, h("h2", { id: "bonos-t-fuentes" }, "Qué cuenta y qué no"),
      h("div", { class: "detalles" }, plegable("Qué dólar usamos", cuentas),
        plegable("De dónde salen los pagos", h("ul", { class: "puntos" },
          h("li", {}, "De las condiciones que publicó el Estado en agosto de 2020: ", enlace("las de ley argentina", ANEXO_LOCAL), " y ", enlace("las de ley de Nueva York", PROSPECTO), " (en inglés, páginas S-64 a S-69). Los dos bonos que terminan el mismo año pagan lo mismo y en las mismas fechas."),
          h("li", {}, "Los precios son de ", enlace("data912.com", FUENTE), ", el proyecto gratuito de una persona. No es una fuente oficial y puede tener errores."))),
        plegable("Qué queda afuera", h("ul", { class: "puntos" },
          h("li", {}, "Comisiones e impuestos. Tampoco lo que podrías ganar o perder con cada pago después de cobrarlo."),
          h("li", {}, "Si comprás justo antes de una fecha de pago, puede que ese pago sea de quien te vendió."),
          h("li", {}, "Los bonos de las provincias, los de empresas (obligaciones negociables) y los que ajustan por inflación. Funcionan distinto y todavía no están en la página.")))),
      h("p", { class: "nota" }, "Esta página no recomienda comprar ni vender nada.")),
  ];
}

let copia: Promise<Copia> | undefined;
export function crear(): HTMLElement {
  const raiz = h("div", { class: "bonos" });
  const abrir = () => {
    raiz.replaceChildren(h("div", { class: "portada ancho" }, esperando("Abriendo los precios de los bonos", 4)));
    copia ??= bajarCopia(new URL(URL_COPIA, document.baseURI).href);
    copia.then((c) => { raiz.replaceChildren(...armar(c)); irA(raiz); }).catch((e) => {
      console.error(e);
      copia = undefined;
      raiz.replaceChildren(h("div", { class: "portada ancho" }, h("h1", {}, "No pudimos abrir los precios de los bonos."), banda("mal", h("p", {}, "Revisá la conexión a internet."), boton("Probar de nuevo", abrir))));
    });
  };
  abrir();
  return raiz;
}
