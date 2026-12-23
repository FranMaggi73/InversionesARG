"""
News Searcher - RSS real de medios argentinos + Ollama para resumen
Fuentes: Ámbito, El Cronista, La Nación
Ventana temporal: últimas 2 semanas (14 días)
"""
import requests
import feedparser
import json
import logging
import re
import calendar
import threading
from typing import Dict, List
from datetime import datetime, timedelta
import time
import os

logger = logging.getLogger(__name__)

# ===== Feeds RSS =====
RSS_FEEDS = {
    'ambito': [
        'https://www.ambito.com/rss/pages/finanzas.xml',
        'https://www.ambito.com/rss/pages/economia.xml',
        'https://www.ambito.com/rss/pages/negocios.xml',
    ],
    'cronista': [
        # Feed general: los de mercados y finanzas dejaron de existir (404)
        'https://www.cronista.com/arc/outboundfeeds/rss/?outputType=xml',
    ],
    'lanacion': [
        'https://www.lanacion.com.ar/arc/outboundfeeds/rss/?outputType=xml&category=economia',
        'https://www.lanacion.com.ar/arc/outboundfeeds/rss/?outputType=xml&category=finanzas',
        'https://www.lanacion.com.ar/arc/outboundfeeds/rss/?outputType=xml&category=negocios',
    ]
}

# Tiempo máximo total (segundos) para descargar un feed
FEED_TIMEOUT = 20

# Nombres completos de empresas para búsqueda por keyword
COMPANY_NAMES = {
    'ALUA':  ['Aluar', 'ALUA'],
    'BBAR':  ['BBVA', 'Banco BBVA', 'BBAR'],
    'BMA':   ['Banco Macro', 'BMA'],
    'BYMA':  ['BYMA', 'Bolsas y Mercados'],
    'CEPU':  ['Central Puerto', 'CEPU'],
    'COME':  ['Sociedad Comercial del Plata', 'COME'],
    'CRES':  ['Cresud', 'CRES'],
    'ECOG':  ['Ecogener', 'ECOG'],
    'EDN':   ['Edenor', 'EDN'],
    'GGAL':  ['Galicia', 'Grupo Galicia', 'GGAL'],
    'IRSA':  ['IRSA', 'Inversiones y Representaciones'],
    'METR':  ['Metrogas', 'METR'],
    'PAMP':  ['Pampa Energia', 'Pampa Energía', 'PAMP'],
    'SUPV':  ['Supervielle', 'SUPV'],
    'TECO2': ['Telecom', 'TECO2'],
    'TGNO4': ['Transportadora Gas del Norte', 'TGN', 'TGNO4'],
    'TGSU2': ['Transportadora Gas del Sur', 'TGS', 'TGSU2'],
    'TRAN':  ['Transener', 'TRAN'],
    'TXAR':  ['Ternium', 'TXAR'],
    'YPFD':  ['YPF', 'YPFD'],
}


def descargar_feed(url: str, limite: float = FEED_TIMEOUT) -> bytes:
    """
    Descarga un feed o lanza una excepción antes de `limite` segundos.

    El timeout de requests solo limita cada espera: un sitio que manda de a un byte
    podría colgar la corrida. Por eso la descarga va en un hilo que se abandona.
    """
    resultado: Dict = {}

    def bajar():
        try:
            respuesta = requests.get(url, timeout=limite, headers={'User-Agent': 'Mozilla/5.0'})
            respuesta.raise_for_status()
            resultado['contenido'] = respuesta.content
        except Exception as e:
            resultado['error'] = e

    hilo = threading.Thread(target=bajar, daemon=True)
    hilo.start()
    hilo.join(limite)
    if 'error' in resultado:
        raise resultado['error']
    if 'contenido' not in resultado:
        raise TimeoutError(f"no terminó de descargar en {limite} s")
    return resultado['contenido']


