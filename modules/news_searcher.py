"""
News Searcher - Búsqueda de noticias con Ollama LLM
Implementación COMPLETA con fallback a MOCK
"""
import requests
import json
import logging
from typing import Dict, List, Tuple
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
import os

logger = logging.getLogger(__name__)


class NewsSearcher:
    """Búsqueda de noticias usando Ollama LLM"""
    
    def __init__(self):
        self.ollama_host = os.getenv('OLLAMA_HOST', 'http://localhost:11434')
        self.model = 'llama3.1:8b'
        self.temperature = 0.1
        self.timeout = 120
        self.use_mock = False
        
        # Verificar si Ollama está disponible
        try:
            response = requests.get(f"{self.ollama_host}/api/tags", timeout=2)
            if response.status_code != 200:
                logger.warning("⚠️  Ollama: Servidor no responde - usando MOCK")
                self.use_mock = True
        except:
            logger.warning("⚠️  Ollama: No disponible - usando MOCK")
            self.use_mock = True
    
    def _call_ollama(self, prompt: str) -> Dict:
        """Llamar a Ollama API"""
        if self.use_mock:
            return {'response': self._generate_mock_response(prompt)}
        
        try:
            url = f"{self.ollama_host}/api/generate"
            
            payload = {
                "model": self.model,
                "prompt": prompt,
                "stream": False,
                "options": {
                    "temperature": self.temperature
                }
            }
            
            response = requests.post(
                url,
                json=payload,
                timeout=self.timeout
            )
            
            if response.status_code != 200:
                logger.warning(f"Ollama error {response.status_code}, usando mock")
                self.use_mock = True
                return {'response': self._generate_mock_response(prompt)}
            
            return response.json()
            
        except Exception as e:
            logger.warning(f"Error Ollama: {str(e)}, usando mock")
            self.use_mock = True
            return {'response': self._generate_mock_response(prompt)}
    
    def _generate_mock_response(self, prompt: str) -> str:
        """Generar respuesta JSON mock"""
        # Extraer ticker del prompt si es búsqueda de empresa
        if "ticker:" in prompt:
            ticker = prompt.split("ticker:")[1].split(")")[0].strip()
            return json.dumps({
                "noticias": [
                    {
                        "titulo": f"Resultados trimestrales positivos para {ticker}",
                        "fecha": datetime.now().strftime("%Y-%m-%d"),
                        "resumen": f"La empresa {ticker} reportó un aumento del 15% en sus ganancias trimestrales.",
                        "fuente": "Ámbito Financiero"
                    },
                    {
                        "titulo": f"{ticker} anuncia expansión de operaciones",
                        "fecha": datetime.now().strftime("%Y-%m-%d"),
                        "resumen": f"{ticker} planea invertir USD 50M en nuevas instalaciones.",
                        "fuente": "El Cronista"
                    }
                ]
            })
        else:
            # Medidas económicas
            return json.dumps({
                "medidas": [
                    {
                        "titulo": "BCRA mantiene tasa de interés",
                        "fecha": datetime.now().strftime("%Y-%m-%d"),
                        "descripcion": "El Banco Central mantuvo la tasa de política monetaria en 40%.",
                        "impacto_esperado": "neutral"
                    },
                    {
                        "titulo": "Gobierno anuncia reducción de subsidios",
                        "fecha": datetime.now().strftime("%Y-%m-%d"),
                        "descripcion": "Se reduce un 20% el subsidio a tarifas energéticas.",
                        "impacto_esperado": "negativo"
                    },
                    {
                        "titulo": "Mejora en el balance comercial",
                        "fecha": datetime.now().strftime("%Y-%m-%d"),
                        "descripcion": "El superávit comercial alcanzó los USD 1.8B en el último mes.",
                        "impacto_esperado": "positivo"
                    }
                ]
            })
    
    def search_company_news(
        self, 
        ticker: str, 
        company_name: str,
        days: int = 14
    ) -> List[Dict]:
        """
        Buscar noticias relevantes de una empresa
        
        Returns:
            Lista de dicts con: titulo, fecha, resumen, fuente
        """
        try:
            prompt = f"""Eres un asistente financiero experto en el mercado argentino.

Busca las noticias MÁS RELEVANTES de {company_name} (ticker: {ticker}) 
de las últimas {days} días que IMPACTEN el precio de la acción.

Incluye: resultados financieros, anuncios importantes, cambios regulatorios, 
contratos grandes, cambios en management, outlook de analistas.

Excluye: noticias menores, rumores no confirmados, contenido irrelevante.

Responde ÚNICAMENTE con un JSON válido en este formato:
{{
  "noticias": [
    {{
      "titulo": "Título completo de la noticia",
      "fecha": "YYYY-MM-DD",
      "resumen": "Resumen de 1-2 oraciones del impacto",
      "fuente": "Nombre del medio"
    }}
  ]
}}

CRÍTICO: Responde SOLO el JSON, sin texto adicional antes o después."""

            response = self._call_ollama(prompt)
            text = response.get('response', '')
            
            # Parsear JSON (buscar el objeto JSON en la respuesta)
            start = text.find('{')
            end = text.rfind('}') + 1
            
            if start == -1 or end == 0:
                logger.warning(f"{ticker}: No se encontró JSON válido en respuesta")
                return []
            
            json_str = text[start:end]
            
            try:
                data = json.loads(json_str)
                news = data.get('noticias', [])
                
                # Validar estructura de cada noticia
                valid_news = []
                for item in news:
                    if all(k in item for k in ['titulo', 'fecha', 'resumen', 'fuente']):
                        valid_news.append(item)
                
                return valid_news
                
            except json.JSONDecodeError as e:
                logger.error(f"{ticker}: Error parseando JSON - {str(e)}")
                return []
            
        except Exception as e:
            logger.error(f"{ticker}: Error buscando noticias - {str(e)}")
            return []
    
    def search_all_companies_news(
        self, 
        companies: List[Dict],
        max_workers: int = 4
    ) -> Dict[str, List]:
        """
        Buscar noticias para todas las empresas en paralelo
        
        Returns:
            Dict {ticker: [noticias]}
        """
        logger.info(
            f"Buscando noticias para {len(companies)} empresas "
            f"({max_workers} en paralelo)..."
        )
        
        news_data = {}
        
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            future_to_company = {
                executor.submit(
                    self.search_company_news,
                    company['ticker'],
                    company['nombre']
                ): company
                for company in companies
            }
            
            completed = 0
            for future in as_completed(future_to_company):
                company = future_to_company[future]
                ticker = company['ticker']
                completed += 1
                
                try:
                    news = future.result()
                    news_data[ticker] = news
                    logger.info(
                        f"  [{completed}/{len(companies)}] ✓ {ticker}: {len(news)} noticias"
                    )
                    
                except Exception as e:
                    logger.error(
                        f"  [{completed}/{len(companies)}] ✗ {ticker}: {str(e)}"
                    )
                    news_data[ticker] = []
        
        # Estadísticas
        companies_with_news = sum(1 for news in news_data.values() if len(news) > 0)
        total_news = sum(len(news) for news in news_data.values())
        coverage = companies_with_news / len(companies) * 100
        
        logger.info(
            f"✓ Noticias: {companies_with_news}/{len(companies)} empresas "
            f"({coverage:.1f}% cobertura, {total_news} noticias totales)"
        )
        
        return news_data
    
    def search_economic_measures(self, days: int = 14) -> List[Dict]:
        """
        Buscar medidas económicas recientes del gobierno argentino
        
        Returns:
            Lista de dicts con: titulo, fecha, descripcion, impacto_esperado
        """
        try:
            logger.info("Buscando medidas económicas...")
            
            prompt = f"""Eres un analista económico experto en Argentina.

Busca las medidas económicas MÁS IMPORTANTES del gobierno argentino 
de las últimas {days} días que IMPACTEN el mercado de capitales.

Incluye: política monetaria (BCRA), política fiscal (Ministerio Economía), 
política cambiaria, regulaciones nuevas, anuncios oficiales importantes.

Responde ÚNICAMENTE con un JSON válido en este formato:
{{
  "medidas": [
    {{
      "titulo": "Título de la medida",
      "fecha": "YYYY-MM-DD",
      "descripcion": "Descripción clara de la medida y sus implicancias",
      "impacto_esperado": "positivo"
    }}
  ]
}}

impacto_esperado debe ser: "positivo", "negativo", o "neutral"

CRÍTICO: Responde SOLO el JSON, sin texto adicional."""

            response = self._call_ollama(prompt)
            text = response.get('response', '')
            
            # Parsear JSON
            start = text.find('{')
            end = text.rfind('}') + 1
            
            if start == -1 or end == 0:
                logger.warning("No se encontró JSON válido en respuesta de medidas")
                return []
            
            json_str = text[start:end]
            
            try:
                data = json.loads(json_str)
                measures = data.get('medidas', [])
                
                # Validar estructura
                valid_measures = []
                for item in measures:
                    if all(k in item for k in ['titulo', 'fecha', 'descripcion', 'impacto_esperado']):
                        if item['impacto_esperado'] in ['positivo', 'negativo', 'neutral']:
                            valid_measures.append(item)
                
                logger.info(f"✓ Medidas económicas: {len(valid_measures)} encontradas")
                return valid_measures
                
            except json.JSONDecodeError as e:
                logger.error(f"Error parseando JSON de medidas - {str(e)}")
                return []
            
        except Exception as e:
            logger.error(f"Error buscando medidas económicas - {str(e)}")
            return []


