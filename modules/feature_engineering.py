"""
Feature Engineering - Solo datos cuantitativos
Se eliminaron embeddings y SentenceTransformer (HuggingFace)
"""
import pandas as pd
import numpy as np
import pandas_ta_classic as ta
from typing import Dict, List
import logging
import warnings
warnings.filterwarnings('ignore')

logger = logging.getLogger(__name__)


def calculate_technical_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """Calcular indicadores técnicos con manejo inteligente de NaN"""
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
            df['macd'] = 0
            df['macd_signal'] = 0
            df['macd_hist'] = 0

        # Bollinger Bands
        bbands = ta.bbands(df['close'], length=20, std=2)
        if bbands is not None and not bbands.empty:
            df['bb_upper'] = bbands.iloc[:, 0]
            df['bb_middle'] = bbands.iloc[:, 1]
            df['bb_lower'] = bbands.iloc[:, 2]
        else:
            df['bb_upper'] = df['close']
            df['bb_middle'] = df['close']
            df['bb_lower'] = df['close']

        # Moving Averages
        df['ma_20'] = ta.sma(df['close'], length=20)
        df['ma_50'] = ta.sma(df['close'], length=50)

        # Momentum
        df['momentum_1m'] = df['close'].pct_change(min(30, len(df)-1))
        df['momentum_3m'] = df['close'].pct_change(min(90, len(df)-1))
        df['momentum_6m'] = df['close'].pct_change(min(180, len(df)-1))

        # Volume ratio
        volume_ma = df['volume'].rolling(30, min_periods=1).mean()
        df['volume_ratio'] = df['volume'] / volume_ma.replace(0, 1)

        # Volatility
        returns = df['close'].pct_change()
        df['volatility_30d'] = returns.rolling(30, min_periods=1).std()

        # Distance from high
        rolling_max = df['close'].rolling(min(180, len(df)), min_periods=1).max()
        df['distance_52w_high'] = (df['close'] - rolling_max) / rolling_max.replace(0, 1)

        # Price vs MA50
        df['price_vs_ma50'] = (df['close'] - df['ma_50']) / df['ma_50'].replace(0, 1)

        # Rellenar NaN iniciales
        momentum_cols = ['momentum_1m', 'momentum_3m', 'momentum_6m',
                        'distance_52w_high', 'price_vs_ma50', 'macd',
                        'macd_signal', 'macd_hist']
        df[momentum_cols] = df[momentum_cols].fillna(0)

        df['rsi'] = df['rsi'].fillna(50)

        mean_vol = df['volatility_30d'].mean()
        df['volatility_30d'] = df['volatility_30d'].fillna(
            mean_vol if not pd.isna(mean_vol) else 0.02
        )

        df['volume_ratio'] = df['volume_ratio'].fillna(1)

        ma_cols = ['ma_20', 'ma_50', 'bb_upper', 'bb_middle', 'bb_lower']
        for col in ma_cols:
            df[col] = df[col].bfill().fillna(df['close'])

    except Exception as e:
        logger.error(f"Error calculando indicadores: {str(e)}")
        for col in ['rsi', 'macd', 'macd_signal', 'macd_hist', 'bb_upper',
                    'bb_middle', 'bb_lower', 'ma_20', 'ma_50', 'momentum_1m',
                    'momentum_3m', 'momentum_6m', 'volume_ratio', 'volatility_30d',
                    'distance_52w_high', 'price_vs_ma50']:
            if col not in df.columns:
                df[col] = 0

    return df


def build_features(
    companies: List[Dict],
    historical_data: Dict[str, pd.DataFrame],
    macro_data: Dict
) -> pd.DataFrame:
    """
    Construir dataset completo de features - solo datos cuantitativos
    Las noticias ya NO entran al modelo, van al informe PDF solamente
    """
    logger.info("=" * 60)
    logger.info("FASE 3: FEATURE ENGINEERING (solo cuantitativo)")
    logger.info("=" * 60)

    all_data = []

    for i, company in enumerate(companies, 1):
        ticker = company['ticker']
        logger.info(f"  [{i}/{len(companies)}] Procesando {ticker}...")

        df = historical_data[ticker].copy()

        # Indicadores técnicos
        df = calculate_technical_indicators(df)

        # Macro
        for key, value in macro_data.items():
            df[f'macro_{key}'] = value

        # Metadata
        df['ticker'] = ticker
        df['precio_actual'] = company['precio']

        # Calcular targets
        close_series = df['close'].values
        df['target_2w'] = np.nan
        df['target_1m'] = np.nan
        df['target_6m'] = np.nan

        n = len(df)

        for j in range(n - 14):
            future_price = close_series[j + 14]
            current_price = close_series[j]
            df.loc[df.index[j], 'target_2w'] = (future_price - current_price) / current_price

        for j in range(n - 30):
            future_price = close_series[j + 30]
            current_price = close_series[j]
            df.loc[df.index[j], 'target_1m'] = (future_price - current_price) / current_price

        for j in range(n - 180):
            future_price = close_series[j + 180]
            current_price = close_series[j]
            df.loc[df.index[j], 'target_6m'] = (future_price - current_price) / current_price

        all_data.append(df)

    # Concatenar
    dataset = pd.concat(all_data, ignore_index=True)

    # Eliminar filas con NaN en features (no en targets)
    feature_cols = [col for col in dataset.columns
                   if not col.startswith('target_')
                   and col not in ['date', 'ticker']]

    before_count = len(dataset)
    dataset = dataset.dropna(subset=feature_cols, how='any')
    after_count = len(dataset)

    eliminated = before_count - after_count
    if eliminated > 0:
        logger.info(
            f"  Eliminadas {eliminated} filas con NaN en features "
            f"({eliminated/before_count*100:.1f}%)"
        )

    for horizon in ['2w', '1m', '6m']:
        target_col = f'target_{horizon}'
        valid_targets = dataset[target_col].notna().sum()
        logger.info(f"  Target {horizon}: {valid_targets} samples válidos")

    logger.info(f"[OK] Dataset: {len(dataset)} filas x {len(dataset.columns)} columnas")
    logger.info(f"[OK] Features totales: {len(feature_cols)}")
    logger.info("[OK] FASE 3 COMPLETADA")

    return dataset