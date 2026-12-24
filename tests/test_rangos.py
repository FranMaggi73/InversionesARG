"""El rango debe contener cerca del 80 % también cuando cada empresa se mueve distinto."""
import numpy as np
import pandas as pd
import pytest

from modules.feature_engineering import volatilidad
from modules.model_trainer import calibrar, preparar_features, rango


def test_contiene_cerca_del_80_para_empresas_tranquilas_y_movidas():
    azar = np.random.default_rng(5)
    h, dentro = 10, {}
    series = {}
    for i, desvio in enumerate([0.01] * 20 + [0.04] * 20):
        cierre = pd.Series(100 * np.exp(np.cumsum(azar.standard_t(5, 1500) * desvio / np.sqrt(5 / 3))))
        series[i] = (desvio, cierre.shift(-h) / cierre - 1, volatilidad(cierre))
    q = calibrar(pd.concat([s[1][:700] for s in series.values()], ignore_index=True),
                 pd.concat([s[2][:700] for s in series.values()], ignore_index=True), h)
    for desvio, y, vol in series.values():
        lo, hi = rango(vol[720:1480], h, q)
        dentro.setdefault(desvio, []).append(y[720:1480].between(lo, hi).mean())
    for valores in dentro.values():
        assert np.mean(valores) == pytest.approx(0.8, abs=0.04)


def test_la_volatilidad_no_mira_adelante():
    cierre = pd.Series(100 * np.exp(np.cumsum(np.random.default_rng(0).normal(0, 0.02, 300))))
    otro = cierre.copy()
    otro[200:] *= 3
    pd.testing.assert_series_equal(volatilidad(cierre)[:200], volatilidad(otro)[:200])
    assert volatilidad(cierre)[:40].isna().all()


def test_sin_historia_no_inventa_un_rango():
    with pytest.raises(ValueError):
        calibrar(pd.Series([0.1, 0.2]), pd.Series([np.nan, np.nan]), 10)


def test_la_volatilidad_del_rango_no_entra_al_modelo():
    d = pd.DataFrame({'date': pd.Timestamp('2024-01-01'), 'ticker': 'A', 'rsi': [50.0], 'vol_rango': [0.02]})
    assert list(preparar_features(d).columns) == ['rsi']
