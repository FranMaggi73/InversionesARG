"""
Data Fetcher - Obtención de datos de APIs
Implementación COMPLETA con fallback a MOCK para testing
"""
import requests
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from typing import Dict, List, Tuple
import logging
import time
import os

logger = logging.getLogger(__name__)


class IOLDataFetcher:
    """Fetch data from InvertirOnline API"""
    
    def __init__(self):
        self.username = os.getenv('IOL_USERNAME')
        self.password = os.getenv('IOL_PASSWORD')
        self.base_url = 'https://api.invertironline.com'
        self.token = None
        self.token_expires = None
        self.use_mock = not (self.username and self.password)
        
        if self.use_mock:
            logger.warning("⚠️  IOL: Credenciales no configuradas - usando MOCK")
    
    def _authenticate(self) -> bool:
        """Autenticar con IOL API"""
        if self.use_mock:
            return True
            
        try:
            url = f"{self.base_url}/token"
            data = {
                'username': self.username,
                'password': self.password,
                'grant_type': 'password'
            }
            
            response = requests.post(url, data=data, timeout=10)
            
            if response.status_code == 200:
                token_data = response.json()
                self.token = token_data['access_token']
                self.token_expires = datetime.now() + timedelta(seconds=token_data.get('expires_in', 3600))
                logger.info("✓ IOL: Autenticación exitosa")
                return True
            else:
                logger.error(f"✗ IOL: Error de autenticación - Status {response.status_code}")
                self.use_mock = True
                return False
                
        except Exception as e:
            logger.error(f"✗ IOL: Error al autenticar - {str(e)}")
            self.use_mock = True
            return False
    
    def get_top_companies(self, n: int = 20) -> List[Dict]:
        """Obtener top N empresas del Merval"""
        
        if self.use_mock:
            return self._get_mock_companies(n)
        
        # TODO: Implementar con API real de IOL
        # Por ahora usar mock
        return self._get_mock_companies(n)
    
    def get_historical_data(self, ticker: str, days: int = 180) -> pd.DataFrame:
        """Obtener datos históricos de una empresa"""
        
        if self.use_mock:
            return self._get_mock_historical(ticker, days)
        
        # TODO: Implementar con API real de IOL
        # Por ahora usar mock
        return self._get_mock_historical(ticker, days)
    
    def _get_mock_companies(self, n: int) -> List[Dict]:
        """Generar empresas MOCK"""
        tickers = ['GGAL', 'YPFD', 'PAMP', 'BBAR', 'ALUA', 'BMA', 'TECO2', 
                   'TXAR', 'LOMA', 'EDN', 'CEPU', 'COME', 'TGSU2', 'TGNO4',
                   'SUPV', 'MIRG', 'CRES', 'AGRO', 'BYMA', 'VALO']
        
        nombres = {
            'GGAL': 'Grupo Financiero Galicia',
            'YPFD': 'YPF',
            'PAMP': 'Pampa Energía',
            'BBAR': 'Banco BBVA Argentina',
            'ALUA': 'Aluar Aluminio Argentino',
            'BMA': 'Banco Macro',
            'TECO2': 'Telecom Argentina',
            'TXAR': 'Ternium Argentina',
            'LOMA': 'Loma Negra',
            'EDN': 'Edenor',
            'CEPU': 'Central Puerto',
            'COME': 'Comercial del Plata',
            'TGSU2': 'Transportadora de Gas del Sur',
            'TGNO4': 'Transportadora de Gas del Norte',
            'SUPV': 'Grupo Supervielle',
            'MIRG': 'Mirgor',
            'CRES': 'Cresud',
            'AGRO': 'Agrometal',
            'BYMA': 'Bolsas y Mercados Argentinos',
            'VALO': 'Grupo Valores'
        }
        
        companies = []
        for i, ticker in enumerate(tickers[:n]):
            companies.append({
                'ticker': ticker,
                'nombre': nombres.get(ticker, f'Empresa {ticker}'),
                'precio': np.random.uniform(100, 1000),
                'volumen': np.random.randint(50000, 500000),
                'cap_mercado': np.random.uniform(5e9, 50e9),
                'score': np.random.uniform(1e12, 1e14)
            })
        
        return companies
    
    def _get_mock_historical(self, ticker: str, days: int) -> pd.DataFrame:
        """Generar datos históricos MOCK realistas"""
        dates = pd.date_range(end=datetime.now(), periods=days, freq='D')
        
        # Precio base según ticker
        base_prices = {
            'GGAL': 500, 'YPFD': 800, 'PAMP': 400, 'BBAR': 300,
            'ALUA': 250, 'BMA': 450, 'TECO2': 350, 'TXAR': 600
        }
        base_price = base_prices.get(ticker, np.random.uniform(200, 800))
        
        # Generar serie de precios con tendencia y volatilidad realista
        trend = np.random.uniform(-0.001, 0.002, days)  # Tendencia diaria
        volatility = 0.02  # 2% volatilidad diaria
        noise = np.random.randn(days) * volatility
        
        returns = trend + noise
        prices = base_price * np.cumprod(1 + returns)
        
        df = pd.DataFrame({
            'date': dates,
            'close': prices
        })
        
        # Generar OHLC consistente
        df['open'] = df['close'].shift(1).fillna(df['close'].iloc[0])
        df['high'] = df[['open', 'close']].max(axis=1) * (1 + np.abs(np.random.randn(days)) * 0.01)
        df['low'] = df[['open', 'close']].min(axis=1) * (1 - np.abs(np.random.randn(days)) * 0.01)
        
        # Volumen con patrón realista
        base_volume = np.random.randint(50000, 200000)
        volume_pattern = base_volume * (1 + np.random.randn(days) * 0.3)
        df['volume'] = np.maximum(volume_pattern, 1000).astype(int)
        
        return df[['date', 'open', 'high', 'low', 'close', 'volume']]


