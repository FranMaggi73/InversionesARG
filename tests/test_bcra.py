import logging

import pytest

from modules import data_fetcher as df_mod


class Respuesta:
    def __init__(self, cuerpo, status=200):
        self.cuerpo, self.status_code = cuerpo, status

    def json(self):
        return self.cuerpo


DESCRIPCIONES = {
    1: 'Reservas internacionales', 4: 'Tipo de cambio minorista (promedio vendedor)',
    7: 'Tasa de interés BADLAR de bancos privados', 27: 'Inflación mensual.',
    28: 'Inflación interanual.', 30: 'Coeficiente de estabilización de referencia\xa0(base 2.2.02=1)',
}
FECHAS = ['2024-05-31', '2024-05-30', '2024-05-29']


@pytest.fixture
def api(monkeypatch):
    """API v4.0 falsa: páginas de 2 filas. Devuelve un dict para alterar respuestas."""
    estado = {'descripciones': dict(DESCRIPCIONES), 'status': {}, 'fechas': {}, 'corte': {}}

    def get(url, params, headers, timeout):
        assert '/v4.0/' in url
        if url.endswith('/monetarias'):
            return Respuesta({'results': [
                {'idVariable': i, 'descripcion': d} for i, d in estado['descripciones'].items()]})
        i = int(url.rsplit('/', 1)[1])
        if i in estado['status']:
            return Respuesta({}, estado['status'][i])
        fechas = estado['fechas'].get(i, FECHAS)
        o = params['offset']
        pagina = [] if o >= estado['corte'].get(i, 99) else fechas[o:o + 2]
        return Respuesta({'metadata': {'resultset': {'count': len(fechas)}}, 'results': [
            {'idVariable': i, 'detalle': [{'fecha': f, 'valor': 10.0 + i} for f in pagina]}]})

    monkeypatch.setattr(df_mod.requests, 'get', get)
    monkeypatch.setattr(df_mod.time, 'sleep', lambda s: None)
    return estado


def bajar():
    c = df_mod.BCRAOficialClient()
    return c, c.get_all_series(hasta='2024-06-03')


def test_lee_detalle_y_pagina(api):
    c, series = bajar()
    assert set(series) == set(c.VARIABLES) and not c.problemas
    assert len(series['cer']) == 3 and series['cer'].index.is_monotonic_increasing
    assert c.get_current_snapshot(series)['reservas'] == 11.0


@pytest.mark.parametrize('romper', [
    lambda a: a['status'].update({27: 410}),
    lambda a: a['descripciones'].update({27: 'Otra cosa'}),
    lambda a: a['descripciones'].pop(27),
    lambda a: a['fechas'].update({27: []}),
    lambda a: a['corte'].update({27: 2}),
])
def test_serie_con_falla_se_excluye_y_se_avisa(api, romper, caplog):
    romper(api)
    c, series = bajar()
    assert 'inflacion_mensual' not in series and len(series) == 5
    assert 'FALTANTE' in c.problemas['inflacion_mensual']
    assert any(r.levelno == logging.ERROR for r in caplog.records)
    assert c.get_current_snapshot(series)['problemas'] == c.problemas


def test_serie_congelada_se_avisa(api):
    api['fechas'][1] = ['2023-01-10']
    c, series = bajar()
    assert 'DESACTUALIZADA' in c.problemas['reservas']


def test_token_de_iol_no_se_loguea(monkeypatch, caplog):
    caplog.set_level(logging.DEBUG)
    monkeypatch.setenv('IOL_USERNAME', 'x')
    monkeypatch.setenv('IOL_PASSWORD', 'y')
    token = 'TOKENFALSO0123456789ABCDEFGHIJ'
    monkeypatch.setattr(df_mod.requests, 'post', lambda *a, **k: Respuesta(
        {'access_token': token, 'refresh_token': 'r'}))
    monkeypatch.setattr(df_mod.requests, 'get', lambda *a, **k: Respuesta({'titulos': []}))
    df_mod.IOLDataFetcher().get_top_companies()
    assert caplog.records and token[:8] not in caplog.text
