/** 4. ¿Y si reparto? La misma plata en una sola empresa o en partes iguales entre varias, desde el mismo día. */
import { juntar, peorCaida, sumarDias, valorAl } from "./cuentas.ts";
import type { Contexto, Seccion } from "./contexto.ts";
import { barra, grupos, h, plegable } from "./dom.ts";
import { empresa, MAS_NEGOCIADAS, porGrupo } from "./empresas.ts";
import * as f from "./formato.ts";
import { conUltimo } from "./ultimos.ts";

const nombres = new Intl.ListFormat("es-AR"), NADIE = "";
/** Las dos más negociadas de otro rubro: una regla fija, que no mira cómo les fue. */
export function sugeridas(ticker: string, hay: (t: string) => boolean): string[] {
  const rubros = new Set([empresa(ticker).rubro]);
  return MAS_NEGOCIADAS.filter((t) => hay(t) && !rubros.has(empresa(t).rubro) && rubros.add(empresa(t).rubro)).slice(0, 2);
}
/** Menos de 2 puntos de caída o de 5 % de plata se cuenta como igual. */
export function respuesta(sola: { caida: number; hoy: number }, varias: { caida: number; hoy: number }): string {
  const d = sola.caida - varias.caida, k = varias.hoy / sola.hoy, menor = Math.abs(d) < 0.02 ? 0 : Math.sign(d), mas = Math.abs(k - 1) < 0.05 ? 0 : Math.sign(k - 1);
  const caida = menor > 0 ? "La peor caída habría sido menor" : menor < 0 ? "La peor caída habría sido mayor" : "La peor caída habría sido casi igual";
  return `${caida}${menor * mas < 0 || (menor === 0 && mas > 0) ? ", pero" : " y"} hoy tendrías ${mas > 0 ? "más plata" : mas < 0 ? "menos plata" : "casi lo mismo"}.`;
}

