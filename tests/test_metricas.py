import inspect

import numpy as np
import pandas as pd
import pytest

from config import EvaluationConfig
from modules import metrics as mm


def test_metricas_no_aceptan_modelos():
    assert list(inspect.signature(mm.calculate_metrics).parameters) == ['evaluacion', 'dataset', 'largo']


def tabla(precios):
    return pd.DataFrame(precios, index=pd.bdate_range('2024-01-01', periods=len(next(iter(precios.values())))))


def test_comisiones_de_ida_y_vuelta():
    precios = tabla({'A': [100, 110, 121]})
    pesos = pd.DataFrame({'A': [1.0, np.nan]}, index=precios.index[:2])
    r = mm.simular_cartera(precios, pesos, 0.01)
    assert np.prod(1 + r) == pytest.approx(0.99 * 1.21 * 0.99)


def test_cartera_reparte_entre_tickers():
    precios = tabla({'A': [100, 120], 'B': [100, 90]})
    pesos = pd.DataFrame({'A': [0.5], 'B': [0.5]}, index=precios.index[:1])
    assert mm.simular_cartera(precios, pesos, 0.0) == pytest.approx([0.05])


def test_corto_gana_si_baja():
    precios = tabla({'A': [100, 90]})
    pesos = pd.DataFrame({'A': [-1.0]}, index=precios.index[:1])
    assert mm.simular_cartera(precios, pesos, 0.0) == pytest.approx([0.10])


def test_anualizacion_segun_horizonte():
    r = np.array([0.02, -0.01, 0.03, 0.01])
    esperado = r.mean() / r.std(ddof=1) * np.sqrt(252 / 14)
    assert mm.calculate_trading_metrics(r, 14)['sharpe_ratio'] == pytest.approx(esperado)
    assert np.isnan(mm.calculate_trading_metrics(np.zeros(5), 14)['sharpe_ratio'])
    assert mm.calculate_trading_metrics(np.array([-0.1, 0.2]), 14)['max_drawdown'] == pytest.approx(-10)


def test_periodos_sin_solaparse_y_modelo_alcista_replica_mercado(monkeypatch):
    monkeypatch.setattr(EvaluationConfig, 'COMISION_POR_OPERACION', 0.0)
    fechas = pd.bdate_range('2024-01-01', periods=54)
    close = 100 * 1.01 ** np.arange(54)
    dataset = pd.DataFrame({'date': fechas, 'ticker': 'A', 'close': close})
    oos = pd.DataFrame({'date': fechas[10:40], 'ticker': 'A', 'y_true': 1.01**14 - 1, 'y_pred': 1.0})
    m = mm.evaluar_cartera(oos, dataset, 14)
    # Señales en 10, 24 y 38; el último período terminaría en 52
    assert m['n_periodos'] == 3
    assert m['cumulative_return'] == pytest.approx((1.01 ** 42 - 1) * 100)
    assert m['bh_cumulative_return'] == pytest.approx(m['cumulative_return'])
    c = m['curva']
    assert c['fechas'] == [f'{fechas[i]:%Y-%m-%d}' for i in (10, 24, 38, 52)]
    assert c['modelo'][0] == 0 and c['modelo'][-1] == pytest.approx(m['cumulative_return'])
    assert c['mantener'] == pytest.approx(c['modelo'])


def test_baseline_siempre_sube():
    fechas = pd.bdate_range('2024-01-01', periods=60)
    y = np.where(np.arange(40) % 4 == 0, -0.1, 0.1)
    dataset = pd.DataFrame({'date': fechas, 'ticker': 'A', 'close': np.linspace(100, 130, 60)})
    oos = pd.DataFrame({'date': fechas[:40], 'ticker': 'A', 'y_true': y, 'y_pred': 0.05,
                        'pesimista': [-0.2] * 30 + [0.2] * 10, 'optimista': 0.3})
    m = mm.calculate_metrics({'2w': {'oos': oos}}, dataset)['2w']
    assert m['accuracy'] == m['accuracy_siempre_sube'] == 75.0
    assert m['ventaja'] == m['ventaja_ic_min'] == m['ventaja_ic_max'] == 0
    assert 'sin ventaja' in mm.veredicto(m) and not mm.tiene_senal(m)
    assert m['cobertura_rango'] == 75.0 and m['mae_cero'] == pytest.approx(0.1)


