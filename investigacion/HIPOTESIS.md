# Plan escrito antes de probar

Fecha: 2026-12-24. Este archivo se guarda con su propio commit **antes** de correr cualquier
variante con precios reales. Hasta acá solo se midió el programa original
(ver [PUNTO_DE_PARTIDA.md](PUNTO_DE_PARTIDA.md)) y se probó el banco de pruebas con precios al azar.

## Fechas

- **Desarrollo:** predicciones del 2010-01-01 al 2024-12-31 (los datos empiezan en 2006).
- **Tramo reservado:** 2025-01-01 al 2026-12-23. Se mira **una sola vez**, al final, para lo que
  haya pasado el criterio y para el programa original. Los archivos de desarrollo no lo contienen.
  Salvedad: al revisar la calidad de los datos se vieron saltos sueltos de esas fechas (splits).

## Hipótesis (8)

Plazos: 10 y 21 ruedas. Con tres años de historia, 126 ruedas no se puede evaluar.

| | Qué cambia | Qué se espera |
|---|---|---|
| H1 | XGBoost con las columnas técnicas actuales, pero prediciendo rendimiento **relativo al panel** | El objetivo en pesos nominales mezcla inflación con mérito |
| H2 | H1 con **8 variables** sin escala de precios, como puesto entre empresas del día | Menos variables, menos sobreajuste |
| H3 | H2 con **Ridge** (alpha 1000) en lugar de XGBoost | Lo simple generaliza mejor |
| H4 | H3 con **toda la historia** desde 2006 en lugar de 3 años | Más muestras efectivas |
| H5 | **Promedio** de Ridge y dos XGBoost chicos | Menos ruido entre modelos |
| H6 | H3 que **solo opina** si el exceso estimado supera 1,2 % (ida y vuelta); si no, queda en el panel | Menos rotación y comisiones |
| H7 | **Rango** al 80 % según la volatilidad propia de cada empresa, con cuantiles de los 3 años previos | El rango actual contiene 75 % y es igual para todas |
| H8 | **"Sin señal"**: el número se muestra solo si la prueba del propio informe demuestra ventaja | Hoy se muestra siempre un número |

Los hiperparámetros están fijos en `experimento.py` y no se van a ajustar. Cualquier variante extra
que se corra se cuenta y se informa como exploratoria: no puede cumplir el criterio.

## Cómo se mide

- Panel de cada trimestre: las 20 más operadas en las 126 ruedas anteriores, entre 62 empresas.
  Reduce el sesgo de usar el panel de hoy, pero faltan las que dejaron de cotizar.
- Reentrenamiento trimestral con filas cuyo resultado ya se conocía. Decisión al cierre de t,
  compra al cierre de t+1, 0,6 % por operación. Cinco fechas de arranque promediadas.

**Métrica principal (H1 a H6):** exceso anual de retorno logarítmico neto de comprar el tercio mejor
puntuado, contra tener el panel completo en partes iguales (que paga las mismas comisiones).
Intervalos por bootstrap de bloques de 63 ruedas.

**Éxito de H1 a H6 — todo a la vez:**
1. p de una cola < 0,05 tras Holm sobre 12 pruebas (6 variantes x 2 plazos) en desarrollo.
2. Correlación de ranking (IC) con intervalo del 95 % mayor que cero.
3. Exceso mayor que el del momentum simple (6 meses) en las mismas fechas.
4. En el tramo reservado: exceso e IC positivos. Son dos años: solo puede desmentir, no demostrar.

**Éxito de H7, por plazo:** en desarrollo contiene entre 77 % y 83 %; el puntaje de intervalo de
Winkler (castiga rangos anchos y errores) es menor que el del programa original, con intervalo del
97,5 % de la diferencia bajo cero; en el tramo reservado contiene entre 70 % y 90 % y el Winkler no
es peor que el original.

**Éxito de H8:** en desarrollo, mostrar solo con ventaja demostrada no empeora el error absoluto
medio frente a mostrar siempre, y con precios al azar aparece señal en 5 % de las corridas o menos.

Si nada de H1 a H6 cumple, la conclusión es que no hay ventaja demostrable y no se cambia el
modelo de predicción por una variante "que casi".

**Potencia (supuesto):** con un desvío anual del exceso de 12-15 %, 15 años dan un error estándar
de 3-4 puntos anuales. Una ventaja real menor a unos 9-10 puntos anuales probablemente no se detecte.
