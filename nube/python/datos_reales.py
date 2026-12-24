"""
Datos reales para el navegador, leídos con el mismo código que la terminal.

Corre modules/data_fetcher.py sin cambios, pero sus pedidos a IOL se responden con lo que
la página ya bajó. El token de IOL nunca llega a Python. Las series del Banco Central son
públicas y se piden en el momento con `pedir_publico`.
"""
import json
import logging
import os
import re
from datetime import date
from types import SimpleNamespace
from urllib.parse import urlencode

from config import DataConfig
from modules import data_fetcher
from modules.splits import corregir_historia_larga, corregir_splits
from modules.validators import filtrar_validas, validate_all_data

PANEL = '/api/v2/Cotizaciones/acciones/merval/argentina'
# Sus avisos son para la terminal; acá lo que falta se cuenta en el informe o en el error
REGISTROS = [logging.getLogger(f'modules.{m}') for m in ('data_fetcher', 'validators', 'splits')]
SERIE = re.compile(r'/api/v2/bCBA/Titulos/([A-Z0-9]+)/Cotizacion/seriehistorica/([\d-]+)/([\d-]+)/(ajustada|sinAjustar)')


def _respuesta(texto):
    return SimpleNamespace(status_code=404 if texto is None else 200, json=lambda: json.loads(texto))


class _Pedidos:
    """Reemplaza a `requests` dentro de data_fetcher."""
    exceptions = data_fetcher.requests.exceptions

    def __init__(self, bajado, pedir_publico):
        self.bajado, self.pedir_publico = bajado, pedir_publico

    def post(self, *args, **kwargs):
        # data_fetcher exige autenticarse antes de leer; acá no hay credenciales que mandar.
        return _respuesta(json.dumps({'access_token': 'sin-uso', 'refresh_token': 'sin-uso', 'expires_in': 86400}))

    def get(self, url, params=None, headers=None, timeout=None):
        if url.startswith(data_fetcher.BCRAOficialClient.BASE_URL):
            return _respuesta(self.pedir_publico(url + ('?' + urlencode(params) if params else '')))
        ruta = url.removeprefix('https://api.invertironline.com')
        if ruta == PANEL:
            return _respuesta(self.bajado['panel'])
        serie = SERIE.fullmatch(ruta)
        if not serie:
            return _respuesta(None)
        ticker, desde, hasta, ajuste = serie.groups()
        dias = (date.fromisoformat(hasta) - date.fromisoformat(desde)).days
        grupo = 'largas' if dias > data_fetcher.HISTORICAL_FETCH_DAYS else 'series'
        return _respuesta(self.bajado.get(grupo, {}).get(f'{ticker}/{ajuste}'))


def _completar_precios(empresas, historicos):
    """
    Si el panel no trae el precio, usa el último cierre de la serie y lo avisa. La que tampoco
    tiene historia se saca: sin precio ni historia no hay nada para informar.
    """
    quedan, cierres, sin_datos = [], [], []
    for e in empresas:
        if e['precio'] <= 0:
            if e['ticker'] not in historicos:
                sin_datos.append(e['ticker'])
                continue
            ultima = historicos[e['ticker']].iloc[-1]
            e = {**e, 'precio': float(ultima['close'])}
            cierres.append(f"{e['ticker']} ({ultima['date']:%d/%m/%Y})")
        quedan.append(e)
    avisos = []
    if cierres:
        avisos.append(f"IOL no dio el precio del momento. Se muestra el último cierre de: {', '.join(cierres)}")
    if sin_datos:
        avisos.append(f"Sin precio ni historia en IOL, quedaron afuera: {', '.join(sin_datos)}")
    return quedan, sin_datos, avisos


def _validar(empresas, historicos, macro, excluidas):
    try:
        validate_all_data(empresas, historicos, macro, excluidas)
    except ValueError as e:
        errores = str(e).split('ADVERTENCIAS:')[0]
        raise ValueError('; '.join(re.findall(r'- (.+)', errores))) from None


def obtener(bajado, pedir_publico):
    """Devuelve (empresas, históricos, macro actual, series macro, avisos, historia larga, avisos de splits)."""
    originales = data_fetcher.requests, data_fetcher.time
    entorno = {k: os.environ.get(k) for k in ('IOL_USERNAME', 'IOL_PASSWORD')}
    for r in REGISTROS:
        r.disabled = True
    data_fetcher.requests = _Pedidos(bajado, pedir_publico)
    data_fetcher.time = SimpleNamespace(sleep=lambda segundos: None)  # las pausas las hizo la página
    os.environ.update({k: 'sin-uso' for k in entorno})
    try:
        empresas, historicos, macro, series = data_fetcher.fetch_all_data()
        # Lo mismo que hace predictor.py antes de entrenar
        empresas = [e for e in empresas if e['ticker'] not in DataConfig.EXCLUDED_TICKERS]
        historicos = {t: d for t, d in historicos.items() if t not in DataConfig.EXCLUDED_TICKERS}
        historicos, excluidas, splits = corregir_splits(historicos)
        empresas = [e for e in empresas if e['ticker'] not in excluidas]
        empresas, sin_datos, avisos = _completar_precios(empresas, historicos)
        _validar(empresas, historicos, macro, len(excluidas) + len(sin_datos))
        largas = corregir_historia_larga(filtrar_validas(data_fetcher.fetch_long_history(empresas)), splits)
    finally:
        for r in REGISTROS:
            r.disabled = False
        data_fetcher.requests, data_fetcher.time = originales
        for k, v in entorno.items():
            if v is None:
                del os.environ[k]
            else:
                os.environ[k] = v
    sin_precios = [e['ticker'] for e in empresas if e['ticker'] not in historicos]
    if sin_precios:
        avisos.insert(0, f"IOL no dio precios históricos de: {', '.join(sin_precios)}")
    return empresas, historicos, macro, series, bajado.get('avisos', []) + avisos, largas, splits
