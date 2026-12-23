"""
Prueba de punta a punta: sobre ruido puro la evaluación no debe mostrar ventaja,
y con una fuga plantada a propósito sí debe detectarla (el test tiene potencia).
"""
import numpy as np
import pytest

from conftest import armar_dataset, precios_sinteticos
from modules.metrics import calculate_metrics, veredicto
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


def test_rangos_ordenados(corridas):
    dataset = armar_dataset(precios_sinteticos(10, 750, seed=1))
    modelos, evaluacion, _ = corridas[0]
    empresas = [{'ticker': t} for t in dataset['ticker'].unique()]
    preds = make_predictions(modelos, dataset, empresas, evaluacion)
    assert len(preds) == 10
    for p in preds.values():
        for h in ('2w', '1m'):
            assert p[h]['rango_pesimista'] < p[h]['rango_optimista']
            assert 'prob_alcista' not in p[h]
