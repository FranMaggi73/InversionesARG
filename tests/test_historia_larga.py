"""Plazo de 6 meses: historia propia, sin fugas, y sin tocar los plazos cortos."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.append(str(Path(__file__).resolve().parents[1] / 'nube' / 'python'))

import puente  # noqa: E402
from config import DataConfig, EvaluationConfig  # noqa: E402
from conftest import armar_dataset  # noqa: E402
from modules import data_fetcher  # noqa: E402
from modules import model_trainer as mt  # noqa: E402
from modules.metrics import calculate_metrics  # noqa: E402
from modules.walk_forward import NoEvaluable, ruedas_necesarias  # noqa: E402

MINIMO = ruedas_necesarias('6m')
EMPRESAS = [{'ticker': t, 'nombre': t, 'precio': 1.0} for t in ('AAA', 'GGAL', 'NUEVA')]


def precios(n_dias, tickers=('AAA', 'GGAL'), seed=3):
    azar = np.random.default_rng(seed)
    fechas = pd.bdate_range(end='2026-01-14', periods=n_dias)
    datos = {}
    for t in tickers:
        close = 100 * np.exp(np.cumsum(azar.normal(0, 0.02, n_dias)))
        datos[t] = pd.DataFrame({'date': fechas, 'open': close, 'high': close * 1.01, 'low': close * 0.99,
                                 'close': close, 'volume': 1000})
    return datos


def macro_larga():
    dias = pd.date_range('2010-01-01', '2026-01-14')
    return {'dolar_oficial': pd.Series(np.linspace(4, 1500, len(dias)), index=dias)}


@pytest.fixture(scope='module')
def largo():
    datos = precios(MINIMO + 100, ('AAA', 'GGAL', 'NUEVA'))
    # Una empresa que empezó a cotizar a mitad del período de prueba
    datos['NUEVA'] = datos['NUEVA'].iloc[-600:].reset_index(drop=True)
    return armar_dataset(datos, macro_larga())


@pytest.fixture(scope='module')
def corto():
    return armar_dataset(precios(750, ('AAA', 'GGAL', 'NUEVA'), seed=8), macro_larga())


@pytest.fixture(scope='module')
def corridas(largo, corto):
    con, sin = (mt.train_models(corto, 1, False, x) for x in (largo, None))
    return con, sin


def test_el_minimo_de_ruedas_es_justo_el_que_pide_la_evaluacion(monkeypatch):
    assert EvaluationConfig.MIN_PERIODOS_TEST == 6 and MINIMO == 2016
    entrenador = mt.ModelTrainer(1, False)
    monkeypatch.setattr(entrenador, 'optimize_hyperparameters', lambda *a: {'n_estimators': 2, 'max_depth': 2})
    justo = armar_dataset(precios(MINIMO), macro_larga())
    _, _, oos = mt.evaluar_y_entrenar(entrenador, justo, '6m')
    assert calculate_metrics({'6m': {'oos': oos}}, justo)['6m']['n_periodos'] == 6
    with pytest.raises(NoEvaluable, match='solo entran 5 períodos'):
        mt.evaluar_y_entrenar(entrenador, armar_dataset(precios(MINIMO - 3), macro_larga()), '6m')


def test_la_historia_larga_solo_cambia_el_plazo_largo(corridas, corto, largo):
    (modelos, params, ev), (modelos0, params0, ev0) = corridas
    assert list(modelos) == ['2w', '1m', '6m'] and list(modelos0) == ['2w', '1m']
    assert set(ev0['6m']) == {'motivo'}
    con, sin = calculate_metrics(ev, corto, largo), calculate_metrics(ev0, corto)
    p, p0 = mt.make_predictions(modelos, corto, EMPRESAS, con, largo), mt.make_predictions(modelos0, corto, EMPRESAS, sin)
    for h in ('2w', '1m'):
        assert params[h] == params0[h] and con[h] == sin[h]
        pd.testing.assert_frame_equal(ev[h]['oos'], ev0[h]['oos'])
        assert all(p[t][h] == p0[t][h] for t in p0)
    assert con['6m']['n_periodos'] >= 6 and np.isfinite(con['6m']['cumulative_return'])
    assert all('6m' in p[t] and '6m' not in p0[t] for t in p0)


def test_empresa_sin_historia_larga_queda_sin_estimacion_a_6_meses(corridas, corto, largo):
    modelos, _, ev = corridas[0]
    p = mt.make_predictions(modelos, corto, EMPRESAS, calculate_metrics(ev, corto, largo), largo[largo['ticker'] != 'AAA'])
    assert set(p['AAA']) == {'2w', '1m'} and '6m' in p['GGAL']


def test_a_6_meses_nada_de_lo_entrenado_se_conoce_despues_del_corte(largo, monkeypatch):
    """Se espía cada entrenamiento: las etiquetas usadas terminan antes del bloque que se predice."""
    fin = largo.groupby('ticker')['date'].shift(-DataConfig.HORIZONS['6m'])  # sin usar target_fin_*
    ajustes, visto = [], {}

    def optimizar(self, X, y, horizon, bloques):
        visto['optuna'] = fin.loc[X.index].max()
        for b in bloques:
            assert fin.loc[X.index[b.train]].max() < largo.loc[X.index[b.test], 'date'].min()
        return {'n_estimators': 2, 'max_depth': 2}

    class Modelo:
        def __init__(self, hasta):
            self.hasta = hasta

        def predict(self, X):
            ajustes.append((self.hasta, largo.loc[X.index, 'date'].min()))
            return np.zeros(len(X))

    monkeypatch.setattr(mt.ModelTrainer, 'optimize_hyperparameters', optimizar)
    monkeypatch.setattr(mt.ModelTrainer, 'train_final_model', lambda self, X, y, params: Modelo(fin.loc[X.index].max()))
    _, _, oos = mt.evaluar_y_entrenar(mt.ModelTrainer(1, False), largo, '6m')
    assert visto['optuna'] < oos['date'].min()
    assert len(ajustes) == 4 and all(conocido < inicio for conocido, inicio in ajustes)


def test_cambiar_los_precios_del_futuro_no_cambia_lo_que_se_predijo(largo, monkeypatch):
    """Punta a punta: con otros precios después de una fecha, lo predicho hasta ahí es idéntico."""
    monkeypatch.setattr(mt.ModelTrainer, 'optimize_hyperparameters',
                        lambda *a: {'n_estimators': 10, 'max_depth': 3})
    _, _, oos = mt.evaluar_y_entrenar(mt.ModelTrainer(1, False), largo, '6m')
    corte = oos['date'].min() + pd.Timedelta(days=30)
    otros = {t: g[['date', 'open', 'high', 'low', 'close', 'volume']].reset_index(drop=True).astype({'volume': float})
             for t, g in largo.groupby('ticker')}
    for d in otros.values():
        d.loc[d['date'] > corte, ['open', 'high', 'low', 'close']] *= 5
    _, _, oos2 = mt.evaluar_y_entrenar(mt.ModelTrainer(1, False), armar_dataset(otros, macro_larga()), '6m')
    antes = [o[o['date'] <= corte].sort_values(['ticker', 'date'])['y_pred'].to_numpy() for o in (oos, oos2)]
    assert len(antes[0]) > 20
    np.testing.assert_array_equal(*antes)


@pytest.fixture
def iol(monkeypatch):
    """IOL inventado: registra los pedidos y responde con la cantidad de ruedas de cada papel."""
    pedidos, ruedas = [], {}

    def serie(self, ticker, desde, hasta, ajuste):
        pedidos.append((ticker, ajuste, (pd.Timestamp(hasta) - pd.Timestamp(desde)).days))
        return precios(ruedas[ticker], (ticker,))[ticker] if ruedas.get(ticker) else pd.DataFrame()

    monkeypatch.setenv('IOL_USERNAME', 'x')
    monkeypatch.setenv('IOL_PASSWORD', 'x')
    monkeypatch.setattr(data_fetcher.IOLDataFetcher, '_fetch_serie', serie)
    monkeypatch.setattr(data_fetcher.time, 'sleep', lambda s: None)
    return pedidos, ruedas


def test_si_la_primera_respuesta_no_alcanza_no_se_baja_nada_mas(iol):
    pedidos, ruedas = iol
    ruedas.update(GGAL=MINIMO - 1, AAA=3000, NUEVA=3000)
    assert data_fetcher.fetch_long_history(EMPRESAS) == {}
    assert pedidos == [('GGAL', 'ajustada', DataConfig.DIAS_HISTORIA_LARGA)]


def test_si_alcanza_se_baja_la_de_todas_y_nunca_la_serie_sin_ajustar(iol):
    pedidos, ruedas = iol
    ruedas.update(GGAL=MINIMO, NUEVA=600)
    assert {t: len(d) for t, d in data_fetcher.fetch_long_history(EMPRESAS).items()} == {'GGAL': MINIMO, 'NUEVA': 600}
    assert [p[0] for p in pedidos] == ['GGAL', 'AAA', 'NUEVA'] and {p[1] for p in pedidos} == {'ajustada'}


def test_en_el_navegador_la_historia_larga_llega_aparte_y_da_6_meses():
    from test_datos_reales import bajado, sin_bcra
    d, largo = bajado(400), bajado(MINIMO + 30)
    d['largas'] = largo['series']
    pasos = []
    i = json.loads(puente.entrenar_real_json(json.dumps(d), 1, lambda *a: pasos.append(a), sin_bcra))
    assert i['horizontes']['6m']['evaluable'] and i['horizontes']['6m']['n_periodos'] >= 6
    assert all(p['6m']['rango_pct'] for p in i['predicciones'])
    assert pasos[-1] == ('6m', 1)
    assert not i['horizontes']['1m']['evaluable'] or i['horizontes']['1m']['periodo_prueba']['desde'] > '2024'
