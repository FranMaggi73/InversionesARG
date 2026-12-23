"""
Precios INVENTADOS para la demo: caminatas al azar, sin nada que se pueda predecir.

Cada empresa sigue un movimiento común a todo el mercado más uno propio, con una suba
media constante. Los cambios de un día no dependen de los anteriores, así que un método
de evaluación honesto no debería encontrar una habilidad real.
"""
from datetime import date

import numpy as np
import pandas as pd

SEMILLA = 2026  # elegida antes de ver ningún resultado
RUEDAS = 750    # unos tres años, lo mismo que baja el programa
HASTA = date(2026, 1, 14)

SUBA_DIARIA = 0.0005
VOLATILIDAD_COMUN = 0.012
VOLATILIDAD_PROPIA = 0.016

EMPRESAS = [
    ('EJ01', 'Energía Ejemplo', 4100), ('EJ02', 'Banco Ejemplo', 7300), ('EJ03', 'Aceros Ejemplo', 900),
    ('EJ04', 'Gas Ejemplo', 5600), ('EJ05', 'Telefonía Ejemplo', 2500), ('EJ06', 'Agro Ejemplo', 1300),
    ('EJ07', 'Eléctrica Ejemplo', 2000), ('EJ08', 'Puertos Ejemplo', 640),
]


def generar(semilla: int = SEMILLA):
    """Devuelve (empresas, históricos, series macro) con la misma forma que fetch_all_data()."""
    azar = np.random.default_rng(semilla)
    fechas = pd.bdate_range(end=pd.Timestamp(HASTA), periods=RUEDAS)
    comun = azar.normal(0, VOLATILIDAD_COMUN, RUEDAS)

    empresas, historicos = [], {}
    for ticker, nombre, precio in EMPRESAS:
        cambios = SUBA_DIARIA + comun + azar.normal(0, VOLATILIDAD_PROPIA, RUEDAS)
        cierre = np.exp(np.cumsum(cambios))
        cierre = np.round(precio * cierre / cierre[-1], 2)
        historicos[ticker] = pd.DataFrame({
            'date': fechas,
            'open': cierre * (1 + azar.normal(0, 0.004, RUEDAS)),
            'high': cierre * (1 + np.abs(azar.normal(0, 0.008, RUEDAS))),
            'low': cierre * (1 - np.abs(azar.normal(0, 0.008, RUEDAS))),
            'close': cierre,
            'volume': azar.integers(10_000, 100_000, RUEDAS),
        })
        empresas.append({'ticker': ticker, 'nombre': nombre, 'precio': float(cierre[-1])})

    diaria = pd.date_range(fechas[0] - pd.Timedelta(days=90), fechas[-1])
    mensual = pd.date_range(fechas[0] - pd.Timedelta(days=120), fechas[-1], freq='ME')
    macro = {
        'dolar_oficial': pd.Series(1000 * np.exp(np.cumsum(azar.normal(0.0004, 0.002, len(diaria)))), index=diaria),
        'inflacion_mensual': pd.Series(azar.uniform(1, 5, len(mensual)), index=mensual),
        'tasa_badlar': pd.Series(35 + np.cumsum(azar.normal(0, 0.2, len(diaria))), index=diaria),
    }
    return empresas, historicos, macro
