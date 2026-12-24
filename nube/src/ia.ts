/**
 * «Copiar para preguntarle a tu IA»: arma un texto con lo que se ve en pantalla y lo deja en el portapapeles. No se conecta con
 * ninguna IA ni manda nada: lo pega la persona donde quiera.
 */
import { SITIO } from "./analisis.ts";
import { boton, h, icono } from "./dom.ts";
import { avisoViejo } from "./formato.ts";

export interface Pregunta { rotulo: string; /** Lo que se le pide a la IA. */ pedido: string }
/** Todo ya calculado y escrito como en pantalla. `preguntas`: solo las que estos datos permiten contestar. */
export interface Ficha { /** De cuándo es el precio más viejo que se usa. */ dia: string; id: string; que: string; datos: string[]; fuentes: string[]; advertencias: string[]; preguntas: Pregunta[] }

export const EXPLICAR: Pregunta = { rotulo: "Explicame esto como si no supiera nada", pedido: "Explicame qué es esto y qué significan estos números, como si no supiera nada de inversiones. Empezá por lo más importante." };
export const RIESGOS: Pregunta = { rotulo: "¿Qué riesgos tiene?", pedido: "¿Qué riesgos tiene esto? Contame qué puede salir mal y cuánta plata podría perder según estos datos, del riesgo más importante al menos importante." };

/** El texto que se copia. Sin espacios raros, para que se pueda pegar en cualquier lado. */
export function textoIA(x: Ficha, p: Pregunta): string {
  const puntos = (l: string[]) => l.map((y) => `- ${y}`);
  return ["MI PREGUNTA", p.pedido, "", "CÓMO RESPONDERME", ...puntos([
    "Usá solo los datos de este mensaje. No busques ni agregues otros números.",
    "Si para contestar falta algún dato, decime cuál falta. No lo completes ni lo supongas.",
    "No me recomiendes comprar, vender ni esperar, ni me digas qué me conviene.",
    "No inventes pronósticos: lo que ya pasó no dice qué va a pasar.",
    "Hablame en español simple. Si usás una palabra técnica, explicala.",
  ]), "", `LOS DATOS: ${x.que}`, ...puntos(x.datos), "", "TENÉ EN CUENTA", ...puntos([avisoViejo(x.dia), ...x.advertencias].filter(Boolean)), "", "DE DÓNDE Y DE CUÁNDO SON", ...puntos(x.fuentes), `- Cuentas hechas por InversionesARG: ${SITIO}#${x.id}`, ""].join("\n").replace(/[\u00a0\u202f]/g, " ");
}

export function bloqueIA(id: string) {
  let ficha: Ficha | null = null;
  const cual = h("select", { id: `${id}-ia-pregunta` }) as HTMLSelectElement, dice = h("p", { class: "dice", role: "status" });
  const texto = h("textarea", { id: `${id}-ia-texto`, readonly: "", rows: 12 }) as HTMLTextAreaElement, aMano = h("div", { class: "a-mano" }, h("label", { for: `${id}-ia-texto` }, "El texto para copiar a mano:"), texto);
  const limpiar = () => { dice.replaceChildren(); aMano.hidden = true; };
  async function copiar() {
    limpiar();
    const t = textoIA(ficha!, ficha!.preguntas[cual.selectedIndex]!);
    try {
      await navigator.clipboard.writeText(t);
      dice.replaceChildren(icono("ok"), "Copiado. Ahora abrí tu IA y pegalo ahí.");
    } catch {
      // Sin permiso, o en un navegador que no deja: se muestra, ya seleccionado
      texto.value = t;
      aMano.hidden = false;
      dice.replaceChildren("Tu navegador no nos dejó copiarlo. Copiá vos el texto de acá abajo.");
      texto.focus();
      texto.select();
    }
  }
  cual.addEventListener("change", limpiar);
  aMano.hidden = true;
  const nodo = h("section", { class: "ia", "aria-labelledby": `t-${id}-ia` }, h("h2", { id: `t-${id}-ia` }, "¿Querés que una IA te lo explique?"),
    h("div", { class: "ia-fila" }, h("div", {}, h("label", { for: `${id}-ia-pregunta` }, "Quiero preguntarle"), cual), boton("Copiar para preguntarle a tu IA", () => void copiar())), dice, aMano,
    h("p", { class: "nota" }, "La IA puede equivocarse, y lo que diga no es una recomendación. Esta página no se conecta con ninguna: solo copia el texto para que lo pegues vos."));
  return {
    nodo,
    /** Con cada cambio en pantalla. Lo copiado antes ya no es lo que se ve, así que se borra el aviso. */
    pintar(x: Ficha) {
      const rotulos = x.preguntas.map((p) => p.rotulo), previa = cual.value;
      if (rotulos.join() !== [...cual.options].map((o) => o.value).join()) { cual.replaceChildren(...rotulos.map((r) => new Option(r, r))); cual.value = rotulos.includes(previa) ? previa : rotulos[0]!; }
      ficha = x;
      limpiar();
    },
  };
}
