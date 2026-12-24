"""
Rangos - Entre qué valores suele terminar el precio de cada empresa

No usa la predicción del modelo. Parte de cuánto se mueve esa empresa por día y de cuántas
veces ese movimiento se alejó el precio, al cabo del plazo, en la historia ya conocida de
todo el panel. El 10 % de los casos quedó por debajo del mínimo y el 10 % por encima del máximo.
Cómo se eligió y cuánto acierta: investigacion/RESULTADOS.md.
"""
from typing import Tuple

import numpy as np
import pandas as pd

RUEDAS_VOLATILIDAD = 63
MIN_RUEDAS_VOLATILIDAD = 40
CUANTILES = (0.1, 0.9)
COBERTURA_NOMINAL = (CUANTILES[1] - CUANTILES[0]) * 100


def volatilidad(cierre: pd.Series) -> pd.Series:
    """Desvío de los cambios diarios de las últimas ruedas; NaN si todavía hay pocas."""
    return np.log(cierre).diff().rolling(RUEDAS_VOLATILIDAD, min_periods=MIN_RUEDAS_VOLATILIDAD).std()


def calibrar(retornos: pd.Series, vol: pd.Series, horizonte: int) -> Tuple[float, float]:
    """Cuantiles del retorno medido en volatilidades de la propia empresa."""
    z = np.log1p(retornos) / (vol * np.sqrt(horizonte))
    z = z.replace([np.inf, -np.inf], np.nan).dropna()
    if z.empty:
        raise ValueError("no hay historia para calibrar el rango")
    return tuple(float(q) for q in np.quantile(z, CUANTILES))


def rango(vol, horizonte: int, cuantiles: Tuple[float, float]):
    """(pesimista, optimista) como fracción del precio de hoy."""
    escala = vol * np.sqrt(horizonte)
    return np.expm1(cuantiles[0] * escala), np.expm1(cuantiles[1] * escala)
