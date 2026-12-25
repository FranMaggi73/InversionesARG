# InversionesARG

[English summary](README.en.md)

Una página que explica, en plata y para quien nunca invirtió, qué riesgo tienen las acciones y los bonos argentinos y los CEDEARs. No predice ni recomienda: muestra lo que pasó, lo bueno y lo malo, con precios reales.

**Abrila acá: <https://inversiones-arg-73.web.app>**

![Con $ 100.000 en Galicia, en un mes lo más común es tener entre $ 86.400 y $ 121.000: pasó 8 de cada 10 veces](nube/capturas/computadora.png)

## La historia

Empezó como un predictor de precios con XGBoost, y parecía funcionar. Pero se tomaba examen con fechas que ya había estudiado, usaba datos que ese día todavía no se conocían y no contaba las comisiones.

Lo corregí y lo volví a medir como si se usara cada trimestre, de 2010 a 2024, siempre en fechas que no había visto:

| | A 2 semanas | A 1 mes |
|---|---|---|
| El modelo acertó si subía o bajaba | 50,0 % | 54,2 % |
| Decir siempre «sube» acertaba | 56,0 % | 58,9 % |

**No le ganó a decir siempre «sube».** Probé seis formas de mejorarlo y ninguna alcanzó. Entonces lo saqué de la página.

Lo que sí sirvió fue el rango: entre qué montos suele terminar una inversión. Prometía acertar 8 de cada 10 veces y, entre 2010 y 2024, cumplió. De ahí salió la página de hoy. En 2025 y 2026 bajó a 78 % a dos semanas y 74 % a un mes, y la página también lo dice.

El estudio completo, con lo que falló: [investigacion/RESULTADOS.md](investigacion/RESULTADOS.md).

## Qué muestra

- **41 acciones.** Qué puede pasar en 2 semanas o 1 mes, la peor caída desde 2006, y cómo le fue a quien compró y esperó, contra la inflación, un plazo fijo y el dólar oficial. También qué cambiaba al repartir entre varias, qué dividendos pagó y cuánto rindió contándolos, y un puntaje de 1 a 5 con sus reglas a la vista.
- **10 bonos en dólares del Estado.** Qué prometen pagar y cuándo, cuánto se podía perder en el medio y qué pasó las veces que el Estado no pagó.
- **20 CEDEARs.** Cuánto de lo que ganaste lo hizo la empresa y cuánto el dólar.
- **Señales a favor y en contra**, con las mismas reglas para todos y a la vista. En una acción, por ejemplo: cómo viene, cuánto se mueve y, si hay datos, cuánto debe, si gana plata y si está cara o barata.
- **Un Excel** de lo que elegiste. Está pensado para que una persona, o la IA que uses, pueda analizarlo solo con ese archivo: trae las señales, las medidas, los precios, las fuentes y los límites.

| Señales de una acción | En el teléfono |
|---|---|
| <img src="nube/capturas/senales.png" alt="Galicia: 4 señales en contra y 2 a favor, y qué pasó las otras veces" width="520"> | <img src="nube/capturas/telefono.png" alt="La primera pantalla en un teléfono" width="240"> |

La hoja «Resumen» del Excel:

![Hoja Resumen del Excel de Galicia: la lectura directa, qué pasó otras veces, el rango y la peor caída, cada dato con su unidad y explicado en palabras](nube/capturas/excel.png)

## Decisiones técnicas

- **Sin servidor propio ni claves.** Es una página estática en TypeScript, sin framework. Al publicar guarda una copia de los precios. Si la copia ya tiene más de un día, el navegador busca precios más nuevos; si no llegan, sigue con la copia y avisa de qué día es.
- **El Excel se escribe a mano.** Un `.xlsx` es un zip con XML. El [escritor propio](nube/src/xlsx.ts) pesa unos 3 KB comprimido, no usa bibliotecas y se baja recién al tocar el botón.
- **No confundir una división de acciones con una caída.** Si una acción se divide 10 a 1, el precio baja 90 % y nadie perdió nada. Se corrigen las divisiones confirmadas, y una empresa con un salto sin explicar no se muestra. Python y TypeScript corren los mismos casos de prueba.
- **Saber decir «no es clara».** La página cuenta qué pasó otras veces que un precio venía muy mal o muy bien. Calcula el margen sorteando la historia 2.000 veces, en bloques de dos años. Solo inclina la balanza si ese margen no toca el cero y las dos mitades de la historia coinciden. Al 24/12/2026, ningún caso lo logra, y lo dice así.
- **Probada para quedar sola.** Una prueba abre la página con el reloj 6 meses, 1 año y 2 años adelante, con la fuente de precios andando y caída, y controla que siga diciendo la verdad.

El detalle de cada una está en [nube/README.md](nube/README.md).

## Fuentes y límites

Los precios son de [data912.com](https://data912.com), un proyecto gratuito que no es una fuente oficial. La inflación, el dólar y las tasas son del [Banco Central](https://www.bcra.gob.ar). Los balances y los dividendos de las acciones son los que cada empresa presenta ante la [Comisión Nacional de Valores](https://www.cnv.gov.ar); los de los CEDEARs, ante la [SEC](https://www.sec.gov) de Estados Unidos.

- Solo están las empresas que siguen en la bolsa. Con las que quebraron o se fueron, los resultados serían peores.
- Ningún resultado cuenta impuestos ni comisiones. En las acciones, se suman los dividendos encontrados: si puede faltar alguno dice «al menos», y si no hay ninguno, que es solo el precio. En los CEDEARs no se cuentan.
- Las cuentas de las 41 acciones son de sus últimos 4 trimestres, y se actualizan solo al publicar. De los CEDEARs, tienen cuentas las 17 empresas; los otros 3 son fondos.
- Lo que pasó antes no dice qué va a pasar. **Nada de esto es asesoramiento financiero.**

## Cómo se hizo

Lo construí con ayuda de agentes de IA (Claude), que escribieron buena parte del código y de las pruebas. Yo los dirigí: qué hacer, qué medir y qué sacar.

```
nube/           la página (TypeScript)
investigacion/  cómo se midió el predictor y qué dio
predictor.py    el predictor, en la terminal (Python)
modules/        sus datos, columnas, modelo, métricas e informes
config.py       sus parámetros
tests/          sus pruebas, sin red ni credenciales
```

Para abrir la página en tu computadora hace falta Node 24.12 o más nuevo:

```
cd nube
npm ci
npm run demo
```

Las pruebas: `npm test` dentro de `nube/`, y `python -m pytest` en la raíz.

## El predictor

Sigue acá como experimento documentado, no para invertir. Baja precios de InvertirOnline y series del Banco Central, entrena un modelo XGBoost, lo mide en fechas que no vio y escribe un informe en PDF. Si no demuestra ganarle a lo simple, dice «sin señal» en lugar de dar un número.

Necesita una cuenta de InvertirOnline. Los pasos están en [SETUP.md](SETUP.md). Sus límites principales: usa las empresas que hoy están en el panel, los resultados son en pesos sin descontar la inflación, y supone una comisión de 0,6 % por operación, sin impuestos.
