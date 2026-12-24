/**
 * Datos públicos de la app web de Firebase (consola > Configuración del proyecto > Tus apps).
 * No son secretos: viajan en la página. Lo que protege los informes son las reglas de
 * firestore.rules. Si cambia el proyecto, cambiar también la CSP de firebase.json;
 * una prueba avisa si no coinciden.
 */
export const FIREBASE = {
  projectId: "inversiones-arg-73",
  appId: "1:327859751512:web:73b0216b0fce3ad9ca182d",
  apiKey: "AIzaSyBloKYVuGBA114YV7OKjTYUTHdvu9F9io8",
  authDomain: "inversiones-arg-73.firebaseapp.com",
};
