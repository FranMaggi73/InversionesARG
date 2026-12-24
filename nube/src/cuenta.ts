/** «Mi cuenta»: ingreso con Google, precios reales e informes guardados. */
import { aviso, boton, h } from "./dom.ts";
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
  unavailable: "No hay conexión con Firebase. Revisá internet y probá de nuevo.",
};
const codigo = (e: unknown) => (typeof e === "object" && e !== null && "code" in e ? String(e.code) : "");
const mensaje = (e: unknown) => ERRORES[codigo(e)] ?? "Algo falló y no se completó. Probá de nuevo.";

type Fila = { id: string; informe: Informe | null; motivo?: string };

let raiz: HTMLElement;
/** Cambia con cada ingreso o salida: lo que llega tarde de una sesión anterior se descarta. */
let sesion = 0;
let cerrar = () => {};
const mostrar = (...hijos: Node[]) => raiz.replaceChildren(h("h1", {}, "Mi cuenta"), ...hijos);
const salir = () => { cerrar(); void fb.salir(); };

export function iniciar(donde: HTMLElement) {
  raiz = donde;
  mostrar(h("p", { role: "status" }, "Conectando…"));
  fb.alCambiarSesion((uid) => void cambiar(uid));
}

async function cambiar(uid: string | null) {
  const esta = ++sesion;
  cerrar();
  cerrar = () => {};
  if (uid === null) return pantallaIngreso();
  mostrar(h("p", { role: "status" }, "Revisando tu cuenta…"));
  try {
    const puede = await fb.autorizado(uid);
    if (esta !== sesion) return;
    if (puede) pantallaCuenta(uid, esta);
    else pantallaSinPermiso(uid);
  } catch (e) {
    if (esta !== sesion) return;
    mostrar(h("div", { role: "alert" }, aviso("error", mensaje(e))),
      h("div", { class: "acciones" }, boton("Reintentar", () => void cambiar(uid)), boton("Salir", salir, "secundario")));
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
  });
  mostrar(h("p", { class: "bajada" }, "Entrená el modelo con precios reales y guardá tus informes. Las demás cuentas no los ven."),
    ...(error === undefined ? [] : [h("div", { role: "alert" }, aviso("error", error))]),
    h("div", { class: "acciones" }, b),
    h("p", { class: "nota" }, "Es para personas autorizadas. La demo funciona sin ingresar."));
}

function pantallaSinPermiso(uid: string) {
  const copiado = h("span", { role: "status" });
  mostrar(h("div", { role: "alert" }, aviso("alerta", h("strong", {}, "Tu cuenta todavía no está autorizada. "), "Pasale este identificador a quien administra la página para que te habilite:")),
    h("p", {}, h("code", { id: "uid" }, uid)),
    h("div", { class: "acciones" },
      boton("Copiar identificador", () => { navigator.clipboard.writeText(uid).then(() => copiado.replaceChildren("Copiado."), () => copiado.replaceChildren("No se pudo copiar: seleccionalo a mano.")); }),
      boton("Ya me autorizaron", () => void cambiar(uid), "secundario"), boton("Salir", salir, "secundario"), copiado),
    h("p", { class: "nota" }, "Mientras tanto podés usar la demo."));
}

const interpretar = (g: fb.Guardado): Fila => {
  try {
    return { id: g.id, informe: leer(g.contenido) };
  } catch (e) {
    return { id: g.id, informe: null, motivo: e instanceof InformeInvalido ? e.message : "no se pudo leer" };
  }
};

function pantallaCuenta(uid: string, esta: number) {
  let filas: Fila[] | null = null, abierto: Informe | null = null, ocupado = false;
  const nota = h("div", { role: "status" }), lista = h("div", {}), visor = h("div", { id: "informe", tabindex: "-1" });
  const reales = panelReales((i) => { abierto = i; nota.replaceChildren(); pintarVisor(); visor.focus(); });
  cerrar = reales.cerrar;

  const guardado = (i: Informe) => filas?.some((x) => x.id === fb.idDe(i)) ?? false;

  function pintarLista() {
    lista.replaceChildren(h("h2", {}, "Informes guardados"), ...(filas === null ? [h("p", {}, "Buscando…")] : filas.length === 0 ? [h("p", {}, "Todavía no guardaste ninguno.")] : [
      h("ul", { class: "guardados" }, ...filas.map((x) => {
        const cuando = fechaHora(new Date(Number(x.id)).toISOString());
        const abrir = boton("Abrir", () => { abierto = x.informe; nota.replaceChildren(); pintarVisor(); visor.focus(); }, "secundario");
        const borrar = boton("Borrar", () => { if (confirm(`¿Borrar el informe del ${cuando}? No se puede deshacer.`)) void operar("Informe borrado.", async () => {
          await fb.borrar(uid, x.id);
          if (abierto && fb.idDe(abierto) === x.id) abierto = null;
        }); }, "secundario");
        abrir.setAttribute("aria-label", `Abrir el informe del ${cuando}`);
        borrar.setAttribute("aria-label", `Borrar el informe del ${cuando}`);
        abrir.disabled = x.informe === null;
        borrar.disabled = ocupado;
        return h("li", {}, h("span", {}, cuando, h("small", {}, x.informe ? `precios al ${dia(x.informe.datos_hasta)}` : `no se puede usar (${x.motivo})`)), abrir, borrar);
      })),
      ...(filas.length >= fb.MAXIMO_LISTA ? [h("p", { class: "nota" }, `Se listan los ${fb.MAXIMO_LISTA} más nuevos. Los anteriores aparecen al borrar alguno.`)] : []),
    ]));
  }

  function pintarVisor() {
    const i = abierto;
    if (!i) return visor.replaceChildren();
    const guardar = boton("Guardar informe", () => void operar("Informe guardado.", () => fb.guardar(uid, i)));
    guardar.disabled = ocupado;
    visor.replaceChildren(h("h2", {}, guardado(i) ? "Informe guardado" : "Informe sin guardar"),
      h("div", { class: "acciones" }, !guardado(i) && guardar, boton("Cerrar informe", () => { abierto = null; pintarVisor(); }, "secundario")), ...vistaReal(i));
  }

  async function recargar() {
    const nuevas = (await fb.listar(uid)).map(interpretar);
    if (esta !== sesion) return;
    filas = nuevas;
    pintarLista();
    pintarVisor();
  }

  /** Una operación por vez; al terminar relee la lista. */
  async function operar(listo: string, accion: () => Promise<void>) {
    if (ocupado) return;
    ocupado = true;
    pintarLista();
    pintarVisor();
    nota.replaceChildren(h("p", {}, "Un momento…"));
    let resultado: HTMLElement;
    try {
      await accion();
      resultado = aviso("info", listo);
    } catch (e) {
      resultado = aviso("error", mensaje(e));
    }
    if (esta !== sesion) return;
    ocupado = false;
    await cargar();
    if (esta === sesion) nota.replaceChildren(resultado);
  }

  async function cargar() {
    try {
      await recargar();
    } catch (e) {
      if (esta !== sesion) return;
      pintarVisor();
      lista.replaceChildren(h("h2", {}, "Informes guardados"), aviso("error", mensaje(e)), h("div", { class: "acciones" }, boton("Reintentar", () => void cargar(), "secundario")));
    }
  }

  mostrar(h("div", { class: "acciones" }, boton("Salir", salir, "secundario")), reales.panel, h("section", { class: "guardar" }, lista, nota), visor);
  pintarLista();
  void cargar();
}