class RSSFetcher:
    """Obtiene y filtra noticias de RSS de medios argentinos"""

    def __init__(self, days: int = 14):
        self.days = days
        self.cutoff_date = datetime.now() - timedelta(days=days)

    def _fetch_feed(self, url: str, source: str) -> List[Dict]:
        """Parsear un feed RSS y retornar entradas válidas"""
        try:
            feed = feedparser.parse(descargar_feed(url))
            entries = []

            for entry in feed.entries:
                # Parsear fecha usando calendar.timegm para evitar problemas de tipos
                pub_date = None
                parsed = getattr(entry, 'published_parsed', None) or getattr(entry, 'updated_parsed', None)
                if parsed and isinstance(parsed, tuple) and len(parsed) >= 6:
                    try:
                        time_tuple = (int(parsed[0]), int(parsed[1]), int(parsed[2]),
                                      int(parsed[3]), int(parsed[4]), int(parsed[5]),
                                      0, 1, -1)
                        pub_date = datetime.fromtimestamp(calendar.timegm(time_tuple))
                    except (ValueError, OSError):
                        pub_date = None

                # Filtrar por antigüedad
                if pub_date and pub_date < self.cutoff_date:
                    continue

                titulo = str(entry.get('title') or '').strip()
                resumen_raw = entry.get('summary') or entry.get('description') or ''
                resumen = re.sub(r'<[^>]+>', '', str(resumen_raw)).strip()

                if not titulo:
                    continue

                entries.append({
                    'titulo': titulo,
                    'resumen': resumen[:500],  # Limitar largo
                    'fecha': pub_date.strftime('%Y-%m-%d') if pub_date else datetime.now().strftime('%Y-%m-%d'),
                    'fuente': source,
                    'url': entry.get('link', '')
                })

            return entries

        except Exception as e:
            logger.warning(f"  [WARN] Error fetching {url}: {str(e)}")
            return []

    def fetch_all(self) -> List[Dict]:
        """Obtener todas las noticias de todos los feeds"""
        all_news = []

        for source, urls in RSS_FEEDS.items():
            for url in urls:
                entries = self._fetch_feed(url, source)
                all_news.extend(entries)
                time.sleep(0.3)  # Respetar los servidores

        # Deduplicar por título
        seen_titles = set()
        unique_news = []
        for item in all_news:
            title_key = item['titulo'].lower()[:80]
            if title_key not in seen_titles:
                seen_titles.add(title_key)
                unique_news.append(item)

        logger.info(f"  [OK] RSS: {len(unique_news)} noticias únicas de los últimos {self.days} días")
        return unique_news

    def filter_by_company(self, all_news: List[Dict], ticker: str) -> List[Dict]:
        """Filtrar noticias relevantes para una empresa específica"""
        keywords = COMPANY_NAMES.get(ticker, [ticker])
        relevant = []

        for item in all_news:
            text = f"{item['titulo']} {item['resumen']}".lower()
            if any(kw.lower() in text for kw in keywords):
                relevant.append(item)

        return relevant


