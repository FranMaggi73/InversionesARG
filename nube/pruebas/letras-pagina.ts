/** Muestra el apartado suelto, con los estilos de la página. No se publica. */
import "../src/estilo.css";
import { crear } from "../src/letras/index.ts";

document.getElementById("contenido")!.append(crear());
