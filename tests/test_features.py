import logging

import numpy as np
import pandas as pd
import pytest

from conftest import armar_dataset, macro_sintetica, precios_sinteticos
from modules.feature_engineering import build_macro_history
from modules.model_trainer import preparar_features


def features_hasta(dataset, corte):
    d = dataset[dataset['date'] <= corte]
    return pd.concat([d[['ticker', 'date']], preparar_features(d)], axis=1).reset_index(drop=True)


@pytest.mark.parametrize('dia_corte', [20, 60, 200, 270])
def test_cambiar_el_futuro_no_cambia_features_pasadas(dia_corte, caplog):
    caplog.set_level(logging.ERROR)
    original = {t: df.astype({'volume': float}) for t, df in precios_sinteticos().items()}
    corte = original['T00']['date'].iloc[dia_corte]
    modificado = {}
    for t, df in original.items():
        df = df.copy()
        futuro = df['date'] > corte
        ruido = np.random.default_rng(5).uniform(0.3, 3, futuro.sum())
        for col in ['open', 'high', 'low', 'close', 'volume']:
            df.loc[futuro, col] *= ruido
        modificado[t] = df
    macro = macro_sintetica()
    macro_mod = {k: s.where(s.index <= corte, s * 7) for k, s in macro.items()}

    a = features_hasta(armar_dataset(original, macro), corte)
    b = features_hasta(armar_dataset(modificado, macro_mod), corte)
    assert len(a) == (dia_corte + 1) * len(original)
    pd.testing.assert_frame_equal(a, b)
    assert not caplog.records  # los indicadores no cayeron en el fallback de error


def test_agregar_ruedas_futuras_no_cambia_features_pasadas():
    largo = precios_sinteticos()
    corto = {t: df.iloc[:160].copy() for t, df in largo.items()}
    corte = corto['T00']['date'].iloc[-1]
    pd.testing.assert_frame_equal(
        features_hasta(armar_dataset(corto), corte), features_hasta(armar_dataset(largo), corte)
    )


def test_precio_actual_y_targets_no_son_features():
    X = preparar_features(armar_dataset(precios_sinteticos()))
    assert 'precio_actual' not in X
    assert not [c for c in X if c.startswith('target_')]


def test_inflacion_se_conoce_recien_tras_la_publicacion():
    serie = pd.Series([5.0, 9.0], index=pd.to_datetime(['2024-01-31', '2024-02-29']))
    fechas = pd.date_range('2024-02-01', '2024-03-31')
    m = build_macro_history({'inflacion_mensual': serie}, fechas)['macro_inflacion_mensual']
    assert m[:'2024-02-19'].isna().all()          # sin bfill
    assert (m['2024-02-20':'2024-03-19'] == 5.0).all()
    assert (m['2024-03-20':] == 9.0).all()


def test_serie_macro_faltante_no_se_rellena_con_ceros():
    macro = macro_sintetica()
    del macro['inflacion_mensual']
    columnas = armar_dataset(precios_sinteticos(), macro).columns
    assert 'macro_dolar_oficial' in columnas and 'macro_inflacion_mensual' not in columnas


def test_target_y_fecha_de_fin():
    d = armar_dataset(precios_sinteticos(n_tickers=1))
    assert d['target_2w'].iloc[10] == pytest.approx(d['close'].iloc[24] / d['close'].iloc[10] - 1)
    assert d['target_fin_2w'].iloc[10] == d['date'].iloc[24]
    assert d['target_2w'].tail(14).isna().all()