export function seccionRepartir(): Seccion {
  const titular = h("h2", { id: "t-repartir", "aria-live": "polite" }), cuerpo = h("div", {}), primera = h("b", {});
  const listas = ["Segunda empresa", "Tercera empresa", "Cuarta empresa"].map((rotulo) => h("select", { "aria-label": rotulo }) as HTMLSelectElement);
  let ultimo: Contexto | null = null, otras: string[] | null = null;
  const trayendo = h("p", { class: "trayendo", role: "status" });
  listas.forEach((s) => s.addEventListener("change", () => {
    const previas = otras, c = ultimo!, nueva = s.value;
    otras = listas.map((x) => x.value).filter((t) => t !== NADIE);
    trayendo.replaceChildren();
    if (nueva === NADIE || c.copia.series[nueva]) return pintar(c);
    trayendo.replaceChildren(`Trayendo los precios de ${empresa(nueva).nombre}…`);
    c.completar().then(() => trayendo.replaceChildren(), () => {
      otras = previas;
      pintar(ultimo!);
      trayendo.replaceChildren(`No pudimos traer los precios de ${empresa(nueva).nombre}. Podés elegirla de nuevo.`);
    });
  }));
  const nodo = h("section", { class: "seccion ancho", id: "repartir", "aria-labelledby": "t-repartir" }, titular,
    h("div", { class: "desde" }, h("span", {}, "Reparto entre ", primera, " y"), ...listas), trayendo, cuerpo,
    h("div", { class: "detalles" }, plegable("Cómo hicimos la cuenta", h("ul", { class: "puntos" },
      h("li", {}, "Ponés la misma plata en cada empresa el día de la compra y no tocás nada más. Con el tiempo, la que más sube pasa a pesar más."),
      h("li", {}, "Todas se comparan entre las mismas fechas. Si de una hay precios desde más tarde, la cuenta empieza ese día para todas."),
      h("li", {}, "La peor caída es la mayor baja desde un precio alto hasta uno más bajo, en pesos, entre esas fechas. Por eso puede ser distinta de la que mostramos más arriba, que mira desde 2006."),
      h("li", {}, "Las que aparecen al abrir no se eligieron por cómo les fue: son las dos con más plata negociada en la bolsa en 2026 que no son del mismo rubro que la tuya."),
      h("li", {}, "No cuenta dividendos, comisiones ni impuestos.")))));

  function pintar(c: Contexto) {
    ultimo = c;
    const elegida = c.empresa.ticker, hay = (t: string) => !!c.copia.series[t], valen = (otras ?? []).filter((t) => t !== elegida && hay(t));
    // Si la elegida arriba ya estaba acá, su lugar queda libre; si no queda ninguna, vuelven las sugeridas
    const demas = valen.length ? valen : sugeridas(elegida, hay), todas = [elegida, ...demas];
    primera.replaceChildren(c.empresa.nombre);
    listas.forEach((s, i) => {
      const libres = porGrupo((t) => (hay(t) || c.copia.mas.includes(t)) && (t === demas[i] || !todas.includes(t))), ninguna = i || !demas[0];
      if ([...(ninguna ? [NADIE] : []), ...libres.flatMap((g) => g.empresas.map((e) => e.ticker))].join() !== [...s.options].map((o) => o.value).join()) {
        s.replaceChildren(...(ninguna ? [new Option("ninguna más", NADIE)] : []), ...grupos(libres.map((g) => ({ grupo: g.grupo, opciones: g.empresas.map((e) => [e.ticker, e.nombre]) }))));
      }
      s.value = demas[i] ?? NADIE;
      s.hidden = i > demas.length;
    });

    const pregunta = h("span", { class: "pregunta" }, "¿Y si reparto entre varias?"), u = c.ultimos, series = todas.map((t) => c.copia.series[t]!);
    const j = juntar(series, `${c.desde}-01`), quienes = nombres.format(todas.map((t) => empresa(t).nombre));
    if (!j || j.fechas[0]! > sumarDias(c.copia.hasta, -365)) {
      titular.replaceChildren(pregunta, " Todavía no se puede saber.");
      cuerpo.replaceChildren(h("p", { class: "bajada" }, `${quienes} tienen menos de un año de precios en común. Probá con otras.`));
      return;
    }
    // El último precio sirve solo si llegó el de todas: si no, unas terminarían antes que otras
    const alDia = !!u && todas.every((t) => u.precios[t]), compra = j.fechas[0]!, hasta = alDia ? u.dia : j.fechas.at(-1)!;
    const fin = alDia ? juntar(series.map((s, i) => conUltimo(s, u.dia, u.precios[todas[i]!]!)), compra)! : j, { cer } = alDia ? u : c.copia;
    const filas = [{ clase: "varias", nombre: `Repartido entre las ${todas.length}`, caida: j.repartido, hoy: fin.repartido }, ...todas.map((t, i) => ({ clase: "accion", nombre: `Todo en ${empresa(t).nombre}`, caida: j.solas[i]!, hoy: fin.solas[i]! }))]
      .map((x) => ({ ...x, caida: -(peorCaida(x.caida)?.cambio ?? 0), hoy: x.hoy.at(-1)! })), [varias, sola] = filas as [typeof filas[0], typeof filas[0]];
    const inflacion = valorAl(cer, hasta)! / valorAl(cer, compra)!, max = Math.max(inflacion, ...filas.map((x) => x.hoy));
    const tarde = todas.map((t, i) => ({ t, desde: series[i]!.fechas[0]! })).filter((x) => x.desde === compra && compra.slice(0, 7) > c.desde);
    const orden = todas.map((t, i) => ({ nombre: empresa(t).nombre, hoy: filas[i + 1]!.hoy })).sort((a, b) => b.hoy - a.hoy), mejor = orden[0]!, peor = orden.at(-1)!;
    titular.replaceChildren(pregunta, ` ${respuesta(sola, varias)}`);
    const viejo = f.avisoViejo(hasta);
    cuerpo.replaceChildren(...(viejo ? [h("p", { class: "aviso" }, viejo)] : []),
      h("p", { class: "bajada" }, `Eso, contra poner todo en ${c.empresa.nombre}. La cuenta divide tus ${f.monto(c.monto)} en partes iguales entre ${quienes} en ${f.mes(compra)}, y después no toca nada. `,
        tarde.length ? `Empieza ahí porque no tenemos precios anteriores de ${nombres.format(tarde.map((x) => empresa(x.t).nombre))}.` : h("a", { href: "#esperar" }, "Podés cambiar la fecha más arriba.")),
      h("div", { class: "pares" },
        h("figure", {}, h("figcaption", {}, "Cuánto bajó en su peor caída"), h("div", { class: "barras" }, ...filas.map((x) => barra(x.clase, x.nombre, `−${f.pct(x.caida * 100)}`, x.caida)))),
        h("figure", {}, h("figcaption", {}, "Cuánto tendrías hoy, en pesos"), h("div", { class: "barras" }, ...filas.map((x) => barra(x.clase, x.nombre, f.plata(c.monto * x.hoy), x.hoy / max)),
          barra("inflacion", "Hace falta para comprar lo mismo que entonces", f.plata(c.monto * inflacion), inflacion / max)))),
      h("p", { class: "medio" }, `Repartir siempre queda en el medio: con todo en ${mejor.nombre} hoy tendrías más, y con todo en ${peor.nombre}, menos. Cuál iba a ser cada una recién se sabe ahora.`),
      h("p", { class: "aviso" }, h("strong", {}, "Repartir no te salva de una caída general. "), "Son todas empresas argentinas y suelen caer juntas: el 12 de agosto de 2019 bajaron el mismo día todas las que ya cotizaban. Tampoco están las que dejaron de cotizar, y con ellas a algunos repartos les habría ido peor."),
      h("p", { class: "nota" }, `La peor caída mira del ${f.dia(compra)} al ${f.dia(j.fechas.at(-1)!)}. Lo que tendrías hoy usa ${alDia ? `el último precio que informaba data912 el ${f.momento(u.hora)}` : `los precios del ${f.dia(hasta)}`}.`));
  }
  return { nodo, pintar };
}
