import json
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

from modules.json_exporter import _horizonte, armar_informe, guardar_informe
from test_reporte import METRICA, METRICAS

EJEMPLO = Path(__file__).resolve().parents[1] / 'nube' / 'src' / 'ejemplo' / 'resultado.json'
CLAVES_BLOQUE = {'retorno_pct', 'accuracy_pct', 'sharpe', 'max_drawdown_pct'}
SIN_PREDICCION = {'retorno_pct': None, 'rango_pct': None}
MACRO = {'fecha': '2024-12-31', 'dolar_oficial': np.float64(1050.5), 'dolar_oficial_fecha': '2024-12-30',
         'reservas': float('nan'), 'problemas': {'cer': 'FALTANTE'}}
NOTICIAS = {'A': {'resumen': 'Resumen <b>del modelo</b>', 'cantidad': 7, 'noticias': [
    {'titulo': f'T{i}', 'resumen': '', 'fecha': '2024-12-30', 'fuente': 'ambito',
     'url': f'https://ejemplo.test/{i}' if i else 'javascript:alert(1)'} for i in range(7)]}}


def test_forma_del_json(tmp_path):
    metricas = {**METRICAS, '1m': {**METRICA, 'mae': np.float64(0.1), 'ventaja_ic_max': -1.0}}
    empresas = [
        {'ticker': 'A', 'nombre': 'Compañía Ñandú', 'precio': 1500.5},
        {'ticker': 'B', 'nombre': 'Sin predicción', 'precio': 10.0},
    ]
    preds = {'A': {'2w': {'return_pred': 2.1, 'rango_pesimista': -8.0, 'rango_optimista': np.float64(9.5)}, '1m': {'return_pred': np.float64('inf')}}}
    informe = armar_informe(
        empresas, preds, metricas, MACRO,
        pd.Timestamp('2024-12-30'), 'outputs/informe.pdf', NOTICIAS
    )
    (tmp_path / 'ultimo_informe.json').write_text('viejo', encoding='utf-8')
    ruta = guardar_informe(informe, str(tmp_path))
    assert [p.name for p in tmp_path.iterdir()] == ['ultimo_informe.json']

    def rechazar(constante):
        raise AssertionError(f'JSON inválido: {constante}')
    with open(ruta, encoding='utf-8') as f:
        d = json.load(f, parse_constant=rechazar)

    assert set(d) == {'version', 'generado_en', 'datos_hasta', 'moneda', 'comision_por_lado_pct',
                      'pdf', 'avisos', 'horizontes', 'predicciones',
                      'ventas_en_corto', 'macro', 'noticias'}
    assert d['version'] == 2 and d['moneda'] == 'ARS nominal' and d['comision_por_lado_pct'] == 0.6
    assert datetime.fromisoformat(d['generado_en']).utcoffset() is not None
    assert d['datos_hasta'] == '2024-12-30' and d['pdf'] == 'informe.pdf'
    assert 'cer' in d['avisos'][0] and all(isinstance(a, str) for a in d['avisos'])

    assert {h: v['ruedas'] for h, v in d['horizontes'].items()} == {'2w': 10, '1m': 21, '6m': 126}
    for h in d['horizontes'].values():
        assert set(h) == {'ruedas', 'evaluable', 'motivo', 'periodo_prueba', 'n_periodos', 'modelo',
                          'comprar_y_mantener', 'siempre_sube_accuracy_pct',
                          'error_medio_pp', 'ventaja', 'curva', 'fiabilidad'}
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
    assert dos['error_medio_pp'] == 8.0
    assert dos['curva'] == METRICA['curva'] and seis['curva'] is None
    assert dos['ventaja'] == {'pp': -4.0, 'ic95_min_pp': -9.0, 'ic95_max_pp': 2.0, 'demostrable': False,
                              'veredicto': 'sin ventaja demostrable sobre "siempre sube"'}
    assert dos['fiabilidad'] == {
        'acierto_ic95_min_pct': 46.0, 'acierto_ic95_max_pct': 56.0, 'error_cero_pp': 7.0,
        'rango': {'prometido_pct': 80, 'adentro_pct': 79.0, 'abajo_pct': 12.0, 'arriba_pct': 9.0,
                  'ic95_min_pct': 70.0, 'ic95_max_pct': 86.0},
        'periodos': {'fechas': ['2024-01-02'], 'modelo': [50.0], 'siempre_sube': [100.0]}}
    assert seis['error_medio_pp'] is seis['ventaja'] is seis['fiabilidad'] is None
    assert set(seis['modelo'].values()) == set(seis['comprar_y_mantener'].values()) == {None}

    assert d['predicciones'][0] == {
        'ticker': 'A', 'nombre': 'Compañía Ñandú', 'precio': 1500.5,
        '2w': {'retorno_pct': 2.1, 'rango_pct': {'pesimista': -8.0, 'optimista': 9.5}},
        '1m': SIN_PREDICCION, '6m': SIN_PREDICCION}
    assert d['predicciones'][1]['2w'] == SIN_PREDICCION

    assert d['macro'] == {
        'fecha': '2024-12-31',
        'variables': [{'clave': 'dolar_oficial', 'valor': 1050.5, 'fecha': '2024-12-30'}],
        'problemas': [{'variable': 'cer', 'motivo': 'FALTANTE'}]}
    a, b = d['noticias']
    assert (a['ticker'], a['cantidad'], a['resumen']) == ('A', 7, 'Resumen <b>del modelo</b>')
    assert len(a['titulares']) == 5
    assert a['titulares'][0] == {'titulo': 'T0', 'fuente': 'ambito', 'fecha': '2024-12-30', 'url': None}
    assert a['titulares'][1]['url'] == 'https://ejemplo.test/1'
    assert b == {'ticker': 'B', 'cantidad': 0, 'resumen': None, 'titulares': []}


def test_ventaja_demostrable_exige_superar_a_las_dos_constantes():
    def demostrable(sube, baja):
        m = {**METRICA, 'ventaja_ic_min': sube, 'ventaja_ic_max': 9.0, 'ventaja_baja_ic_min': baja}
        return _horizonte('2w', m)['ventaja']['demostrable']
    assert [demostrable(1, 1), demostrable(1, -1), demostrable(-1, 1)] == [True, False, False]


def forma(d, clave=''):
    """Claves de un informe, sin valores ni cantidad de elementos. null y {} quedan afuera."""
    if isinstance(d, dict):
        return set().union(*(forma(v, f'{clave}.{k}') for k, v in d.items())) or {clave}
    if isinstance(d, list):
        return set().union({clave}, *(forma(v, f'{clave}[]') for v in d))
    return {clave}


def test_el_ejemplo_de_la_pagina_tiene_la_forma_del_exportador():
    preds = {'A': {h: {'return_pred': 1.0, 'rango_pesimista': -1.0, 'rango_optimista': 2.0} for h in ('2w', '1m')}}
    empresas = [{'ticker': 'A', 'nombre': 'A', 'precio': 1.0}]
    informe = armar_informe(
        empresas, preds, {'2w': METRICA, '1m': METRICA, '6m': METRICAS['6m']}, {**MACRO, 'problemas': {}},
        pd.Timestamp('2024-12-30'), None)
    ejemplo = json.loads(EJEMPLO.read_text(encoding='utf-8'))['informe']
    assert forma(ejemplo) == forma(informe)
