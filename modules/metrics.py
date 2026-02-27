"""
Metrics - Sistema completo de métricas
Implementación COMPLETA

Nota sobre MAPE: se calcula internamente pero NO se usa en el log principal
ni en el informe, porque predecimos *retornos* (valores cercanos a 0) donde
el MAPE explota matemáticamente (ej: predecir 0.04 cuando real es 0.01 → 300% error).
Se usa MAE en puntos porcentuales (pp) como métrica de magnitud de error.
"""
from sklearn.metrics import mean_squared_error, mean_absolute_error
import xgboost as xgb
import pandas as pd
import numpy as np
from numpy.typing import NDArray
from typing import Dict, Any
import logging

logger = logging.getLogger(__name__)


def calculate_regression_metrics(
    y_true: NDArray[np.floating[Any]],
    y_pred: NDArray[np.floating[Any]]
) -> Dict[str, float]:
    """
    Calcular métricas de regresión

    Returns:
        Dict con RMSE, MAE (en puntos porcentuales), MAPE (solo referencia interna)
    """
    # RMSE
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))

    # MAE — se convierte a pp multiplicando por 100
    mae = float(mean_absolute_error(y_true, y_pred))

    # MAPE — solo para referencia interna, no usar con retornos pequeños
    mask = y_true != 0
    if mask.sum() > 0:
        mape = float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100)
    else:
        mape = float('nan')

    return {
        'rmse': rmse,
        'mae': mae,       # en fracción (ej: 0.05 = 5pp)
        'mape': mape      # solo referencia interna — no usar en informes
    }


def calculate_direction_metrics(
    y_true: NDArray[np.floating[Any]],
    y_pred: NDArray[np.floating[Any]]
) -> Dict[str, float]:
    """
    Calcular métricas de direccionalidad

    Returns:
        Dict con accuracy, precision, recall, F1
    """
    # Convertir a clases binarias (sube=1, baja=0)
    y_true_binary = (y_true > 0).astype(int)
    y_pred_binary = (y_pred > 0).astype(int)

    # Accuracy
    accuracy = float((y_true_binary == y_pred_binary).sum() / len(y_true) * 100)

    # Precision alcista
    pred_up = y_pred_binary == 1
    if pred_up.sum() > 0:
        precision_up = float((y_true_binary[pred_up] == 1).sum() / pred_up.sum() * 100)
    else:
        precision_up = 0.0

    # Recall alcista
    true_up = y_true_binary == 1
    if true_up.sum() > 0:
        recall_up = float((y_pred_binary[true_up] == 1).sum() / true_up.sum() * 100)
    else:
        recall_up = 0.0

    # F1-score alcista
    if precision_up + recall_up > 0:
        f1_up = float(2 * (precision_up * recall_up) / (precision_up + recall_up))
    else:
        f1_up = 0.0

    # Precision bajista
    pred_down = y_pred_binary == 0
    if pred_down.sum() > 0:
        precision_down = float((y_true_binary[pred_down] == 0).sum() / pred_down.sum() * 100)
    else:
        precision_down = 0.0

    # Recall bajista
    true_down = y_true_binary == 0
    if true_down.sum() > 0:
        recall_down = float((y_pred_binary[true_down] == 0).sum() / true_down.sum() * 100)
    else:
        recall_down = 0.0

    # F1-score bajista
    if precision_down + recall_down > 0:
        f1_down = float(2 * (precision_down * recall_down) / (precision_down + recall_down))
    else:
        f1_down = 0.0

    return {
        'accuracy': accuracy,
        'precision_alcista': precision_up,
        'recall_alcista': recall_up,
        'f1_alcista': f1_up,
        'precision_bajista': precision_down,
        'recall_bajista': recall_down,
        'f1_bajista': f1_down
    }


def calculate_trading_metrics(
    y_true: NDArray[np.floating[Any]],
    y_pred: NDArray[np.floating[Any]],
    risk_free_rate: float = 0.0
) -> Dict[str, float]:
    """
    Calcular métricas de trading simulado

    Returns:
        Dict con Sharpe, max_drawdown, win_rate
    """
    # Estrategia simple: invertir según dirección predicha
    strategy_returns = np.where(y_pred > 0, y_true, -y_true)

    # Retorno acumulado
    cumulative_return = float(np.prod(1 + strategy_returns) - 1)

    # Sharpe ratio
    if len(strategy_returns) > 1:
        avg_return = np.mean(strategy_returns)
        std_return = np.std(strategy_returns)
        if std_return > 0:
            sharpe = float((avg_return - risk_free_rate) / std_return * np.sqrt(252))
        else:
            sharpe = 0.0
    else:
        sharpe = 0.0

    # Max drawdown
    cumulative = np.cumprod(1 + strategy_returns)
    running_max = np.maximum.accumulate(cumulative)
    drawdown = (cumulative - running_max) / running_max
    max_drawdown = float(np.min(drawdown) * 100)

    # Win rate
    wins = (strategy_returns > 0).sum()
    win_rate = float(wins / len(strategy_returns) * 100 if len(strategy_returns) > 0 else 0)

    return {
        'cumulative_return': cumulative_return * 100,
        'sharpe_ratio': sharpe,
        'max_drawdown': max_drawdown,
        'win_rate': win_rate
    }


