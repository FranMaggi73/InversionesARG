"""
Outlier Handler - Detección y marcado de outliers
Implementación COMPLETA
"""
import pandas as pd
import numpy as np
from scipy import stats
import logging

logger = logging.getLogger(__name__)


def detect_outliers(dataset: pd.DataFrame, threshold: float = 3.0) -> pd.DataFrame:
    """
    Detectar outliers usando z-score de retornos
    
    Añade 3 features:
    - is_outlier: 1 si es outlier, 0 si no
    - days_since_outlier: días desde último outlier
    - outlier_magnitude: magnitud del retorno si es outlier
    
    Args:
        dataset: DataFrame con datos
        threshold: Threshold de desviaciones estándar (default 3.0)
    
    Returns:
        DataFrame con features de outliers añadidos
    """
    logger.info("Detectando outliers...")
    
    df = dataset.copy()
    
    # Asegurar orden correcto
    df = df.sort_values(['ticker', 'date'])
    
    # Calcular retornos diarios
    df['daily_return'] = df.groupby('ticker')['close'].pct_change()
    
    # Z-score por ticker (normalizar por empresa)
    def calculate_zscore(group):
        returns = group['daily_return'].dropna()
        if len(returns) < 30:  # Mínimo de datos
            return pd.Series(0, index=group.index)
        
        mean = returns.mean()
        std = returns.std()
        
        if std == 0 or np.isnan(std):
            return pd.Series(0, index=group.index)
        
        zscore = (group['daily_return'] - mean) / std
        return zscore.fillna(0)
    
    df['return_zscore'] = df.groupby('ticker').apply(calculate_zscore).reset_index(level=0, drop=True)
    
    # Marcar outliers (|z| > threshold)
    df['is_outlier'] = (df['return_zscore'].abs() > threshold).astype(int)
    
    # Magnitud del outlier
    df['outlier_magnitude'] = df.apply(
        lambda row: abs(row['daily_return']) if row['is_outlier'] else 0,
        axis=1
    )
    
    # Días desde último outlier
    def days_since_last_outlier(group):
        outlier_dates = group[group['is_outlier'] == 1]['date'].values
        
        days_since = []
        for date in group['date']:
            past_outliers = outlier_dates[outlier_dates < date]
            if len(past_outliers) == 0:
                days_since.append(999)  # Nunca hubo outlier
            else:
                last_outlier = past_outliers[-1]
                days = (date - last_outlier).days if hasattr(date - last_outlier, 'days') else 999
                days_since.append(days)
        
        return pd.Series(days_since, index=group.index)
    
    df['days_since_outlier'] = df.groupby('ticker').apply(days_since_last_outlier).reset_index(level=0, drop=True)
    
    # Estadísticas
    total_outliers = df['is_outlier'].sum()
    outlier_pct = total_outliers / len(df) * 100
    
    logger.info(f"✓ Outliers detectados: {total_outliers} ({outlier_pct:.2f}% de datos)")
    
    # Limpiar columnas temporales
    df = df.drop(['daily_return', 'return_zscore'], axis=1)
    
    return df


def remove_extreme_outliers(
    dataset: pd.DataFrame,
    percentile: float = 99.5
) -> pd.DataFrame:
    """
    OPCIONAL: Remover outliers extremos (no usado por default)
    
    Elimina filas con retornos en el percentil superior
    """
    logger.info(f"Removiendo outliers extremos (>{percentile}th percentile)...")
    
    df = dataset.copy()
    
    # Calcular retornos absolutos
    df['abs_return'] = df.groupby('ticker')['close'].pct_change().abs()
    
    # Threshold basado en percentil
    threshold_value = df['abs_return'].quantile(percentile / 100)
    
    before_count = len(df)
    df = df[df['abs_return'] <= threshold_value]
    after_count = len(df)
    
    removed = before_count - after_count
    logger.info(f"  Removidas {removed} filas ({removed/before_count*100:.2f}%)")
    
    df = df.drop('abs_return', axis=1)
    
    return df


if __name__ == "__main__":
    import logging
    logging.basicConfig(level=logging.INFO)
    
    # Test
    dates = pd.date_range('2023-01-01', periods=180)
    
    # Generar datos con algunos outliers
    prices = 100 * np.cumprod(1 + np.random.randn(180) * 0.02)
    prices[50] *= 1.15  # Outlier +15%
    prices[100] *= 0.85  # Outlier -15%
    
    df_test = pd.DataFrame({
        'date': dates,
        'ticker': 'TEST',
        'close': prices,
        'open': prices * 0.99,
        'high': prices * 1.01,
        'low': prices * 0.98,
        'volume': np.random.randint(1000, 10000, 180)
    })
    
    result = detect_outliers(df_test)
    
    print(f"\n✓ Outliers detectados: {result['is_outlier'].sum()}")
    print(f"✓ Nuevas features: is_outlier, days_since_outlier, outlier_magnitude")
    
    # Mostrar outliers
    outliers = result[result['is_outlier'] == 1][['date', 'close', 'outlier_magnitude']]
    if not outliers.empty:
        print(f"\nOutliers encontrados:")
        print(outliers)
