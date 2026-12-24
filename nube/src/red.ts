/** Baja un JSON público con límite de tiempo y de tamaño, sin cookies. */
export async function bajarJson(url: string, maximo: number, cortar?: AbortSignal): Promise<unknown> {
  const limite = AbortSignal.timeout(12_000);
  const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: cortar ? AbortSignal.any([limite, cortar]) : limite });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const texto = await r.text();
  if (texto.length > maximo) throw new Error("respuesta demasiado grande");
  return JSON.parse(texto);
}
