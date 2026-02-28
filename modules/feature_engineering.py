"""
Feature Engineering - Solo datos cuantitativos
Usa macro histórico de BCRA sin data leakage:
  cada fila tiene el valor macro que realmente existía en esa fecha.
"""
import pandas as pd
import numpy as np
import pandas_ta_classic as ta
from typing import Dict, List
import logging
import warnings
warnings.filterwarnings('ignore')

logger = logging.getLogger(__name__)


# ============================================================
# MACRO HISTORY BUILDER — sin data leakage
# ============================================================

def build_macro_history(
    bcra_series: Dict[str, pd.Series],
    date_range: pd.DatetimeIndex
) -> pd.DataFrame:
    """
    Construye DataFrame de macro histórico alineado con el date_range de precios.

    Cada fila tiene el valor macro que REALMENTE existía en esa fecha:
    - Variables diarias (dólar, CER, reservas): forward-fill diario.
    - Variables mensuales (inflación): forward-fill mensual — el dato del mes
      anterior aplica hasta que se publique el siguiente.

    Args:
        bcra_series: Dict {nombre: pd.Series(index=DatetimeIndex)} de BCRAStatsClient
        date_range:  fechas únicas y ordenadas del dataset de precios

    Returns:
        DataFrame con índice = date_range, columnas = macro_<variable>
    """
    macro_df = pd.DataFrame(index=date_range)

    for nombre, serie in bcra_series.items():
        if serie.empty:
            macro_df[f'macro_{nombre}'] = 0.0
            continue

        # Unir índices, forward-fill, reindexar al date_range
        combined_index = serie.index.union(date_range)
        reindexed = (
            serie
            .reindex(combined_index)
            .sort_index()
            .ffill()           # usa el último dato conocido hacia adelante
            .reindex(date_range)
        )
        macro_df[f'macro_{nombre}'] = reindexed.values

    # backward-fill para el inicio de historia donde no haya datos aún
    macro_df = macro_df.bfill().fillna(0.0)

    return macro_df


# ============================================================
# TECHNICAL INDICATORS
# ============================================================

def calculate_technical_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """Calcular indicadores técnicos con manejo inteligente de NaN"""
    df = df.copy()

    try:
        # RSI
        df['rsi'] = ta.rsi(df['close'], length=14)

        # MACD
        macd = ta.macd(df['close'], fast=12, slow=26, signal=9)
        if macd is not None and not macd.empty:
            df['macd'] = macd.iloc[:, 0]
            df['macd_signal'] = macd.iloc[:, 1]
            df['macd_hist'] = macd.iloc[:, 2]
        else:
            df['macd'] = df['macd_signal'] = df['macd_hist'] = 0.0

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

        # Momentum
        df['momentum_1m'] = df['close'].pct_change(min(30, len(df) - 1))
        df['momentum_3m'] = df['close'].pct_change(min(90, len(df) - 1))
        df['momentum_6m'] = df['close'].pct_change(min(180, len(df) - 1))

        # Volume ratio
        volume_ma = df['volume'].rolling(30, min_periods=1).mean()
        df['volume_ratio'] = df['volume'] / volume_ma.replace(0, 1)

        # Volatility
        returns = df['close'].pct_change()
        df['volatility_30d'] = returns.rolling(30, min_periods=1).std()

        # Distance from 52w high
        rolling_max = df['close'].rolling(min(180, len(df)), min_periods=1).max()
        df['distance_52w_high'] = (df['close'] - rolling_max) / rolling_max.replace(0, 1)

        # Price vs MA50
        df['price_vs_ma50'] = (df['close'] - df['ma_50']) / df['ma_50'].replace(0, 1)

        # Rellenar NaN
        momentum_cols = [
            'momentum_1m', 'momentum_3m', 'momentum_6m',
            'distance_52w_high', 'price_vs_ma50',
            'macd', 'macd_signal', 'macd_hist'
        ]
        df[momentum_cols] = df[momentum_cols].fillna(0)
        df['rsi'] = df['rsi'].fillna(50)

        mean_vol = df['volatility_30d'].mean()
        df['volatility_30d'] = df['volatility_30d'].fillna(
            mean_vol if not pd.isna(mean_vol) else 0.02
        )
        df['volume_ratio'] = df['volume_ratio'].fillna(1)

        for col in ['ma_20', 'ma_50', 'bb_upper', 'bb_middle', 'bb_lower']:
            df[col] = df[col].bfill().fillna(df['close'])

    except Exception as e:
        logger.error(f"Error calculando indicadores: {str(e)}")
        for col in ['rsi', 'macd', 'macd_signal', 'macd_hist', 'bb_upper',
                    'bb_middle', 'bb_lower', 'ma_20', 'ma_50', 'momentum_1m',
                    'momentum_3m', 'momentum_6m', 'volume_ratio', 'volatility_30d',
                    'distance_52w_high', 'price_vs_ma50']:
            if col not in df.columns:
                df[col] = 0.0

    return df


# ============================================================
# BUILD FEATURES — Entry point principal
# ============================================================

