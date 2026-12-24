"""
La página (nube/) hace en TypeScript dos cuentas de modules/: los splits y el rango. Los dos lados
leen los mismos casos y tienen que dar lo mismo; el otro lado es nube/pruebas/paridad.test.ts.

Para rehacer los casos: python tests/test_pagina.py
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

AQUI = Path(__file__).resolve().parent
sys.path[:0] = [str(AQUI.parent)]

from modules.feature_engineering import volatilidad  # noqa: E402
from modules.model_trainer import calibrar, rango  # noqa: E402
from modules.splits import corregir_splits  # noqa: E402

SPLITS, RANGO = AQUI / 'casos_splits.json', AQUI / 'casos_rango.json'


def resultado_splits(series):
    marcos = {t: pd.DataFrame({'date': pd.to_datetime(s['fechas']), **{c: s['cierres'] for c in ('open', 'high', 'low', 'close')},
                               'volume': 1.0}) for t, s in series.items()}
    bien, excluidas, avisos = corregir_splits(marcos)
    corregidas = [a.split(':')[0] for a in avisos if 'Se corrigió' in a]
    return {'excluidas': excluidas, 'corregidas': corregidas,
            'cierres': {t: [round(float(v), 6) for v in bien[t]['close']] for t in corregidas}}


def resultado_rango(caso):
    """Como investigacion/evaluar_rangos.py: el panel de los tres años previos calibra, y cada empresa pone su volatilidad."""
    hasta = pd.Timestamp(caso['hasta'])
    series = {t: pd.Series(s['cierres'], index=pd.to_datetime(s['fechas'])) for t, s in caso['series'].items()}
    ventana = {t: s[(s.index >= hasta - pd.Timedelta(days=1095)) & (s.index < hasta)] for t, s in series.items()}
    salida = {}
    for h in (10, 21):
        q = calibrar(pd.concat([s.shift(-h) / s - 1 for s in ventana.values()], ignore_index=True),
                     pd.concat([volatilidad(s) for s in ventana.values()], ignore_index=True), h)
        salida[str(h)] = {'cuantiles': list(q), 'rangos': {t: [float(x) for x in rango(volatilidad(s).iloc[-1], h, q)] for t, s in series.items()}}
    return salida


def _caminata(semilla, n, desvio, fin='2026-12-23'):
    c = 100 * np.exp(np.cumsum(np.random.default_rng(semilla).standard_t(5, n) * desvio))
    return {'fechas': [f'{f:%Y-%m-%d}' for f in pd.bdate_range(end=fin, periods=n)], 'cierres': [round(float(x), 3) for x in c]}


def armar():
    def panel(fecha, cambios, extra=()):
        """Diez ruedas de cada empresa; en `fecha` cada una cambia lo que dice `cambios`, en %."""
        r = {}
        for i, (t, cambio) in enumerate(cambios.items()):
            s = _caminata(i, 10, 0.01, pd.Timestamp(fecha) + pd.offsets.BDay(4))
            j = s['fechas'].index(fecha)
            s['cierres'][j:] = [round(x * s['cierres'][j - 1] / s['cierres'][j] * (1 + cambio / 100), 3) for x in s['cierres'][j:]]
            r[t] = s
        for t, saca in extra:
            quedan = [(f, c) for f, c in zip(r[t]['fechas'], r[t]['cierres']) if f not in saca]
            r[t] = {'fechas': [f for f, _ in quedan], 'cierres': [c for _, c in quedan]}
        return r
    # Cambios de un día de la serie de IOL el 12/08/2019
    crisis = {'TRAN': -49.4, 'EDN': -48.9, 'SUPV': -47.8, 'CEPU': -47.2, 'GGAL': -47.1, 'BBAR': -47.0, 'PAMP': -44.9, 'METR': -44.6,
              'TGSU2': -36.2, 'TGNO4': -35.4, 'IRSA': -25.5, 'TXAR': -24.7, 'CRES': -24.5, 'TECO2': -21.0, 'ALUA': -17.4, 'YPFD': -16.9}
    quietas = {'ALUA': 1, 'BBAR': -2, 'CEPU': 0.5, 'GGAL': 3}
    casos = {
        'split confirmado de YPFD': panel('2026-08-03', {**quietas, 'YPFD': -90}),
        'split confirmado de BYMA': panel('2025-05-26', {**quietas, 'BYMA': -51}),
        'split confirmado de COME': panel('2025-08-13', {**quietas, 'COME': -55}),
        'YPFD ya venía ajustada': panel('2026-08-03', {**quietas, 'YPFD': 1}),
        'YPFD no operó ese día': panel('2026-08-03', {**quietas, 'YPFD': -90}, [('YPFD', ['2026-08-03'])]),
        'el mismo salto en otra fecha': panel('2026-08-05', {**quietas, 'YPFD': -90}),
        'otra proporción': panel('2026-08-03', {**quietas, 'YPFD': -50}),
        'salto sin confirmar': panel('2026-05-05', {**quietas, 'METR': -67}),
        'suba sin explicar': panel('2026-05-05', {**quietas, 'METR': 900}),
        'caída general del 12/08/2019': panel('2019-08-12', crisis),
        'split el día de la caída general': panel('2019-08-12', {**crisis, 'ALUA': -92}),
        'caída real grande de una sola': panel('2018-08-24', {**quietas, 'SUPV': -30.5}),
        'sin panel para comparar': panel('2026-08-03', {'ALUA': -40, 'BBAR': -40, 'YPFD': -90}),
    }
    splits = [{'nombre': n, 'series': s, 'esperado': resultado_splits(s)} for n, s in casos.items()]
    rangos = {'hasta': '2026-12-24', 'series': {'QUIETA': _caminata(1, 900, 0.01), 'MOVIDA': _caminata(2, 900, 0.03), 'NUEVA': _caminata(3, 90, 0.02), 'VIEJA': _caminata(4, 700, 0.02)}}
    rangos['esperado'] = resultado_rango(rangos)
    for ruta, d in ((SPLITS, splits), (RANGO, rangos)):
        ruta.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')


def leer(ruta):
    return json.loads(ruta.read_text(encoding='utf-8'))


@pytest.mark.parametrize('caso', leer(SPLITS) if SPLITS.exists() else [], ids=lambda c: c['nombre'])
def test_los_splits_dan_lo_que_dicen_los_casos(caso):
    assert resultado_splits(caso['series']) == caso['esperado']


def test_el_rango_da_lo_que_dicen_los_casos():
    caso = leer(RANGO)
    hoy = resultado_rango(caso)
    for h, e in caso['esperado'].items():
        assert hoy[h]['cuantiles'] == pytest.approx(e['cuantiles'], rel=1e-9)
        for t, r in e['rangos'].items():
            assert hoy[h]['rangos'][t] == pytest.approx(r, rel=1e-9)


if __name__ == '__main__':
    armar()
