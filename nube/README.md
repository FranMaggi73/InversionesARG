# Página web

Muestra en plata qué puede pasar con una acción, un bono o un CEDEAR, para quien nunca invirtió. Es una página estática en TypeScript, sin framework, servidor ni cuentas. No predice: explica por qué.

## Verla en tu computadora

Hace falta Node 24.12 o más nuevo.

```
cd nube
npm ci
npm run demo
```

Se abre en http://127.0.0.1:4180. La primera compilación baja los precios, los balances y los dividendos, con pausas: tarda unos veinte minutos. Las siguientes, unos cinco como mucho, porque cada ficha de la CNV se baja una sola vez.

## Los apartados

| Archivo | Qué hace |
|---|---|
| `src/instrumentos.ts` | La lista del menú. Un apartado aparece solo cuando existe `src/<id>/index.ts` con `crear(): HTMLElement`, y se baja recién al abrirlo |
| `src/rutas.ts` | Qué abre cada dirección: `#bonos` y `#bonos-caida` abren Bonos; lo demás (`#esperar`, `#adivinar`, o un enlace viejo como `#letras`) abre Acciones |
| `src/acciones/` | Las preguntas sobre una empresa. Se abre por defecto |
| `src/bonos/`, `src/cedears/` | Ver [Bonos](#bonos) y [CEDEARs](#cedears) |
| `src/listas.ts` | La lista de bonos de data912 (`arg_bonds`): un solo pedido por hora en cada visita |
| `scripts/copias.ts` | Arma las copias de todos, una por vez. Si falla una, avisa y siguen las demás; si esa no tenía copia anterior, el apartado no aparece en el menú |
| `scripts/valor.ts` | Las cuentas de 17 CEDEARs, del último informe anual de cada una ante la SEC. Baja también las de 13 acciones, que sirven para controlar los balances de la CNV. Ver [Las señales](#las-señales) |
| `scripts/cnv.ts` | Los últimos 4 trimestres y los dividendos de las 41 acciones, de la Comisión Nacional de Valores. Ver [Balances y dividendos](#balances-y-dividendos) |
| `scripts/referencias.ts` | Los antecedentes y las empresas del medio, con los precios y las cuentas ya bajados. No pide nada a nadie |

Las noticias y la economía están abajo de todos. Al abrir Acciones no se baja nada de los otros.

## Analizar y descargar

Los tres apartados tienen lo mismo:

- **El análisis general** (`src/analisis.ts` y el `analisis.ts` de cada uno). Entre 3 y 6 conclusiones armadas con reglas y una tabla con todos, en las mismas fechas. El que no tiene historia para ese período queda aparte, con el motivo. Los empates se dicen, y se decide con la cifra redondeada que se ve. No hay pronósticos ni un orden de «qué comprar»: la tabla va por orden alfabético o por el año en que terminan.
- **El período** abre en 5 años para Acciones y en 3 para CEDEARs: el más largo con precios de todos.
- **Acciones** necesita las 41: `mas.json` (unos 117 KB, de este mismo sitio) se baja también al acercarse al análisis. El análisis no le pide nada a data912. Si la empresa elegida tiene precios más nuevos que la copia, lo aclara.
- **«Descargar Excel»** (`src/descargas.ts`, `src/excel.ts` y el `excel.ts` de cada apartado). Es la única descarga: está en lo que se elige (una acción, un bono o un CEDEAR, con su monto y su fecha), en el análisis general y en las noticias. El archivo se entiende solo, para una persona o para la IA a la que se lo suba:
  - «Resumen»: qué es, la fecha de los precios, el aviso de que no es una recomendación, y cada resultado de la pantalla con su número, su unidad y en palabras.
  - Arriba de todo del «Resumen», la lectura directa: cuántas señales en contra y a favor, las que más pesan con su número, y qué pasó las otras veces.
  - En Acciones, «Puntaje», «Por sector», «Balances usados» y «Dividendos», con la fecha al lado de cada cifra de balance.
  - «Señales», «Medidas», «Frente a las demás», «Antecedentes», «Cuentas de la empresa», «Según cuánto se esperó» y, en los bonos, «Si vendés antes» y «Si dejan de pagar». El general trae las mismas medidas para todos, para filtrar y ordenar. También cuánto da hoy un plazo fijo y cómo le fue contra la inflación.
  - Una hoja por tabla: precios (la historia que ya está cargada, con inflación, dólar y tasa), balances, pagos o la comparación. Los encabezados van en la primera fila, con la unidad; los números y las fechas son números y fechas de Excel; un dato que falta queda vacío.
  - «Fuentes y límites»: fuentes, período, las reglas de las señales, qué no cuenta, qué no trae el archivo, datos sin confirmar y la dirección de la página.
  - No lleva instrucciones para la IA. No se pide nada a data912 para armarlo.
- **El `.xlsx`** (`src/xlsx.ts`) se escribe a mano: es un zip con XML. Son unos 3 KB comprimidos, contra más de 100 de una biblioteca, y se bajan recién al tocar el botón. Comprime el propio navegador; en uno de antes de 2023, que no sabe, el archivo sale igual pero más grande. Un texto de afuera nunca es una fórmula, y un enlace que no sea http o https, o que esté mal escrito, queda como texto.
- **Noticias.** Se descargan los titulares leídos, también los plegados: título, medio, fecha y hora, enlace y empresas nombradas. Ni el texto ni el resumen, que son de cada medio. No se pide nada nuevo.

### Las señales

«¿Qué dicen los datos?» y «¿Está cara o barata?» salen de datos que la página ya tiene. Nadie los carga a mano.

- **Señales** (`src/senales.ts`, `src/bonos/senales.ts`). Cada una es a favor, en contra o neutra, con su número, período y fecha. Las reglas son las mismas para todos y están escritas en la página y en el Excel. Se fijaron antes de ver a quién le tocaba cada una, salvo la de deudas: ya se habían visto las cifras, y por eso usa los cortes de siempre (dos tercios y la mitad). Varias miran el mismo precio, así que contarlas no es una nota. La página no dice comprar ni vender.
- **Cuentas** (`scripts/valor.ts`, `src/valor.ts`). La SEC no deja que una página le pregunte desde el navegador: se bajan al publicar, y como mucho una vez por semana. Solo se baja un informe si hay uno nuevo; la primera vez son 30. Si la SEC no responde, quedan las anteriores. Las acciones no usan ese informe: ver [Balances y dividendos](#balances-y-dividendos).
- **La misma plata.** Un balance argentino está en pesos de su fecha de cierre. Para comparar dos años se toman del mismo informe, y se controla que el patrimonio del año anterior se haya actualizado como la inflación (5 % de tolerancia). Si no pasa, la variación queda vacía. Las 30 pasan.
- **Antecedentes** (`src/antecedentes.ts`). Qué pasó 3 y 12 meses después, las otras veces que un papel venía perdiendo o ganando más de 25 % contra la inflación. No es el predictor: son veces contadas. Inclina la balanza solo si el margen de 95 % (2.000 sorteos por bloques de dos años) no toca el cero y las dos mitades de la historia van para el mismo lado.

| Al 24/12/2026, terminó por debajo de la inflación | Venía así | Los demás | Margen de la diferencia |
|---|---|---|---|
| Acciones perdiendo, 3 meses después | 53 de 100 | 53 de 100 | −8,0 a 6,9 |
| Acciones perdiendo, 12 meses después | 58 de 100 | 46 de 100 | −0,7 a 22,7 |
| Acciones ganando, 3 meses después | 50 de 100 | 54 de 100 | −10,1 a 4,1 |
| Acciones ganando, 12 meses después | 43 de 100 | 51 de 100 | −17,7 a 2,0 |
| CEDEARs perdiendo, 12 meses después | 33 de 100 | 51 de 100 | −34,3 a 12,8 |

Ninguno inclina la balanza, y la página lo dice así. En los CEDEARs hay muy pocos casos antes de 2021.

### Balances y dividendos

Solo de las acciones; los CEDEARs siguen con el informe anual. `scripts/cnv.ts` los trae al publicar, no antes ni después: un balance que se presenta después no está hasta la próxima vez. Lo único escrito a mano es el CUIT de cada empresa.

- **De dónde salen.** De la lista pública de cada empresa en la CNV y de los datos cargados en cada ficha (`scripts/fichas.ts`), no de los PDF. Va de a un pedido, con pausas, y guarda lo leído en `src/copia/cnv-fichas.json`. Si el sitio rechaza un pedido, no insiste: queda lo anterior y avisa.
- **Los últimos 4 trimestres** (`scripts/trimestres.ts`). Los balances vienen acumulados: es lo que va del año, más el año pasado entero, menos lo mismo del año pasado. En pesos, cada parte se lleva antes a plata del último cierre, con el CER de 45 días después, que es el que ya incluye la inflación de ese mes. Una empresa que lleva sus cuentas en dólares las presenta en pesos: cada trimestre vuelve a dólares con el promedio del mayorista en esos meses. Central Puerto y Central Costanera pasan su patrimonio con el dólar del cierre, y en sus primeros balances de 2026 Central Puerto pasó así también las ganancias; después lo corrigió. En esas se usa el promedio de todo lo que va del año, para no restar balances hechos de dos formas.
- **Los controles.** La unidad (pesos, miles o millones) se deduce del capital, las acciones y los dividendos, y tienen que coincidir. La moneda, de cuánto cambió el patrimonio del año anterior de un balance al siguiente. Lo que tiene debe ser lo que debe más lo propio. Las que presentan 20-F se comparan con la SEC. Si algo no pasa, esa cifra queda vacía y se dice el motivo.
- **Los dividendos** (`scripts/dividendos.ts`, `src/dividendos.ts`). Salen del formulario de pago de la CNV y, si falta, del aviso ante la SEC, que trae el monto por acción o el total en pesos. Un total se divide por las acciones que dice el aviso o el balance. Cada pago queda en la misma base que el precio de ese día: si entre dos balances las acciones se multiplicaron, no entró plata y el precio no saltó, la historia de data912 ya trae esa división y el pago también se divide. Un pago que no cierra con las acciones de hoy no se usa. Yahoo sirve solo para saber si falta alguno: no se publica nada de ahí. Que no haya formulario no quiere decir que no hubo pago, así que cada empresa tiene una fecha desde la que su lista está completa. Un período que empieza antes suma los pagos encontrados y dice «al menos»; si no hay ninguno, dice «sin confirmar», no 0. Un pago con un monto dudoso no se suma. El total de dividendos del 20-F se probó y no se usa: mezcla pagos de otros años y de las controladas.
- **El rendimiento total** supone que cada dividendo compra más acciones ese día. En dólares usa el de la bolsa (CCL), con la misma serie de los CEDEARs. Si puede faltar algún pago, el resultado es «al menos» ese; una pérdida, «como mucho» esa. Sin ningún pago encontrado va solo el precio, y lo dice al lado.
- **El puntaje** (`src/puntaje.ts`). De 1 a 5 en cinco factores: precio 30, ganancia 25, deudas 20, cuánto se negocia 15 y dividendos 10. Las reglas se escribieron antes de calcular el de ninguna empresa. Si puede faltar un dividendo, ese factor tiene nota solo si lo encontrado ya alcanza el 5. Si falta un factor, su peso se reparte; con menos de 70 de 100 no hay total. No cuenta la recompra de acciones: no hay un dato confiable para todas. Es un resumen, no una predicción.
- **Por sector** va la empresa del medio. Con una o dos no hay un medio, y va la cifra de cada una.

Lo que sigue es sobre Acciones, hasta [Bonos](#bonos).

## Qué responde

| Pregunta | De dónde sale |
|---|---|
| ¿Qué puede pasar? | El rango de `modules/model_trainer.py` (`calibrar` y `rango`), a 10 y 21 ruedas, los dos plazos medidos |
| ¿Qué dicen los datos? | Las señales y los antecedentes. Ver [Las señales](#las-señales) |
| ¿Está cara o barata? | El precio de hoy contra lo que la empresa gana y tiene, según sus últimos 4 trimestres ante la CNV |
| ¿Reparte dividendos? | Lo que pagó en el período del análisis general, por año y contra el precio de hoy |
| ¿Qué puntaje tiene? | Los cinco factores de [Balances y dividendos](#balances-y-dividendos) |
| ¿Cuánto puede doler? | La mayor caída desde un máximo desde 2006, en pesos y contando la inflación |
| ¿Y si hubiera comprado y esperado? | Precio de la acción contra el CER, el plazo fijo y el dólar minorista del Banco Central |
| ¿Y si reparto entre varias? | La misma plata en una sola empresa o en partes iguales entre 2 a 4, desde el mismo día |
| ¿La empresa gana plata? | Si ganó o perdió cada año, de 2017 a 2024, según sus informes anuales ante la SEC |
| ¿Se puede adivinar? | Cifras fijas de [RESULTADOS.md](../investigacion/RESULTADOS.md) |
| ¿Entonces qué hago? | Ideas generales, sin recomendar acciones, productos ni momentos |

## Los precios

Son de [data912.com](https://data912.com), el proyecto gratuito de una persona. No es una fuente oficial. Para no cargarlo:

- `scripts/copia.ts` arma al compilar una copia de las 41 empresas, con pausas de un segundo: `src/copia/datos.json`, con las 16 principales (unos 110 KB comprimida), y `mas.json`, con las otras 25 (unos 117 KB). La página abre solo con la primera; la segunda se baja, una vez, cuando alguien elige una de esas empresas, pide sumarlas a la lista o llega al análisis general. No se suben al repositorio. Si tiene menos de 12 horas no pide nada, y si la descarga falla queda la anterior y avisa. Con `npm run copia -- --forzar` se renueva igual.
- **Todas terminan en la misma rueda.** data912 carga cada día de a poco, y por un rato unas empresas lo tienen y otras no. La copia se corta en la última rueda que tienen todas. Una empresa con más de 5 ruedas sin precio está suspendida o dejó de cotizar: queda afuera y no atrasa al resto. Las dos cosas se avisan en la consola. En el último año, en 5 de 250 ruedas le faltó el precio a alguna de las 41, así que con 5 de margen no se saca a ninguna por un hueco suelto.
- La página abre con esa copia. Si tiene más de un día, pide una sola vez el último precio de todas (`data912.com/live/arg_stocks`, unos 3 KB) y la historia de la empresa elegida (unos 138 KB). La lista queda una hora en el navegador y la historia, un día. No hay ninguna tarea programada ni pedidos repetidos.
- La inflación, el dólar y la tasa del plazo fijo hasta hoy son un pedido por serie al Banco Central, que comparten la lista y la empresa elegida.
- Si data912 no contesta en 12 segundos o manda algo raro, queda la copia y se dice, con el motivo y la fecha.

Antes de usar una respuesta se revisan la forma, las fechas, los ceros y los saltos, y que coincida con la copia (`src/data912.ts`). Se descartan los días corruptos conocidos, como el 03/08/2023. Las divisiones de acciones siguen la regla de `modules/splits.py`: se corrigen las confirmadas, y una empresa con un salto sin explicar no se muestra.

### Qué empresas están

La regla está en `scripts/elegir.ts` y se escribió antes de bajar los precios. Es la misma para todas las de `data912.com/live/arg_stocks`: en pesos, 5 años de precios o más, negociada en 95 de cada 100 ruedas (en 5 años y en el último), menos de 2 % de filas sin precio y ningún salto propio sin explicar desde 2006. El 24/12/2026, de 72 pasaron las 16 de siempre y otras 25.

- **Las que estaban excluidas en `config.py`.** Entran Macro, BYMA y Comercial del Plata: el problema era con los precios de IOL, y en data912 tienen la historia completa, con los splits confirmados. ECOG sigue afuera: data912 no tiene su historia. `config.py` no cambia, porque el programa usa IOL.
- **Mirgor entra.** El [comunicado 19010 de BYMA](https://www.byma.com.ar/en/comunicados/opciones-split-mirgor-cambio-de-valor-nominal) confirma el 10 a 1: la opción de $ 20.000 por 100 acciones pasó a $ 2.000 por 1.000.
- **Morixe entra.** Pagó en acciones 609,466 % del capital en septiembre de 2025, según su aviso ante la [CNV](https://www.cnv.gov.ar/SitioWeb/Empresas/Empresa/30525346389): 7,0947 a 1.
- **Un salto sin explicar:** AUSO, CADO, CELU, FERR, FIPL, GCDI, GCLA, LONG, PATA, SAMI y SEMI. Para PATA y SEMI hay páginas que hablan de una división, pero no encontramos una fuente oficial. Otras pueden ser subas o bajas de verdad: la regla no distingue, y no se adivina.
- **Molinos (MOLI) pasaba la regla y se sacó** al revisar a mano las bajas de 18 a 33 %: ver `APARTADAS`.
- **Se negocian poco:** GARO, GBAN, GRIM, INTR, RIGO y ROSE. **Poca historia o ninguna:** A3, ECOG, EDLH, EDSH, HSAT, IEB, INAG, RAGH, REGE, REIT y VALO. **Demasiadas filas sin precio:** DOME y POLL.
- Una división de menos de 18 % puede haber pasado sin que la veamos.

Cada grupo calibra el rango con sus propias empresas y tiene su propia medición, publicada en [RESULTADOS.md](../investigacion/RESULTADOS.md#las-otras-25-empresas-de-la-página). De las que mueven menos de $ 100 millones por día (el promedio de las últimas 63 ruedas de la copia), la página avisa que se negocian poco.

### El último precio de todas

Está en `src/ultimos.ts`.

- **La respuesta no trae fecha.** En feriados, fines de semana o antes de abrir, el precio es el de la última rueda; durante la rueda, cambia. La página dice cuándo lo consultó y que puede ser de ese día o del último día de bolsa. Un volumen en cero no lo descarta: el precio sigue siendo el último que hubo.
- **Los precios vienen sin ajustar.** Cada uno se compara con el último de la copia. Si el cambio se aleja de la mediana de las demás tanto como 50 % para arriba o 33 % para abajo, el mismo límite de `modules/splits.py`, no se usa. La excepción es un split confirmado posterior a la copia. Esa empresa sigue con su precio anterior, y la página lo avisa con la fecha.
- Un precio faltante, en cero, en texto o repetido tampoco se usa. Si no sirve ni la mitad de la lista, si todo el panel cambió por 4 o más después de descontar la inflación, o si falta la inflación reciente, queda la copia entera.
- La comparación de la empresa elegida termina en el mismo precio que la lista. El rango y la peor caída usan solo la historia, que sí tiene fechas.

### Cada cuánto volver a publicar

Ya no hace falta hacerlo seguido: alcanza con **cada tres meses**, cuando ya se presentaron los balances del trimestre (a mediados de marzo, mayo, agosto y noviembre), y cuando se agregue un split a la tabla. Lo que envejece es esto:

| La copia tiene | Rango a 1 mes, empresa de volatilidad media | La empresa que más cambia | Empresas que se apartarían sin haber tenido un split |
|---|---|---|---|
| Al día | −14,1 % a 21,5 % | | |
| 1 mes | −14,4 % a 20,8 % | 1,1 puntos | 0,3 % |
| 3 meses | −12,4 % a 21,0 % | 2,3 puntos | 2 % |
| 6 meses | −12,6 % a 25,6 % | 6,3 puntos | 6 % |

Las tres primeras columnas salen de recortar la copia del 23/12/2026 (`node scripts/envejecer.ts`); la última, de los precios desde 2006. Con una copia vieja también es más fácil que un split sin confirmar pase por una baja común: para tapar un 2 a 1, la acción tendría que haberle ganado al resto por más de 33 %, y eso pasó en el 1 % de los casos a un mes y en el 9 % a seis.

### Si nadie la vuelve a publicar

La página tiene que seguir diciendo la verdad sola. Se prueba con `npm run test:futuro`, que abre la misma compilación con el reloj 6 meses, 1 año y 2 años adelante, con data912 andando y caída.

| La copia tiene | Con data912 andando | Con data912 caída |
|---|---|---|
| Más de 7 días | Precios nuevos | La copia. Arriba dice de qué día es, y que «hoy» es ese día |
| Más de 30 días | Además, el CEDEAR y el bono elegidos bajan su historia (75 y 31 KB comprimidos, una vez por visita): sin eso, la peor caída se saltearía ese tramo. La acción elegida ya lo hacía | Igual |
| Más de 6 meses | La lista de acciones y el análisis de Acciones y de CEDEARs quedan en la fecha de la copia, y lo dicen. El elegido de cada apartado y los bonos siguen al día | Igual |

- **Por qué seis meses.** La lista trae un precio suelto por empresa, sin ajustar. Para no confundir una división con una caída se rechaza el que se aleja demasiado del resto, y con el tiempo eso les pasa también a precios buenos. En las 41 acciones, con su propia historia: 12 % a los seis meses, 27 % al año y 48 % a los dos años. En los CEDEARs, 8, 18 y 27 %. En los bonos, ninguno: por eso siguen.
- **Una división o un cambio de proporción nuevo** no se muestra como caída. Si data912 corrige la historia, sigue todo al día. Si no la corrige, esa empresa queda en la copia y se dice, hasta que alguien la agregue a la tabla. Una caída de verdad de más de 33 % en un día, que el resto no tuvo, se trata igual.
- **El dólar de los CEDEARs y de los bonos** se compara con el de la copia. El límite se agranda con los años y, en los CEDEARs, con la inflación.
- **Los bonos** descuentan solos los pagos cuya fecha ya pasó. La página no puede comprobar que el Estado los haya hecho, y lo aclara.
- **Lo que se queda quieto:** los balances, las cuentas de las empresas (se avisa que son viejas con más de 18 meses en los CEDEARs y con más de 200 días en las acciones), los dividendos, los antecedentes, la empresa del medio, las cifras de «¿se puede adivinar?», la cantidad de acciones por CEDEAR y qué empresas están.

## El plazo fijo

Es la serie 1190 del Banco Central, «Tasa de interés de depósitos a plazo fijo en pesos de personas humanas»: diaria, en % nominal anual (TNA), desde el 04/01/2010. La cuenta está en `plazoFijo` (`src/cuentas.ts`): cada 30 días renueva todo a la tasa de ese día, y cada renovación paga TNA × 30 / 365.

- **Por qué esta.** La única serie que dice «a 30 días» (la 12, igual a la 1207) mezcla a personas con empresas y organismos. Antes de 2016 tiene decenas de días sueltos con mucho menos que el día anterior, a veces la mitad: el 26/11/2013 marca 8,79 % entre 16,97 % y 18,13 %. Al renovar cada 30 días, caer en uno de esos cambia el resultado. La 1190 no tiene ninguno. A cambio, junta todos los plazos y empieza en 2010, no en 2006.
- **Es TNA, no TEA.** Sigue de cerca las tasas mínimas que fijaba el Banco Central para personas, que eran TNA: 132,2 % el 20/10/2023 (la mínima era 133 %) y 109,7 % el 20/12/2023 (110 %).
- **Años de control**, de enero a enero: 2019, 58 % contra 52 % de inflación; 2023, 157 % contra 153 %; 2025, 38 % contra 31 %.
- **Huecos.** El más largo es de 7 días, por feriados. Hasta 10 días vale la última tasa. Con más, o antes de 2010, el plazo fijo no se muestra y la página dice por qué.
- Un dato nuevo que cambia por 4 o más respecto del anterior no se usa.
- En «¿Y si hubiera comprado y esperado?», el plazo fijo cuenta intereses y la barra de la acción, solo el precio. La página lo dice a la vista y, si encontramos dividendos de ese tiempo, abajo da la cuenta con ellos.

## Repartir

Está en `src/repartir.ts`. Partes iguales el día de la compra y nada más: no se vuelve a repartir, así que el conjunto es el promedio de lo que se multiplicó cada una.

- **Mismas fechas para todas:** desde el mes elegido en la sección anterior, o desde el primer día con precio de todas. Si no llegó el último precio de alguna, todas terminan en la copia. La peor caída usa solo la historia, que tiene fechas.
- **Ejemplo inicial.** La empresa elegida y las dos más negociadas de otro rubro, según precio por cantidad en data912 entre el 24/12/2025 y el 23/12/2026 (`MAS_NEGOCIADAS`), de las que ya están cargadas. La regla no mira resultados. Con Galicia da YPF y Pampa, y repartir sale mejor en las dos cosas; con YPF da menos plata, y con Pampa, una caída mayor.
- El titular compara contra poner todo en la empresa elegida. Menos de 2 puntos de caída o de 5 % de plata se dice como «casi igual».

## Los balances

Están en `src/balances.json`, un archivo fijo y revisado: cada año con su signo, el campo, el informe de origen y con qué se cruzó. La página no le pide nada a la SEC. `npm run balances` vuelve a bajar los datos (13 consultas, con pausas), avisa las diferencias y termina en error si hay alguna; con `-- --escribir` las guarda para revisarlas con `git diff`. Hace falta una vez por año, después de abril y de octubre.

**La regla, igual para las 13** (`scripts/balances.ts`):

1. El dato es `ProfitLoss`, el resultado final de toda la empresa. Si el informe no lo trae, `ProfitLossAttributableToOwnersOfParent`, la parte de los dueños de las acciones. Pasa en Transportadora de Gas del Sur.
2. Se miran todos los informes anuales (20-F y 20-F/A) que traen el año, porque cada uno lo repite con otro monto. Solo importa el signo.
3. En cada informe se cruza con la parte de los dueños, el resultado por acción y la cuenta de antes de impuestos menos impuestos, lo que haya.
4. El año vale si nada se contradice y al menos un informe se pudo cruzar. El origen anotado es el informe más nuevo que cumple.
5. Si algo choca, queda «sin confirmar», salvo que otro documento de la propia empresa lo aclare. Esas excepciones están en `REVISADOS`, con su enlace.

| | 2017 | 2018 | 2019 | 2020 | 2021 | 2022 | 2023 | 2024 |
|---|---|---|---|---|---|---|---|---|
| BBVA Argentina | ganó | perdió | ganó | ganó | ganó | ganó | ganó | ganó |
| Banco Macro | ganó | perdió | ganó | ganó | ganó | ganó | ganó | ganó |
| Central Puerto | ganó | ganó | ganó \* | ganó \* | perdió | ganó | ganó | ganó |
| Cresud | ? | ganó | perdió | ganó \* | perdió \* | ganó | ganó | ganó |
| Edenor | ganó | ganó \* | ganó \* | perdió \* | perdió | perdió | ganó | ganó |
| Galicia | ganó | perdió | ganó | ganó | ganó | ganó | ganó | ganó |
| IRSA | ? | ganó | perdió | ganó | perdió | ganó | ganó | perdió |
| Loma Negra | ganó | ganó | ganó | ganó | ganó | ganó | ganó | ganó |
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
- **Las otras 28** no están en estos datos, y la página lo dice. La matriz de Ternium sí presenta informes, pero es otra empresa.

## Bonos

El apartado está en `src/bonos/`: qué paga cada bono en dólares del Estado, cuándo, y cuánto se podía perder en el medio. Son diez: AL29, AL30, AL35, AE38 y AL41, con ley argentina, y GD29, GD30, GD35, GD38 y GD41, con ley de Nueva York.

- **Condiciones** (`condiciones.ts`). Las de ley argentina, del [anexo IV del Decreto 676/2020](https://www.argentina.gob.ar/normativa/341150_dec676-4_pdf/archivo). Las de ley de Nueva York, del [prospecto](https://www.argentina.gob.ar/normativa/341150_dec676-1_pdf/archivo), páginas S-64 a S-69. El anexo III de la Ley 27.556 trae otras fechas, de marzo y septiembre: es la versión anterior. Los pagos de enero de 2026 dan lo mismo que [publicó iProfesional](https://www.iprofesional.com/finanzas/445465-cuanto-pagaran-de-renta-y-amortizacion-los-bonos-argentinos-el-proximo-9-de-enero).
- **Precios.** Son cada 100 dólares de capital original, aunque el bono ya haya devuelto una parte, e incluyen los intereses corridos. El ticker solo está en pesos, con D en dólares y con C en dólares en el exterior, que no se usa.
- **Dólar.** El del AL30: su precio en pesos sobre su precio en dólares. Es el bono más negociado de los diez.
- **Peor caída.** El peor par de días para comprar y vender, en dólares y sumando los pagos cobrados en el medio. La historia de data912 empieza en septiembre de 2021 y estos bonos, en septiembre de 2020.
- **Copia.** `scripts/bonos.ts` hace 21 pedidos, con pausas de más de un segundo entre los de data912, si la copia tiene más de 12 horas. La página pide una sola vez `data912.com/live/arg_bonds` si la copia tiene más de un día, y lo guarda una hora. Con más de 30 días, también la historia en dólares del bono elegido.
- **Días de pago.** La lista no trae fecha. Entre el 5 y el 13 de enero y de julio no se sabe si un precio ya descontó el pago: se usa la copia o, si ya se bajó la historia, su último precio con fecha, y la página lo explica. Conviene volver a publicar después del 13 de enero y del 13 de julio.
- **El rendimiento anual** (TIR efectiva, en `cuentas.ts`) está solo en el análisis general, para poder comparar bonos de distinta duración. Va siempre con «si pagan todo», y al lado, qué pasó cuando el Estado no pagó. En la ficha de cada bono no se muestra, porque parece una ganancia segura.

Pruebas: `pruebas/bonos.test.ts` y, en el navegador, `npm run test:bonos`.

## Vista previa del enlace

Las etiquetas están en `index.html` y la imagen es `public/compartir.png`. No llevan cifras, para que no envejezcan. Si cambia el diseño, se vuelve a dibujar con `node scripts/imagen.ts`.

## CEDEARs

Está en `src/cedears/` y sus datos los arma `scripts/cedears.ts`, al compilar (24 pedidos a data912, uno por segundo; nada si la copia tiene menos de 12 horas). Con una copia de más de un día, la página pide una vez `data912.com/live/arg_cedears` (unos 130 KB sin comprimir) y la guarda una hora. Con más de 30 días, también la historia del CEDEAR elegido: ver [Si nadie la vuelve a publicar](#si-nadie-la-vuelve-a-publicar).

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

- Las 41 empresas son las que hoy siguen cotizando. Faltan las que dejaron de hacerlo, y eso mejora la historia.
- No cuenta impuestos ni comisiones. Los dividendos se suman solo en las columnas y frases que lo dicen, y nunca en los CEDEARs.
- Los balances en dólares se rearman desde los pesos: pueden diferir algunos puntos de los que informa la empresa.
- La tasa del plazo fijo es un promedio: cada banco paga distinto.
- El dólar minorista del Banco Central empieza en junio de 2010. Durante el cepo no cualquiera podía comprarlo.
- El CER sigue a la inflación oficial, que entre 2007 y 2015 fue muy cuestionada por baja.
- El rango se midió por grupo, no por empresa: en la que menos acertó, a un mes, quedó adentro 72 de cada 100 veces. En 2025 y 2026 el precio terminó por debajo más veces de lo esperado.

## Seguridad

- La CSP de `firebase.json` permite, además del propio sitio, solo estas direcciones: `data912.com/historical/stocks/`, `data912.com/historical/cedears/`, `data912.com/historical/bonds/`, `data912.com/live/arg_stocks`, `data912.com/live/arg_bonds`, `data912.com/live/arg_cedears`, `api.bcra.gob.ar/estadisticas/v4.0/` y `api.rss2json.com/v1/api.json`.
- `firestore.rules` niega todo. La página ya no usa la base; lo que había quedó guardado y se ve desde la consola de Firebase.
- Los textos externos se insertan como texto y los enlaces solo pueden ser http o https.
- En el navegador quedan el tema elegido, las noticias y la lista de últimos precios por una hora, y la historia de cada acción elegida por un día. La de un bono o un CEDEAR no se guarda.

Las noticias son los RSS de Ámbito y La Nación. Llegan por [rss2json.com](https://rss2json.com), que ve la IP del visitante; si falla, la sección lo dice y el resto sigue. El Cronista no se usa porque sus términos piden autorización.

Las tipografías se sirven desde el mismo sitio: Saira y Asap, de Omnibus-Type, con licencia libre OFL (`public/fuentes`).

## Pruebas

```
npm test                                # balances, trimestres, dividendos, puntaje, cuentas, datos, paridad con Python, cifras publicadas y textos
npm run build && npm run test:navegador # Acciones y el menú, en Edge real; CANAL=chrome para Chrome, CAPTURAS=carpeta para guardar imágenes
npm run build && npm run test:analisis  # análisis general y Excel en los tres, celda por celda contra la pantalla; REALES=1 usa las copias de verdad
npm run build && npm run test:futuro    # la misma página 6 meses, 1 año y 2 años después, con precios nuevos y sin ellos
```

- Los casos de `../tests/casos_splits.json` y `../tests/casos_rango.json` los corren las dos implementaciones: `pruebas/paridad.test.ts` y `../tests/test_pagina.py`.
- `pruebas/publicado.test.ts` repite la medición del rango con los precios de la copia y exige la cobertura publicada.
- La prueba del navegador simula toda la red: nunca le pide nada a data912. Usa precios inventados y fijos (`pruebas/copia-fija.ts`), así que da lo mismo cualquier día. Con `COPIA=src/copia/datos.json` usa los reales, por ejemplo para sacar capturas.

## Publicar en Firebase (plan gratuito Spark)

```
npx firebase-tools@16.0.1 login
npx firebase-tools@16.0.1 deploy --only firestore:rules,hosting --project inversiones-arg-73
```

Spark permite 360 MB de transferencia por día. Al pasarse, Firebase deja de servir el sitio hasta que se renueva el cupo; no cobra. Para bajar la página: `npx firebase-tools@16.0.1 hosting:disable --project inversiones-arg-73`.
