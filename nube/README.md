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
| ¿Y si hubiera comprado y esperado? | Precio de la acción contra el CER, el plazo fijo y el dólar minorista del Banco Central |
| ¿Y si reparto entre varias? | La misma plata en una sola empresa o en partes iguales entre 2 a 4, desde el mismo día |
| ¿La empresa gana plata? | Si ganó o perdió cada año, de 2017 a 2024, según sus informes anuales ante la SEC |
| ¿Se puede adivinar? | Cifras fijas de [RESULTADOS.md](../investigacion/RESULTADOS.md) |
| ¿Entonces qué hago? | Ideas generales, sin recomendar acciones, productos ni momentos |

## Los precios

Son de [data912.com](https://data912.com), el proyecto gratuito de una persona. No es una fuente oficial. Para no cargarlo:

- `scripts/copia.ts` arma al compilar una copia de las 16 empresas (`src/copia/datos.json`, unos 110 KB comprimida). No se sube al repositorio. Si tiene menos de 12 horas no pide nada, y si la descarga falla queda la anterior y avisa. Con `npm run copia -- --forzar` se renueva igual.
- **Todas terminan en la misma rueda.** data912 carga cada día de a poco, y por un rato unas empresas lo tienen y otras no. La copia se corta en la última rueda que tienen todas. Una empresa con más de 5 ruedas sin precio está suspendida o dejó de cotizar: queda afuera y no atrasa al resto. Las dos cosas se avisan en la consola. Desde 2020 hubo una sola rueda en la que faltó el precio de una de las 16, así que con 5 de margen no se saca a ninguna por un hueco suelto.
- La página abre con esa copia. Si tiene más de un día, pide una sola vez el último precio de todas (`data912.com/live/arg_stocks`, unos 3 KB) y la historia de la empresa elegida (unos 138 KB). La lista queda una hora en el navegador y la historia, un día. No hay ninguna tarea programada ni pedidos repetidos.
- La inflación, el dólar y la tasa del plazo fijo hasta hoy son un pedido por serie al Banco Central, que comparten la lista y la empresa elegida.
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

## El plazo fijo

Es la serie 1190 del Banco Central, «Tasa de interés de depósitos a plazo fijo en pesos de personas humanas»: diaria, en % nominal anual (TNA), desde el 04/01/2010. La cuenta está en `plazoFijo` (`src/cuentas.ts`): cada 30 días renueva todo a la tasa de ese día, y cada renovación paga TNA × 30 / 365.

- **Por qué esta.** La única serie que dice «a 30 días» (la 12, igual a la 1207) mezcla a personas con empresas y organismos. Antes de 2016 tiene decenas de días sueltos con mucho menos que el día anterior, a veces la mitad: el 26/11/2013 marca 8,79 % entre 16,97 % y 18,13 %. Al renovar cada 30 días, caer en uno de esos cambia el resultado. La 1190 no tiene ninguno. A cambio, junta todos los plazos y empieza en 2010, no en 2006.
- **Es TNA, no TEA.** Sigue de cerca las tasas mínimas que fijaba el Banco Central para personas, que eran TNA: 132,2 % el 20/10/2023 (la mínima era 133 %) y 109,7 % el 20/12/2023 (110 %).
- **Años de control**, de enero a enero: 2019, 58 % contra 52 % de inflación; 2023, 157 % contra 153 %; 2025, 38 % contra 31 %.
- **Huecos.** El más largo es de 7 días, por feriados. Hasta 10 días vale la última tasa. Con más, o antes de 2010, el plazo fijo no se muestra y la página dice por qué.
- Un dato nuevo que cambia por 4 o más respecto del anterior no se usa.
- El plazo fijo cuenta intereses y la acción no cuenta dividendos: es despareja en contra de la acción, y la página lo dice a la vista.

## Repartir

Está en `src/repartir.ts`. Partes iguales el día de la compra y nada más: no se vuelve a repartir, así que el conjunto es el promedio de lo que se multiplicó cada una.

- **Mismas fechas para todas:** desde el mes elegido en la sección anterior, o desde el primer día con precio de todas. Si no llegó el último precio de alguna, todas terminan en la copia. La peor caída usa solo la historia, que tiene fechas.
- **Ejemplo inicial.** La empresa elegida y las dos más negociadas de otro rubro, según precio por cantidad en data912 entre el 24/12/2025 y el 23/12/2026 (`MAS_NEGOCIADAS`). La regla no mira resultados. Con Galicia da YPF y Pampa, y repartir sale mejor en las dos cosas; con YPF da menos plata, y con Pampa, una caída mayor.
- El titular compara contra poner todo en la empresa elegida. Menos de 2 puntos de caída o de 5 % de plata se dice como «casi igual».

## Los balances

Están en `src/balances.json`, un archivo fijo y revisado: cada año con su signo, el campo, el informe de origen y con qué se cruzó. La página no le pide nada a la SEC. `npm run balances` vuelve a bajar los datos (11 consultas, con pausas), avisa las diferencias y termina en error si hay alguna; con `-- --escribir` las guarda para revisarlas con `git diff`. Hace falta una vez por año, después de abril y de octubre.

**La regla, igual para las 11** (`scripts/balances.ts`):

1. El dato es `ProfitLoss`, el resultado final de toda la empresa. Si el informe no lo trae, `ProfitLossAttributableToOwnersOfParent`, la parte de los dueños de las acciones. Pasa en Transportadora de Gas del Sur.
2. Se miran todos los informes anuales (20-F y 20-F/A) que traen el año, porque cada uno lo repite con otro monto. Solo importa el signo.
3. En cada informe se cruza con la parte de los dueños, el resultado por acción y la cuenta de antes de impuestos menos impuestos, lo que haya.
4. El año vale si nada se contradice y al menos un informe se pudo cruzar. El origen anotado es el informe más nuevo que cumple.
5. Si algo choca, queda «sin confirmar», salvo que otro documento de la propia empresa lo aclare. Esas excepciones están en `REVISADOS`, con su enlace.

| | 2017 | 2018 | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 |
|---|---|---|---|---|---|---|---|---|
| BBVA Argentina | ganó | perdió | ganó | ganó | ganó | ganó | ganó | ganó |
| Central Puerto | ganó | ganó | ganó \* | ganó \* | perdió | ganó | ganó | ganó |
| Cresud | ? | ganó | perdió | ganó \* | perdió \* | ganó | ganó | ganó |
| Edenor | ganó | ganó \* | ganó \* | perdió \* | perdió | perdió | ganó | ganó |
| Galicia | ganó | perdió | ganó | ganó | ganó | ganó | ganó | ganó |
| IRSA | ? | ganó | perdió | ganó | perdió | ganó | ganó | perdió |
| Pampa Energía | ganó | ganó | ganó | perdió | ganó | ganó | ganó | ganó |
| Supervielle | perdió | perdió | perdió | ganó | perdió | perdió | ganó | ganó |
| Telecom | ganó | ganó | perdió | perdió | ganó | perdió | perdió | ganó |
| Transp. de Gas del Sur | ganó | ganó | ganó | ganó | ganó | ganó | ganó | ganó |
| YPF | ganó | ganó | perdió | perdió | ? | ganó | perdió | ganó |

\* Aclarado con otro documento de la empresa:

- **Edenor 2018, 2019 y 2020:** `ProfitLoss` está al revés en el informe presentado en 2021. La [memoria de 2019](https://www.edenor.com/files/investors/2025-09/EDENOR-12-2019-Memoria-del-Directorio._0.pdf) da ganancias de $ 6.608 y $ 12.134 millones para los dos primeros, y el [comunicado de 2021](https://www.edenor.com/files/investors/2025-09/PressRelease%202021-4T.pdf), una pérdida en 2020.
- **Central Puerto 2019 y 2020:** el resultado antes de impuestos está al revés en los primeros informes. El [comunicado de 2020](https://www.centralpuerto.com/wp-content/uploads/2024/04/Earnings-Release-4Q2020-VF.pdf) da ganancia.
- **Cresud 2020 y 2021:** en 2020 el resultado por acción está al revés; de 2021 hay un solo dato. El [comunicado de 2021](https://www.prnewswire.com/news-releases/cresud-sacif-y-a-nasdaq-cresy-byma-cres-leading-argentine-agricultural-company-announces-today-its-results-for-the-fiscal-year-2021-ended-june-30-2021-301369977.html) trae los dos años, el total y la parte de los dueños.

? Sin confirmar:

- **Cresud e IRSA 2017:** el total da ganancia en los dos informes, pero la parte de los dueños pasa de ganancia a pérdida al ajustar por inflación.
- **YPF 2021:** casi en cero. En pesos, el total da pérdida y la parte de los dueños, ganancia; los informes siguientes, en dólares, dan una ganancia chica, y al cerrar el año se había informado una pérdida en dólares.

Para tener en cuenta:

- **Inflación.** Casi todos los informes la descuentan, y eso puede dar vuelta el signo: Supervielle anunció ganancias en 2017, sin ajustar, y acá figura con pérdida. YPF no ajusta, porque lleva sus cuentas en dólares.
- **2025 no se muestra**, aunque el servicio ya lo traiga para algunas: las empresas se comparan con los mismos años.
- **Cresud e IRSA cierran en junio:** su 2024 termina en junio de 2024.
- **Aluar, Metrogas, Transener, Ternium y Transportadora de Gas del Norte** no están en estos datos, y la página lo dice. La matriz de Ternium sí presenta informes, pero es otra empresa.

## Vista previa del enlace

Las etiquetas están en `index.html` y la imagen es `public/compartir.png`. No llevan cifras, para que no envejezcan. Si cambia el diseño, se vuelve a dibujar con `node scripts/imagen.ts`.

## CEDEARs

Está en `src/cedears/` y sus datos los arma `scripts/cedears.ts`, al compilar (24 pedidos a data912, uno por segundo; nada si la copia tiene menos de 12 horas). Con una copia de más de un día, la página pide una vez `data912.com/live/arg_cedears` (unos 130 KB sin comprimir) y la guarda una hora.

- **Cuáles.** De los que tienen al menos tres años de precios, los 20 que más plata movieron entre el 24/12/2025 y el 23/12/2026. Se midieron los 135 con más operaciones y los 50 con más plata del 24/12/2026. SPY, QQQ y EWZ son fondos. NVDA, MU y otros muy negociados quedan afuera: data912 tiene sus precios desde noviembre de 2025.
- **Desde 2015.** Antes, a varios les faltan semanas enteras.
- **Cambios de proporción** (`proporciones.ts`). data912 corrigió la mayoría, pero no siete: AMD, MCD, META, MSFT y V (17/11/2022), NFLX (17/11/2025) y SPY (29/05/2026). Un salto fuera de la tabla deja afuera al CEDEAR. La baja de Netflix del 20/04/2022 fue real. El 28 y el 29/11/2023 varios precios vienen multiplicados y no se usan.
- **El dólar** (`dolar.ts`). Es el de la bolsa (CCL), que no tiene serie oficial. `dolar.json` sale de `scripts/cedears-dolar.ts`, que se corre a mano: precio en pesos × proporción ÷ precio en Estados Unidos, en 12 CEDEARs, y queda el del medio. Los precios de Estados Unidos son de Yahoo Finance y no se guardan. Después de la última fecha de ese archivo se usan AL30 y GD30, en pesos y en dólares: desde 2024 dan lo mismo, pero en 2021 y 2023 se apartaban hasta 20 %.
- **Comprobación.** La parte de la empresa contra lo que hizo la acción en Estados Unidos, desde cada día: error mediano de 1 % o menos en los 20, y de 1,4 % o menos en 9 de cada 10 días. La excepción es IBM (4,3 %), porque en noviembre de 2021 separó Kyndryl y eso no se cuenta. En días sueltos muy movidos llega a 17 % (Alibaba, 20/12/2023).

```
node pruebas/cedears-navegador.ts                                          # Edge, con la red simulada
npx vite pruebas -c pruebas/cedears.vite.ts --open /cedears.html           # verlo suelto
```

## Límites

- Las 16 empresas son las que hoy siguen cotizando. Faltan las que dejaron de hacerlo, y eso mejora la historia.
- No cuenta dividendos, impuestos ni comisiones.
- La tasa del plazo fijo es un promedio: cada banco paga distinto.
- El dólar minorista del Banco Central empieza en junio de 2010. Durante el cepo no cualquiera podía comprarlo.
- El CER sigue a la inflación oficial, que entre 2007 y 2015 fue muy cuestionada por baja.
- El rango se midió con las 16 empresas juntas. En 2025 y 2026 el precio terminó por debajo más veces de lo esperado.

## Seguridad

- La CSP de `firebase.json` permite, además del propio sitio, solo estas direcciones: `data912.com/historical/stocks/`, `data912.com/live/arg_stocks`, `data912.com/live/arg_cedears`, `api.bcra.gob.ar/estadisticas/v4.0/` y `api.rss2json.com/v1/api.json`.
- `firestore.rules` niega todo. La página ya no usa la base; lo que había quedó guardado y se ve desde la consola de Firebase.
- Los textos externos se insertan como texto y los enlaces solo pueden ser http o https.
- En el navegador quedan el tema elegido, las noticias y la lista de últimos precios por una hora, y la historia de cada empresa elegida por un día.

Las noticias son los RSS de Ámbito y La Nación. Llegan por [rss2json.com](https://rss2json.com), que ve la IP del visitante; si falla, la sección lo dice y el resto sigue. El Cronista no se usa porque sus términos piden autorización.

Las tipografías se sirven desde el mismo sitio: Saira y Asap, de Omnibus-Type, con licencia libre OFL (`public/fuentes`).

## Pruebas

```
npm test                                # balances, cuentas, datos, paridad con Python, cifras publicadas y textos
npm run build && npm run test:navegador # Edge real; CANAL=chrome para Chrome, CAPTURAS=carpeta para guardar imágenes
```

- Los casos de `../tests/casos_splits.json` y `../tests/casos_rango.json` los corren las dos implementaciones: `pruebas/paridad.test.ts` y `../tests/test_pagina.py`.
- `pruebas/publicado.test.ts` repite la medición del rango con los precios de la copia y exige la cobertura publicada.
- La prueba del navegador simula toda la red: nunca le pide nada a data912. Usa precios inventados y fijos (`pruebas/copia-fija.ts`), así que da lo mismo cualquier día. Con `COPIA=src/copia/datos.json` usa los reales: hace falta para las capturas que se muestran.

## Publicar en Firebase (plan gratuito Spark)

```
npx firebase-tools@16.0.1 login
npx firebase-tools@16.0.1 deploy --only firestore:rules,hosting --project inversiones-arg-73
```

Spark permite 360 MB de transferencia por día. Al pasarse, Firebase deja de servir el sitio hasta que se renueva el cupo; no cobra. Para bajar la página: `npx firebase-tools@16.0.1 hosting:disable --project inversiones-arg-73`.
