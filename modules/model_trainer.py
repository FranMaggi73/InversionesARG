"""
Model Trainer - XGBoost con Optuna hyperparameter tuning
Implementación COMPLETA (con filtrado de columnas no numéricas)
"""
import xgboost as xgb
import optuna
from sklearn.model_selection import TimeSeriesSplit
from sklearn.metrics import mean_squared_error
import pandas as pd
import numpy as np
from typing import Dict, Tuple, List
import logging
import warnings
warnings.filterwarnings('ignore')

logger = logging.getLogger(__name__)


class ModelTrainer:
    """Entrenador de modelos con Optuna"""
    
    def __init__(self, n_trials: int = 50, use_gpu: bool = True):
        self.n_trials = n_trials
        self.device = 'cuda' if use_gpu else 'cpu'
        self.best_params: Dict[str, Dict] = {}
        self.models: Dict[str, xgb.XGBRegressor] = {}
    
    def _prepare_data(
        self,
        dataset: pd.DataFrame,
        horizon: str
    ) -> Tuple[pd.DataFrame, pd.Series]:
        """
        Preparar datos para training
        
        Returns:
            X: Features (solo numéricas)
            y: Target
        """
        # Columnas de features (excluir targets, metadata)
        exclude_cols = ['date', 'ticker', 'target_2w', 'target_1m', 'target_6m']
        feature_cols = [col for col in dataset.columns if col not in exclude_cols]
        
        # Filtrar filas con target válido
        target_col = f'target_{horizon}'
        mask = dataset[target_col].notna()
        
        X = dataset.loc[mask, feature_cols].copy()
        y = dataset.loc[mask, target_col].copy()
        
        # CRÍTICO: Eliminar columnas no numéricas (strings, fechas, etc.)
        # XGBoost solo acepta int, float, bool o category
        non_numeric_cols = X.select_dtypes(include=['object', 'datetime']).columns.tolist()
        
        if non_numeric_cols:
            logger.warning(f"  Eliminando {len(non_numeric_cols)} columnas no numéricas: {non_numeric_cols}")
            X = X.drop(columns=non_numeric_cols)
        
        # Fill NaN en features con 0
        X = X.fillna(0)
        
        # Reemplazar inf con valores grandes
        X = X.replace([np.inf, -np.inf], [1e6, -1e6])
        
        # Asegurar que todo es numérico
        X = X.select_dtypes(include=[np.number])
        
        return X, y
    
    def _objective(
        self,
        trial: optuna.Trial,
        X: pd.DataFrame,
        y: pd.Series,
        horizon: str
    ) -> float:
        """
        Función objetivo para Optuna
        
        Returns:
            Score combinado (menor es mejor)
        """
        # Sugerir hiperparámetros
        params = {
            'n_estimators': trial.suggest_int('n_estimators', 50, 300),
            'max_depth': trial.suggest_int('max_depth', 2, 6),
            'learning_rate': trial.suggest_float('learning_rate', 0.01, 0.2, log=True),
            'subsample': trial.suggest_float('subsample', 0.6, 1.0),
            'colsample_bytree': trial.suggest_float('colsample_bytree', 0.6, 1.0),
            'gamma': trial.suggest_float('gamma', 0, 1.0),
            'min_child_weight': trial.suggest_int('min_child_weight', 1, 7),
            'reg_alpha': trial.suggest_float('reg_alpha', 0, 1.0),
            'reg_lambda': trial.suggest_float('reg_lambda', 0, 2.0),
            'objective': 'reg:squarederror',
            'tree_method': 'hist',
            'device': self.device,
            'random_state': 42
        }
        
        # Time Series Cross-Validation
        tscv = TimeSeriesSplit(n_splits=5)
        
        rmse_scores = []
        direction_scores = []
        
        for train_idx, val_idx in tscv.split(X):
            X_train, X_val = X.iloc[train_idx], X.iloc[val_idx]
            y_train, y_val = y.iloc[train_idx], y.iloc[val_idx]
            
            # Entrenar modelo
            model = xgb.XGBRegressor(**params)
            model.fit(X_train, y_train, verbose=False)
            
            # Predicciones
            y_pred = model.predict(X_val)
            
            # RMSE
            rmse = np.sqrt(mean_squared_error(y_val, y_pred))
            rmse_scores.append(rmse)
            
            # Direction accuracy
            direction_correct = ((y_val > 0) == (y_pred > 0)).sum()
            direction_acc = direction_correct / len(y_val)
            direction_scores.append(direction_acc)
        
        # Score combinado: 60% RMSE + 40% (1 - direction_accuracy)
        avg_rmse = np.mean(rmse_scores)
        avg_direction = np.mean(direction_scores)
        
        combined_score = 0.6 * avg_rmse + 0.4 * (1 - avg_direction)
        
        # Convertir explícitamente a float nativo de Python
        return float(combined_score)
    
    def optimize_hyperparameters(
        self,
        X: pd.DataFrame,
        y: pd.Series,
        horizon: str
    ) -> Dict:
        """
        Optimizar hiperparámetros con Optuna
        
        Returns:
            Mejores hiperparámetros encontrados
        """
        logger.info(f"  Optimizando hiperparámetros para {horizon}...")
        logger.info(f"    Trials: {self.n_trials} | Device: {self.device}")
        
        # Crear estudio Optuna
        study = optuna.create_study(
            direction='minimize',
            sampler=optuna.samplers.TPESampler(seed=42)
        )
        
        # Optimizar
        study.optimize(
            lambda trial: self._objective(trial, X, y, horizon),
            n_trials=self.n_trials,
            show_progress_bar=False,
            n_jobs=1  # XGBoost ya usa paralelización
        )
        
        best_params = study.best_params
        best_score = study.best_value
        
        logger.info(f"    ✓ Best score: {best_score:.4f}")
        logger.info(f"    ✓ Best params: n_est={best_params['n_estimators']}, "
                   f"depth={best_params['max_depth']}, lr={best_params['learning_rate']:.3f}")
        
        return best_params
    
    def train_final_model(
        self,
        X: pd.DataFrame,
        y: pd.Series,
        params: Dict
    ) -> xgb.XGBRegressor:
        """
        Entrenar modelo final con mejores parámetros
        """
        # Agregar parámetros fijos
        final_params = {
            **params,
            'objective': 'reg:squarederror',
            'tree_method': 'hist',
            'device': self.device,
            'random_state': 42
        }
        
        model = xgb.XGBRegressor(**final_params)
        model.fit(X, y, verbose=False)
        
        return model


