import json
import threading
import time
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path

import pytest

from modules import news_searcher as ns

URL = 'https://ejemplo.test/rss'
RSS = f"""<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>x</title>
<item><title>Suben las acciones de YPF</title><link>https://ejemplo.test/ypf</link>
<description>&lt;p&gt;Balance del a\u00f1o&lt;/p&gt;</description>
<pubDate>{format_datetime(datetime.now(timezone.utc))}</pubDate></item>
<item><title>Nota vieja</title><pubDate>Mon, 01 Jan 2024 10:00:00 +0000</pubDate></item>
</channel></rss>""".encode()


class Respuesta:
    def __init__(self, estado=200):
        self.estado, self.content = estado, RSS

    def raise_for_status(self):
        if self.estado >= 400:
            raise ns.requests.HTTPError(f'HTTP {self.estado}')


def test_lee_el_feed_y_descarta_lo_viejo(monkeypatch):
    monkeypatch.setattr(ns.requests, 'get', lambda *a, **k: Respuesta())
    [n] = ns.RSSFetcher()._fetch_feed(URL, 'cronista')
    assert (n['titulo'], n['resumen'], n['url']) == (
        'Suben las acciones de YPF', 'Balance del año', 'https://ejemplo.test/ypf')
    assert ns.RSSFetcher().filter_by_company([n], 'YPFD') == [n]


def test_un_sitio_colgado_no_frena_la_corrida(monkeypatch):
    soltar = threading.Event()
    monkeypatch.setattr(ns.requests, 'get', lambda *a, **k: soltar.wait(30))
    inicio = time.monotonic()
    try:
        with pytest.raises(TimeoutError):
            ns.descargar_feed(URL, limite=0.2)
    finally:
        soltar.set()
    assert time.monotonic() - inicio < 5


def test_un_feed_con_error_se_avisa_y_no_corta(monkeypatch, caplog):
    monkeypatch.setattr(ns.requests, 'get', lambda *a, **k: Respuesta(404))
    assert ns.RSSFetcher()._fetch_feed(URL, 'cronista') == []
    assert '404' in caplog.text


def test_no_quedan_los_feeds_dados_de_baja():
    assert not any('/files/feed/rss/' in u for u in ns.RSS_FEEDS['cronista'])


def test_menciones():
    # La página usa los mismos casos: nube/pruebas/externos.test.ts
    casos = json.loads(Path(__file__).with_name('casos_menciones.json').read_text(encoding='utf-8'))
    for clave, texto, esperado in casos:
        assert ns.menciona(clave, texto) is esperado, (clave, texto)
