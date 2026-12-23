"""Datos sintéticos. Ningún test usa red ni credenciales."""
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


@pytest.fixture(autouse=True)
def sin_red(monkeypatch):
    def bloqueado(*args, **kwargs):
        raise AssertionError("Un test intentó usar la red")
    monkeypatch.setattr('socket.socket.connect', bloqueado)


def precios_sinteticos(n_tickers=4, n_dias=300, seed=0):
    """Paseo aleatorio puro (sin deriva) por ticker, en formato de historical_data."""
    rng = np.random.default_rng(seed)
    fechas = pd.bdate_range('2023-01-02', periods=n_dias)
    datos = {}
    for i in range(n_tickers):
        close = 100 * np.exp(np.cumsum(rng.normal(0, 0.02, n_dias)))
        datos[f'T{i:02d}'] = pd.DataFrame({
            'date': fechas,
            'open': close * 0.995, 'high': close * 1.01, 'low': close * 0.99,
            'close': close, 'volume': rng.integers(1000, 10000, n_dias)
        })
    return datos


def macro_sintetica():
    diaria = pd.date_range('2022-01-01', '2027-12-31')
    mensual = pd.date_range('2022-01-31', '2027-12-31', freq='ME')
    rng = np.random.default_rng(99)
    return {
        'dolar_oficial': pd.Series(np.linspace(100, 1500, len(diaria)), index=diaria),
        'inflacion_mensual': pd.Series(rng.uniform(1, 10, len(mensual)), index=mensual),
    }


def armar_dataset(historicos, macro=None):
    from modules.feature_engineering import build_features
    from modules.outlier_handler import detect_outliers
    empresas = [{'ticker': t, 'nombre': t, 'precio': 1.0} for t in historicos]
    return detect_outliers(build_features(empresas, historicos, {}, macro or macro_sintetica()))
