"""
Divisiones de acciones (splits) que la fuente de precios no ajustó. Pasa con IOL, aunque su
serie se llame "ajustada", y con data912.

Un split de 10 a 1 divide el precio por 10 sin que nadie pierda plata. Sin corregir, el modelo lo
toma como una caída de 90 %. Se usa antes de calcular variables, objetivos, volatilidad y rangos.
"""
from typing import Dict, List, NamedTuple, Tuple
import logging

import numpy as np
import pandas as pd

logger = logging.getLogger(__name__)


class Split(NamedTuple):
    ticker: str
    fecha: str  # primera rueda con el precio nuevo
    proporcion: float  # acciones nuevas por cada una vieja
    fuente: str


CONFIRMADOS = [
    Split('YPFD', '2026-08-03', 10, 'https://www.cronista.com/economia-politica/que-es-un-split-y-por-que-ypf-hizo-uno/'),
    # Pago en acciones de una nueva por cada una: para el precio es un 2 a 1
    Split('BYMA', '2025-05-26', 2, 'https://www.byma.com.ar/newsroom/byma-anuncia-pago-en-acciones'),
    # También pago en acciones: el capital pasó de 3.119.012.720 a 7.000.000.000. Fecha de divvydiary.com
    Split('COME', '2025-08-13', 2.2443, 'https://scp.com.ar/pdf/HR%20-%20AGO%20-%20Dividendos%20en%20Efectivo%20y%20en%20Acciones..pdf'),
    # Comunicado 19010 de BYMA: la opción de $ 20.000 por 100 acciones pasó a ser de $ 2.000 por 1.000
    Split('MIRG', '2026-08-03', 10, 'https://www.byma.com.ar/en/comunicados/opciones-split-mirgor-cambio-de-valor-nominal'),
    # Pago en acciones de 609,466365012 % del capital: aviso de la empresa del 03/09/2025 ante la CNV
    Split('MORI', '2025-09-05', 7.0947, 'https://www.cnv.gov.ar/SitioWeb/Empresas/Empresa/30525346389'),
]

# Una suba propia de 50 % o una caída de 33 % que el resto del panel no acompaña es sospechosa: el split
# más chico de la tabla, 2 a 1, parte el precio al medio. El mayor movimiento real de una sola empresa del
# panel en 2016-2026 fue el de SUPV el 24/08/2018 (-30 %), y no llega.
SALTO = np.log(1.5)
# Con menos empresas no se sabe si el que se movió fue el mercado
MINIMO_OTRAS = 3
PRECIOS = ['open', 'high', 'low', 'close']


def _cierres(historicos: Dict[str, pd.DataFrame]) -> pd.DataFrame:
    """Logaritmo del último cierre de cada rueda, una columna por empresa."""
    return np.log(pd.DataFrame({
        t: d.sort_values('date').groupby(d['date'].dt.normalize())['close'].last() for t, d in historicos.items()
    }).sort_index())


def saltos(historicos: Dict[str, pd.DataFrame]) -> List[Tuple[str, pd.Timestamp, float, float]]:
    """
    (ticker, rueda, cambio propio, cambio que excede al mercado), en logaritmos, de los saltos que el
    resto del panel no acompaña. El mercado es la mediana de las otras empresas en el mismo lapso: el
    12/08/2019 cayó casi todo entre 17 y 49 %, y eso no es un split.
    """
    cierres = _cierres(historicos)
    diario = cierres.ffill().diff()
    lista = []
    for ticker in cierres:
        otras = diario.drop(columns=ticker)
        mercado = otras.median(axis=1).where(otras.notna().sum(axis=1) >= MINIMO_OTRAS, 0).cumsum()
        serie = cierres[ticker].dropna()
        cambio = serie.diff()
        exceso = cambio - mercado.reindex(serie.index).diff()
        for rueda in serie.index[(cambio.abs() >= SALTO) & (exceso.abs() >= SALTO)]:
            lista.append((ticker, rueda, float(cambio[rueda]), float(exceso[rueda])))
    return lista


def _es(split: Split, historicos: Dict[str, pd.DataFrame], ticker: str, rueda: pd.Timestamp, exceso: float) -> bool:
    """El salto ocurrió en la primera rueda desde la fecha del split y es de su tamaño."""
    if ticker != split.ticker:
        return False
    ruedas = historicos[ticker]['date'].dt.normalize()
    return rueda == ruedas[ruedas >= split.fecha].min() and abs(exceso + np.log(split.proporcion)) < SALTO


def corregir_splits(
    historicos: Dict[str, pd.DataFrame]
) -> Tuple[Dict[str, pd.DataFrame], List[str], List[str]]:
    """
    Devuelve (series, empresas excluidas, avisos). No modifica lo que recibe.

    Un split confirmado se corrige solo si el salto está en la serie: el día que la fuente la arregle, no
    se corrige dos veces. Un salto que no está en la tabla no se adivina: la empresa queda afuera.
    """
    historicos, excluidas, avisos = dict(historicos), [], []
    for ticker, rueda, cambio, exceso in saltos(historicos):
        split = next((s for s in CONFIRMADOS if _es(s, historicos, ticker, rueda, exceso)), None)
        if split:
            df = historicos[ticker].astype({c: float for c in [*PRECIOS, 'volume']})
            antes = df['date'].dt.normalize() < rueda
            df.loc[antes, PRECIOS] /= split.proporcion
            df.loc[antes, 'volume'] *= split.proporcion
            historicos[ticker] = df
            avisos.append(f"{ticker}: la fuente no ajustó la división de acciones {f'{split.proporcion:g}'.replace('.', ',')} a 1 del {rueda:%d/%m/%Y}. "
                          "Se corrigió: los precios anteriores se llevaron a pesos por acción de hoy.")
        elif ticker not in excluidas:
            excluidas.append(ticker)
            avisos.append(f"{ticker} quedó afuera: su precio cambió {np.expm1(cambio) * 100:+.0f} % el {rueda:%d/%m/%Y}, "
                          "el resto del panel no, y no hay una división de acciones confirmada que lo explique.")
    for ticker in excluidas:
        del historicos[ticker]
    for aviso in avisos:
        logger.warning(f"[SPLIT] {aviso}")
    return historicos, excluidas, avisos


def corregir_historia_larga(largas: Dict[str, pd.DataFrame], avisos: List[str]) -> Dict[str, pd.DataFrame]:
    """Lo mismo para el plazo de 6 meses. Suma a `avisos` solo lo que no se dijo de los tres años."""
    largas, _, nuevos = corregir_splits(largas)
    avisos += [a.replace(' quedó afuera:', ' quedó afuera del plazo de 6 meses:') for a in nuevos if a not in avisos]
    return largas
