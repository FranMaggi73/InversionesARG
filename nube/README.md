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
- La página abre con esa copia. Si tiene más de un día, pide una sola vez el último precio de todas (`data912.com/live/arg_stocks`, unos 3 KB) y la historia de la empresa elegida (unos 138 KB). La lista queda una hora en el navegador y la historia, un día. No hay ninguna tarea programada ni pedidos repetidos.
- La inflación y el dólar hasta hoy son un pedido por serie al Banco Central, que comparten la lista y la empresa elegida.
- Si data912 no contesta en 12 segundos o manda algo raro, queda la copia y se dice, con el motivo y la fecha.

Antes de usar una respuesta se revisan la forma, las fechas, los ceros y los saltos, y que coincida con la copia (`src/data912.ts`). Se descartan los días corruptos conocidos, como el 03/08/2023. Las divisiones de acciones siguen la regla de `modules/splits.py`: se corrigen las confirmadas, y una empresa con un salto sin explicar no se muestra.

### El último precio de todas

Está en `src/ultimos.ts`.

- **La respuesta no trae fecha.** En feriados, fines de semana o antes de abrir, el precio es el de la última rueda; durante la rueda, cambia. La página dice cuándo lo consultó y que puede ser de ese día o del último día de bolsa. Un volumen en cero no lo descarta: el precio sigue siendo el último que hubo.
- **Los precios vienen sin ajustar.** Cada uno se compara con el último de la copia. Si el cambio se aleja de la mediana de las demás tanto como 50 % para arriba o 33 % para abajo, el mismo límite de `modules/splits.py`, no se usa. La excepción es un split confirmado posterior a la copia. Esa empresa sigue con su precio anterior, y la página lo avisa con la fecha.
- Un precio faltante, en cero, en texto o repetido tampoco se usa. Si no sirve ni la mitad de la lista, si todo el panel cambió por 4 o más después de descontar la inflación, o si falta la inflación reciente, queda la copia entera.
- La comparación de la empresa elegida termina en el mismo precio que la lista. El rango y la peor caída usan solo la historia, que sí tiene fechas.

### Cada cuánto volver a publicar

Ya no hace falta hacerlo seguido: alcanza con **cada tres meses**, y cuando se agregue un split a la tabla. Lo que envejece es esto:

| La copia tiene | Rango a 1 mes, empresa de volatilidad media | La empresa que más cambia | Empresas que se apartarían sin haber tenido un split |
|---|---|---|---|
| Al día | −14,1 % a 21,5 % | | |
| 1 mes | −14,4 % a 20,8 % | 1,1 puntos | 0,3 % |
| 3 meses | −12,4 % a 21,0 % | 2,3 puntos | 2 % |
| 6 meses | −12,6 % a 25,6 % | 6,3 puntos | 6 % |

Las tres primeras columnas salen de recortar la copia del 23/12/2026 (`node scripts/envejecer.ts`); la última, de los precios desde 2006. Con una copia vieja también es más fácil que un split sin confirmar pase por una baja común: para tapar un 2 a 1, la acción tendría que haberle ganado al resto por más de 33 %, y eso pasó en el 1 % de los casos a un mes y en el 9 % a seis.

## Límites

- Las 16 empresas son las que hoy siguen cotizando. Faltan las que dejaron de hacerlo, y eso mejora la historia.
- No cuenta dividendos, impuestos ni comisiones.
- El dólar minorista del Banco Central empieza en junio de 2010. Durante el cepo no cualquiera podía comprarlo.
- El CER sigue a la inflación oficial, que entre 2007 y 2015 fue muy cuestionada por baja.
- El rango se midió con las 16 empresas juntas. En 2025 y 2026 el precio terminó por debajo más veces de lo esperado.

## Seguridad

- La CSP de `firebase.json` permite, además del propio sitio, solo estas direcciones: `data912.com/historical/stocks/`, `data912.com/live/arg_stocks`, `api.bcra.gob.ar/estadisticas/v4.0/` y `api.rss2json.com/v1/api.json`.
- `firestore.rules` niega todo. La página ya no usa la base; lo que había quedó guardado y se ve desde la consola de Firebase.
- Los textos externos se insertan como texto y los enlaces solo pueden ser http o https.
- En el navegador quedan el tema elegido, las noticias y la lista de últimos precios por una hora, y la historia de cada empresa elegida por un día.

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
