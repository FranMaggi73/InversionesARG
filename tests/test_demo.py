"""La demo del navegador (nube/python) usa los módulos reales y aísla el método viejo."""
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parents[1]
sys.path.append(str(RAIZ / 'nube' / 'python'))

import datos_ejemplo  # noqa: E402
import metodo_viejo  # noqa: E402
import puente  # noqa: E402


def test_los_precios_inventados_son_repetibles_y_tienen_la_forma_real():
    (e1, h1, m1), (_, h2, _) = datos_ejemplo.generar(), datos_ejemplo.generar()
    assert all('Ejemplo' in e['nombre'] for e in e1) and set(h1) == {e['ticker'] for e in e1}
    for t in h1:
        pd.testing.assert_frame_equal(h1[t], h2[t])
        assert list(h1[t].columns) == ['date', 'open', 'high', 'low', 'close', 'volume']
        assert (h1[t][['open', 'high', 'low', 'close']] > 0).all().all()
    assert set(m1) <= set(puente.DataConfig.REZAGO_PUBLICACION_DIAS)


def test_formulas_del_metodo_viejo():
    class Modelo:
        def predict(self, X):
            return np.array([0.1, -0.1, 0.1])
    datos = pd.DataFrame({'date': pd.date_range('2024-01-01', periods=4), 'ticker': 'A', 'close': 1.0,
                          'target_2w': [0.2, 0.1, 0.3, np.nan]})
    r = metodo_viejo.evaluar_sobre_lo_ya_visto(Modelo(), datos, '2w')
    retornos = np.array([0.2, -0.1, 0.3])
    assert np.isclose(r['aciertos_pct'], 200 / 3)
    assert np.isclose(r['error_medio_pp'], (0.1 + 0.2 + 0.2) / 3 * 100)
    assert np.isclose(r['sharpe'], retornos.mean() / retornos.std() * np.sqrt(252))


def test_el_metodo_viejo_no_entra_en_los_informes_reales():
    reales = [RAIZ / 'predictor.py', RAIZ / 'config.py', *(RAIZ / 'modules').glob('*.py')]
    for archivo in reales:
        assert not re.search(r'metodo_viejo|ya_visto|datos_ejemplo', archivo.read_text(encoding='utf-8')), archivo.name


def test_la_demo_usa_el_mismo_entrenador_e_informa_el_avance():
    pasos = []
    r = puente.entrenar_demo(1, lambda plazo, n: pasos.append((plazo, n)))
    assert pasos == [('2w', 0), ('2w', 1), ('1m', 0), ('1m', 1), ('6m', 0)]
    assert set(r['metodo_viejo']) == {'2w', '1m'} and 'metodo_viejo' not in r['informe']
    assert r['informe']['version'] == 2 and r['informe']['horizontes']['6m']['evaluable'] is False
