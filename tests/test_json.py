import json
from datetime import datetime

import numpy as np
import pandas as pd

from modules.json_exporter import armar_informe, guardar_informe
from test_reporte import METRICA, METRICAS

CLAVES_BLOQUE = {'retorno_pct', 'accuracy_pct', 'sharpe', 'max_drawdown_pct'}


def test_forma_del_json(tmp_path):
    metricas = {**METRICAS, '1m': {**METRICA, 'mae': np.float64(0.1), 'ventaja_ic_max': -1.0}}
    empresas = [
        {'ticker': 'A', 'nombre': 'Compañía Ñandú', 'precio': 1500.5},
        {'ticker': 'B', 'nombre': 'Sin predicción', 'precio': 10.0},
    ]
    preds = {'A': {'2w': {'return_pred': 2.1}, '1m': {'return_pred': np.float64('inf')}}}
    informe = armar_informe(
        empresas, preds, metricas, {'problemas': {'cer': 'FALTANTE'}},
        pd.Timestamp('2024-12-30'), 'outputs/informe.pdf'
    )
    (tmp_path / 'ultimo_informe.json').write_text('viejo', encoding='utf-8')
    ruta = guardar_informe(informe, str(tmp_path))
    assert [p.name for p in tmp_path.iterdir()] == ['ultimo_informe.json']

    def rechazar(constante):
        raise AssertionError(f'JSON inválido: {constante}')
    with open(ruta, encoding='utf-8') as f:
        d = json.load(f, parse_constant=rechazar)

    assert set(d) == {'version', 'generado_en', 'datos_hasta', 'moneda', 'comision_por_lado_pct',
                      'pdf', 'avisos', 'horizontes', 'predicciones'}
    assert d['version'] == 1 and d['moneda'] == 'ARS nominal' and d['comision_por_lado_pct'] == 0.6
    assert datetime.fromisoformat(d['generado_en']).utcoffset() is not None
    assert d['datos_hasta'] == '2024-12-30' and d['pdf'] == 'informe.pdf'
    assert 'cer' in d['avisos'][0] and all(isinstance(a, str) for a in d['avisos'])

    assert {h: v['ruedas'] for h, v in d['horizontes'].items()} == {'2w': 14, '1m': 30, '6m': 180}
    for h in d['horizontes'].values():
        assert set(h) == {'ruedas', 'evaluable', 'motivo', 'periodo_prueba', 'n_periodos', 'modelo',
                          'comprar_y_mantener', 'siempre_sube_accuracy_pct'}
        assert set(h['modelo']) == set(h['comprar_y_mantener']) == CLAVES_BLOQUE
    dos, seis = d['horizontes']['2w'], d['horizontes']['6m']
    assert dos['motivo'] is None and dos['n_periodos'] == 20
    assert dos['periodo_prueba'] == {'desde': '2024-01-02', 'hasta': '2024-12-30'}
    assert dos['modelo'] == {'retorno_pct': 10.0, 'accuracy_pct': 51.0, 'sharpe': None,
                             'max_drawdown_pct': -12.0}
    assert dos['comprar_y_mantener']['retorno_pct'] == 30.0
    assert dos['siempre_sube_accuracy_pct'] == 55.0
    assert seis['evaluable'] is False and seis['motivo']
    assert seis['periodo_prueba'] is seis['n_periodos'] is seis['siempre_sube_accuracy_pct'] is None
    assert set(seis['modelo'].values()) == set(seis['comprar_y_mantener'].values()) == {None}

    assert d['predicciones'][0] == {
        'ticker': 'A', 'nombre': 'Compañía Ñandú', 'precio': 1500.5,
        '2w': {'retorno_pct': 2.1}, '1m': {'retorno_pct': None}, '6m': {'retorno_pct': None}}
    assert d['predicciones'][1]['2w'] == {'retorno_pct': None}
