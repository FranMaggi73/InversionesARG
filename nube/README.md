# Página web

Página estática en TypeScript, sin servidor propio: entrena el modelo en el navegador del visitante, con el mismo código Python de `../modules`. Tiene dos partes: la demo pública, con precios inventados y sin cuentas, y «Mi cuenta», para personas autorizadas.

## Verla en tu computadora

Hace falta Node 24.12 o más nuevo.

```
cd nube
npm ci
npm run demo
```

Se abre en http://127.0.0.1:4180. La primera compilación baja de PyPI tres paquetes chicos y comprueba su suma SHA-256.

## Cuánto se le puede creer

La sección con ese nombre muestra solo lo que se midió en la prueba del informe, por plazo, y nunca un porcentaje sin su referencia:

- cuántas veces acertó si el precio subía o bajaba, al lado de lo que acertaba decir siempre «sube», y la diferencia con su margen de error. Dice que gana o pierde solo si todo el margen queda de un lado; para decir que gana, además tiene que superar a decir siempre «baja»;
- cuántas de cada 100 veces el precio terminó adentro del rango, por debajo y por encima, contra las 80 prometidas;
- en cuántos períodos, sin superponerse, acertó más, igual o menos que decir siempre «sube».

No hay un porcentaje por empresa: con tan pocos períodos no se puede distinguir a una de otra. Los informes anteriores no guardaron el rango ni los períodos, y la página lo dice en lugar de dibujarlos.

Aparte, con la marca «Precios reales», está la medición de 2010 a 2024. Es fija: sus cifras están en `src/historico.ts` y `npm test` comprueba que figuren en [RESULTADOS.md](../investigacion/RESULTADOS.md).

## Qué es real y qué es inventado

| Parte | Origen |
|---|---|
| Precios, empresas, predicciones | Inventados por `python/datos_ejemplo.py`, al azar y con semilla 2026 |
| Resultado que se ve al abrir | Corrida real sobre esos precios, guardada en `src/ejemplo/resultado.json` |
| «Cómo le habría ido de 2010 a 2024» | Medición con precios reales, publicada en `../investigacion/RESULTADOS.md` |
| Economía | API pública del Banco Central, leída al abrir |
| Noticias | RSS de Ámbito y La Nación, a través de rss2json.com |

Sin internet funciona todo menos economía, noticias y el entrenamiento, que necesita bajar Python la primera vez.

## Cómo entrena

- `src/trabajador.ts` corre Pyodide en un Web Worker y carga los módulos del repositorio sin cambios. `python/puente.py` los llama igual que `predictor.py`, salvo la red, la GPU y el PDF.
- Descarga unos 36 MB, recién al tocar el botón: 28 MB de paquetes desde jsDelivr y el resto desde el mismo sitio. Las versiones están fijas en `motor.json` y un paquete con otra suma SHA-256 se rechaza.
- En una PC de escritorio con Edge: modo rápido, unos 20 s; completo, 66 s, con los archivos servidos desde la misma computadora.
- `python/metodo_viejo.py` es la forma equivocada de medir, solo para la comparación «Antes sacaba mejor nota». Un test comprueba que ningún módulo real la use.

## Mi cuenta

Se ingresa con Google y hace falta estar en la lista de autorizados. Firebase se descarga recién al abrir la sección. Desde ahí se puede:

- **Entrenar con precios reales.** Se pega un token de acceso de InvertirOnline (IOL), la página baja tres años de precios de las mismas empresas que `predictor.py` y entrena. Después prueba si IOL tiene historia para el plazo de 6 meses (hasta diez años): si la primera respuesta no llega a 2.016 ruedas, no baja más y ese plazo no aparece. `python/datos_reales.py` lee las respuestas con el código de `modules/data_fetcher.py`, y las series del Banco Central se piden en el momento.
- **Guardar informes** en Firestore, y listarlos, abrirlos o borrarlos. Cada uno ocupa hasta 300 KB. Las demás cuentas no los ven, pero quien administra el proyecto de Firebase sí puede verlos en la consola. Hasta que se guarda, el informe vive solo en esa pestaña: un cartel fijo lo avisa y el navegador pregunta antes de cerrarla. «Informe guardado» aparece solo después de volver a leerlo de la base y comprobar que es igual.
- **Descargar los precios** que respondió IOL, en un archivo que queda en la computadora. No se sube a ningún lado ni lleva el token, el usuario o el correo. Se puede desde la primera empresa, también en una pausa, con un error o si el entrenamiento falla o se cancela. Guarda una fila por rueda, con fecha, precios y volumen, y anota qué falta y por qué. «Sumar la historia larga» agrega hasta diez años de todas las empresas, ajustados y sin ajustar; son dos consultas por empresa y pide otro token. Lo lee `../investigacion/precios_iol.py`. El archivo no se sube al repositorio, que es público.

