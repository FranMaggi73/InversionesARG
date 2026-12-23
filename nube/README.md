# Página web

Demo pública del predictor. Es una página estática en TypeScript, sin servidor ni cuentas: entrena el modelo en el navegador del visitante, con el mismo código Python de `../modules`.

## Verla en tu computadora

Hace falta Node 24.12 o más nuevo.

```
cd nube
npm ci
npm run demo
```

Se abre en http://127.0.0.1:4180. La primera compilación baja de PyPI tres paquetes chicos y comprueba su suma SHA-256.

## Qué es real y qué es inventado

| Parte | Origen |
|---|---|
| Precios, empresas, predicciones | Inventados por `python/datos_ejemplo.py`, al azar y con semilla 2026 |
| Resultado que se ve al abrir | Corrida real sobre esos precios, guardada en `src/ejemplo/resultado.json` |
| Economía | API pública del Banco Central, leída al abrir |
| Noticias | RSS de Ámbito y La Nación, a través de rss2json.com |

Sin internet funciona todo menos economía, noticias y el entrenamiento, que necesita bajar Python la primera vez.

## Cómo entrena

- `src/trabajador.ts` corre Pyodide en un Web Worker y carga los módulos del repositorio sin cambios. `python/puente.py` los llama igual que `predictor.py`, salvo la red, la GPU y el PDF.
- Descarga unos 36 MB, recién al tocar el botón: 28 MB de paquetes desde jsDelivr y el resto desde el mismo sitio. Las versiones están fijas en `motor.json` y un paquete con otra suma SHA-256 se rechaza.
- En una PC de escritorio con Edge: modo rápido, unos 40 s; completo, 102 s.
- `python/metodo_viejo.py` es la forma equivocada de medir, solo para «Antes / Después». Un test comprueba que ningún módulo real la use.

## Seguridad

- `firebase.json` define una política de contenido estricta: solo código propio, y conexiones a jsDelivr, el BCRA y rss2json. Pyodide necesita `wasm-unsafe-eval`; no hizo falta `unsafe-eval`.
- Los textos externos se insertan como texto y los enlaces solo pueden ser http o https.
- La página no pide ni guarda datos personales. En el navegador quedan el tema elegido y, por una hora, las noticias.

## Servicio externo de noticias

Los medios no permiten leer sus RSS desde otra página, así que se usa [rss2json.com](https://rss2json.com) sin clave. Solo pasan por ahí las dos direcciones de `src/noticias.ts`. El servicio ve la IP del visitante y limita los pedidos por IP y por sitio; si falla, la sección lo dice y el resto sigue.

Ámbito ofrece sus RSS para publicarlos en otros sitios. De La Nación no se encontró una condición específica sobre sus RSS. El Cronista no se usa acá porque sus términos piden autorización para difundir contenido.

## Pruebas

```
npm test                                # formato, contrato del informe, noticias, BCRA, seguridad
npm run build && npm run test:navegador # Edge real; CANAL=chrome para Chrome, CAPTURAS=carpeta para guardar imágenes
PYTHON=ruta/python npm run test:paridad # terminal contra navegador; ver pruebas/requisitos-paridad.txt
```

La prueba de paridad exige que las columnas y un modelo sin sorteo den lo mismo en los dos lados. En la corrida completa acepta hasta 2 puntos en aciertos y predicciones y 3 en retorno, porque XGBoost sortea filas y columnas con la biblioteca de cada sistema.

## Publicar en Firebase (plan gratuito Spark)

1. En https://console.firebase.google.com, «Crear un proyecto». No hace falta Analytics ni cargar una tarjeta.
2. Dentro del proyecto, «Hosting» y «Comenzar». Se pueden saltear los pasos que muestra.
3. En esta carpeta, con el identificador del proyecto en lugar de `MI-PROYECTO`:

```
npx firebase-tools@16.0.1 login
npx firebase-tools@16.0.1 deploy --only hosting --project MI-PROYECTO
```

Queda en `https://MI-PROYECTO.web.app`. Spark permite 360 MB de transferencia por día; cada entrenamiento nuevo usa unos 7 MB del sitio, así que alcanza para unos 50 por día. Al pasarse, Firebase deja de servir el sitio hasta que se renueva el cupo; el plan Spark no cobra.

Para bajar la página: `npx firebase-tools@16.0.1 hosting:disable --project MI-PROYECTO`.
