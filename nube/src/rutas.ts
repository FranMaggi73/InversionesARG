/** Qué apartado abre cada dirección. */
const INICIAL = "acciones";
/** Lo que está abajo de todos los apartados: un enlace ahí no cambia el que está abierto. */
const COMPARTIDO = ["noticias", "economia", "hoy", "contenido"];
export const INICIO = /^(inicio|cuenta|demo)$/;

/** «bonos» y «bonos-caida» abren Bonos. Lo demás abre Acciones: sus secciones (#esperar, #adivinar) y los enlaces viejos, como #letras. */
export function apartadoDe(id: string, hay: readonly string[], abierto?: string): string {
  if (COMPARTIDO.includes(id)) return abierto ?? INICIAL;
  return hay.find((x) => id === x || id.startsWith(`${x}-`)) ?? INICIAL;
}

/** Va hasta la sección que nombra la dirección, si ya está dibujada. */
export function irA(raiz: HTMLElement): boolean {
  const id = location.hash.slice(1), e = id ? document.getElementById(id) : null;
  if (!e || !(raiz.contains(e) || COMPARTIDO.includes(id))) return false;
  e.scrollIntoView({ behavior: "instant" });
  return true;
}
