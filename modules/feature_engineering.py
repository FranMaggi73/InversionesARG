"""
Feature Engineering - Indicadores técnicos y embeddings
Implementación COMPLETA con 400+ features
"""
import pandas as pd
import numpy as np
import pandas_ta_classic as ta
from sentence_transformers import SentenceTransformer
from typing import Dict, List
import logging
import warnings
warnings.filterwarnings('ignore')

logger = logging.getLogger(__name__)


def calculate_technical_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """
    Calcular indicadores técnicos completos
    
    Genera ~13 features técnicos por empresa
    """
    df = df.copy()
    
    try:
        # RSI (14 períodos)
        df['rsi'] = ta.rsi(df['close'], length=14)
        
        # MACD
        macd = ta.macd(df['close'], fast=12, slow=26, signal=9)
        if macd is not None and not macd.empty:
            df['macd'] = macd.iloc[:, 0]
            df['macd_signal'] = macd.iloc[:, 1]
            df['macd_hist'] = macd.iloc[:, 2]
        else:
            df['macd'] = df['macd_signal'] = df['macd_hist'] = 0
        
        # Bollinger Bands
        bbands = ta.bbands(df['close'], length=20, std=2)
        if bbands is not None and not bbands.empty:
            df['bb_upper'] = bbands.iloc[:, 0]
            df['bb_middle'] = bbands.iloc[:, 1]
            df['bb_lower'] = bbands.iloc[:, 2]
        else:
            df['bb_upper'] = df['bb_middle'] = df['bb_lower'] = df['close']
        
        # Moving Averages
        df['ma_20'] = ta.sma(df['close'], length=20)
        df['ma_50'] = ta.sma(df['close'], length=50)
        
        # Momentum (1m, 3m, 6m)
        df['momentum_1m'] = df['close'].pct_change(min(30, len(df)-1))
        df['momentum_3m'] = df['close'].pct_change(min(90, len(df)-1))
        df['momentum_6m'] = df['close'].pct_change(min(180, len(df)-1))
        
        # Volume ratio (vs 30-day average)
        volume_ma = df['volume'].rolling(30, min_periods=1).mean()
        df['volume_ratio'] = df['volume'] / volume_ma.replace(0, 1)
        
        # Volatility (30-day)
        returns = df['close'].pct_change()
        df['volatility_30d'] = returns.rolling(30, min_periods=1).std()
        
        # Distance from 52-week high
        rolling_max = df['close'].rolling(min(180, len(df)), min_periods=1).max()
        df['distance_52w_high'] = (df['close'] - rolling_max) / rolling_max.replace(0, 1)
        
        # Price vs MA50
        df['price_vs_ma50'] = (df['close'] - df['ma_50']) / df['ma_50'].replace(0, 1)
        
    except Exception as e:
        logger.error(f"Error calculando indicadores: {str(e)}")
        # Rellenar con 0s si hay error
        for col in ['rsi', 'macd', 'macd_signal', 'macd_hist', 'bb_upper', 
                    'bb_middle', 'bb_lower', 'ma_20', 'ma_50', 'momentum_1m',
                    'momentum_3m', 'momentum_6m', 'volume_ratio', 'volatility_30d',
                    'distance_52w_high', 'price_vs_ma50']:
            if col not in df.columns:
                df[col] = 0
    
    return df


def generate_news_embeddings(
    news_data: Dict[str, List],
    use_gpu: bool = True
) -> Dict[str, np.ndarray]:
    """
    Generar embeddings de noticias usando sentence-transformers
    
    Returns:
        Dict {ticker: embedding_promedio}
    """
    logger.info("Generando embeddings de noticias...")
    
    embeddings = {}
    
    try:
        # Cargar modelo
        device = 'cuda' if use_gpu else 'cpu'
        model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')
        model.to(device)
        
        logger.info(f"  Modelo cargado en {device}")
        
        for ticker, news_list in news_data.items():
            if not news_list or len(news_list) == 0:
                # Sin noticias -> embedding nulo
                embeddings[ticker] = np.zeros(384)
                continue
            
            # Concatenar título y resumen de cada noticia
            texts = [
                f"{item['titulo']} {item['resumen']}" 
                for item in news_list
            ]
            
            # Generar embeddings
            news_embeddings = model.encode(texts, show_progress_bar=False)
            
            # Promedio de todos los embeddings
            avg_embedding = np.mean(news_embeddings, axis=0)
            embeddings[ticker] = avg_embedding
        
        logger.info(f"  ✓ Embeddings generados: {len(embeddings)} empresas")
        
    except Exception as e:
        logger.warning(f"  Error generando embeddings: {str(e)}")
        logger.warning("  Usando embeddings random (fallback)")
        
        # Fallback: embeddings random
        for ticker in news_data.keys():
            embeddings[ticker] = np.random.randn(384) * 0.01
    
    return embeddings


