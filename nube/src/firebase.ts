/** Único módulo que habla con Firebase. Se descarga recién al abrir «Mi cuenta». */
import { initializeApp } from "firebase/app";
import { browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, GoogleAuthProvider, initializeAuth, onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
// La versión liviana usa pedidos simples, sin conexión permanente ni caché en disco.
import { collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, limit, orderBy, query, serverTimestamp, setDoc, Timestamp } from "firebase/firestore/lite";
import { FIREBASE } from "./config-firebase.ts";
import { MAXIMO_BYTES, type Informe } from "./informe.ts";

const EMULADOR = import.meta.env.VITE_EMULADOR === "1";
// Los proyectos "demo-" existen solo en los emuladores.
const app = initializeApp(EMULADOR ? { ...FIREBASE, projectId: "demo-inversionesarg" } : FIREBASE);
const auth = initializeAuth(app, { persistence: browserLocalPersistence, popupRedirectResolver: browserPopupRedirectResolver });
const db = getFirestore(app);
if (EMULADOR) {
  connectAuthEmulator(auth, "http://127.0.0.1:9399", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8385);
}

export interface Guardado { id: string; contenido: string }
export const MAXIMO_LISTA = 20; // el mismo límite que firestore.rules
const informes = (uid: string) => collection(db, "usuarios", uid, "informes");

export const alCambiarSesion = (f: (uid: string | null) => void) => onAuthStateChanged(auth, (u) => f(u?.uid ?? null));
export async function entrar() {
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" });
  await signInWithPopup(auth, google);
}
export const salir = () => signOut(auth);

export const autorizado = async (uid: string) => (await getDoc(doc(db, "autorizados", uid))).exists();

export async function listar(uid: string): Promise<Guardado[]> {
  const r = await getDocs(query(informes(uid), orderBy("generado_en", "desc"), limit(MAXIMO_LISTA)));
  return r.docs.map((d) => ({ id: d.id, contenido: String(d.get("contenido")) }));
}

export const idDe = (i: Informe) => String(Date.parse(i.generado_en));

export async function guardar(uid: string, i: Informe) {
  const contenido = JSON.stringify(i);
  if (new TextEncoder().encode(contenido).length > MAXIMO_BYTES) throw Object.assign(new Error("informe demasiado grande"), { code: "demasiado-grande" });
  await setDoc(doc(informes(uid), idDe(i)), {
    version: i.version, generado_en: Timestamp.fromMillis(Date.parse(i.generado_en)), datos_hasta: i.datos_hasta,
    contenido, guardado_en: serverTimestamp(),
  });
}

export const borrar = (uid: string, id: string) => deleteDoc(doc(informes(uid), id));
