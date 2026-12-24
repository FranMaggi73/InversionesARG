# El programa original, medido antes de cambiar nada

Código de `main` (d354600) sin tocar. Se simula apretar el botón al comienzo de cada trimestre, de
2010-01 a 2024-10 (60 corridas), con los 3 años anteriores y las empresas de hoy (15 o 16, con las
exclusiones del programa). Se anota qué predijo para el trimestre siguiente y qué pasó. 5 intentos de Optuna, como la página.
Entre corchetes, intervalo del 95 % por bloques de fechas.

| | 14 ruedas | 30 ruedas | **10 ruedas** | **21 ruedas** |
|---|---|---|---|---|
| Acierto de dirección | 50,6 % | 55,5 % | 50,0 % | 54,2 % |
| Decir siempre "sube" | 57,2 % | 61,3 % | 56,0 % | 58,9 % |
| Diferencia (puntos) | -6,5 [-10,8; -2,3] | -5,6 [-10,6; -0,6] | -5,9 [-9,7; -2,2] | -4,6 [-9,2; 0,0] |
| Error medio (puntos) | 11,5 | 18,6 | 9,5 | 14,6 |
| Error medio de decir siempre 0 % | 10,2 | 16,0 | 8,4 | 12,9 |
| El rango "del 80 %" contuvo | 75,4 % | 74,1 % | 74,8 % | 75,2 % |
| Lo mismo, por trimestre (p10 a p90) | 55 a 95 % | 43 a 98 % | 57 a 91 % | 55 a 97 % |
| Retorno neto anual contra el panel (log) | -28 [-42; -16] | -15 [-28; -3] | -30 [-44; -18] | -20 [-33; -8] |
| Ranking entre empresas (IC) | 0,04 [0,01; 0,07] | 0,04 [0,00; 0,08] | 0,03 [0,00; 0,05] | 0,05 [0,01; 0,08] |
| Informes que declararon ventaja demostrable | 0 de 60 | 0 de 60 | 0 de 60 | 0 de 60 |

El retorno contra el panel está inflado hacia abajo porque el dinero sin invertir no rinde nada.
6 meses: no evaluable en ninguna corrida.
