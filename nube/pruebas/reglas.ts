/** Reglas de Firestore contra el emulador: npm run test:reglas */
import { readFileSync } from "node:fs";
import { assertFails as no, assertSucceeds as si, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc } from "firebase/firestore";

const env = await initializeTestEnvironment({ projectId: "demo-inversionesarg", firestore: { host: "127.0.0.1", port: 8385, rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") } });
const MS = Date.parse("2026-01-14T18:00:00-03:00"), ID = String(MS);
const informe = (cambios: object = {}) => ({ version: 2, generado_en: Timestamp.fromMillis(MS), datos_hasta: "2026-01-14", contenido: "{}", guardado_en: serverTimestamp(), ...cambios });
const base = (uid?: string) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
type Base = ReturnType<typeof base>;
const suyo = (db: Base, uid = "ana", id = ID) => doc(db, "usuarios", uid, "informes", id);
const lista = (db: Base, uid = "ana", n = 20) => query(collection(db, "usuarios", uid, "informes"), orderBy("generado_en", "desc"), limit(n));
const ana = base("ana"), beto = base("beto"), caro = base("caro"), nadie = base();

const todosNo = (pedidos: Promise<unknown>[]) => Promise.all(pedidos.map((p) => no(p)));

async function preparar() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    for (const u of ["ana", "beto"]) await setDoc(doc(c.firestore(), "autorizados", u), {});
    await setDoc(suyo(c.firestore() as unknown as Base), informe());
    await setDoc(suyo(c.firestore() as unknown as Base, "caro"), informe());
  });
}
const pruebas: Record<string, () => Promise<unknown>> = {
  async "dueña autorizada: guarda, lista, abre y borra lo suyo"() {
    await si(deleteDoc(suyo(ana)));
    await si(setDoc(suyo(ana), informe()));
    await si(getDoc(suyo(ana)));
    if ((await si(getDocs(lista(ana)))).size !== 1) throw new Error("debía haber un informe");
    await si(deleteDoc(suyo(ana)));
  },
  async "otra persona autorizada no ve ni toca lo ajeno"() {
    await todosNo([getDoc(suyo(beto)), getDocs(lista(beto)), deleteDoc(suyo(beto)), setDoc(suyo(beto, "ana", "1"), informe()), getDocs(query(collectionGroup(beto, "informes"), limit(5)))]);
  },
  async "quien no está autorizado no guarda ni lee, ni siquiera lo propio"() {
    await todosNo([getDoc(suyo(caro, "caro")), getDocs(lista(caro, "caro")), deleteDoc(suyo(caro, "caro")), setDoc(suyo(caro, "caro", "1"), informe({ generado_en: Timestamp.fromMillis(1) }))]);
  },
  async "sin ingresar no se puede nada"() {
    await todosNo([getDoc(suyo(nadie)), getDocs(lista(nadie)), setDoc(suyo(nadie), informe()), getDoc(doc(nadie, "autorizados", "ana"))]);
  },
  async "autorizados: cada uno ve solo su estado y nadie escribe"() {
    if (!(await si(getDoc(doc(ana, "autorizados", "ana")))).exists()) throw new Error("ana figura");
    if ((await si(getDoc(doc(caro, "autorizados", "caro")))).exists()) throw new Error("caro no figura");
    await todosNo([getDoc(doc(caro, "autorizados", "ana")), getDocs(collection(ana, "autorizados")), setDoc(doc(caro, "autorizados", "caro"), {}), setDoc(doc(ana, "autorizados", "caro"), {}), updateDoc(doc(ana, "autorizados", "ana"), { x: 1 }), deleteDoc(doc(ana, "autorizados", "beto"))]);
  },
  async "un informe inválido o demasiado grande se rechaza"() {
    await deleteDoc(suyo(ana));
    const { contenido: _, ...incompleto } = informe();
    const malos: object[] = [incompleto, informe({ token: "x" }), informe({ version: 1 }), informe({ version: "2" }), informe({ generado_en: "2026-01-14" }), informe({ datos_hasta: "ayer" }), informe({ datos_hasta: 5 }),
      informe({ contenido: { a: 1 } }), informe({ contenido: "" }), informe({ contenido: "x".repeat(300_001) }), informe({ guardado_en: Timestamp.fromMillis(MS) })];
    for (const m of malos) await no(setDoc(suyo(ana), m));
    await no(setDoc(suyo(ana, "ana", "otro"), informe()));
    const futuro = Date.now() + 3 * 86_400_000;
    await no(setDoc(suyo(ana, "ana", String(futuro)), informe({ generado_en: Timestamp.fromMillis(futuro) })));
    await si(setDoc(suyo(ana), informe({ contenido: "x".repeat(300_000) })));
  },
  async "un informe guardado no se modifica"() {
    await no(updateDoc(suyo(ana), { datos_hasta: "2026-01-15" }));
    await no(setDoc(suyo(ana), informe({ contenido: "[]" })));
  },
  async "listar exige el límite y lo demás está cerrado"() {
    await no(getDocs(lista(ana, "ana", 21)));
    await no(getDocs(collection(ana, "usuarios", "ana", "informes")));
    for (const ruta of ["otra/x", "usuarios/ana", "usuarios/ana/otra/x", `usuarios/ana/informes/${ID}/sub/x`]) {
      await no(getDoc(doc(ana, ruta)));
      await no(setDoc(doc(ana, ruta), { a: 1 }));
    }
  },
};
let fallas = 0;
for (const [nombre, f] of Object.entries(pruebas)) {
  await preparar();
  try { await f(); console.log(`ok    ${nombre}`); } catch (e) { fallas++; console.error(`FALLA ${nombre}\n${e instanceof Error ? e.stack : e}`); }
}
await env.cleanup();
console.log(`${Object.keys(pruebas).length - fallas} de ${Object.keys(pruebas).length} pruebas de reglas bien`);
process.exit(fallas ? 1 : 0);