### Si IOL falla

Cada causa tiene su aviso, con el paso, el estado HTTP y un detalle técnico para copiar. El detalle nombra la consulta, el tamaño y el tiempo; nunca el token, las cabeceras, la respuesta ni datos de la cuenta. Un error de la página dice que es de la página.

- **Lista de empresas:** si falla o viene vacía, se pide tres veces y después se usa una lista fija, la del 24/12/2026 (`PANEL_FIJO` en `src/iol.ts`). El informe lo avisa. Si falta el precio de una empresa, muestra su último cierre, con la fecha.
- **Tres años:** una empresa que falla se anota y se sigue. Con tres seguidas, sin conexión o si IOL pide bajar el ritmo, la descarga queda en pausa y «Seguir» retoma desde ahí.
- **Historia larga:** es optativa. Lo que falla se anota y nunca impide entrenar, guardar ni descargar; después se puede volver a pedir solo lo que falta. Si falla la de alguna empresa, el plazo de 6 meses se entrena sin ella y el informe lo dice.

Diez años de GGAL sin ajustar pesan casi 8 millones de caracteres, porque IOL repite algunos días operación por operación. Se admiten hasta 25 millones por consulta y en memoria queda una fila por rueda: la última del día que tenga todos los precios, igual que elige Python.

### El token de IOL

Ese token también permite operar, así que se trata como una contraseña:

- Vive en la memoria de la pestaña. No va a localStorage, Firestore, la dirección, la consola, los mensajes de error ni al proceso que entrena.
- Se borra al terminar la descarga, al vencer (15 minutos como mucho), al salir, al cerrar la página y con «Olvidar token». Si vence a mitad de camino, lo bajado se conserva y se sigue con otro.
- `src/iol.ts` solo puede hacer dos consultas GET de cotizaciones. La política de contenido (CSP) además impide que la página llame a cualquier otra ruta de IOL.
- Si se pega la respuesta completa, una contraseña o un token de renovación reconocible, se rechaza sin enviarlo. Un token de renovación opaco no se puede distinguir: IOL lo rechazaría.

### Cómo conseguir el token

En Windows, abrir PowerShell (no el Símbolo del sistema), pegar el bloque que trae la página en «Pedile un token a IOL» y tocar Enter. Pide usuario y contraseña de IOL ahí mismo; la contraseña no se ve mientras se escribe. Al terminar muestra «Listo: token copiado», o por qué no pudo. En IOL no hace falta activar nada: el acceso a las API ya viene habilitado.

El comando usa `curl.exe`, que viene con Windows, porque IOL a veces bloquea los pedidos de `Invoke-RestMethod` con un error 403.

## Seguridad

- `firestore.rules` niega todo por defecto. Cada persona lee y escribe solo `usuarios/{su uid}/informes`, y solo si existe `autorizados/{su uid}`, que ninguna página puede escribir. También valida campos, tipos y tamaño.
- `src/config-firebase.ts` tiene los datos públicos del proyecto. No son secretos: lo que protege los informes son las reglas.
- Los textos externos se insertan como texto y los enlaces solo pueden ser http o https.
- En el navegador quedan el tema elegido, las noticias por una hora y, si se ingresó, la sesión de Google hasta tocar «Salir».

Las tipografías se sirven desde el mismo sitio: Saira y Asap, de Omnibus-Type, con licencia libre OFL (`public/fuentes`).

La CSP de `firebase.json` permite, además del propio sitio, solo esto. Pyodide necesita `wasm-unsafe-eval`; no hizo falta `unsafe-eval`.

| Origen | Para qué |
|---|---|
| `cdn.jsdelivr.net/pyodide/…` | Librerías de Python |
| `api.bcra.gob.ar` | Datos del Banco Central |
| `api.rss2json.com` | Noticias |
| `api.invertironline.com`, solo dos rutas | Panel Merval y series históricas |
| `apis.google.com/js/api.js` y `/_/scs/` (código) | Lo carga Firebase para comunicarse con la ventana de Google |
| `inversiones-arg-73.firebaseapp.com/__/auth/iframe` (marco) | Recibe el resultado del ingreso |
| `identitytoolkit.googleapis.com`, `securetoken.googleapis.com` | Ingreso y renovación de la sesión de Google |
| `firestore.googleapis.com`, solo este proyecto | Informes guardados |