def calculate_metrics(
    models: Dict[str, xgb.XGBRegressor],
    dataset: pd.DataFrame
) -> Dict[str, Dict[str, Any]]:
    """
    Calcular todas las métricas para cada horizonte

    Returns:
        Dict {horizon: {todas_las_metricas}}
    """
    logger.info("Calculando métricas de performance...")

    # Preparar features (excluir targets, metadata, y columnas no numéricas)
    exclude_cols = [
        'date', 'ticker',
        'target_2w', 'target_1m', 'target_6m',
        'macro_fecha',  # CRÍTICO: Excluir columnas string
        'fecha'
    ]
    feature_cols = [col for col in dataset.columns if col not in exclude_cols]

    # CRÍTICO: Filtrar solo columnas numéricas
    numeric_cols = dataset[feature_cols].select_dtypes(include=[np.number]).columns.tolist()

    all_metrics: Dict[str, Dict[str, Any]] = {}

    for horizon in ['2w', '1m', '6m']:
        # Skip si el modelo no existe
        if horizon not in models:
            logger.warning(f"  Modelo {horizon} no disponible, saltando métricas...")
            continue

        target_col = f'target_{horizon}'

        # Filtrar datos válidos
        mask = dataset[target_col].notna()
        X = dataset.loc[mask, numeric_cols].fillna(0)
        X = X.replace([np.inf, -np.inf], [1e6, -1e6])

        # Convertir explícitamente a numpy array
        y_true_series = dataset.loc[mask, target_col]
        y_true = np.asarray(y_true_series, dtype=np.float64)

        # Skip si no hay datos
        if len(X) == 0:
            logger.warning(f"  Sin datos válidos para {horizon}, saltando métricas...")
            continue

        # Predicciones
        y_pred_array = models[horizon].predict(X)
        y_pred = np.asarray(y_pred_array, dtype=np.float64)

        # Calcular todas las métricas
        metrics: Dict[str, Any] = {}

        # Regresión
        reg_metrics = calculate_regression_metrics(y_true, y_pred)
        metrics.update(reg_metrics)

        # Direccionalidad
        dir_metrics = calculate_direction_metrics(y_true, y_pred)
        metrics.update(dir_metrics)

        # Trading
        trade_metrics = calculate_trading_metrics(y_true, y_pred)
        metrics.update(trade_metrics)

        # Metadata
        metrics['n_samples'] = len(y_true)

        all_metrics[horizon] = metrics

        # Log principal: Accuracy + MAE en puntos porcentuales + Sharpe
        # MAPE omitido del log porque produce valores > 100% con retornos pequeños
        logger.info(
            f"  {horizon}: "
            f"Accuracy={metrics['accuracy']:.1f}% | "
            f"MAE={metrics['mae']*100:.2f}pp | "
            f"Sharpe={metrics['sharpe_ratio']:.2f}"
        )

    return all_metrics


if __name__ == "__main__":
    import logging
    logging.basicConfig(level=logging.INFO)

    # Test
    y_true_test = np.array([0.05, -0.03, 0.08, -0.02, 0.04] * 20, dtype=np.float64)
    y_pred_test = y_true_test + np.random.randn(100) * 0.02

    reg = calculate_regression_metrics(y_true_test, y_pred_test)
    dir_m = calculate_direction_metrics(y_true_test, y_pred_test)
    trade = calculate_trading_metrics(y_true_test, y_pred_test)

    print("\n✓ Métricas de regresión:")
    print(f"  RMSE: {reg['rmse']:.4f}")
    print(f"  MAE: {reg['mae']*100:.2f}pp")

    print("\n✓ Métricas de direccionalidad:")
    print(f"  Accuracy: {dir_m['accuracy']:.1f}%")
    print(f"  Precision alcista: {dir_m['precision_alcista']:.1f}%")
    print(f"  F1 alcista: {dir_m['f1_alcista']:.1f}%")

    print("\n✓ Métricas de trading:")
    print(f"  Sharpe: {trade['sharpe_ratio']:.2f}")
    print(f"  Win rate: {trade['win_rate']:.1f}%")