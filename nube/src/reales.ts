/** Apartado para entrenar con precios reales: token de IOL, descarga y entrenamiento. */
import { correr, DESCARGA_MB, falta, pocaMemoria, selectorIntentos } from "./corrida.ts";
import { banda, boton, copiar, descargar, h, icono } from "./dom.ts";
import { validar, type Informe } from "./informe.ts";
import { Descarga, detalle, FallaIol, paso, porque, revisarToken, SesionIol, type Motivo } from "./iol.ts";

const AVISO_MS = 120_000;
/**
 * Pide la contraseña sin mostrarla, copia solo el token de acceso y no guarda nada.
 * Usa curl.exe porque Cloudflare, delante de IOL, a veces bloquea a Invoke-RestMethod (403).
 * La contraseña le llega por la entrada: como argumento quedaría a la vista de otros programas.
 * Va en un bloque: suelto, Read-Host tomaría como respuesta la línea siguiente del pegado.
 */
export const COMANDO = String.raw`& {
  $u = Read-Host 'Usuario de IOL'
  $c = Read-Host 'Contraseña de IOL' -AsSecureString
  $p = [Net.NetworkCredential]::new('', $c).Password
  $b = 'grant_type=password&username=' + [uri]::EscapeDataString($u) + '&password=' + [uri]::EscapeDataString($p)
  $r = @($b | curl.exe -s -d '@-' -w '\n%{http_code}' https://api.invertironline.com/token)
  $e = $r[-1]; $t = $null
  if ($e -eq '200') { $t = ($r[0..($r.Count - 2)] -join '' | ConvertFrom-Json).access_token }
  if ($t) { $t | Set-Clipboard; 'Listo: token copiado.' }
  elseif ($e -eq '401') { 'No se pudo: usuario o contraseña incorrectos.' }
  elseif ($e -eq '403') { 'IOL bloqueó el pedido. Esperá un minuto y repetí.' }
  elseif ($e -eq '000') { 'No hay conexión con IOL. Revisá internet y repetí.' }
  else { "No se pudo. IOL respondió $e." }
}`;

const FALLAS: Record<Motivo, [string, string]> = {
  vencido: ["El token venció. ", "Pegá uno nuevo para seguir."],
  rechazado: ["IOL no aceptó el token. ", "Puede estar vencido o mal copiado. Pedí uno nuevo y pegalo completo."],
  olvidado: ["Token borrado. ", ""],
  "sin-red": ["No hay conexión con IOL. ", "Revisá internet y tocá «Seguir»."],
  limite: ["IOL pidió bajar el ritmo. ", "Esperá un minuto y tocá «Seguir»."],
  demora: ["IOL tardó demasiado en contestar. ", "Tocá «Seguir» para probar de nuevo."],
  estado: ["IOL respondió con un error. ", "Suele ser pasajero. Tocá «Seguir» en unos minutos."],
  vacio: ["IOL respondió sin datos. ", "Puede pasar con el mercado cerrado. Tocá «Seguir» más tarde."],
  "no-json": ["IOL respondió algo que no son precios. ", "Puede ser un aviso de mantenimiento o un bloqueo. Tocá «Seguir» en unos minutos."],
  forma: ["IOL cambió el formato de su respuesta. ", "Si se repite, hay que corregir esta página: pasale el detalle a quien la administra."],
  grande: ["IOL mandó una respuesta más grande que lo que admite esta página. ", "Hay que corregir la página: pasale el detalle a quien la administra."],
  interno: ["Falló esta página, no IOL. ", "Tocá «Seguir» para probar de nuevo. Si se repite, pasale el detalle a quien la administra."],
};
/** Línea técnica para copiar: nombra la consulta y sus medidas, nunca el token ni la respuesta. */
const tecnico = (abierto: boolean, ...fs: FallaIol[]) => h("details", abierto ? { open: "" } : {}, h("summary", {}, "Detalle técnico", icono("abrir")), h("pre", { class: "detalle", tabindex: 0 }, fs.map(detalle).join("\n")), h("div", { class: "botones" }, ...copiar(fs.map(detalle).join("\n"), "Copiar detalle")));
function falla(f: FallaIol) {
  const [titulo, consejo] = FALLAS[f.motivo], donde = f.deToken ? null : paso(f);
  return banda(f.motivo === "olvidado" ? "info" : "mal", h("p", {}, h("strong", {}, titulo), consejo), donde && h("p", {}, `Fue al pedir ${donde}${f.datos.estado === undefined ? "" : ` (estado HTTP ${f.datos.estado})`}.`),
    f.datos.consulta || f.datos.lugar ? tecnico(true, f) : null);
}
const reloj = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const PASOS = ["Conseguí el token", "Pegalo", "Bajamos precios", "Entrenamos"];