class NewsSearcher:
    """Búsqueda de noticias con RSS + resumen vía Ollama"""

    def __init__(self):
        self.ollama_host = os.getenv('OLLAMA_HOST', 'http://localhost:11434')
        self.model = 'llama3.1:8b'
        self.use_ollama = False

        # Verificar Ollama
        try:
            response = requests.get(f"{self.ollama_host}/api/tags", timeout=2)
            if response.status_code == 200:
                self.use_ollama = True
                logger.info("  [OK] Ollama disponible para resúmenes")
            else:
                logger.warning("  [WARN] Ollama no responde, se usarán titulares sin resumir")
        except:
            logger.warning("  [WARN] Ollama no disponible, se usarán titulares sin resumir")

    def _summarize_with_ollama(self, ticker: str, news_list: List[Dict]) -> str:
        """Pedirle a Ollama que resuma las noticias de una empresa"""
        if not news_list:
            return "Sin noticias relevantes en las últimas 2 semanas."

        # Construir contexto de noticias
        noticias_texto = "\n".join([
            f"- [{item['fecha']}] {item['titulo']}. {item['resumen']}"
            for item in news_list[:10]  # Máximo 10 noticias
        ])

        prompt = f"""Sos un analista financiero especializado en el mercado argentino.

Estas son las noticias recientes de {ticker} de las últimas 2 semanas:

{noticias_texto}

Escribí un resumen ejecutivo breve (3-5 oraciones) en español que destaque:
1. Los hechos más relevantes que pueden impactar el precio
2. El tono general (positivo, negativo o neutro)
3. Cualquier riesgo u oportunidad importante

Respondé SOLO con el resumen, sin títulos ni formato adicional."""

        try:
            response = requests.post(
                f"{self.ollama_host}/api/generate",
                json={
                    "model": self.model,
                    "prompt": prompt,
                    "stream": False,
                    "options": {"temperature": 0.2}
                },
                timeout=60
            )

            if response.status_code == 200:
                return response.json().get('response', '').strip()
            else:
                return self._fallback_summary(news_list)

        except Exception as e:
            logger.warning(f"  [WARN] Ollama error para {ticker}: {str(e)}")
            return self._fallback_summary(news_list)

    def _fallback_summary(self, news_list: List[Dict]) -> str:
        """Resumen simple sin LLM: lista de titulares"""
        if not news_list:
            return "Sin noticias relevantes en las últimas 2 semanas."
        titulares = [f"• {item['titulo']} ({item['fecha']})" for item in news_list[:5]]
        return "\n".join(titulares)

    def search_all_companies(
        self,
        companies: List[Dict]
    ) -> Dict[str, Dict]:
        """
        Obtener resúmenes de noticias para todas las empresas

        Returns:
            Dict {ticker: {'resumen': str, 'noticias': List, 'cantidad': int}}
        """
        logger.info("=" * 60)
        logger.info("FASE 2: NOTICIAS RSS (Ámbito, Cronista, La Nación)")
        logger.info("=" * 60)

        # 1. Obtener todas las noticias una sola vez
        logger.info("Obteniendo feeds RSS...")
        fetcher = RSSFetcher(days=14)
        all_news = fetcher.fetch_all()

        if not all_news:
            logger.warning("  [WARN] No se obtuvieron noticias de los RSS")

        # 2. Filtrar y resumir por empresa
        results = {}
        logger.info(f"Procesando noticias para {len(companies)} empresas...")

        for i, company in enumerate(companies, 1):
            ticker = company['ticker']

            # Filtrar noticias de esta empresa
            company_news = fetcher.filter_by_company(all_news, ticker)

            # Generar resumen
            if company_news:
                resumen = self._summarize_with_ollama(ticker, company_news)
            else:
                resumen = "Sin noticias relevantes en las últimas 2 semanas."

            results[ticker] = {
                'resumen': resumen,
                'noticias': company_news,
                'cantidad': len(company_news)
            }

            logger.info(
                f"  [{i}/{len(companies)}] {ticker}: "
                f"{len(company_news)} noticias encontradas"
            )

        # Stats
        with_news = sum(1 for r in results.values() if r['cantidad'] > 0)
        total = sum(r['cantidad'] for r in results.values())
        logger.info(
            f"[OK] Noticias: {with_news}/{len(companies)} empresas con cobertura, "
            f"{total} noticias totales"
        )
        logger.info("[OK] FASE 2 COMPLETADA")

        return results


def fetch_news_data(companies: List[Dict]) -> Dict[str, Dict]:
    """
    Entry point principal

    Returns:
        Dict {ticker: {'resumen': str, 'noticias': List, 'cantidad': int}}
    """
    searcher = NewsSearcher()
    return searcher.search_all_companies(companies)


if __name__ == "__main__":
    import logging
    logging.basicConfig(level=logging.INFO)

    test_companies = [
        {'ticker': 'GGAL', 'nombre': 'Grupo Financiero Galicia'},
        {'ticker': 'YPFD', 'nombre': 'YPF'},
        {'ticker': 'PAMP', 'nombre': 'Pampa Energía'},
    ]

    results = fetch_news_data(test_companies)

    for ticker, data in results.items():
        print(f"\n{'='*50}")
        print(f"{ticker}: {data['cantidad']} noticias")
        print(f"Resumen: {data['resumen'][:200]}...")