"""
Feature Engineering - Creación de features técnicos y embeddings
"""
import pandas as pd
import numpy as np
import logging
from typing import Dict, List
try:
    import pandas_ta_classic as ta
except ImportError:
    ta = None
    logging.warning("pandas_ta no instalado, usando indicadores básicos")

logger = logging.getLogger(__name__)


def calculate_technical_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """Calcular indicadores técnicos básicos"""
    
    df = df.copy()
    
    # RSI
    delta = df['close'].diff()
    gain = (delta.where(delta > 0, 0)).rolling(window=14).mean()
    loss = (-delta.where(delta < 0, 0)).rolling(window=14).mean()
    rs = gain / loss
    df['rsi'] = 100 - (100 / (1 + rs))
    
    # Moving averages
    df['sma_20'] = df['close'].rolling(window=20).mean()
    df['sma_50'] = df['close'].rolling(window=50).mean()
    
    # Bollinger Bands
    df['bb_middle'] = df['close'].rolling(window=20).mean()
    bb_std = df['close'].rolling(window=20).std()
    df['bb_upper'] = df['bb_middle'] + (bb_std * 2)
    df['bb_lower'] = df['bb_middle'] - (bb_std * 2)
    
    # MACD
    ema_12 = df['close'].ewm(span=12, adjust=False).mean()
    ema_26 = df['close'].ewm(span=26, adjust=False).mean()
    df['macd'] = ema_12 - ema_26
    df['macd_signal'] = df['macd'].ewm(span=9, adjust=False).mean()
    
    # Volatility
    df['volatility'] = df['close'].pct_change().rolling(window=30).std()
    
    # Volume indicators
    df['volume_sma'] = df['volume'].rolling(window=20).mean()
    df['volume_ratio'] = df['volume'] / df['volume_sma']
    
    # Momentum
    df['momentum_5'] = df['close'].pct_change(5)
    df['momentum_10'] = df['close'].pct_change(10)
    df['momentum_30'] = df['close'].pct_change(30)
    
    return df


def create_features_for_ticker(ticker: str, historical: pd.DataFrame, 
                               macro_data: Dict, news_data: List[Dict]) -> pd.DataFrame:
    """Crear features para un ticker específico"""
    
    df = historical.copy()
    
    # Calcular indicadores técnicos
    df = calculate_technical_indicators(df)
    
    # Features de precio
    df['price_change'] = df['close'].pct_change()
    df['high_low_ratio'] = df['high'] / df['low']
    df['close_open_ratio'] = df['close'] / df['open']
    
    # Features de volumen
    df['volume_change'] = df['volume'].pct_change()
    
    # Features macro (agregar como columnas constantes)
    df['dolar_oficial'] = macro_data.get('dolar_oficial', 0)
    df['dolar_mep'] = macro_data.get('dolar_mep', 0)
    df['inflacion_mensual'] = macro_data.get('inflacion_mensual', 0)
    df['inflacion_anual'] = macro_data.get('inflacion_anual', 0)
    df['cer_valor'] = macro_data.get('cer_valor', 0)
    
    # Feature de sentimiento de noticias (promedio)
    avg_sentiment = np.mean([n.get('sentimiento', 0) for n in news_data]) if news_data else 0
    df['news_sentiment'] = avg_sentiment
    
    # Agregar ticker
    df['ticker'] = ticker
    
    # Target: retorno futuro (2 semanas)
    df['target_2w'] = df['close'].pct_change(14).shift(-14)
    df['target_1m'] = df['close'].pct_change(30).shift(-30)
    df['target_6m'] = df['close'].pct_change(180).shift(-180)
    
    return df


def create_all_features(companies: List[Dict], historical_data: Dict,
                       macro_data: Dict, news_data: Dict) -> pd.DataFrame:
    """
    Crear dataset completo con todas las features
    
    Returns:
        DataFrame con todas las features y targets
    """
    logger.info("="*60)
    logger.info("FASE 3: FEATURE ENGINEERING")
    logger.info("="*60)
    
    all_data = []
    
    for company in companies:
        ticker = company['ticker']
        
        if ticker not in historical_data:
            logger.warning(f"Ticker {ticker} sin datos historicos, saltando")
            continue
        
        historical = historical_data[ticker]
        news = news_data.get(ticker, [])
        
        # Crear features
        df = create_features_for_ticker(ticker, historical, macro_data, news)
        
        # Agregar info de empresa
        df['nombre'] = company['nombre']
        df['cap_mercado'] = company.get('cap_mercado', 0)
        
        all_data.append(df)
        
        logger.info(f"{ticker}: {len(df)} filas con {len(df.columns)} features")
    
    # Concatenar todo
    dataset = pd.concat(all_data, ignore_index=True)
    
    # Eliminar filas con NaN en features importantes (primeras filas por rolling windows)
    initial_rows = len(dataset)
    dataset = dataset.dropna(subset=['rsi', 'sma_50', 'macd'])
    logger.info(f"Filas eliminadas por NaN en indicadores: {initial_rows - len(dataset)}")
    
    # Eliminar filas sin target
    dataset = dataset.dropna(subset=['target_2w'])
    
    logger.info(f"Dataset final: {len(dataset)} filas x {len(dataset.columns)} columnas")
    logger.info(f"Features numericos: {len(dataset.select_dtypes(include=[np.number]).columns)}")
    logger.info("FASE 3 COMPLETADA")
    
    return dataset