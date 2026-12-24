import numpy as np
import pandas as pd
import pytest

from conftest import armar_dataset, precios_sinteticos
from modules.walk_forward import NoEvaluable, dividir_por_fecha


@pytest.fixture(scope='module')
def dataset():
    historicos = precios_sinteticos(n_dias=700)
    # Ticker con ruedas faltantes: su retorno a h filas termina más tarde
    historicos['T03'] = historicos['T03'].drop(index=range(380, 420)).reset_index(drop=True)
    return armar_dataset(historicos)


def bloques_de(dataset, horizon, h, **kw):
    datos = dataset[dataset[f'target_{horizon}'].notna()]
    args = dict(fraccion_test=0.4, n_bloques=4, min_fechas_train=60) | kw
    return datos, dividir_por_fecha(datos['date'], datos[f'target_fin_{horizon}'], h, **args)


@pytest.mark.parametrize('horizon,h', [('2w', 10), ('1m', 21), ('6m', 126)])
def test_ninguna_etiqueta_de_train_llega_al_test(dataset, horizon, h):
    ruedas = np.sort(dataset['date'].unique())
    datos, bloques = bloques_de(dataset, horizon, h)
    for b in bloques:
        train, test = datos[b.train], datos[b.test]
        # Fin de etiqueta recalculado desde los precios, sin usar target_fin_*
        fin = dataset.groupby('ticker')['date'].shift(-h).loc[train.index]
        assert fin.max() < test['date'].min()
        distancia = np.searchsorted(ruedas, test['date'].min()) - np.searchsorted(ruedas, train['date'].max())
        assert distancia > h


def test_todos_los_tickers_se_cortan_en_las_mismas_fechas(dataset):
    datos, bloques = bloques_de(dataset, '2w', 10)
    for b in bloques:
        train, test = datos[b.train], datos[b.test]
        assert set(train['ticker']) == set(test['ticker']) == set(datos['ticker'])
        assert not set(train['date']) & set(test['date'])
        # Dentro del rango de fechas del test no queda afuera ninguna fila
        rango = datos['date'].between(test['date'].min(), test['date'].max())
        assert (rango.to_numpy() == b.test).all()
        sin_huecos = test[test['ticker'] != 'T03'].groupby('ticker')['date']
        assert sin_huecos.min().nunique() == sin_huecos.max().nunique() == 1


def test_bloques_de_test_consecutivos_y_sin_repetir(dataset):
    datos, bloques = bloques_de(dataset, '2w', 10)
    veces = np.sum([b.test for b in bloques], axis=0)
    assert veces.max() == 1
    cubierto = datos.loc[veces == 1, 'date']
    assert (datos.loc[veces == 0, 'date'].max()) < cubierto.min()


def test_historia_corta_no_es_evaluable(dataset):
    with pytest.raises(NoEvaluable):
        bloques_de(dataset, '6m', 126, min_fechas_train=252)


def test_seis_meses_con_tres_anios_no_es_evaluable():
    from modules.metrics import calculate_metrics
    from modules.model_trainer import ModelTrainer, evaluar_y_entrenar
    largo = armar_dataset(precios_sinteticos(n_tickers=2, n_dias=750))
    with pytest.raises(NoEvaluable) as e:
        evaluar_y_entrenar(ModelTrainer(n_trials=1, use_gpu=False), largo, '6m')
    m = calculate_metrics({'6m': {'motivo': str(e.value)}}, largo)['6m']
    assert set(m) == {'evaluable', 'motivo'} and m['evaluable'] is False


def test_optuna_no_ve_el_periodo_de_test(monkeypatch):
    """Todo lo que recibe la optimización termina antes del primer día medido."""
    from modules import model_trainer as mt
    dataset = armar_dataset(precios_sinteticos(n_dias=750))
    visto = {}

    def espia(self, X, y, horizon, bloques):
        visto['indices'], visto['bloques'] = X.index, bloques
        return {'n_estimators': 5, 'max_depth': 2}

    monkeypatch.setattr(mt.ModelTrainer, 'optimize_hyperparameters', espia)
    _, _, oos = mt.evaluar_y_entrenar(mt.ModelTrainer(1, False), dataset, '1m')
    usado = dataset.loc[visto['indices']]
    assert usado['target_fin_1m'].max() < oos['date'].min()
    for b in visto['bloques']:
        assert usado.loc[b.train, 'target_fin_1m'].max() < usado.loc[b.test, 'date'].min()
