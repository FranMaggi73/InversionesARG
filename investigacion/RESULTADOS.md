# ¿Qué tan confiable es el predictor? Medido con precios reales

## En simple

**Hoy el número que predice no sirve para invertir.** Se simuló usar el programa original cada
trimestre entre 2010 y 2024 con precios reales. Acertó si una acción subía o bajaba el 50 % de las
veces a 10 ruedas y el 54 % a 21; decir siempre "sube" acertaba 56 % y 59 %. Su error fue más grande
que el de decir "no cambia", y seguirlo rindió mucho menos que tener todas las acciones del panel.

**Se probaron 6 formas de mejorarlo y ninguna alcanzó.** Ordenan un poco mejor que el azar qué
acciones van a andar mejor que otras, pero esa ventaja no paga las comisiones. El modelo no se cambió.

**Lo que sí cambió:**
- El informe dice **"sin señal"** en lugar de dar un número, salvo que el modelo demuestre en su propia
  prueba que le gana a lo simple. En las 68 fechas simuladas habría dicho "sin señal" siempre.
- El **rango** se calcula con lo que se mueve cada empresa. Entre 2010 y 2024 contuvo el resultado el
  80 % de las veces, que es lo que promete; antes, el 75 %. En 2025-2026 bajó a 78 % y 74 %.
- El informe muestra su historial: aciertos, error contra decir "no cambia" y cuántas veces el rango contuvo el resultado.