def build_features(
    companies: List[Dict],
    historical_data: Dict[str, pd.DataFrame],
    macro_data: Dict,
    news_data: Dict[str, List]
) -> pd.DataFrame:
    """
    Construir dataset completo de features
    
    Genera ~410 features por fila:
    - 13 indicadores técnicos
    - 384 embeddings de noticias
    - 2 features de noticias (count, avg_per_day)
    - 10 features macro
    - 3 features de outliers (añadidos después)
    """
    logger.info("=" * 60)
    logger.info("FASE 3: FEATURE ENGINEERING")
    logger.info("=" * 60)
    
    # 1. Generar embeddings de noticias
    embeddings = generate_news_embeddings(news_data, use_gpu=True)
    
    # 2. Procesar cada empresa
    all_data = []
    
    for i, company in enumerate(companies, 1):
        ticker = company['ticker']
        logger.info(f"  [{i}/{len(companies)}] Procesando {ticker}...")
        
        df = historical_data[ticker].copy()
        
        # Indicadores técnicos
        df = calculate_technical_indicators(df)
        
        # Features de noticias - embeddings
        embedding = embeddings.get(ticker, np.zeros(384))
        for j in range(len(embedding)):
            df[f'emb_{j}'] = embedding[j]
        
        # Features de noticias - stats
        news_list = news_data.get(ticker, [])
        df['news_count'] = len(news_list)
        df['news_avg_per_day'] = len(news_list) / 14.0  # Últimos 14 días
        
        # Features macro (constantes para todo el período)
        for key, value in macro_data.items():
            df[f'macro_{key}'] = value
        
        # Metadata
        df['ticker'] = ticker
        df['precio_actual'] = company['precio']
        
        # Targets (para training) - calcular retornos futuros
        for horizon_name, horizon_days in [('2w', 14), ('1m', 30), ('6m', 180)]:
            df[f'target_{horizon_name}'] = df['close'].pct_change(horizon_days).shift(-horizon_days)
        
        all_data.append(df)
    
    # 3. Concatenar todo
    dataset = pd.concat(all_data, ignore_index=True)
    
    # 4. Forward-fill NaNs en indicadores técnicos (primeros días)
    tech_cols = ['rsi', 'macd', 'macd_signal', 'macd_hist', 'bb_upper',
                 'bb_middle', 'bb_lower', 'ma_20', 'ma_50']
    dataset[tech_cols] = dataset[tech_cols].fillna(method='ffill')
    
    # 5. Eliminar filas con NaN en features críticos (no en targets)
    feature_cols = [col for col in dataset.columns 
                   if not col.startswith('target_') 
                   and col not in ['date', 'ticker']]
    
    before_count = len(dataset)
    dataset = dataset.dropna(subset=feature_cols)
    after_count = len(dataset)
    
    if before_count > after_count:
        logger.info(f"  Eliminadas {before_count - after_count} filas con NaN en features")
    
    logger.info(f"✓ Dataset construido: {len(dataset)} filas × {len(dataset.columns)} columnas")
    logger.info(f"✓ Features totales: {len(feature_cols)}")
    logger.info("✓ FASE 3 COMPLETADA")
    
    return dataset


if __name__ == "__main__":
    import logging
    logging.basicConfig(level=logging.INFO)
    
    # Test con datos mock
    companies = [{'ticker': 'TEST', 'nombre': 'Test', 'precio': 100}]
    
    df_test = pd.DataFrame({
        'date': pd.date_range('2023-01-01', periods=180),
        'open': np.random.uniform(90, 110, 180),
        'high': np.random.uniform(95, 115, 180),
        'low': np.random.uniform(85, 105, 180),
        'close': np.random.uniform(90, 110, 180),
        'volume': np.random.randint(1000, 10000, 180)
    })
    
    historical_data = {'TEST': df_test}
    macro_data = {'dolar_oficial': 1000, 'inflacion_mensual': 5}
    news_data = {'TEST': [{'titulo': 'Test', 'resumen': 'Test', 'fecha': '2024-01-01', 'fuente': 'Test'}]}
    
    dataset = build_features(companies, historical_data, macro_data, news_data)
    print(f"\n✓ Dataset shape: {dataset.shape}")
    print(f"✓ Columnas: {list(dataset.columns)[:10]}...")
