/** «Mi cuenta»: ingreso con Google, precios reales e informes guardados. */
import { banda, boton, copiar, esperando, h, icono } from "./dom.ts";
import * as fb from "./firebase.ts";
import { dia, fechaHora } from "./formato.ts";
import { InformeInvalido, leer, type Informe } from "./informe.ts";
import { panelReales } from "./reales.ts";
import { vistaReal } from "./vista.ts";

const ERRORES: Record<string, string> = {
  "auth/popup-blocked": "El navegador bloqueó la ventana de Google. Permití las ventanas emergentes y probá de nuevo.",
  "auth/unauthorized-domain": "Esta dirección no está habilitada para ingresar. Usá la dirección publicada de la página.",
  "auth/operation-not-allowed": "El ingreso con Google todavía no está activado en Firebase.",
  "auth/configuration-not-found": "El ingreso con Google todavía no está activado en Firebase.",
  "auth/network-request-failed": "No hay conexión con Google. Revisá internet y probá de nuevo.",
  "auth/user-disabled": "Esta cuenta está deshabilitada.",
  "permission-denied": "Firebase no permitió la operación. Puede que tu cuenta ya no esté autorizada.",
  "resource-exhausted": "Se alcanzó el límite gratuito de Firebase por hoy. Probá mañana.",
  "demasiado-grande": "El informe es demasiado grande para guardarlo.",
  "sin-respuesta": "Firebase no contestó. Revisá internet o si un bloqueador frena a googleapis.com, y probá de nuevo.",
  "sin-confirmar": "Se mandó, pero no se pudo comprobar que haya quedado guardado. Probá de nuevo: no se va a duplicar.",
  unavailable: "No hay conexión con Firebase. Revisá internet y probá de nuevo.",
};
// Firestore llama «unknown» a un pedido que el navegador no pudo hacer: sin red o frenado por una extensión.
ERRORES.unknown = "No se pudo hablar con Firebase. Revisá internet o si un bloqueador frena a googleapis.com, y probá de nuevo.";
const codigo = (e: unknown) => (typeof e === "object" && e !== null && "code" in e ? String(e.code) : "");
const mensaje = (e: unknown) => ERRORES[codigo(e)] ?? "Algo falló y no se completó. Probá de nuevo.";

type Fila = { id: string; informe: Informe | null; motivo?: string };

let raiz: HTMLElement;
/** Cambia con cada ingreso o salida: lo que llega tarde de una sesión anterior se descarta. */
let sesion = 0;
let cerrar = () => {};
const mostrar = (...hijos: Node[]) => raiz.replaceChildren(...hijos);
/** Pantallas de una sola cosa: entrar, esperar o pedir permiso. */
const puerta = (titulo: string, ...hijos: Node[]) => mostrar(h("div", { class: "ancho puerta" }, h("h1", {}, titulo), ...hijos));
const salir = () => { cerrar(); void fb.salir(); };

export function iniciar(donde: HTMLElement) {
  raiz = donde;
  puerta("Mi cuenta", h("p", { role: "status" }, "Conectando…"));
  fb.alCambiarSesion((uid) => void cambiar(uid));
}

async function cambiar(uid: string | null) {
  const esta = ++sesion;
  cerrar();
  cerrar = () => {};
  if (uid === null) return pantallaIngreso();
  puerta("Mi cuenta", h("p", { role: "status" }, "Revisando tu cuenta…"));
  try {
    const puede = await fb.autorizado(uid);
    if (esta !== sesion) return;
    if (puede) pantallaCuenta(uid, esta);
    else pantallaSinPermiso(uid);
  } catch (e) {
    if (esta !== sesion) return;
    puerta("Mi cuenta", h("div", { role: "alert" }, banda("mal", mensaje(e))),
      h("div", { class: "botones" }, boton("Reintentar", () => void cambiar(uid)), boton("Salir", salir, "secundario")));
  }
}

