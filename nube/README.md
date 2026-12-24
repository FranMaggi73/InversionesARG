# Página web

Muestra en plata cuánto riesgo tiene una acción argentina y cómo le fue a quien compró y esperó. Es una página estática en TypeScript, sin framework, servidor ni cuentas. No predice: explica por qué.

## Verla en tu computadora

Hace falta Node 24.12 o más nuevo.

```
cd nube
npm ci
npm run demo
```

Se abre en http://127.0.0.1:4180. La primera compilación baja los precios, con pausas: tarda unos 15 segundos.

## Qué responde

| Pregunta | De dónde sale |
|---|---|
| ¿Qué puede pasar? | El rango de `modules/model_trainer.py` (`calibrar` y `rango`), a 10 y 21 ruedas, los dos plazos medidos |
| ¿Cuánto puede doler? | La mayor caída desde un máximo desde 2006, en pesos y contando la inflación |
| ¿Y si hubiera comprado y esperado? | Precio de la acción contra el CER y el dólar minorista del Banco Central |
| ¿Se puede adivinar? | Cifras fijas de [RESULTADOS.md](../investigacion/RESULTADOS.md) |
| ¿Entonces qué hago? | Ideas generales, sin recomendar acciones, productos ni momentos |

## Los precios

Son de [data912.com](https://data912.com), el proyecto gratuito de una persona. No es una fuente oficial. Para no cargarlo:

- `scripts/copia.ts` arma al compilar una copia de las 16 empresas (`src/copia/datos.json`, unos 105 KB comprimida). No se sube al repositorio. Si tiene menos de 12 horas no pide nada, y si la descarga falla queda la anterior y avisa. Con `npm run copia -- --forzar` se renueva igual.
- La página abre con esa copia. Recién cuando tiene más de un día pide los precios nuevos, solo de la empresa elegida, y los guarda un día en el navegador.
- Si data912 no contesta en 12 segundos o manda algo raro, queda la copia y se dice, con el motivo y la fecha.

Antes de usar una respuesta se revisan la forma, las fechas, los ceros y los saltos, y que coincida con la copia (`src/data912.ts`). Se descartan los días corruptos conocidos, como el 03/08/2023. Las divisiones de acciones siguen la regla de `modules/splits.py`: se corrigen las confirmadas, y una empresa con un salto sin explicar no se muestra.

**Conviene volver a publicar cada tanto**: así la copia queda más fresca y los visitantes le piden menos a data912.

## Límites

- Las 16 empresas son las que hoy siguen cotizando. Faltan las que dejaron de hacerlo, y eso mejora la historia.
- No cuenta dividendos, impuestos ni comisiones.
- El dólar minorista del Banco Central empieza en junio de 2010. Durante el cepo no cualquiera podía comprarlo.
- El CER sigue a la inflación oficial, que entre 2007 y 2015 fue muy cuestionada por baja.
- El rango se midió con las 16 empresas juntas. En 2025 y 2026 el precio terminó por debajo más veces de lo esperado.

## Seguridad

- La CSP de `firebase.json` permite, además del propio sitio, solo tres orígenes: `data912.com/historical/stocks/`, `api.bcra.gob.ar/estadisticas/v4.0/` y `api.rss2json.com/v1/api.json`.
- `firestore.rules` niega todo. La página ya no usa la base; lo que había quedó guardado y se ve desde la consola de Firebase.
- Los textos externos se insertan como texto y los enlaces solo pueden ser http o https.
- En el navegador quedan el tema elegido, las noticias por una hora y los precios pedidos por un día.

Las noticias son los RSS de Ámbito y La Nación. Llegan por [rss2json.com](https://rss2json.com), que ve la IP del visitante; si falla, la sección lo dice y el resto sigue. El Cronista no se usa porque sus términos piden autorización.

Las tipografías se sirven desde el mismo sitio: Saira y Asap, de Omnibus-Type, con licencia libre OFL (`public/fuentes`).

## Pruebas

```
npm test                                # cuentas, datos, paridad con Python y cifras publicadas
npm run build && npm run test:navegador # Edge real; CANAL=chrome para Chrome, CAPTURAS=carpeta para guardar imágenes
```

- Los casos de `../tests/casos_splits.json` y `../tests/casos_rango.json` los corren las dos implementaciones: `pruebas/paridad.test.ts` y `../tests/test_pagina.py`.
- `pruebas/publicado.test.ts` repite la medición del rango con los precios de la copia y exige la cobertura publicada.
- La prueba del navegador simula toda la red: nunca le pide nada a data912.

## Publicar en Firebase (plan gratuito Spark)

```
npx firebase-tools@16.0.1 login
npx firebase-tools@16.0.1 deploy --only firestore:rules,hosting --project inversiones-arg-73
```

Spark permite 360 MB de transferencia por día. Al pasarse, Firebase deja de servir el sitio hasta que se renueva el cupo; no cobra. Para bajar la página: `npx firebase-tools@16.0.1 hosting:disable --project inversiones-arg-73`.