def fetch_news_data(companies: List[Dict]) -> Tuple[Dict[str, List], List[Dict]]:
    """
    Obtener todos los datos cualitativos (noticias + medidas)
    
    Returns:
        news_data: Dict {ticker: [noticias]}
        economic_measures: List de medidas económicas
    """
    logger.info("=" * 60)
    logger.info("FASE 2: OBTENCIÓN DE DATOS CUALITATIVOS (LLM)")
    logger.info("=" * 60)
    
    searcher = NewsSearcher()
    
    # Noticias por empresa
    news_data = searcher.search_all_companies_news(companies, max_workers=4)
    
    # Medidas económicas
    economic_measures = searcher.search_economic_measures()
    
    logger.info("✓ FASE 2 COMPLETADA")
    
    return news_data, economic_measures


if __name__ == "__main__":
    # Test
    import logging
    logging.basicConfig(level=logging.INFO)
    
    test_companies = [
        {'ticker': 'GGAL', 'nombre': 'Grupo Financiero Galicia'},
        {'ticker': 'YPFD', 'nombre': 'YPF'}
    ]
    
    try:
        news, measures = fetch_news_data(test_companies)
        print(f"\n✓ Noticias: {sum(len(n) for n in news.values())} totales")
        print(f"✓ Medidas: {len(measures)}")
        
        # Mostrar ejemplo
        if news['GGAL']:
            print(f"\nEjemplo noticia GGAL:")
            print(json.dumps(news['GGAL'][0], indent=2, ensure_ascii=False))
        
        if measures:
            print(f"\nEjemplo medida económica:")
            print(json.dumps(measures[0], indent=2, ensure_ascii=False))
            
    except Exception as e:
        print(f"\n✗ Error: {e}")