**Lo que no se sabe:** si hay una ventaja chica que estas pruebas no detectan y cuánto cambian los números las
empresas que dejaron de cotizar. Con los precios de IOL [da lo mismo](#con-los-precios-de-iol-2020-2026). El rango no protege
de un derrumbe: en 2025-2026 el precio terminó por debajo del mínimo 17 a 22 % de las veces, no el 10 %.

## Lo medido

Entre corchetes, intervalo del 95 % por bloques de 63 ruedas, salvo aclaración. El punto de partida
completo está en [PUNTO_DE_PARTIDA.md](PUNTO_DE_PARTIDA.md) y el plan previo en [HIPOTESIS.md](HIPOTESIS.md).

### Predicción (2010-2024): exceso anual neto contra tener el panel, en puntos de log

| | 10 ruedas | 21 ruedas | IC 10 ruedas | IC 21 ruedas | ¿Pasa? |
|---|---|---|---|---|---|
| Momentum simple (6 meses) | -4,0 [-9,5; 1,4] | -3,1 [-8,0; 1,8] | 0,00 | 0,00 | referencia |
| H1 objetivo relativo | -9,6 [-15,0; -4,0] | -4,2 [-9,3; 1,0] | 0,02 | 0,02 | no |
| H2 menos variables | -7,4 [-11,3; -3,4] | -5,3 [-9,1; -1,6] | 0,04 | 0,04 | no |
| H3 Ridge | -4,6 [-8,7; -0,3] | -4,1 [-8,7; 0,5] | 0,05 | 0,04 | no |
| H4 toda la historia | -6,1 [-10,2; -1,8] | -3,5 [-7,1; 0,1] | 0,05 | 0,04 | no |
| H5 promedio de modelos | -6,7 [-10,7; -2,6] | -4,3 [-8,1; -0,5] | 0,05 | 0,05 | no |
| H6 solo si paga la comisión | +0,3 [0,0; 0,8] | -2,4 [-6,3; 1,6] | 0,05 | 0,04 | no |

- El menor p de las 12 pruebas es 0,18 sin corregir; con Holm, 1. H6 a 10 ruedas da casi cero porque
  casi nunca opina: es tener el panel.
- El IC (ranking) de H2 a H6 es mayor que cero con su intervalo. Es una pista real pero chica. Sin
  comisiones, H3 a 10 ruedas ganaría 8,2 [4,0; 12,5] y H4, 9,6 [5,3; 14,1]; las comisiones se lo comen.
- El programa original no está en esta tabla porque decide otra cosa (entrar o salir del mercado, con
  las empresas de hoy): -30 [-44; -18] a 10 ruedas y -20 [-33; -8] a 21. Parte de esa pérdida viene de
  suponer que el dinero sin invertir no rinde nada.

### Acierto de dirección y reparto del rango (lo que muestra la página)

Son las mismas corridas, sin medir nada nuevo: 60 trimestres de 2010 a 2024, con el modelo original y el rango
nuevo. La página toma de acá sus cifras históricas. Intervalo de la diferencia por bloques de dos plazos.

| | 10 ruedas | 21 ruedas |
|---|---|---|
| Acertó si subía o bajaba | 50,0 % | 54,2 % |
| Decir siempre "sube" | 56,0 % | 58,9 % |
| Diferencia (puntos) | -5,9 [-9,7; -2,2] | -4,6 [-9,2; 0,0] |
| Terminó debajo / adentro / encima del rango | 9,4 / 79,8 / 10,8 % | 9,2 / 79,6 / 11,3 % |
| Lo mismo en 2025-2026 | 17,0 / 78,4 / 4,6 % | 21,5 / 73,7 / 4,8 % |

### Rangos: cuántas veces contuvieron el resultado (se busca 80 %)

| | Antes | Ahora | Por trimestre (p10-p90), antes → ahora | Puntaje de Winkler, ahora - antes (menos es mejor) |
|---|---|---|---|---|
| 10 ruedas, 2010-2024 | 74,8 [71,0; 78,4] | **79,8 [77,4; 82,0]** | 57-91 → 68-90 | -7,0; IC 97,5 % [-10,5; -4,0] |
| 21 ruedas, 2010-2024 | 75,2 [71,0; 79,1] | **79,6 [76,6; 82,4]** | 55-97 → 64-93 | -10,4; IC 97,5 % [-16,9; -4,8] |
| 10 ruedas, reservado 2025-26 | 76,0 [62,5; 87,9] | **78,4 [71,3; 84,7]** | 52-96 → 69-85 | -16,4; IC 97,5 % [-41,5; 0,2] |
| 21 ruedas, reservado 2025-26 | 72,2 [60,5; 82,7] | **73,7 [63,3; 83,1]** | 48-90 → 55-86 | -17,7; IC 97,5 % [-40,9; 0,0] |

H7 cumple el criterio en los dos plazos. Además los rangos son algo más angostos (27 contra 28 puntos
a 10 ruedas; 43 contra 45 a 21). La cobertura por trimestre sigue variando mucho: 80 % es un promedio.

### Las otras 25 empresas de la página

Medido el 24/12/2026, solo para el rango. La página sumó 25 empresas con una regla escrita antes de bajar sus precios
(`nube/scripts/elegir.ts`). Se repitió la prueba de arriba, calibrando solo con ellas. Porcentaje de veces que el
precio terminó debajo, adentro y encima (se busca 10 / 80 / 10):

| Plazo | 2010-2024 | 2025-2026 | Adentro por empresa, 2010-2024 |
|---|---|---|---|
| 2 semanas | 9,3 / 79,7 / 10,9 % | 18,3 / 76,4 / 5,3 % | 74 a 84 % |
| 1 mes | 9,4 / 79,2 / 11,4 % | 22,1 / 73,0 / 4,9 % | 72 a 85 % |

Con la calibración de las 16 de siempre también daba cerca de 80 % en 2010-2024 (79,5 y 78,0), pero peor en 2025-2026
(75,0 y 69,3): por eso cada grupo usa la suya. Los casos se superponen y las empresas se mueven juntas, así que valen
por muchos menos de los que parecen. No se midió si para estas 25 se puede adivinar si suben o bajan.

### "Sin señal" (H8)

| | Resultado |
|---|---|
| Fechas reales en las que el informe habría mostrado un número | 0 de 68, en cada plazo |
| Con precios al azar (100 series) | 0 de 100 a 10 ruedas, 1 de 100 a 21 (se admitía 5 %) |
| Error del número que ya no se muestra, contra decir 0 % (2010-2024) | 9,5 contra 8,5 puntos a 10 ruedas; 14,7 contra 13,0 a 21 |
| Lo mismo en el tramo reservado | 11,0 contra 8,1; 17,5 contra 12,0 |

Cumple, pero con una salvedad: como nunca hubo señal, no se pudo comprobar que el número sea bueno
cuando aparezca. Una fuga plantada a propósito sí la enciende (hay una prueba).

### 6 meses (exploratorio, no estaba en el plan)

Con 10 años de historia, como en la rama `plazos`, el programa original pudo medirse en 24 de 35 fechas
(2016-2024), que equivalen a unos **11 períodos** sin superponerse. Es muy poco para concluir. Acertó
78 % contra 79 % de decir siempre "sube". El rango anterior contuvo 65 % [54; 76] y el nuevo 79 %
[70; 87], pero el nuevo es mucho más ancho y su puntaje no es mejor (+9,9 [-94,7; 95,5]).

### Con los precios de IOL (2020-2026)

**La conclusión no cambia.** Se repitió la medición con la serie ajustada de IOL y con data912, en las mismas 16
empresas y las mismas fechas: 28 trimestres, de 2020-01 a 2026-10. Ninguna fecha es nueva, así que
esto no es una confirmación independiente. Promedios por fecha; intervalo del 95 % por bloques de dos plazos.

| | IOL, 10 ruedas | data912, 10 ruedas | IOL - data912 | IOL, 21 ruedas | data912, 21 ruedas | IOL - data912 |
|---|---|---|---|---|---|---|
| Acertó si subía o bajaba (%) | 50,0 | 49,6 | 0,4 [-0,6; 1,5] | 53,0 | 52,7 | 0,3 [-2,4; 3,9] |
| Decir siempre "sube" (%) | 56,1 | 56,1 | 0,0 | 58,9 | 58,9 | 0,0 |
| Diferencia (puntos) | -6,1 [-11,5; -0,9] | -6,5 [-11,9; -1,4] | 0,4 [-0,6; 1,5] | -5,9 [-11,8; -0,6] | -6,2 [-12,9; -0,3] | 0,3 [-2,4; 3,8] |
| Error medio (puntos) | 10,9 | 11,3 | -0,4 [-0,8; 0,0] | 17,5 | 17,6 | -0,1 [-0,7; 0,4] |
| Error de decir siempre 0 % | 9,4 | 9,4 | 0,0 | 14,7 | 14,7 | 0,0 |
| Retorno neto anual contra el panel (log) | -32 [-57; -8] | -32 [-57; -9] | | -32 [-55; -11] | -28 [-52; -8] | |
| El rango nuevo contuvo (%) | 79,0 [75,7; 82,1] | 79,1 [75,7; 82,2] | -0,1 [-0,3; 0,1] | 77,9 [73,4; 82,3] | 77,8 [73,3; 82,2] | 0,0 [-0,3; 0,2] |
| Terminó debajo / encima del rango (%) | 10,4 / 10,6 | 10,4 / 10,5 | | 10,9 / 11,2 | 10,9 / 11,3 | |
| Informes con señal | 0 de 28 | 0 de 28 | | 0 de 28 | 0 de 28 | |

**Lo que mueve los números es el período, no la fuente** (aunque los márgenes se superponen). Ventaja contra decir
siempre "sube", en puntos:

| | 10 ruedas | 21 ruedas |
|---|---|---|
| data912, 2010-2019 | -5,5 [-10,3; -0,8] | -3,2 [-9,7; 2,9] |
| data912, 2020-2024 | -6,7 [-13,6; -0,1] | -7,5 [-14,0; -2,1] |
| IOL, 2020-2024 | -7,7 [-14,5; -1,2] | -8,2 [-14,9; -2,3] |
| IOL, 2025-2026 | -2,0 [-10,1; 5,4] | 0,0 [-12,7; 9,9] |

- En 2025-2026 la diferencia se achica porque el mercado subió menos veces (46 % y 44 %), no porque el modelo
  acierte más: acertó 44 % en los dos plazos. Con IOL el precio también terminó debajo del rango 17 % y 22 % de las veces.
- Las diferencias entre fuentes son del tamaño de lo que se mueve el modelo por cualquier cambio mínimo: con las
  ruedas de IOL que data912 no tiene (0,4 % de las filas), el acierto a 21 ruedas pasa de 53,0 a 51,2 %.
- El 0,4 de menos error de IOL a 10 ruedas roza el margen, es una de muchas comparaciones y no se repite a 21.
- Control: rehacer 2010-2024 con data912 dio las mismas cifras publicadas arriba.

**Qué fuente sirve más.** Son casi la misma serie (los retornos a 10 y 21 ruedas tienen correlación de 0,999 y el
signo difiere en menos del 0,5 % de los casos). Para investigar conviene data912: llega a 2006, tiene las 62 empresas
y cualquiera puede repetirlo. IOL sirve para cubrir sus huecos. Ninguna se puede usar sin revisar.

| | IOL ajustada | data912 |
|---|---|---|
| Splits | **No ajustó el de YPFD (10 a 1, 2026-08-03)**, aunque la serie se llame ajustada | Tampoco |
| MIRG y COME (splits supuestos) | No vienen en el archivo: siguen sin confirmar | Corregidos por el salto |
| Dividendos | 21 ajustes de 1 % o más en 10 empresas; 20 son de 2017-2018 y el otro, de TGNO4 en 2019, no se pudo explicar. Después no aparece ninguno | No los descuenta |
| Ruedas que faltan | 3 (30/6, 7/7 y 14/7 de 2021); YPFD, en cero hasta el 4/7/2017 (129 filas que el programa descarta) | 2025-11-20, y 112 de SUPV |
| Días malos | 3 fechas sin operaciones con el cierre anterior repetido | 2023-08-03 corrupto, 3 fechas con todos los cierres repetidos y saltos de un día (2020-11-12, 2023-01-19) |
| Cierres | Difieren más de 0,5 % en 1 a 27 % de las ruedas según la empresa, sobre todo por los dividendos. El retorno diario difiere más de 1 punto en 2,8 % | |

**Lo de YPFD afectaba al programa.** Solo avisaba del salto y entrenaba con una caída falsa de 90 %. En las dos
corridas alcanzadas (2026-07 y 2026-10), el número de YPFD a 21 ruedas pasó de 1 a 34 % y de 5 a 11 % en promedio,
y el error medio del panel subió 2,3 puntos, la mitad porque la caída falsa cuenta como resultado. La tabla de arriba usa la serie corregida.
Desde entonces el programa corrige los splits confirmados y deja afuera a la empresa con un salto sin explicar (`modules/splits.py`).

**6 meses (exploratorio, no prueba nada).** Con diez años recién se puede medir desde 2025-07, y hasta 2026-06 entran
**1,9 períodos** sin superponerse. Acertó 60 % contra 57 % de "sube", con error de 28,8 contra 23,4 puntos de decir 0 %, y
el rango contuvo 88 %; con data912, lo mismo. Con dos períodos no se puede calcular un margen: cualquier valor es compatible con el azar.

**Sesgo.** Las 16 empresas son las del panel de hoy, es decir, las que llegaron bien. Frente a las 20 más operadas de
cada momento rindieron 3 puntos anuales más [-2; 9] y subieron casi las mismas veces (0,2 y 0,5 puntos menos). Infla
el retorno del panel y no favorece claramente al modelo. Las que dejaron de cotizar faltan en las dos fuentes, así que su efecto no se conoce.

**Pendiente:** comparar la serie ajustada con la sin ajustar de IOL, que no vino en el archivo.

**Idea para probar solo con datos futuros:** el orden entre empresas a 21 ruedas (IC 0,07 [0,02; 0,12] con IOL; 0,05 [0,00; 0,11] con data912). Es la misma pista chica de H2 a H6.

## Auditoría

| Punto | Qué se encontró |
|---|---|
| Fugas en variables y objetivos | Ninguna. Con precios al azar acierta 50 %, y cambiar el futuro no mueve lo ya predicho (prueba nueva) |
| Datos macro antes de publicarse | Los rezagos cubren el calendario normal. Duda sin resolver: la inflación de fines de 2015 y principios de 2016 se publicó más tarde. No afecta a los informes de hoy |
| Escala | Precios, medias, volumen y MACD entran en pesos, y dólar y CER solo crecen: el modelo ve valores que nunca vio al entrenar |
| Variables redundantes | 14 de 30 tienen otra casi idéntica (correlación mayor a 0,95) |
| Outliers | Se marcan solo con historia previa. Dos de sus tres columnas dicen casi lo mismo |
| Noticias | No entran en el modelo |
| Muestras efectivas | Unas 11.000 filas en 3 años, pero a 10 ruedas son unos 75 períodos, y 16 empresas que se mueven juntas (correlación 0,58) valen por 1 o 2 |
| Optuna | 50 intentos no mejoran a 5: el error pasa de 9,5 a 9,5 puntos a 10 ruedas y de 14,6 a 15,0 a 21 |
| Ejecución | La prueba del informe opera al mismo cierre de la señal, algo optimista. Acá se operó al cierre siguiente. No se cambió |
| Nombres | `bb_upper` y `bb_lower` están cruzadas. No cambia ningún resultado |

## Los datos

Precios de [data912.com](https://data912.com): público, sin cuenta, y su autor permite cualquier uso. Se
pidieron con pausas y no están en el repositorio. Series macro de la API pública del BCRA.

- **Dividendos: no están descontados.** Los precios de 2018 coinciden con los nominales de entonces. Los
  retornos quedan algo subestimados, también los del panel.
- **Splits:** los anteriores a 2025 venían ajustados. Se corrigieron cuatro: YPFD (10 a 1) y BYMA (2 a 1),
  confirmados en prensa y en BYMA, y MIRG (10 a 1) y COME (2 a 1), **supuestos** a partir del salto.
- **Errores:** se descartaron el 2023-08-03, corrupto en muchas empresas, 4 fechas sin mercado y 9 picos de un día.
- **Supervivencia:** la fuente casi no tiene empresas que dejaron de cotizar. Para H1 a H6 se usaron las 20
  más operadas de cada momento, entre 62; de las de 2010, 14 siguen en el panel de hoy. Reduce el sesgo, no lo elimina.

## Cuántas cosas se probaron

12 pruebas de predicción (6 variantes por 2 plazos), 2 de rangos y 1 regla de señal. Aparte, sin contar para
el criterio: el programa original en 4 configuraciones, momentum, el cálculo sin comisiones de 4 variantes y 6 meses.
No se ajustó ningún parámetro después de ver resultados. El tramo reservado se miró una vez, con el código
de los rangos ya guardado (commit 398c7ba). H1 a H6 no se miraron ahí porque ya habían fallado.

**Supuesto, no medido:** comisión de 0,6 % por operación; sin impuestos, diferencia entre puntas ni efecto de la propia orden.

## Cómo reproducirlo

Python 3.12 con `investigacion/requisitos.txt`, `requests`, `python-dotenv` y `pyarrow`. En una carpeta
**fuera del repositorio** (`$R` es la ruta del repositorio; en Windows, con formato `C:/...`):

```bash
mkdir -p datos/crudo salidas/base base
git -C $R archive d354600 | tar -x -C base          # el programa original
curl -s https://data912.com/openapi.json > openapi.json
export PYTHONPATH=$R OMP_NUM_THREADS=1 PYTHONIOENCODING=utf8
python $R/investigacion/bajar.py                    # precios, con pausas
python $R/investigacion/unir.py                     # precios en una tabla y series del BCRA
python $R/investigacion/limpiar.py                  # datos/dev.parquet y datos/todo.parquet
python $R/investigacion/programa_original.py datos/dev.parquet 5 salidas/base/n5 0/1 10 21
python $R/investigacion/resumen_original.py n5 10 21 datos/dev.parquet
for v in momentum H1 H2 H3 H4 H5 H6; do
  python $R/investigacion/experimento.py datos/dev.parquet $v salidas/$v.pkl
done
python $R/investigacion/evaluar_rangos.py datos/dev.parquet salidas/base/n5
python $R/investigacion/senal_en_ruido.py 0/1 100
```

`0/1` es "parte 0 de 1": con `0/6` a `5/6` se reparte en seis procesos. El tramo reservado usa
`datos/todo.parquet` y agrega `2025-01-01 2026-10-01` al final de `programa_original.py`. Para 6 meses:
`DIAS=3650` en `programa_original.py`, con fechas `2016-01-01 2024-07-01`, y `6m` al final de `evaluar_rangos.py`.

### Con los precios de IOL

El archivo lo guardaba la página en «Mi cuenta», que ya no existe: la última versión que la tiene es el
commit 8e24b7a. Con ese archivo **fuera del repositorio**, en la misma carpeta:

```bash
export PYTHONPATH="$R;$R/investigacion"              # en Linux o Mac, con : en vez de ;
python $R/investigacion/precios_iol.py precios-iol-2026-12-24.json 4   # 4 procesos
```

Compara los cierres con data912, corrige los splits confirmados y repite las mediciones con las dos fuentes en
las mismas empresas y fechas. No repite H1 a H6, que necesitan las 62 empresas. Para 6 meses:
`DIAS=3650` en `programa_original.py` con `datos/iol.parquet`, fechas `2025-01-01 2026-07-01`, y después
`comparar_fuentes.py 126`.

La fuente puede corregir datos, así que los decimales pueden variar.
