/** Apartado para entrenar con precios reales: token de IOL, descarga y entrenamiento. */
import { correr, DESCARGA_MB, falta, pocaMemoria, selectorIntentos } from "./corrida.ts";
import { aviso, boton, h } from "./dom.ts";
import { validar, type Informe } from "./informe.ts";
import { Descarga, FallaIol, revisarToken, SesionIol, type Motivo } from "./iol.ts";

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
  respuesta: ["IOL respondió algo inesperado. ", "Puede ser un problema pasajero. Tocá «Seguir» para probar de nuevo."],
};
const falla = (m: Motivo) => aviso(m === "olvidado" ? "info" : "error", h("strong", {}, FALLAS[m][0]), FALLAS[m][1]);
const reloj = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export function panelReales(alInforme: (i: Informe) => void) {
  const panel = h("div", { class: "tarjeta entrenar", id: "precios-reales" });
  let descarga = new Descarga(), sesion: SesionIol | null = null, intentos = 5, cerrado = false;
  let cortarCorrida = () => {}, tic: ReturnType<typeof setInterval> | undefined;

  const alSalir = () => sesion?.olvidar();
  addEventListener("pagehide", alSalir);

  function reposo(...arriba: (Node | null)[]) {
    clearInterval(tic);
    const listo = descarga.resultado !== null, motivo = falta();
    const descartar = descarga.hechas > 0 && boton("Descartar los precios", () => { descarga = new Descarga(); reposo(); }, "secundario");
    const elegir = selectorIntentos("intentos-reales", intentos, (n) => { intentos = n; });
    panel.replaceChildren(h("h2", {}, "Entrenar con precios reales"),
      h("p", {}, "Con un token de InvertirOnline (IOL), la página baja tres años de precios, entrena en tu equipo y te muestra el informe."),
      h("div", { role: "status" }, ...arriba.filter((x) => x !== null)),
      ...(motivo ? [aviso("alerta", motivo)] : listo
        ? [h("p", {}, "Los precios ya están bajados: no hace falta otro token."), h("div", { class: "acciones" }, boton("Entrenar de nuevo", entrenar), elegir, descartar)]
        : pedirToken(elegir, descartar)),
      h("p", { class: "nota" }, `La primera vez descarga unos ${DESCARGA_MB} MB de programas; mejor con wifi. Con precios reales hay más empresas que en la demo, así que tarda más.`),
      !motivo && pocaMemoria() ? aviso("alerta", "Este equipo tiene poca memoria: puede que no alcance.") : "");
  }

  function pedirToken(elegir: HTMLElement, descartar: HTMLElement | false): HTMLElement[] {
    // Sin formulario ni nombre, para que el navegador no ofrezca guardarlo.
    const campo = h("input", { type: "password", id: "token-iol", autocomplete: "off", spellcheck: "false", autocapitalize: "off", "aria-describedby": "aviso-token error-token", "data-1p-ignore": "", "data-lpignore": "true", "data-bwignore": "" }) as HTMLInputElement;
    const error = h("div", { id: "error-token", role: "alert" });
    const usar = () => {
      const r = revisarToken(campo.value);
      campo.value = "";
      if ("error" in r) { error.replaceChildren(aviso("error", r.error)); campo.focus(); return; }
      sesion = new SesionIol(r.token, r.vence);
      void bajar();
    };
    campo.addEventListener("keydown", (e) => { if (e.key === "Enter") usar(); });
    const copiado = h("span", { role: "status" });
    return [
      h("div", { id: "aviso-token" }, aviso("alerta", h("strong", {}, "Ese token también permite operar en tu cuenta de IOL. "),
        "No se lo pases a nadie ni lo pegues en otra página. Acá se usa solo para leer cotizaciones: queda en la memoria de esta pestaña y se borra al terminar la descarga, al vencer o al salir.")),
      ...(descarga.hechas > 0 ? [h("p", {}, `Ya bajaron ${descarga.hechas} de ${descarga.total} empresas. Con otro token se sigue desde ahí.`)] : []),
      h("label", { for: "token-iol", class: "etiqueta" }, "Token de acceso de IOL"), campo, error,
      h("div", { class: "acciones" }, boton("Bajar precios y entrenar", usar), elegir, descartar),
      h("details", {}, h("summary", {}, "Cómo conseguir el token"),
        h("ol", {},
          h("li", {}, "En Windows, abrí PowerShell (no el Símbolo del sistema), pegá este bloque y tocá Enter."),
          h("li", {}, "Escribí ahí tu usuario y tu contraseña de IOL. La contraseña no se ve mientras la escribís."),
          h("li", {}, "Esperá a que diga «Listo: token copiado». Si no pudo, te dice por qué."),
          h("li", {}, "Volvé acá, pegalo y tocá el botón. Dura 15 minutos."),
          h("li", {}, "Después copiá cualquier otra cosa, para sacarlo del portapapeles. Si usás el historial (Windows + V), borralo también de ahí.")),
        h("pre", { tabindex: "0", "aria-label": "Comando de PowerShell" }, h("code", {}, COMANDO)),
        h("div", { class: "acciones" }, boton("Copiar comando", () => {
          navigator.clipboard.writeText(COMANDO).then(() => copiado.replaceChildren("Copiado."), () => copiado.replaceChildren("No se pudo copiar: seleccionalo a mano."));
        }, "secundario"), copiado),
        h("p", { class: "nota" }, "Nunca pegues acá tu contraseña ni el token de renovación (refresh_token).")),
    ];
  }

  function trabajando(titulo: string, ...cuerpo: Node[]) {
    const s = sesion!;
    const queda = h("strong", {}), alerta = h("div", { role: "status" });
    const actualizar = () => {
      const ms = s.vence - Date.now();
      queda.textContent = reloj(ms);
      if (ms <= AVISO_MS && !alerta.hasChildNodes()) alerta.append(aviso("alerta", "El token está por vencer. Si pasa, lo ya bajado se conserva y seguís con otro."));
    };
    actualizar();
    clearInterval(tic);
    tic = setInterval(() => { actualizar(); if (!s.activa && s === sesion && enPausa) { sesion = null; reposo(falla("vencido")); } }, 1000);
    panel.replaceChildren(h("h2", {}, titulo), ...cuerpo, h("p", {}, "El token vence, como mucho, en ", queda, "."), alerta);
  }
  let enPausa = false;

  const olvidar = () => {
    sesion?.olvidar();
    // Si hay una descarga en curso, ella misma vuelve al reposo al cortarse.
    if (enPausa) { sesion = null; reposo(falla("olvidado")); }
  };

  async function bajar() {
    const s = sesion!, d = descarga;
    enPausa = false;
    const barra = h("progress", { max: "100", value: "0", "aria-label": "Avance de la descarga" }) as HTMLProgressElement;
    const texto = h("p", { role: "status" });
    const pintar = () => {
      barra.value = d.total ? (d.largasHechas || d.hechas) / d.total * 100 : 0;
      texto.textContent = d.largasHechas ? `Hay historia para el plazo de 6 meses: ${d.largasHechas} de ${d.total} empresas`
        : d.total ? `Precios de ${d.hechas} de ${d.total} empresas` : "Pidiendo la lista de empresas…";
    };
    pintar();
    trabajando("Bajando precios de IOL", barra, texto, h("div", { class: "acciones" }, boton("Olvidar token", olvidar, "secundario")));
    try {
      await d.seguir(s, pintar);
    } catch (e) {
      if (cerrado) return;
      const motivo = e instanceof FallaIol ? e.motivo : "respuesta";
      if (s.activa) {
        enPausa = true;
        trabajando("Descarga en pausa", h("div", { role: "alert" }, falla(motivo)), texto,
          h("div", { class: "acciones" }, boton("Seguir", () => void bajar()), boton("Olvidar token", olvidar, "secundario")));
      } else {
        sesion = null;
        reposo(falla(motivo));
      }
      return;
    }
    if (cerrado) return;
    s.olvidar();
    sesion = null;
    clearInterval(tic);
    entrenar();
  }

  function entrenar() {
    cortarCorrida = correr(panel, intentos, {
      listo(json, segundos) {
        const i = validar(JSON.parse(json));
        reposo(aviso("info", h("strong", {}, "Listo. "), `Se entrenó en ${segundos} s. El informe está más abajo.`));
        alInforme(i);
      },
      falla: (t) => reposo(aviso("error", h("strong", {}, "No se pudo entrenar. "), t)),
      cancelada: () => reposo(aviso("info", "Entrenamiento cancelado.")),
    }, descarga.resultado!);
    panel.querySelector("h2")!.after(h("p", { class: "nota" }, "Los precios ya bajaron y el token se borró."));
  }

  reposo();
  return {
    panel,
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
