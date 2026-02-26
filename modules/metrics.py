"""
Metrics - Evaluación de modelos y generación de predicciones
"""
import pandas as pd
import numpy as np
from sklearn.metrics import mean_squared_error, mean_absolute_error, r2_score
import logging
from typing import Dict, Tuple

logger = logging.getLogger(__name__)


def calculate_metrics(models: Dict, dataset: pd.DataFrame) -> Dict:
    """
    Calcular métricas de performance de los modelos
    
    Args:
        models: Dict de modelos entrenados {horizon: model}
        dataset: DataFrame con features y targets
    
    Returns:
        Dict con métricas por horizonte
    """
    logger.info("Calculando metricas de modelos...")
    
    metrics = {}
    horizons = {'2w': 'target_2w', '1m': 'target_1m', '6m': 'target_6m'}
    
    for horizon, target_col in horizons.items():
        if horizon not in models:
            continue
        
        model = models[horizon]
        
        # Preparar datos
        feature_cols = [col for col in dataset.columns 
                       if col not in ['ticker', 'nombre', 'date', 'target_2w', 'target_1m', 'target_6m']
                       and dataset[col].dtype in [np.float64, np.int64]]
        
        X = dataset[feature_cols].fillna(0)
        y_true = dataset[target_col].fillna(0)
        
        # Predecir
        y_pred = model.predict(X)
        
        # Calcular métricas
        rmse = np.sqrt(mean_squared_error(y_true, y_pred))
        mae = mean_absolute_error(y_true, y_pred)
        r2 = r2_score(y_true, y_pred)
        
        # Accuracy direccional
        direction_true = np.sign(y_true)
        direction_pred = np.sign(y_pred)
        direction_acc = np.mean(direction_true == direction_pred)
        
        metrics[horizon] = {
            'rmse': float(rmse),
            'mae': float(mae),
            'r2': float(r2),
            'direction_accuracy': float(direction_acc),
            'n_samples': len(y_true)
        }
        
        logger.info(f"{horizon}: RMSE={rmse:.6f}, MAE={mae:.6f}, R2={r2:.4f}, Dir Acc={direction_acc:.2%}")
    
    return metrics


def evaluate_and_predict(dataset: pd.DataFrame, trainer, 
                        companies: list) -> Tuple[Dict, pd.DataFrame]:
    """
    Evaluar modelos y generar predicciones para empresas
    
    Args:
        dataset: DataFrame con features
        trainer: ModelTrainer con modelos entrenados
        companies: Lista de empresas
    
    Returns:
        (metrics, predictions_df)
    """
    logger.info("="*60)
    logger.info("FASE 5: EVALUACION Y PREDICCION")
    logger.info("="*60)
    
    # Calcular métricas
    metrics = calculate_metrics(trainer.models, dataset)
    
    # Generar predicciones para última observación de cada empresa
    logger.info("\nGenerando predicciones para cada empresa...")
    
    predictions = []
    
    for company in companies:
        ticker = company['ticker']
        
        # Filtrar datos de esta empresa
        company_data = dataset[dataset['ticker'] == ticker]
        
        if len(company_data) == 0:
            logger.warning(f"{ticker}: sin datos para predecir")
            continue
        
        # Usar última fila (más reciente)
        latest_data = company_data.iloc[-1:]
        
        # Preparar features
        feature_cols = [col for col in dataset.columns 
                       if col not in ['ticker', 'nombre', 'date', 'target_2w', 'target_1m', 'target_6m']
                       and dataset[col].dtype in [np.float64, np.int64]]
        
        X = latest_data[feature_cols].fillna(0)
        
        # Predecir para cada horizonte
        pred_row = {
            'ticker': ticker,
            'nombre': company['nombre'],
            'precio_actual': float(latest_data['close'].iloc[0])
        }
        
        for horizon in ['2w', '1m', '6m']:
            if horizon in trainer.models:
                model = trainer.models[horizon]
                pred = model.predict(X)[0]
                pred_row[f'pred_{horizon}'] = float(pred)
                
                # Calcular precio objetivo
                target_price = pred_row['precio_actual'] * (1 + pred)
                pred_row[f'target_price_{horizon}'] = float(target_price)
                
                # Probabilidad alcista/bajista (simplificado)
                if pred > 0.02:
                    pred_row[f'outlook_{horizon}'] = 'alcista'
                    pred_row[f'prob_{horizon}'] = min(0.5 + pred * 5, 0.95)
                elif pred < -0.01:
                    pred_row[f'outlook_{horizon}'] = 'bajista'
                    pred_row[f'prob_{horizon}'] = min(0.5 - pred * 5, 0.95)
                else:
                    pred_row[f'outlook_{horizon}'] = 'neutral'
                    pred_row[f'prob_{horizon}'] = 0.5
        
        predictions.append(pred_row)
    
    # Convertir a DataFrame
    predictions_df = pd.DataFrame(predictions)
    
    # Ordenar por predicción 2w descendente
    predictions_df = predictions_df.sort_values('pred_2w', ascending=False)
    
    logger.info(f"\nPredicciones generadas para {len(predictions_df)} empresas")
    logger.info(f"Top 3 oportunidades (2 semanas):")
    for i, row in predictions_df.head(3).iterrows():
        logger.info(f"  {row['ticker']}: {row['pred_2w']*100:+.2f}% - {row['outlook_2w']}")
    
    logger.info("\nFASE 5 COMPLETADA")
    
    return metrics, predictions_df