export function panelReales(alInforme: (i: Informe) => void) {
  const camino = h("ol", { class: "camino" }), hacer = h("div", { class: "hacer" }), lado = h("aside", { class: "cuidado" });
  const panel = h("div", { id: "precios-reales" }, h("h1", {}, "Informe nuevo"), camino, h("div", { class: "paso" }, hacer, lado));
  let descarga = new Descarga(), sesion: SesionIol | null = null, intentos = 5, cerrado = false, enPausa = false;
  /** Se pidió la historia larga después del informe: al terminar no hay que volver a entrenar. */
  let soloPrecios = false;
  let cortarCorrida = () => {}, tic: ReturnType<typeof setInterval> | undefined;

  const alSalir = () => sesion?.olvidar();
  addEventListener("pagehide", alSalir);
  lado.append(h("h2", {}, icono("candado"), "Cuidá ese token"),
    h("p", { id: "aviso-token" }, h("strong", {}, "También permite operar en tu cuenta de IOL. "), "No se lo pases a nadie ni lo pegues en otra página."),
    h("p", {}, "Acá solo lee cotizaciones. Queda en la memoria de esta pestaña y se borra al terminar la descarga, a los 15 minutos o al salir."));

  function mostrar(paso: number, ...cuerpo: (Node | string)[]) {
    clearInterval(tic);
    camino.replaceChildren(...PASOS.map((t, i) => h("li", { class: i < paso ? "hecho" : "", ...(i === paso && { "aria-current": "step" }) }, t)));
    lado.hidden = paso === 3;
    hacer.replaceChildren(...cuerpo);
  }

  /** Sin nada en curso: ofrece lo que sigue según lo que ya se bajó. */
  function reposo(...arriba: Node[]) {
    const motivo = falta();
    if (motivo) return mostrar(0, h("h2", {}, "No se puede entrenar acá"), banda("mal", motivo));
    if (descarga.resultado) {
      return mostrar(3, ...arriba, h("h2", {}, "Los precios ya están bajados"), h("p", {}, "No hace falta otro token."),
        h("div", { class: "botones" }, boton("Entrenar", entrenar), modo()), ...precios(), faltantes(), historia(), descartar());
    }
    if (arriba.length || descarga.hechas) return pegar(...arriba);
    conseguir();
  }
  const modo = () => selectorIntentos("intentos-reales", intentos, (n) => { intentos = n; });
  const descartar = () => boton("Descartar los precios", () => { descarga = new Descarga(); soloPrecios = false; conseguir(); }, "enlace");
  const botonPrecios = () => boton(descarga.resultado ? "Descargar precios" : "Descargar lo que ya bajó", () => {
    const a = descarga.archivo();
    if (a) descargar(descarga.nombreArchivo, a);
  }, "secundario");
  /** Guarda en la PC lo que respondió IOL. No se sube a ningún lado. */
  const precios = () => descarga.hayPrecios ? [h("div", { class: "guardar-precios" }, botonPrecios(), h("p", { class: "nota" }, "Un archivo con los precios que respondió IOL, uno por rueda. Queda solo en tu equipo y no lleva tu token, tu usuario ni tu correo."))] : [];
  /** Las consultas que fallaron sin frenar la descarga. */
  function faltantes() {
    const fs = descarga.fallas;
    return fs.length ? banda("info", h("p", {}, h("strong", {}, fs.length === 1 ? "Falló una consulta a IOL. " : `Fallaron ${fs.length} consultas a IOL. `), "Lo demás se puede usar, y el archivo anota qué falta."),
      h("ul", {}, ...fs.slice(0, 5).map((f) => h("li", {}, `${paso(f) ?? "La descarga"}: ${porque(f)}.`)), fs.length > 5 && h("li", {}, `Y ${fs.length - 5} más.`)), tecnico(false, ...fs)) : "";
  }
  /** Aparte del informe: tarda más y es para estudiar los precios. */
  function historia() {
    if (descarga.completa) return h("p", { class: "nota" }, "El archivo incluye la historia más larga que entregó IOL para cada empresa.");
    const { hechas, total } = descarga.historias;
    return h("div", { class: "guardar-precios" }, boton(descarga.todo && hechas ? "Seguir con la historia larga" : "Sumar la historia larga", () => { descarga.pedirTodo(true); soloPrecios = true; pegar(); }, "secundario"),
      h("p", { class: "nota" }, descarga.todo && hechas ? `Ya bajaron ${hechas} de ${total} consultas. Pide otro token y vuelve a pedir solo las que faltan.` : "Agrega al archivo hasta diez años de todas las empresas. Pide otro token y tarda unos minutos."));
  }

  function conseguir() {
    mostrar(0, h("h2", {}, "Pedile un token a IOL"),
      h("p", {}, "En Windows, abrí PowerShell (no el Símbolo del sistema), pegá este comando y tocá Enter. Escribí ahí tu usuario y tu contraseña de IOL; la contraseña no se ve."),
      h("div", { class: "botones" }, ...copiar(COMANDO, "Copiar comando")),
      h("pre", { tabindex: 0, "aria-label": "Comando de PowerShell" }, h("code", {}, COMANDO)),
      h("p", {}, "Cuando diga «Listo: token copiado», volvé acá. Si no pudo, te dice por qué."),
      h("div", { class: "botones" }, boton("Ya tengo el token", () => pegar())));
  }

  function pegar(...arriba: Node[]) {
    // Sin formulario ni nombre, para que el navegador no ofrezca guardarlo.
    const campo = h("input", { type: "password", id: "token-iol", autocomplete: "off", spellcheck: "false", autocapitalize: "off", "aria-describedby": "aviso-token error-token", "data-1p-ignore": "", "data-lpignore": "true", "data-bwignore": "" }) as HTMLInputElement;
    const error = h("div", { id: "error-token", role: "alert" });
    const usar = () => {
      const r = revisarToken(campo.value);
      campo.value = "";
      if ("error" in r) { error.replaceChildren(banda("mal", r.error)); campo.focus(); return; }
      sesion = new SesionIol(r.token, r.vence);
      void bajar();
    };
    campo.addEventListener("keydown", (e) => { if (e.key === "Enter") usar(); });
    const todo = h("input", { type: "checkbox", id: "toda-la-historia", ...(descarga.todo && { checked: "" }) }) as HTMLInputElement;
    todo.addEventListener("change", () => descarga.pedirTodo(todo.checked));
    mostrar(1, ...arriba.map((x) => h("div", { role: "status" }, x)),
      ...(descarga.hechas && !soloPrecios ? [h("p", {}, `Ya bajaron ${descarga.hechas} de ${descarga.total} empresas: con otro token se sigue desde ahí.`)] : []),
      h("h2", {}, "Pegá el token"), h("label", { for: "token-iol" }, "Token de acceso de IOL"), campo, error,
      h("p", { class: "nota" }, "No pegues tu contraseña ni el token de renovación (refresh_token). Después copiá cualquier otra cosa, para sacarlo del portapapeles; si usás el historial (Windows + V), borralo también de ahí."),
      h("div", { class: "botones" }, boton(soloPrecios ? "Bajar la historia larga" : "Bajar precios y entrenar", usar), !soloPrecios && modo()),
      soloPrecios ? h("p", { class: "nota" }, "Son dos consultas por empresa. Si el token vence, lo ya bajado se conserva.")
        : h("label", { class: "casilla" }, todo, h("span", {}, "Bajar también la historia larga de todas las empresas", h("small", {}, "Hasta diez años, para estudiar los precios. Suma unos minutos y no cambia el informe."))),
      h("p", { class: "nota" }, `La primera vez baja unos ${DESCARGA_MB} MB de programas; mejor con wifi.${pocaMemoria() ? " Este equipo tiene poca memoria: puede que no alcance." : ""}`),
      h("div", { class: "botones" }, boton("Ver cómo conseguirlo", conseguir, "enlace"), descarga.hechas ? descartar() : ""), ...precios());
    campo.focus({ preventScroll: true });
  }

  function trabajando(titulo: string, ...cuerpo: Node[]) {
    const s = sesion!;
    const queda = h("p", { class: "quedan" }), alerta = h("div", { role: "status" });
    const actualizar = () => {
      const ms = s.vence - Date.now();
      queda.textContent = reloj(ms);
      if (ms <= AVISO_MS && !alerta.hasChildNodes()) alerta.append(banda("info", "El token está por vencer. Si pasa, lo ya bajado se conserva y seguís con otro."));
    };
    actualizar();
    mostrar(2, h("h2", {}, titulo), ...cuerpo, h("div", {}, h("p", {}, "El token vence, como mucho, en"), queda), alerta);
    tic = setInterval(() => { actualizar(); if (!s.activa && s === sesion && enPausa) { sesion = null; reposo(falla(new FallaIol("vencido"))); } }, 1000);
  }

  const olvidar = () => {
    sesion?.olvidar();
    // Si hay una descarga en curso, ella misma vuelve al reposo al cortarse.
    if (enPausa) { sesion = null; reposo(falla(new FallaIol("olvidado"))); }
  };

  async function bajar() {
    const s = sesion!, d = descarga;
    enPausa = false;
    const barra = h("progress", { max: "100", value: "0", "aria-label": "Avance de la descarga" }) as HTMLProgressElement;
    const texto = h("p", { role: "status" }), guardar = h("div", {});
    const pintar = () => {
      const larga = d.todo && d.resultado ? d.historias : null;
      barra.value = larga ? larga.hechas / larga.total * 100 : d.total ? (d.largasHechas || d.hechas) / d.total * 100 : 0;
      texto.textContent = larga ? `Historia larga: ${larga.hechas} de ${larga.total} consultas${larga.fallidas ? ` (${larga.fallidas} con fallas)` : ""}` : d.largasHechas ? `Hay historia para el plazo de 6 meses: ${d.largasHechas} de ${d.total} empresas`
        : d.total ? `Precios de ${d.hechas} de ${d.total} empresas` : "Pidiendo la lista de empresas…";
      if (!guardar.hasChildNodes()) guardar.append(...precios());
    };
    pintar();
    trabajando("Bajando precios de IOL", h("div", { class: "avance" }, barra, texto), h("div", { class: "botones" }, boton("Olvidar token", olvidar, "secundario")), guardar);
    try {
      await d.seguir(s, pintar);
    } catch (e) {
      if (cerrado) return;
      const f = e as FallaIol; // seguir() no lanza otra cosa
      if (s.activa) {
        enPausa = true;
        trabajando("Descarga en pausa", h("div", { role: "alert" }, falla(f)), texto,
          h("div", { class: "botones" }, boton("Seguir", () => void bajar()), boton("Olvidar token", olvidar, "secundario")), ...precios());
      } else {
        sesion = null;
        reposo(falla(f));
      }
      return;
    }
    if (cerrado) return;
    s.olvidar();
    sesion = null;
    if (!soloPrecios) return entrenar();
    soloPrecios = false;
    reposo(h("p", { role: "status" }, ...(d.completa ? [h("strong", {}, "Listo. "), "Ya está la historia larga. Descargá los precios para guardarla."]
      : [h("strong", {}, "La historia larga quedó incompleta. "), "Podés descargar lo que ya bajó."])));
  }

  function entrenar() {
    mostrar(3);
    cortarCorrida = correr(hacer, intentos, {
      listo(json) {
        const i = validar(JSON.parse(json));
        reposo();
        alInforme(i);
      },
      falla: (t) => reposo(h("div", { role: "alert" }, banda("mal", h("p", {}, h("strong", {}, "No se pudo entrenar. "), t)))),
      cancelada: () => reposo(h("p", { role: "status" }, "Entrenamiento cancelado.")),
    }, descarga.resultado!);
    hacer.append(h("p", { class: "nota" }, "Los precios ya bajaron y el token se borró. Con precios reales hay más empresas que en la demo, así que tarda más."), ...precios());
  }

  reposo();
  return {
    panel,
    /** Para tenerlo a mano también desde el informe recién entrenado. */
    precios: () => (descarga.hayPrecios ? botonPrecios() : null),
    /** Borra el token y los precios, y corta lo que esté en curso. */
    cerrar() {
      cerrado = true;
      sesion?.olvidar();
      sesion = null;
      descarga = new Descarga();
      cortarCorrida();
      clearInterval(tic);
      removeEventListener("pagehide", alSalir);
    },
  };
}
