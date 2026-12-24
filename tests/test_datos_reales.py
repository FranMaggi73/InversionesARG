"""Datos reales en el navegador: mismo código que la terminal, con respuestas de IOL inventadas."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.append(str(Path(__file__).resolve().parents[1] / 'nube' / 'python'))

import datos_reales  # noqa: E402
import puente  # noqa: E402
from config import DataConfig  # noqa: E402
from modules import data_fetcher  # noqa: E402

TICKERS = DataConfig.EXCLUDED_TICKERS + [f'T{i:02d}' for i in range(16)]


def bajado(n_dias=500):
    azar = np.random.default_rng(5)
    fechas = pd.bdate_range(end=pd.Timestamp.now().normalize(), periods=n_dias)
    series = {}
    for t in TICKERS:
        cierre = 100 * np.exp(np.cumsum(azar.normal(0, 0.02, n_dias)))
        series[f'{t}/ajustada'] = json.dumps([
            {'fechaHora': f'{f:%Y-%m-%d}T17:00:00', 'apertura': c, 'maximo': c * 1.01, 'minimo': c * 0.99,
             'ultimoPrecio': c, 'volumenNominal': 1000} for f, c in zip(fechas, cierre)][::-1])
    titulos = [{'simbolo': t, 'descripcion': f'Empresa {t}', 'ultimoPrecio': 10, 'volumenNominal': 1} for t in TICKERS + ['T99']]
    return {'panel': json.dumps({'titulos': titulos}), 'series': series}


def sin_bcra(url):
    raise ConnectionError('sin conexión')


def test_usa_la_serie_sin_ajustar_solo_si_falta_la_otra_y_excluye_igual_que_predictor():
    d = bajado()
    d['series']['T00/sinAjustar'] = d['series'].pop('T00/ajustada')
    del d['series']['T01/ajustada']
    pedidos = []

    def bcra(url):
        pedidos.append(url)
        if 'categoria' in url:
            return json.dumps({'results': [{'idVariable': 7, 'descripcion': 'Tasa BADLAR de bancos privados'}]})
        return json.dumps({'metadata': {'resultset': {'count': 1}}, 'results': [
            {'idVariable': 7, 'detalle': [{'fecha': f'{pd.Timestamp.now():%Y-%m-%d}', 'valor': 23.5}]}]})

    antes = data_fetcher.requests
    empresas, historicos, macro, series, faltan, largas, _ = datos_reales.obtener(d, bcra)
    assert data_fetcher.requests is antes
    assert [e['ticker'] for e in empresas] == TICKERS[4:] and faltan == ['T01'] and largas == {}
    assert len(historicos['T00']) == 500 and historicos['T00']['date'].is_monotonic_increasing
    assert macro['tasa_badlar'] == 23.5 and set(series) == {'tasa_badlar'} and 'cer' in macro['problemas']
    assert all(u.startswith('https://api.bcra.gob.ar/estadisticas/v4.0/monetarias') for u in pedidos)


def test_un_dato_invalido_se_explica_en_una_linea():
    d = bajado()
    d['series']['T03/ajustada'] = json.dumps(json.loads(d['series']['T03/ajustada'])[:20])
    with pytest.raises(ValueError, match=r'^T03: solo 20 días \(mínimo 150\)$'):
        datos_reales.obtener(d, sin_bcra)


def test_entrena_y_arma_un_informe_aunque_falle_el_banco_central():
    d = bajado()
    del d['series']['T01/ajustada']
    pasos = []
    i = json.loads(puente.entrenar_real_json(json.dumps(d), 1, lambda *a: pasos.append(a), sin_bcra))
    assert pasos[0] == ('2w', 0) and i['version'] == 2 and len(i['predicciones']) == 16
    assert i['avisos'][0] == 'IOL no dio precios históricos de: T01'
    assert any('cer' in a for a in i['avisos'])
    assert 'sin-uso' not in json.dumps(i)
