/** Cada dirección abre su apartado, y las de antes de que hubiera apartados siguen andando. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { apartadoDe, INICIO } from "../src/rutas.ts";

const TODOS = ["acciones", "bonos", "cedears"];
test("las direcciones de siempre abren Acciones", () => {
  for (const id of ["", "riesgo", "caida", "esperar", "repartir", "balances", "adivinar", "ideas", "inicio", "cuenta", "demo", "fiabilidad", "acciones", "letras", "letras-riesgo", "letras-analisis", "bonosx", "%F0"]) assert.equal(apartadoDe(id, TODOS, "bonos"), "acciones", id);
  for (const id of ["inicio", "cuenta", "demo"]) assert.match(id, INICIO);
});
test("cada apartado y sus secciones; uno que todavía no está abre Acciones", () => {
  for (const id of TODOS) assert.deepEqual([apartadoDe(id, TODOS), apartadoDe(`${id}-riesgo`, TODOS)], [id, id]);
  assert.equal(apartadoDe("bonos", ["acciones"]), "acciones");
});
test("noticias y economía son de todos: no cambian el que está abierto", () => {
  assert.deepEqual([apartadoDe("noticias", TODOS, "bonos"), apartadoDe("economia", TODOS), apartadoDe("contenido", TODOS, "cedears")], ["bonos", "acciones", "cedears"]);
});