function pantallaIngreso(error?: string) {
  const b = boton("Entrar con Google", async () => {
    b.disabled = true;
    try {
      await fb.entrar();
    } catch (e) {
      const cancelado = ["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(codigo(e));
      pantallaIngreso(cancelado ? undefined : mensaje(e));
    }
  }, "grande");
  puerta("Con precios de verdad.", h("p", {}, "Entrená el modelo con cotizaciones reales de IOL y guardá tus informes. Las demás cuentas no los ven."),
    ...(error === undefined ? [] : [h("div", { role: "alert" }, banda("mal", error))]), b,
    h("p", { class: "nota" }, "Es para personas autorizadas. ", h("a", { href: "#demo" }, "La demo funciona sin ingresar"), "."));
}

function pantallaSinPermiso(uid: string) {
  puerta("Falta que te habiliten.", h("div", { role: "status" }, h("p", {}, "Tu cuenta todavía no está autorizada. Pasale este identificador a quien administra la página:")),
    h("p", {}, h("code", { id: "uid" }, uid)), h("div", { class: "botones" }, ...copiar(uid, "Copiar identificador")),
    h("div", { class: "botones" }, boton("Ya me autorizaron", () => void cambiar(uid)), boton("Salir", salir, "secundario")),
    h("p", { class: "nota" }, "Mientras tanto podés usar ", h("a", { href: "#demo" }, "la demo"), "."));
}

const interpretar = (g: fb.Guardado): Fila => {
  try {
    return { id: g.id, informe: leer(g.contenido) };
  } catch (e) {
    return { id: g.id, informe: null, motivo: e instanceof InformeInvalido ? e.message : "no se pudo leer" };
  }
};

function pantallaCuenta(uid: string, esta: number) {
  let filas: Fila[] | null = null, falloLista: string | null = null, ocupado = false;
  /** Lo que se está viendo (null = informe nuevo) y lo entrenado en esta visita. */
  let abierto: Informe | null = null;
  const entrenados: Informe[] = [], confirmados = new Set<string>();
  /** Qué pasó con el último intento de guardar el informe abierto. */
  let intento: { id: string; estado: "guardando" | "listo" | "error"; texto?: string } | null = null;
  const nota = h("div", { role: "status", class: "aviso-lista" }), lista = h("div", {}), visor = h("div", { id: "informe", tabindex: -1 });
  const reales = panelReales((i) => { entrenados.unshift(i); abrir(i); });
  /** Se leyó de la base, igual: al guardarlo o en la lista. */
  const guardado = (i: Informe) => confirmados.has(fb.idDe(i)) || (filas?.some((x) => x.id === fb.idDe(i) && JSON.stringify(x.informe) === JSON.stringify(i)) ?? false);
  const sinGuardar = () => entrenados.filter((i) => !guardado(i));
  // Un informe sin guardar vive solo en esta pestaña: el navegador pregunta antes de cerrarla.
  const alIrse = (e: BeforeUnloadEvent) => { if (sinGuardar().length) e.preventDefault(); };
  addEventListener("beforeunload", alIrse);
  cerrar = () => { reales.cerrar(); removeEventListener("beforeunload", alIrse); };
  const irse = () => { if (!sinGuardar().length || confirm("Hay un informe sin guardar. Si salís, se pierde. ¿Salir igual?")) salir(); };
  const nuevo = boton("Informe nuevo", () => abrir(null));

  const viendo = (i: Informe | null) => i !== null && abierto !== null && fb.idDe(i) === fb.idDe(abierto);

  function abrir(i: Informe | null) {
    abierto = i;
    nota.replaceChildren();
    pintarLista();
    pintarVisor();
    scrollTo(0, 0);
    if (i) visor.focus({ preventScroll: true });
  }

  /** El botón de cada informe, y el de borrar si está guardado. */
  function renglon(cuando: string, detalle: string, i: Informe | null, id?: string) {
    const b = boton(h("span", {}, cuando, h("small", {}, detalle)), () => abrir(i), "informe");
    b.setAttribute("aria-label", `Abrir el informe del ${cuando}, ${detalle}`);
    if (viendo(i)) b.setAttribute("aria-current", "true");
    b.disabled = i === null;
    if (id === undefined) return h("li", {}, b);
    const borrar = boton(icono("borrar"), () => { if (confirm(`¿Borrar el informe del ${cuando}? No se puede deshacer.`)) void operar("Informe borrado.", async () => {
      await fb.borrar(uid, id);
      confirmados.delete(id);
      if (abierto && fb.idDe(abierto) === id) abierto = null;
    }); }, "solo-icono");
    borrar.setAttribute("aria-label", `Borrar el informe del ${cuando}`);
    borrar.disabled = ocupado;
    return h("li", {}, b, borrar);
  }

  function pintarLista() {
    const suelto = sinGuardar().map((i) => renglon(fechaHora(i.generado_en), "sin guardar", i));
    const renglones = [...suelto, ...(filas ?? []).map((x) => renglon(fechaHora(new Date(Number(x.id)).toISOString()), x.informe ? `precios al ${dia(x.informe.datos_hasta)}` : `no se puede usar (${x.motivo})`, x.informe, x.id))];
    lista.replaceChildren(h("h2", {}, "Informes guardados"), ...(renglones.length ? [h("ul", {}, ...renglones)] : []),
      ...(falloLista !== null ? [banda("mal", h("p", {}, falloLista), boton("Reintentar", () => void cargar(), "secundario"))]
        : filas === null ? [esperando("Buscando tus informes", 2)]
        : filas.length === 0 ? [h("p", { class: "nota" }, "Todavía no guardaste ninguno. Cuando entrenes uno y lo guardes, queda acá.")]
        : filas.length >= fb.MAXIMO_LISTA ? [h("p", { class: "nota" }, `Se listan los ${fb.MAXIMO_LISTA} más nuevos. Los anteriores aparecen al borrar alguno.`)] : []));
    if (abierto) nuevo.removeAttribute("aria-current"); else nuevo.setAttribute("aria-current", "true");
  }

  function pintarVisor() {
    const i = abierto;
    reales.panel.hidden = i !== null;
    visor.hidden = i === null;
    if (!i) return visor.replaceChildren();
    visor.replaceChildren(cabecera, ...vistaReal(i));
    pintarCabecera();
  }

  /** Queda fija arriba del informe: ahí están el estado, el botón y lo que haya fallado. */
  const cabecera = h("div", { class: "cabecera-informe" });
  let dibujado = "";
  function pintarCabecera() {
    const i = abierto;
    if (!i) return;
    const listo = guardado(i), este = intento?.id === fb.idDe(i) ? intento : null, propio = entrenados.includes(i);
    // Redibujar lo mismo haría que un lector de pantalla repita el aviso.
    const estado = JSON.stringify([fb.idDe(i), listo, este, propio, ocupado]);
    if (estado === dibujado) return;
    dibujado = estado;
    const guardar = boton(este?.estado === "guardando" ? "Guardando…" : este?.estado === "error" ? "Reintentar" : "Guardar informe", () => void guardarAbierto(i));
    guardar.disabled = ocupado;
    cabecera.className = `cabecera-informe ${listo ? "guardado" : "sin-guardar"}`;
    cabecera.replaceChildren(
      h("div", { role: "status" }, h("p", {}, icono(listo ? "ok" : "no"), h("strong", {}, listo ? "Informe guardado" : "Este informe no está guardado"), listo ? ` del ${fechaHora(i.generado_en)}` : ""),
        !listo && h("p", { class: "nota" }, "Si cerrás la página, se pierde."),
        listo && este?.estado === "listo" && h("p", { class: "nota" }, "Lo volvimos a leer de la base y está completo.")),
      h("div", { class: "botones" }, propio && reales.precios(), !listo && guardar),
      ...(!listo && este?.estado === "error" ? [h("div", { role: "alert" }, banda("mal", h("p", {}, h("strong", {}, "No se guardó. "), este.texto!)))] : []));
  }

  async function guardarAbierto(i: Informe) {
    if (ocupado) return;
    const id = fb.idDe(i);
    ocupado = true;
    intento = { id, estado: "guardando" };
    nota.replaceChildren();
    pintarLista();
    pintarCabecera();
    try {
      await fb.guardar(uid, i);
      intento = { id, estado: "listo" };
      confirmados.add(id);
    } catch (e) {
      intento = { id, estado: "error", texto: mensaje(e) };
    }
    if (esta !== sesion) return;
    ocupado = false;
    pintarLista();
    pintarCabecera();
    await cargar();
  }

  /** Una operación por vez; al terminar relee la lista. */
  async function operar(listo: string, accion: () => Promise<void>) {
    if (ocupado) return;
    ocupado = true;
    pintarLista();
    pintarCabecera();
    nota.replaceChildren(h("p", {}, "Un momento…"));
    let resultado: HTMLElement;
    try {
      await accion();
      resultado = h("p", {}, listo);
    } catch (e) {
      resultado = banda("mal", mensaje(e));
    }
    if (esta !== sesion) return;
    ocupado = false;
    await cargar();
    if (esta === sesion) nota.replaceChildren(resultado);
  }

  async function cargar() {
    let nuevas: Fila[] | null = null, fallo: string | null = null;
    try { nuevas = (await fb.listar(uid)).map(interpretar); } catch (e) { fallo = mensaje(e); }
    if (esta !== sesion) return;
    filas = nuevas ?? filas;
    falloLista = fallo;
    pintarLista();
    if (abierto) pintarCabecera(); else pintarVisor();
  }

  const lado = h("aside", { class: "lado", "aria-label": "Tus informes" }, nuevo, lista, nota, boton("Salir", irse, "secundario salir"));
  // En pantallas angostas la lista queda debajo del informe: este botón lleva hasta ahí.
  const bajar = boton("Tus informes guardados", () => { lado.scrollIntoView(); nuevo.focus({ preventScroll: true }); }, "enlace solo-angosto");
  mostrar(h("div", { class: "cuenta" }, lado, h("div", { class: "trabajo" }, bajar, reales.panel, visor)));
  pintarLista();
  pintarVisor();
  void cargar();
}
