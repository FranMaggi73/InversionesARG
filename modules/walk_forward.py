"""
Walk-forward - Particiones temporales por fecha, comunes a todos los tickers

Regla de purga: una fila entra al train de un bloque solo si
  1. su fecha está al menos horizonte+1 ruedas antes del inicio del bloque, y
  2. su retorno objetivo ya se conocía antes del inicio del bloque
     (cubre tickers con ruedas faltantes, cuyo retorno termina más tarde).
"""
import math
import pandas as pd
from typing import List, NamedTuple, Optional
import numpy as np

from config import DataConfig, EvaluationConfig


class NoEvaluable(Exception):
    """La historia disponible no alcanza para medir el horizonte."""


class Bloque(NamedTuple):
    train: np.ndarray   # máscara booleana sobre las filas
    test: np.ndarray    # máscara booleana sobre las filas
    inicio_test: pd.Timestamp


def ruedas_necesarias(horizon: str) -> int:
    """Ruedas de precios para que entren los períodos de prueba que pide EvaluationConfig."""
    h, cfg = DataConfig.HORIZONS[horizon], EvaluationConfig
    # Las últimas h ruedas todavía no tienen resultado conocido
    return math.ceil(cfg.MIN_PERIODOS_TEST * h / cfg.FRACCION_TEST) + h


def datos_del_plazo(horizon: str, dataset: pd.DataFrame, largo: Optional[pd.DataFrame]) -> pd.DataFrame:
    """La historia larga se usa solo en el plazo largo: los demás no cambian si existe."""
    return largo if horizon == DataConfig.HORIZONTE_LARGO and largo is not None else dataset


def dividir_por_fecha(
    fechas: pd.Series,
    fin_etiqueta: pd.Series,
    horizonte: int,
    fraccion_test: float,
    n_bloques: int,
    min_fechas_train: int
) -> List[Bloque]:
    """
    Divide el tramo final de las fechas en bloques de test consecutivos, cada uno
    con train expansivo y purgado.

    Args:
        fechas:        fecha de cada fila
        fin_etiqueta:  fecha en que se conoce el target de cada fila
        horizonte:     ruedas del target

    Raises:
        NoEvaluable: si el primer bloque no llega a min_fechas_train
    """
    dias = fechas.dt.normalize()
    unicas = np.sort(dias.unique())
    n_test = int(len(unicas) * fraccion_test)
    n_train = len(unicas) - n_test - horizonte

    if n_test < n_bloques or n_train < min_fechas_train:
        raise NoEvaluable(
            f"quedan {max(n_train, 0)} ruedas de entrenamiento tras purgar {horizonte} "
            f"(mínimo {min_fechas_train})"
        )

    bloques = []
    for posiciones in np.array_split(np.arange(len(unicas) - n_test, len(unicas)), n_bloques):
        inicio, fin = unicas[posiciones[0]], unicas[posiciones[-1]]
        ultimo_train = unicas[posiciones[0] - horizonte - 1]
        bloques.append(Bloque(
            train=((dias <= ultimo_train) & (fin_etiqueta < inicio)).to_numpy(),
            test=((dias >= inicio) & (dias <= fin)).to_numpy(),
            inicio_test=pd.Timestamp(inicio)
        ))
    return bloques