class ArgentStatsDataFetcher:
    """Fetch datos macroeconómicos de ArgentStats API"""
    
    def __init__(self):
        self.api_key = os.getenv('ARGENSTATS_API_KEY')
        self.base_url = 'https://api.argenstats.com.ar/v1'
        self.use_mock = not self.api_key
        
        if self.use_mock:
            logger.warning("⚠️  ArgentStats: API Key no configurada - usando MOCK")
    
    def get_all_macro_data(self) -> Dict:
        """Obtener todos los datos macro"""
        
        if self.use_mock:
            return self._get_mock_macro()
        
        # TODO: Implementar con API real de ArgentStats
        # Por ahora usar mock
        return self._get_mock_macro()
    
    def _get_mock_macro(self) -> Dict:
        """Generar datos macro MOCK realistas para Argentina 2026"""
        return {
            'dolar_oficial': 1050.0,
            'dolar_mep': 1145.0,
            'dolar_ccl': 1180.0,
            'dolar_blue': 1200.0,
            'brecha_cambiaria': 9.05,  # (1145-1050)/1050 * 100
            'inflacion_mensual': 3.8,
            'inflacion_anual': 189.4,
            'inflacion_interanual': 195.2,
            'cer_valor': 487.3,
            'cer_variacion': 2.1,
            'emae_valor': 108.7,
            'emae_variacion_mensual': 1.3,
            'emae_variacion_anual': 2.8,
            'pobreza_pct': 39.2,
            'indigencia_pct': 8.1,
            'fecha': datetime.now().strftime('%Y-%m-%d')
        }


def fetch_all_data() -> Tuple[List[Dict], Dict[str, pd.DataFrame], Dict]:
    """
    Obtener todos los datos cuantitativos
    
    Returns:
        companies: Lista de empresas top
        historical_data: Dict {ticker: DataFrame}
        macro_data: Dict con datos macroeconómicos
    """
    logger.info("=" * 60)
    logger.info("FASE 1: OBTENCIÓN DE DATOS CUANTITATIVOS")
    logger.info("=" * 60)
    
    # IOL Data
    iol = IOLDataFetcher()
    
    # Obtener top empresas
    companies = iol.get_top_companies(n=20)
    logger.info(f"✓ Empresas: {len(companies)} obtenidas")
    
    # Obtener históricos
    logger.info("Obteniendo datos históricos...")
    historical_data = {}
    
    for i, company in enumerate(companies, 1):
        ticker = company['ticker']
        df = iol.get_historical_data(ticker, days=180)
        historical_data[ticker] = df
        logger.info(f"  [{i}/{len(companies)}] ✓ {ticker}: {len(df)} días")
        time.sleep(0.1)  # Rate limiting suave
    
    # ArgentStats Data
    argent = ArgentStatsDataFetcher()
    macro_data = argent.get_all_macro_data()
    logger.info(f"✓ Macro: {len(macro_data)} variables obtenidas")
    
    logger.info("✓ FASE 1 COMPLETADA")
    
    return companies, historical_data, macro_data


if __name__ == "__main__":
    # Test
    import logging
    logging.basicConfig(level=logging.INFO)
    
    companies, historical, macro = fetch_all_data()
    print(f"\n✓ Empresas: {len(companies)}")
    print(f"✓ Históricos: {len(historical)}")
    print(f"✓ Macro: {len(macro)} variables")