`Cross-Origin-Opener-Policy` es `same-origin-allow-popups`. Con `same-origin` la página pierde contacto con la ventana de Google y el ingreso falla; se comprobó con los emuladores.

## Servicio externo de noticias

Los medios no permiten leer sus RSS desde otra página, así que se usa [rss2json.com](https://rss2json.com) sin clave. Solo pasan por ahí las dos direcciones de `src/noticias.ts`. El servicio ve la IP del visitante y limita los pedidos por IP y por sitio; si falla, la sección lo dice y el resto sigue.

Ámbito ofrece sus RSS para publicarlos en otros sitios. De La Nación no se encontró una condición específica sobre sus RSS. El Cronista no se usa acá porque sus términos piden autorización para difundir contenido.

## Pruebas

```
npm test                                # formato, contrato del informe, noticias, BCRA, seguridad
npm run test:comando                    # comando del token, en Windows PowerShell 5.1
npm run test:reglas                     # reglas de Firestore, en el emulador
npm run test:cuenta                     # «Mi cuenta» en Edge, con emuladores e IOL simulado
npm run build && npm run test:navegador # Edge real; CANAL=chrome para Chrome, CAPTURAS=carpeta para guardar imágenes
PYTHON=ruta/python npm run test:paridad # terminal contra navegador; ver pruebas/requisitos-paridad.txt
```

`test:reglas` y `test:cuenta` necesitan Java 25 (`JAVA_HOME` o `PATH`) y bajan firebase-tools 16.0.1 la primera vez. Usan un proyecto ficticio que existe solo en la computadora.

La prueba de paridad corre todo dos veces. Sin sorteo, las columnas, las predicciones y las métricas tienen que ser iguales en los dos lados. Los rangos no dependen del sorteo y se exigen iguales siempre. Con sorteo acepta hasta 2 puntos en aciertos y predicciones y 3 en retorno y en el margen de error, porque XGBoost elige filas y columnas con la biblioteca de cada sistema. Para la forma vieja de medir acepta 4 puntos de aciertos: es lo que varía en una misma computadora al cambiar la semilla.

## Publicar en Firebase (plan gratuito Spark)

Hace falta un proyecto con Hosting y una base Firestore. Para usar otro proyecto, cambiar `src/config-firebase.ts` y las direcciones del proyecto en la CSP de `firebase.json`; `npm test` avisa si no coinciden.

```
npx firebase-tools@16.0.1 login
npx firebase-tools@16.0.1 deploy --only firestore,hosting --project inversiones-arg-73
```

### Activar el ingreso con Google (una sola vez)

Desde la consola: **Authentication > Comenzar > Google > Habilitar**, elegir el correo de asistencia y **Guardar**.

O por línea de comandos, con un archivo `firebase.google.json` en esta carpeta. Git lo ignora, porque lleva un correo y este repositorio es público:

```json
{
  "auth": {
    "providers": {
      "googleSignIn": {
        "oAuthBrandDisplayName": "InversionesARG",
        "supportEmail": "CORREO-DE-QUIEN-ADMINISTRA",
        "authorizedRedirectUris": ["https://inversiones-arg-73.firebaseapp.com/__/auth/handler"]
      }
    }
  }
}
```

```
npx firebase-tools@16.0.1 deploy --only auth --config firebase.google.json --project inversiones-arg-73
```

### Autorizar a una persona

1. La persona entra en «Mi cuenta» y copia el identificador que le muestra la página.
2. En la consola, **Firestore > Iniciar colección** (después, **Agregar documento**): colección `autorizados`, ID del documento igual al identificador. El contenido no importa.
3. La persona toca «Ya me autorizaron».

Para quitarle el acceso, borrar ese documento.

### Límites

Spark permite 360 MB de transferencia por día; cada entrenamiento nuevo usa unos 7 MB del sitio, así que alcanza para unos 50 por día. Al pasarse, Firebase deja de servir el sitio hasta que se renueva el cupo; el plan Spark no cobra.

Para bajar la página: `npx firebase-tools@16.0.1 hosting:disable --project inversiones-arg-73`.
