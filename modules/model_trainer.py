"""
Model Trainer - Entrenamiento de modelos con XGBoost y Optuna
"""
import pandas as pd
import numpy as np
import xgboost as xgb
import optuna
from sklearn.model_selection import TimeSeriesSplit
from sklearn.metrics import mean_squared_error, mean_absolute_error
import logging
import pickle
import os
from typing import Dict, Tuple

logger = logging.getLogger(__name__)


class ModelTrainer:
    """Entrenador de modelos XGBoost con optimización Optuna"""
    
    def __init__(self, use_gpu: bool = False):
        self.use_gpu = use_gpu
        self.models = {}
        self.best_params = {}
        
    def prepare_data(self, dataset: pd.DataFrame, target_col: str):
        """Preparar datos para entrenamiento"""
        
        # Seleccionar features numéricas
        feature_cols = [col for col in dataset.columns 
                       if col not in ['ticker', 'nombre', 'date', 'target_2w', 'target_1m', 'target_6m']
                       and dataset[col].dtype in [np.float64, np.int64]]
        
        X = dataset[feature_cols].fillna(0)
        y = dataset[target_col].fillna(0)
        
        logger.info(f"Features: {len(feature_cols)}")
        logger.info(f"Muestras: {len(X)}")
        
        return X, y, feature_cols
    
    def optimize_hyperparameters(self, X: pd.DataFrame, y: pd.Series, 
                                n_trials: int = 20) -> Dict:
        """Optimizar hiperparámetros con Optuna"""
        
        logger.info(f"Optimizando hiperparametros (Optuna, {n_trials} trials)...")
        
        def objective(trial):
            params = {
                'objective': 'reg:squarederror',
                'tree_method': 'hist',
                'device': 'cuda' if self.use_gpu else 'cpu',
                'n_estimators': trial.suggest_int('n_estimators', 50, 200),
                'max_depth': trial.suggest_int('max_depth', 3, 8),
                'learning_rate': trial.suggest_float('learning_rate', 0.01, 0.2),
                'subsample': trial.suggest_float('subsample', 0.6, 1.0),
                'colsample_bytree': trial.suggest_float('colsample_bytree', 0.6, 1.0),
                'gamma': trial.suggest_float('gamma', 0, 1.0),
                'min_child_weight': trial.suggest_int('min_child_weight', 1, 7),
                'reg_alpha': trial.suggest_float('reg_alpha', 0, 1.0),
                'reg_lambda': trial.suggest_float('reg_lambda', 0, 2.0),
                'random_state': 42
            }
            
            # Cross-validation temporal
            tscv = TimeSeriesSplit(n_splits=3)
            scores = []
            
            for train_idx, val_idx in tscv.split(X):
                X_train, X_val = X.iloc[train_idx], X.iloc[val_idx]
                y_train, y_val = y.iloc[train_idx], y.iloc[val_idx]
                
                model = xgb.XGBRegressor(**params)
                model.fit(X_train, y_train, verbose=False)
                
                y_pred = model.predict(X_val)
                rmse = np.sqrt(mean_squared_error(y_val, y_pred))
                scores.append(rmse)
            
            return np.mean(scores)
        
        # Optimizar
        study = optuna.create_study(direction='minimize')
        study.optimize(objective, n_trials=n_trials, show_progress_bar=False)
        
        logger.info(f"Mejor RMSE: {study.best_value:.6f}")
        logger.info(f"Mejores parametros: {study.best_params}")
        
        # Construir params completos
        best_params = {
            'objective': 'reg:squarederror',
            'tree_method': 'hist',
            'device': 'cuda' if self.use_gpu else 'cpu',
            'random_state': 42,
            **study.best_params
        }
        
        return best_params
    
    def train_model(self, X: pd.DataFrame, y: pd.Series, 
                   params: Dict = None) -> xgb.XGBRegressor:
        """Entrenar modelo con parámetros dados"""
        
        if params is None:
            params = {
                'objective': 'reg:squarederror',
                'tree_method': 'hist',
                'device': 'cuda' if self.use_gpu else 'cpu',
                'n_estimators': 100,
                'max_depth': 5,
                'learning_rate': 0.1,
                'random_state': 42
            }
        
        model = xgb.XGBRegressor(**params)
        model.fit(X, y, verbose=False)
        
        return model
    
    def save_models(self, output_dir: str = 'models'):
        """Guardar modelos entrenados"""
        os.makedirs(output_dir, exist_ok=True)
        
        for horizon, model in self.models.items():
            filepath = os.path.join(output_dir, f'model_{horizon}.pkl')
            with open(filepath, 'wb') as f:
                pickle.dump(model, f)
            logger.info(f"Modelo {horizon} guardado en {filepath}")


def train_models(dataset: pd.DataFrame, retune: bool = False, 
                use_gpu: bool = False) -> Tuple[ModelTrainer, Dict]:
    """
    Entrenar modelos para todos los horizontes
    
    Args:
        dataset: DataFrame con features y targets
        retune: Si hacer re-tuning de hiperparámetros
        use_gpu: Si usar GPU
    
    Returns:
        (trainer, models_dict)
    """
    logger.info("="*60)
    logger.info("FASE 4: ENTRENAMIENTO DE MODELOS")
    logger.info("="*60)
    
    trainer = ModelTrainer(use_gpu=use_gpu)
    
    # Entrenar modelo para cada horizonte
    horizons = {'2w': 'target_2w', '1m': 'target_1m', '6m': 'target_6m'}
    
    for horizon, target_col in horizons.items():
        logger.info(f"\nEntrenando modelo para horizonte: {horizon}")
        
        # Preparar datos
        X, y, feature_cols = trainer.prepare_data(dataset, target_col)
        
        # Optimizar hiperparámetros si se solicita
        if retune:
            best_params = trainer.optimize_hyperparameters(X, y, n_trials=20)
            trainer.best_params[horizon] = best_params
        else:
            # Usar parámetros por defecto
            best_params = None
            logger.info("Usando hiperparametros por defecto (usa --retune para optimizar)")
        
        # Entrenar modelo final
        model = trainer.train_model(X, y, best_params)
        trainer.models[horizon] = model
        
        # Evaluar en training set
        y_pred = model.predict(X)
        rmse = np.sqrt(mean_squared_error(y, y_pred))
        mae = mean_absolute_error(y, y_pred)
        
        logger.info(f"  RMSE: {rmse:.6f}")
        logger.info(f"  MAE: {mae:.6f}")
    
    logger.info("\nFASE 4 COMPLETADA")
    logger.info(f"Modelos entrenados: {list(trainer.models.keys())}")
    
    return trainer, trainer.models