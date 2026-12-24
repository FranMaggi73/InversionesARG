/** Corre el comando de la página en Windows PowerShell 5.1 contra un IOL simulado, sin tocar el portapapeles. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { promisify } from "node:util";
import { COMANDO } from "./comando.ts";

const URL_IOL = "https://api.invertironline.com/token", CLAVE = `ñÁ&=+%"'$x \\ @€`, USUARIO = "ana+prueba@example.com";
const RESPUESTA = JSON.stringify({ access_token: "ACCESO-1", refresh_token: "RENOVACION-2", expires_in: 900 }, null, 1);
const carpeta = mkdtempSync(join(tmpdir(), "comando-"));
after(() => rmSync(carpeta, { recursive: true, force: true }));
const comillas = (t: string) => `'${t.replaceAll("'", "''")}'`;

let numero = 0;
async function correr(direccion: string) {
  assert.equal(COMANDO.split(URL_IOL).length, 2);
  const archivo = join(carpeta, `${++numero}.ps1`);
  // Las funciones tienen prioridad sobre los comandos del mismo nombre.
  writeFileSync(archivo, `\uFEFF[Console]::OutputEncoding = [Text.Encoding]::UTF8
function Read-Host($m, [switch]$AsSecureString) { if ($AsSecureString) { ConvertTo-SecureString ${comillas(CLAVE)} -AsPlainText -Force } else { ${comillas(USUARIO)} } }
$t = "VIEJO" # una variable previa no debe confundirse con el token
function Set-Clipboard { process { "COPIADO[$_]" } }
"VERSION $($PSVersionTable.PSVersion.Major).$($PSVersionTable.PSVersion.Minor)"
${COMANDO.replace(URL_IOL, direccion)}
`);
  const { stdout, stderr } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", archivo]);
  assert.equal(stderr, "");
  const [version, ...lineas] = stdout.trim().split(/\r?\n/);
  assert.equal(version, "VERSION 5.1");
  return lineas;
}
async function conServidor(estado: number, cuerpo: string) {
  const pedidos: { metodo?: string; tipo?: string; cuerpo: string }[] = [];
  const s = createServer((q, r) => {
    let c = "";
    q.on("data", (d) => { c += d; }).on("end", () => { pedidos.push({ metodo: q.method, tipo: q.headers["content-type"], cuerpo: c }); r.writeHead(estado).end(cuerpo); });
  });
  await new Promise<void>((bien) => s.listen(0, "127.0.0.1", bien));
  const direccion = `http://127.0.0.1:${(s.address() as AddressInfo).port}/token`;
  try { return { lineas: await correr(direccion), pedidos, direccion }; } finally { s.close(); }
}
const opciones = { skip: process.platform !== "win32" && "necesita Windows PowerShell 5.1", concurrency: true };

test("comando del token", opciones, async (t) => {
  await Promise.all([
    t.test("200: manda bien los símbolos y copia solo el token de acceso", async () => {
      const { lineas, pedidos } = await conServidor(200, RESPUESTA);
      assert.deepEqual(lineas, ["COPIADO[ACCESO-1]", "Listo: token copiado."]);
      assert.equal(pedidos.length, 1);
      assert.deepEqual([pedidos[0]!.metodo, pedidos[0]!.tipo], ["POST", "application/x-www-form-urlencoded"]);
      assert.deepEqual(Object.fromEntries(new URLSearchParams(pedidos[0]!.cuerpo)), { grant_type: "password", username: USUARIO, password: CLAVE });
    }),
    t.test("401: usuario o contraseña", async () => assert.deepEqual((await conServidor(401, '{"error":"x"}')).lineas, ["No se pudo: usuario o contraseña incorrectos."])),
    t.test("403: bloqueo de IOL", async () => assert.deepEqual((await conServidor(403, "<html>\n<b>Cloudflare</b></html>")).lineas, ["IOL bloqueó el pedido. Esperá un minuto y repetí."])),
    t.test("otra respuesta, o 200 sin token: no dice que copió", async () => {
      assert.deepEqual((await conServidor(500, "")).lineas, ["No se pudo. IOL respondió 500."]);
      assert.deepEqual((await conServidor(200, "{}")).lineas, ["No se pudo. IOL respondió 200."]);
    }),
    t.test("sin conexión", async () => {
      const { direccion } = await conServidor(200, RESPUESTA); // ya cerrado: nadie escucha
      assert.deepEqual(await correr(direccion), ["No hay conexión con IOL. Revisá internet y repetí."]);
    }),
  ]);
});

test("la contraseña no va como argumento de curl", () => {
  const curl = COMANDO.split("\n").find((l) => l.includes("curl.exe"))!;
  assert.match(curl, /^ {2}\$r = @\(\$b \| curl\.exe -s -d '@-' -w '\\n%\{http_code\}' https:\/\/api\.invertironline\.com\/token\)$/);
});