def test_fiabilidad_cuenta_a_mano():
    """Dos empresas y 40 fechas: A siempre sube, B siempre baja. El modelo dice que suben las dos."""
    fechas = pd.bdate_range('2024-01-01', periods=60)
    dataset = pd.concat([pd.DataFrame({'date': fechas, 'ticker': t, 'close': np.linspace(100, 130, 60)}) for t in 'AB'])
    oos = pd.concat([pd.DataFrame({'date': fechas[:40], 'ticker': t, 'y_true': y, 'y_pred': p, 'pesimista': -0.05, 'optimista': o})
                     for t, y, p, o in (('A', 0.1, 0.05, 0.05), ('B', -0.1, 0.05, 0.05))], ignore_index=True)
    oos.loc[(oos['ticker'] == 'B') & (oos['date'] < fechas[20]), 'y_pred'] = -0.05  # y acierta B en la primera mitad
    oos.loc[(oos['ticker'] == 'A') & (oos['date'] < fechas[10]), 'optimista'] = 0.2
    m = mm.calculate_metrics({'2w': {'oos': oos}}, dataset)['2w']
    f = m['fiabilidad']
    assert m['accuracy'] == 75 and f['acierto_ic_min'] < 75 < f['acierto_ic_max']
    assert (f['rango']['adentro'], f['rango']['abajo'], f['rango']['arriba']) == (12.5, 50.0, 37.5)
    assert m['cobertura_rango'] == 12.5 and f['rango']['ic_min'] <= 12.5 <= f['rango']['ic_max']
    # Una fecha cada 10 ruedas, las mismas en que opera la cartera
    assert f['periodos'] == {'fechas': [f'{fechas[i]:%Y-%m-%d}' for i in (0, 10, 20, 30)],
                             'modelo': [100.0, 100.0, 50.0, 50.0], 'siempre_sube': [50.0] * 4}
    assert len(f['periodos']['fechas']) == m['n_periodos']


def test_lo_prometido_por_el_rango_es_lo_que_calibra_el_modelo():
    from modules.model_trainer import CUANTILES_RANGO
    assert mm.RANGO_PROMETIDO == pytest.approx((CUANTILES_RANGO[1] - CUANTILES_RANGO[0]) * 100)


@pytest.mark.parametrize('cambio', [
    {'evaluable': False}, {'ventaja_ic_min': -1.0}, {'ventaja_baja_ic_min': -1.0}, {'cumulative_return': 5.0}])
def test_hay_senal_solo_si_se_cumple_todo(cambio):
    m = {'evaluable': True, 'ventaja_ic_min': 1.0, 'ventaja_baja_ic_min': 1.0,
         'cumulative_return': 20.0, 'bh_cumulative_return': 10.0}
    assert mm.tiene_senal(m) and not mm.tiene_senal(m | cambio)


def test_ganarle_a_siempre_sube_en_un_mercado_bajista_no_alcanza():
    m = {'accuracy_siempre_sube': 40.0, 'ventaja_ic_min': 3.0, 'ventaja_ic_max': 15.0}
    assert mm.veredicto(m | {'ventaja_baja_ic_min': -16.0}).startswith('sin ventaja')
    assert mm.veredicto(m | {'ventaja_baja_ic_min': 2.0}).startswith('acierta más')


def test_consola_es_imprimible_en_windows():
    """La salida redirigida en Windows usa cp1252: un carácter de más corta la corrida."""
    from test_reporte import METRICAS
    '\n'.join(mm.resumen_metricas(METRICAS)).encode('cp1252')
