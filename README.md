# InversionesARG

Acciones, letras y bonos argentinos y CEDEARs, explicados en plata y para quien nunca invirtió. En las letras ves cuánto cobrás y qué día; en los bonos, qué prometen pagar y cuándo. En los CEDEARs, cuánto puso la empresa y cuánto el dólar. En las acciones elegís una empresa y un monto, y ves qué puede pasar, cuánto puede doler y cómo le fue a quien compró y esperó, contra la inflación, un plazo fijo y el dólar oficial. Con precios reales.

**En línea:** <https://inversiones-arg-73.web.app>. También se puede [abrir en tu computadora](nube/README.md).

![La página: con $ 100.000 en Galicia, en un mes lo más común es tener entre dos montos, y eso pasó 8 de cada 10 veces](nube/capturas/computadora.png)

| La peor caída | En el teléfono |
|---|---|
| ![La peor caída de Galicia desde 2006 y cuánto tardó en volver](nube/capturas/caida.png) | <img src="nube/capturas/telefono.png" alt="La primera pantalla en un teléfono" width="260"> |

## Qué hace hoy

- **Riesgo.** Calcula entre qué montos suele terminar una inversión a 2 semanas y a 1 mes. Medido de 2010 a 2024, el resultado quedó adentro el 80 % de las veces, lo que promete. En 2025 y 2026 bajó a 78 % y 74 %, y falló más para abajo.
- **Historia.** Muestra la peor caída desde 2006 y cuánto tardó en recuperarse, y compara comprar y esperar con la inflación, un plazo fijo y el dólar oficial, también cuando se perdió.
- **Reparto.** Compara poner todo en una empresa con repartirlo entre 2 a 4, también cuando repartir no ayudó.
- **Balances.** Dice en qué años la empresa ganó o perdió plata, de 2017 a 2024, en las 11 que presentan informes en Estados Unidos.
- **No predice**, y cuenta por qué.

Los precios son de [data912.com](https://data912.com), que no es una fuente oficial; las series económicas, del Banco Central, y los balances, de la SEC. Nada de esto es asesoramiento financiero.

## Qué se probó y no funcionó

El proyecto empezó como un predictor de precios con XGBoost. La primera versión sacaba buenas notas porque se tomaba examen con las mismas fechas que había estudiado. Al revisarla aparecieron ese error y otros: columnas con información posterior, operaciones superpuestas y comisiones sin contar.

Medido bien, con precios reales y en fechas que no había visto, **no le ganó a decir siempre «sube»**:

| Usado cada trimestre, 2010 a 2024 | 2 semanas | 1 mes |
|---|---|---|
| El modelo acertó si subía o bajaba | 50,0 % | 54,2 % |
| Decir siempre «sube» acertaba | 56,0 % | 58,9 % |

Se probaron seis formas de mejorarlo y ninguna alcanzó. Lo que sí resistió la prueba fue el rango, y de ahí salió la página de hoy. El estudio completo está en [investigacion/RESULTADOS.md](investigacion/RESULTADOS.md).

El predictor sigue acá como experimento documentado. Se usa desde la terminal y dice «sin señal» cuando no demuestra ganarle a lo simple.

## Cómo funciona el predictor

1. Baja precios de InvertirOnline y series del Banco Central (BCRA).
2. Corrige las divisiones de acciones confirmadas que la fuente no ajustó y deja afuera a la empresa con un salto sin explicar (`modules/splits.py`). Calcula indicadores técnicos y agrega cada dato económico recién desde el día en que se publicó.
3. Busca la configuración de un modelo XGBoost con Optuna, sin mirar el período de prueba.
4. Mide el modelo en fechas nuevas y recién después predice.
5. Escribe un PDF y `outputs/ultimo_informe.json`. Las noticias van como contexto: no entran en el modelo.

```
nube/           página web (TypeScript)
predictor.py    predictor, en la terminal
config.py       parámetros
modules/        datos, columnas, entrenamiento, métricas e informes
tests/          pruebas de Python, sin red ni credenciales
investigacion/  cómo se midió con precios reales y qué dio
```

## Usar el predictor

Hace falta Python 3.10 o más nuevo y una cuenta de InvertirOnline. Una GPU NVIDIA y Ollama (para resumir noticias) son opcionales. Los pasos están en [SETUP.md](SETUP.md).

```
pip install -r requirements.txt
python predictor.py --quick
```

## Limitaciones del predictor

- Usa las empresas que hoy están en el panel, lo que mejora los resultados pasados (sesgo de supervivencia).
- Los retornos son en pesos nominales y no cuentan impuestos ni la diferencia entre puntas. La comisión supuesta es 0,6 % por operación (`EvaluationConfig` en `config.py`).
- El plazo de 6 meses pide al menos 2.016 ruedas de precios, unos ocho años. Se intenta con hasta diez años de IOL, solo para ese plazo; si no alcanzan, no aparece en el informe.
- La serie ajustada de IOL y las del BCRA son las vigentes hoy, con sus correcciones posteriores.

## Pruebas

```
python -m pytest
cd nube && npm test
```
