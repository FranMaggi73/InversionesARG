# InversionesARG

Predictor de acciones argentinas que muestra también cuándo no hay que creerle. Estima cuánto podría cambiar el precio de cada empresa a 2 semanas y 1 mes (y a 6 meses, si hay historia suficiente), y se mide contra lo más simple: comprar y esperar.

**Demo en línea:** <https://inversiones-arg-73.web.app>. También se puede [abrir en tu computadora](nube/README.md).

![Portada de la demo: el modelo rindió 3,5 % y comprar y esperar, 9,5 %](nube/capturas/escritorio.png)

| Cuánto se le puede creer | La portada en el teléfono |
|---|---|
| ![Aciertos del modelo al lado de decir siempre «sube», con su margen de error, y cuántas veces cumplió el rango](nube/capturas/fiabilidad.png) | <img src="nube/capturas/telefono.png" alt="Portada de la demo en un teléfono" width="260"> |

*En las capturas, los precios y las empresas son inventados.*

## La historia: un modelo que se tomaba examen solo

La primera versión medía sus aciertos sobre los mismos datos con los que había entrenado. Es como tomar examen con las preguntas que el alumno ya estudió: las notas salían altas y no decían nada sobre el futuro.

Al revisarlo se encontró ese error y otros más: columnas que usaban información posterior, operaciones superpuestas, comisiones sin contar y una «probabilidad» que no salía de ningún cálculo. La versión actual:

- mide solo en fechas que el modelo no vio, y descarta las filas cuyo resultado se conocería dentro de esa prueba;
- cobra comisiones y compara con comprar y mantener y con decir siempre «sube»;
- si el modelo no demuestra ganarle a lo simple dice «sin señal» en lugar de dar un número, y si la historia no alcanza para medir un plazo, no lo muestra;
- muestra cuántas veces acertó, siempre al lado de decir «sube» y con su margen de error;
- dice que gana o pierde solo si todo el margen de error queda de un lado; si no, dice que no se puede saber;
- informa un rango según cuánto se mueve cada empresa, y cuántas veces ese rango contuvo el resultado.

La demo calcula las dos formas de medir sobre los mismos precios inventados al azar, donde no hay nada que adivinar. Con 20 series distintas (modo rápido), la mitad de las veces el acierto superó estos valores:

| Plazo | Antes | Después | Decir siempre «sube» |
|---|---|---|---|
| 2 semanas | 57,6 % | 53,9 % | 53,2 % |
| 1 mes | 65,2 % | 52,7 % | 55,9 % |

La serie que muestra la página (semilla 2026) se eligió antes de ver resultados.

**Con precios reales, el modelo no le gana a lo simple.** Usado cada trimestre entre 2010 y 2024 acertó la dirección el 50 % de las veces a 10 ruedas, contra 56 % de decir siempre «sube», y seis variantes tampoco alcanzaron. Por eso el informe dice «sin señal». El rango sí cumple: contuvo el resultado el 80 % de las veces (78 % y 74 % en 2025-2026). El detalle está en [investigacion/RESULTADOS.md](investigacion/RESULTADOS.md). Nada de esto es asesoramiento financiero.

## Cómo funciona

1. Baja precios de InvertirOnline y series del Banco Central (BCRA).
2. Corrige las divisiones de acciones confirmadas que la fuente no ajustó y deja afuera a la empresa con un salto sin explicar (`modules/splits.py`). Calcula indicadores técnicos y agrega cada dato económico recién desde el día en que se publicó.
3. Busca la configuración de un modelo XGBoost con Optuna, sin mirar el período de prueba.
4. Mide el modelo en fechas nuevas y recién después predice.
5. Escribe un PDF y `outputs/ultimo_informe.json`. Las noticias van como contexto: no entran en el modelo.

La [página](nube/README.md) corre el mismo código Python dentro del navegador con Pyodide. La demo es pública; «Mi cuenta» permite, a personas autorizadas, entrenar con precios reales y guardar sus informes.

```
predictor.py    programa de la terminal
config.py       parámetros
modules/        datos, columnas, entrenamiento, métricas e informes
nube/           página web (TypeScript + Pyodide)
tests/          pruebas de Python, sin red ni credenciales
investigacion/  cómo se midió con precios reales y qué dio
```

## Usarlo con datos reales

Hace falta Python 3.10 o más nuevo y una cuenta de InvertirOnline. Una GPU NVIDIA y Ollama (para resumir noticias) son opcionales. Los pasos están en [SETUP.md](SETUP.md).

```
pip install -r requirements.txt
python predictor.py --quick
```

## Limitaciones

- Usa las empresas que hoy están en el panel, lo que mejora los resultados pasados (sesgo de supervivencia).
- Los retornos son en pesos nominales y no cuentan impuestos ni la diferencia entre puntas. La comisión supuesta es 0,6 % por operación (`EvaluationConfig` en `config.py`).
- El plazo de 6 meses pide al menos 2.016 ruedas de precios, unos ocho años. Se intenta con hasta diez años de IOL, solo para ese plazo; si no alcanzan, no aparece en el informe.
- La serie ajustada de IOL y las del BCRA son las vigentes hoy, con sus correcciones posteriores.

## Pruebas

```
python -m pytest
cd nube && npm test
```