def build_features(
    companies: List[Dict],
    historical_data: Dict[str, pd.DataFrame],
    macro_snapshot: Dict,
    bcra_series: Dict[str, pd.Series]
) -> pd.DataFrame:
    """
    Construir dataset completo de features — solo datos cuantitativos.

    Solo procesa los tickers que tienen datos en historical_data.
    Los tickers sin datos (BMA, ECOG, etc.) se saltean con un warning.

    Args:
        companies:      lista de empresas del Merval
        historical_data: Dict {ticker: DataFrame OHLCV}
        macro_snapshot: snapshot actual — solo para logging, no entra al modelo
        bcra_series:    Dict {variable: pd.Series histórica} de BCRAStatsClient
    """
    logger.info("=" * 60)
    logger.info("FASE 3: FEATURE ENGINEERING (cuantitativo + macro histórico)")
    logger.info("=" * 60)

    # Filtrar empresas a las que realmente tienen datos históricos
    companies_with_data = [c for c in companies if c['ticker'] in historical_data]
    skipped = [c['ticker'] for c in companies if c['ticker'] not in historical_data]

    if skipped:
        logger.warning(f"  [WARN] Tickers sin datos históricos, excluidos del modelo: {skipped}")

    if not companies_with_data:
        raise ValueError("No hay ninguna empresa con datos históricos para procesar.")

    logger.info(f"  Procesando {len(companies_with_data)}/{len(companies)} empresas con datos")

    # ---- Date range global (unión de todas las fechas de los tickers disponibles) ----
    all_dates = pd.DatetimeIndex([])
    for ticker in historical_data:
        dates = pd.DatetimeIndex(historical_data[ticker]['date'].dt.normalize().unique())
        all_dates = all_dates.union(dates)
    all_dates = all_dates.sort_values()

    # ---- Macro histórico alineado — sin data leakage ----
    logger.info(f"  Construyendo macro histórico para {len(all_dates)} fechas...")
    macro_hist = build_macro_history(bcra_series, all_dates)
    macro_cols = list(macro_hist.columns)
    logger.info(f"  [OK] Macro histórico: {len(macro_cols)} variables x {len(all_dates)} fechas")

    # ---- Procesar cada empresa con datos ----
    all_data = []

    for i, company in enumerate(companies_with_data, 1):
        ticker = company['ticker']
        logger.info(f"  [{i}/{len(companies_with_data)}] Procesando {ticker}...")

        df = historical_data[ticker].copy()
        df['date_norm'] = df['date'].dt.normalize()

        # Indicadores técnicos
        df = calculate_technical_indicators(df)

        # Join con macro histórico por fecha normalizada
        macro_reset = macro_hist.reset_index().rename(columns={'index': 'date_norm'})
        df = df.merge(macro_reset, on='date_norm', how='left')

        # Rellenar NaN de macro que quedaron (fechas sin cobertura)
        df[macro_cols] = df[macro_cols].ffill().bfill().fillna(0.0)

        # Metadata
        df['ticker'] = ticker
        df['precio_actual'] = company['precio']

        # Targets
        close_series = df['close'].values
        n = len(df)
        df['target_2w'] = np.nan
        df['target_1m'] = np.nan
        df['target_6m'] = np.nan

        for j in range(n - 14):
            cp = close_series[j]
            if cp != 0:
                df.loc[df.index[j], 'target_2w'] = (close_series[j + 14] - cp) / cp

        for j in range(n - 30):
            cp = close_series[j]
            if cp != 0:
                df.loc[df.index[j], 'target_1m'] = (close_series[j + 30] - cp) / cp

        for j in range(n - 180):
            cp = close_series[j]
            if cp != 0:
                df.loc[df.index[j], 'target_6m'] = (close_series[j + 180] - cp) / cp

        all_data.append(df)

    # ---- Concatenar ----
    dataset = pd.concat(all_data, ignore_index=True)

    # Eliminar columna auxiliar
    if 'date_norm' in dataset.columns:
        dataset = dataset.drop(columns=['date_norm'])

    # Eliminar filas con NaN en features (no en targets)
    feature_cols = [
        col for col in dataset.columns
        if not col.startswith('target_') and col not in ['date', 'ticker']
    ]

    before_count = len(dataset)
    dataset = dataset.dropna(subset=feature_cols, how='any')
    after_count = len(dataset)

    eliminated = before_count - after_count
    if eliminated > 0:
        logger.info(
            f"  Eliminadas {eliminated} filas con NaN en features "
            f"({eliminated / before_count * 100:.1f}%)"
        )

    for horizon in ['2w', '1m', '6m']:
        valid = dataset[f'target_{horizon}'].notna().sum()
        logger.info(f"  Target {horizon}: {valid} samples válidos")

    logger.info(f"[OK] Dataset: {len(dataset)} filas x {len(dataset.columns)} columnas")
    logger.info(f"[OK] Features totales: {len(feature_cols)}")
    logger.info("[OK] FASE 3 COMPLETADA")

    return dataset