def train_models(
    dataset: pd.DataFrame,
    n_trials: int = 50,
    use_gpu: bool = True
) -> Tuple[Dict[str, xgb.XGBRegressor], Dict[str, Dict]]:
    """
    Entrenar modelos para todos los horizontes
    
    Returns:
        models: Dict {horizon: model}
        best_params: Dict {horizon: params}
    """
    logger.info("=" * 60)
    logger.info("FASE 4: ENTRENAMIENTO DE MODELOS")
    logger.info("=" * 60)
    
    trainer = ModelTrainer(n_trials=n_trials, use_gpu=use_gpu)
    
    models = {}
    best_params = {}
    
    for horizon in ['2w', '1m', '6m']:
        logger.info(f"\nEntrenando modelo {horizon}...")
        
        # Preparar datos
        X, y = trainer._prepare_data(dataset, horizon)
        logger.info(f"  Samples: {len(X)} | Features: {len(X.columns)}")
        
        # Skip si no hay datos suficientes
        if len(X) == 0:
            logger.warning(f"  ⚠️  Sin datos para {horizon}, saltando...")
            continue
        
        # Optimizar hiperparámetros
        params = trainer.optimize_hyperparameters(X, y, horizon)
        best_params[horizon] = params
        
        # Entrenar modelo final
        logger.info(f"  Entrenando modelo final...")
        model = trainer.train_final_model(X, y, params)
        models[horizon] = model
        
        logger.info(f"  ✓ Modelo {horizon} entrenado")
    
    logger.info("\n✓ FASE 4 COMPLETADA")
    return models, best_params


def make_predictions(
    models: Dict[str, xgb.XGBRegressor],
    dataset: pd.DataFrame,
    companies: List[Dict]
) -> Dict[str, Dict]:
    """
    Generar predicciones para todas las empresas
    
    Returns:
        Dict {ticker: {horizon: {pred, prob_up, prob_down, rangos}}}
    """
    logger.info("Generando predicciones...")
    
    # Preparar features (excluir targets y metadata)
    exclude_cols = ['date', 'ticker', 'target_2w', 'target_1m', 'target_6m']
    feature_cols = [col for col in dataset.columns if col not in exclude_cols]
    
    # Filtrar columnas no numéricas
    numeric_cols = dataset[feature_cols].select_dtypes(include=[np.number]).columns.tolist()
    
    predictions = {}
    
    for company in companies:
        ticker = company['ticker']
        
        # Última fila (estado actual)
        company_data = dataset[dataset['ticker'] == ticker].tail(1)
        
        if len(company_data) == 0:
            logger.warning(f"  Sin datos para {ticker}")
            continue
        
        X = company_data[numeric_cols].fillna(0)
        X = X.replace([np.inf, -np.inf], [1e6, -1e6])
        
        preds = {}
        for horizon in ['2w', '1m', '6m']:
            # Skip si el modelo no existe
            if horizon not in models:
                continue
            
            pred_array = models[horizon].predict(X)
            pred = float(pred_array[0])  # Convertir a float nativo
            
            # Probabilidades simplificadas
            if pred > 0:
                prob_up = min(0.55 + pred * 3, 0.95)  # Max 95%
            else:
                prob_up = max(0.45 + pred * 3, 0.05)  # Min 5%
            
            prob_down = 1 - prob_up
            
            # Rangos (optimista/pesimista)
            volatility_factor = 1.5
            rango_optimista = pred * volatility_factor
            rango_pesimista = pred / volatility_factor
            
            preds[horizon] = {
                'return_pred': pred * 100,  # En porcentaje
                'prob_alcista': prob_up,
                'prob_bajista': prob_down,
                'rango_optimista': rango_optimista * 100,
                'rango_pesimista': rango_pesimista * 100
            }
        
        predictions[ticker] = preds
    
    logger.info(f"✓ Predicciones: {len(predictions)} empresas")
    return predictions


if __name__ == "__main__":
    import logging
    logging.basicConfig(level=logging.INFO)
    
    print("Test de model_trainer...")
    print("Para test completo, usar desde predictor.py")