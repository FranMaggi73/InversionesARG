"""
Data Fetcher - Obtención de datos via APIs
NOTA: Este es un MOCK simplificado. En producción:
- Usar pyIOL o requests directo a IOL API
- Implementar autenticación real con tokens
- Manejar rate limiting y retry logic
"""
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
import logging

logger = logging.getLogger(__name__)

def fetch_all_data():
    """Mock: Genera datos sintéticos para testing"""
    logger.info("="*60)
    logger.info("FASE 1: OBTENCIÓN DE DATOS (MOCK)")
    logger.info("="*60)
    
    # Mock companies
    tickers = ['GGAL', 'YPFD', 'PAMP', 'BBAR', 'ALUA', 'BMA', 'TECO2', 
               'TXAR', 'LOMA', 'EDN', 'CEPU', 'COME', 'TGSU2', 'TGNO4',
               'SUPV', 'MIRG', 'CRES', 'AGRO', 'BYMA', 'VALO']
    
    companies = []
    for ticker in tickers:
        companies.append({
            'ticker': ticker,
            'nombre': f'Empresa {ticker}',
            'precio': np.random.uniform(50, 500),
            'volumen': np.random.randint(10000, 100000),
            'cap_mercado': np.random.uniform(1e9, 10e9)
        })
    
    # Mock historical data
    historical_data = {}
    dates = pd.date_range(end=datetime.now(), periods=180, freq='D')
    
    for ticker in tickers:
        base_price = np.random.uniform(50, 500)
        prices = base_price * (1 + np.cumsum(np.random.randn(180) * 0.02))
        prices = np.abs(prices)  # Asegurar positivos
        
        historical_data[ticker] = pd.DataFrame({
            'date': dates,
            'open': prices * (1 + np.random.randn(180) * 0.01),
            'high': prices * (1 + np.abs(np.random.randn(180)) * 0.02),
            'low': prices * (1 - np.abs(np.random.randn(180)) * 0.02),
            'close': prices,
            'volume': np.random.randint(1000, 10000, 180)
        })
    
    # Mock macro data
    macro_data = {
        'dolar_oficial': 1000,
        'dolar_mep': 1100,
        'dolar_ccl': 1150,
        'brecha_cambiaria': 10,
        'inflacion_mensual': 5.5,
        'inflacion_anual': 150,
        'cer_valor': 500,
        'emae_valor': 2.5,
        'emae_variacion_mensual': 1.2,
        'pobreza_pct': 40
    }
    
    logger.info(f"✓ Companies: {len(companies)}")
    logger.info(f"✓ Historical: {len(historical_data)} tickers")
    logger.info(f"✓ Macro: {len(macro_data)} variables")
    
    return companies, historical_data, macro_data
