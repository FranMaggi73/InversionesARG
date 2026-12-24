"""
Prueba de punta a punta: sobre ruido puro la evaluación no debe mostrar ventaja,
y con una fuga plantada a propósito sí debe detectarla (el test tiene potencia).
"""
import numpy as np
import pytest

from conftest import armar_dataset, precios_sinteticos
from modules.metrics import calculate_metrics, tiene_senal, veredicto
from modules.model_trainer import make_predictions, train_models

SEMILLAS = [1, 2, 3, 4, 5, 6]


def correr(dataset):
    modelos, _, evaluacion = train_models(dataset, n_trials=2, use_gpu=False)
    return modelos, evaluacion, calculate_metrics(evaluacion, dataset)


@pytest.fixture(scope='module')
def corridas():
    return [correr(armar_dataset(precios_sinteticos(10, 750, seed=s))) for s in SEMILLAS]


@pytest.mark.parametrize('horizon', ['2w', '1m'])
def test_ruido_puro_no_muestra_ventaja(corridas, horizon):
    ms = [m[horizon] for _, _, m in corridas]
    # Acierto cercano a una moneda y sin ventaja promedio sobre "siempre sube"
    assert abs(np.mean([m['accuracy'] for m in ms]) - 50) < 5
    assert np.mean([m['ventaja'] for m in ms]) < 5
    # A lo sumo una corrida puede parecer significativa por azar
    assert sum(veredicto(m).startswith('acierta más') for m in ms) <= 1


def test_seis_meses_no_evaluable_y_sin_prediccion(corridas):
    modelos, evaluacion, m = corridas[0]
    assert '6m' not in modelos and not m['6m']['evaluable']


def test_fuga_plantada_se_detecta():
    dataset = armar_dataset(precios_sinteticos(10, 750, seed=1))
    dataset['fuga'] = dataset['target_2w']
    _, _, m = correr(dataset)
    assert m['2w']['accuracy'] > 90 and veredicto(m['2w']).startswith('acierta más')
    assert tiene_senal(m['2w'])


def test_con_precios_al_azar_casi_nunca_se_muestra_un_numero(corridas):
    """
    El criterio admite 5 % de falsas señales. Con esta configuración y 100 semillas dio 1 de
    200 (la 5, a 10 ruedas), que cae acá: se admite una de 12. Ver investigacion/RESULTADOS.md.
    """
    con_numero = 0
    for s, (modelos, _, m) in zip(SEMILLAS, corridas):
        dataset = armar_dataset(precios_sinteticos(10, 750, seed=s))
        preds = make_predictions(modelos, dataset, [{'ticker': 'T00'}], m)['T00']
        for h, p in preds.items():
            assert (p['return_pred'] is not None) == tiene_senal(m[h])
            con_numero += p['return_pred'] is not None
    assert con_numero <= 1


def test_cambiar_el_futuro_no_cambia_lo_ya_predicho(corridas):
    """
    Detecta fugas: se alteran los precios de las últimas 40 ruedas. Las predicciones y los
    rangos de fechas anteriores, en los bloques que ya se habían entrenado, no pueden moverse.
    """
    historicos = precios_sinteticos(10, 750, seed=1)
    azar = np.random.default_rng(0)
    for d in historicos.values():
        factor = np.exp(np.cumsum(azar.normal(0.03, 0.1, 40)))
        for col in ('open', 'high', 'low', 'close'):
            d.loc[d.index[-40:], col] *= factor
    corte = d['date'].iloc[-40]
    _, evaluacion, _ = correr(armar_dataset(historicos))
    for h in ('2w', '1m'):
        a, b = (e[h]['oos'].sort_values(['ticker', 'date']).reset_index(drop=True) for e in (corridas[0][1], evaluacion))
        # El último bloque se entrena con parte de lo alterado: se comparan los anteriores
        previas = a['date'] < np.array_split(np.sort(a['date'].unique()), 4)[3][0]
        assert previas.sum() > 1000 and (a['date'][previas] < corte).all()
        cols = ['y_pred', 'pesimista', 'optimista']
        np.testing.assert_allclose(a.loc[previas, cols], b.loc[previas, cols])
        assert not np.allclose(a['y_true'], b['y_true'])


def test_rangos_ordenados(corridas):
    dataset = armar_dataset(precios_sinteticos(10, 750, seed=1))
    modelos, _, metricas = corridas[0]
    empresas = [{'ticker': t} for t in dataset['ticker'].unique()]
    preds = make_predictions(modelos, dataset, empresas, metricas)
    assert len(preds) == 10
    for p in preds.values():
        for h in ('2w', '1m'):
            assert p[h]['rango_pesimista'] < p[h]['rango_optimista']
            assert 'prob_alcista' not in p[h]
