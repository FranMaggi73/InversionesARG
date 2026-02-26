"""
News Searcher - Búsqueda de noticias con LLM (Ollama)
"""
import requests
import json
import logging
from typing import List, Dict, Tuple
from datetime import datetime, timedelta

logger = logging.getLogger(__name__)


class NewsSearcher:
    """Buscador de noticias usando Ollama"""
    
    def __init__(self, ollama_host: str = "http://localhost:11434", 
                 model: str = "llama3.1:8b"):
        self.ollama_host = ollama_host
        self.model = model
    
    def check_ollama(self) -> bool:
        """Verificar que Ollama esté corriendo"""
        try:
            url = f"{self.ollama_host}/api/tags"
            response = requests.get(url, timeout=5)
            
            if response.status_code != 200:
                logger.error("Ollama no responde correctamente")
                return False
            
            models = response.json().get('models', [])
            model_found = any(self.model in m['name'] for m in models)
            
            if not model_found:
                logger.error(f"Modelo {self.model} no encontrado. Ejecuta: ollama pull {self.model}")
                return False
            
            logger.info(f"Ollama OK - Modelo: {self.model}")
            return True
            
        except requests.exceptions.ConnectionError:
            logger.error("No se puede conectar a Ollama. Asegurate de que este corriendo (ollama serve)")
            return False
        except Exception as e:
            logger.error(f"Error verificando Ollama: {e}")
            return False
    
    def search_news_for_company(self, ticker: str, company_name: str) -> List[Dict]:
        """
        Buscar noticias de una empresa usando LLM
        
        NOTA: Esta es una versión MOCK. En producción:
        - Usar API real de noticias (NewsAPI, Google News, etc)
        - El LLM solo analiza/resume las noticias reales
        """
        logger.info(f"Buscando noticias para {ticker} ({company_name})...")
        
        # MOCK: Generar noticias sintéticas
        mock_news = [
            {
                'titulo': f"{company_name} reporta resultados trimestrales",
                'fecha': (datetime.now() - timedelta(days=3)).isoformat(),
                'fuente': 'Ambito',
                'sentimiento': 0.6,
                'relevancia': 0.8
            },
            {
                'titulo': f"Analistas optimistas sobre {ticker}",
                'fecha': (datetime.now() - timedelta(days=7)).isoformat(),
                'fuente': 'Cronista',
                'sentimiento': 0.4,
                'relevancia': 0.6
            }
        ]
        
        return mock_news


def fetch_news_data(companies: List[Dict]) -> Tuple[Dict, List[Dict]]:
    """
    Obtener noticias y medidas económicas para todas las empresas
    
    Returns:
        (news_data, economic_measures)
        news_data: {ticker: [noticias]}
        economic_measures: [lista de medidas económicas recientes]
    """
    logger.info("="*60)
    logger.info("FASE 2: OBTENCION DE NOTICIAS (MOCK)")
    logger.info("="*60)
    logger.warning("Usando datos MOCK - implementar API de noticias real")
    
    searcher = NewsSearcher()
    
    # Verificar Ollama
    if not searcher.check_ollama():
        logger.warning("Ollama no disponible, continuando sin noticias")
        return {c['ticker']: [] for c in companies}, []
    
    news_data = {}
    
    # Buscar noticias para cada empresa
    for company in companies:
        ticker = company['ticker']
        news = searcher.search_news_for_company(ticker, company['nombre'])
        news_data[ticker] = news
    
    # Mock medidas económicas
    economic_measures = [
        {
            'fecha': (datetime.now() - timedelta(days=5)).isoformat(),
            'titulo': 'Banco Central mantiene tasa de interes',
            'impacto': 'medio',
            'sectores_afectados': ['Bancario', 'Energetico']
        },
        {
            'fecha': (datetime.now() - timedelta(days=10)).isoformat(),
            'titulo': 'Nuevo regimen de importaciones',
            'impacto': 'alto',
            'sectores_afectados': ['Industrial', 'Consumo']
        }
    ]
    
    logger.info(f"Noticias obtenidas: {sum(len(n) for n in news_data.values())} en total")
    logger.info(f"Medidas economicas: {len(economic_measures)}")
    logger.info("FASE 2 COMPLETADA")
    
    return news_data, economic_measures