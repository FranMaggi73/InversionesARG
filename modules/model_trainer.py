"""
Model Trainer - XGBoost con Optuna hyperparameter tuning

Esquema de evaluación (anidado):
  1. El tramo final de fechas (EvaluationConfig.FRACCION_TEST) se reserva como test.
  2. Optuna elige hiperparámetros solo con fechas anteriores, purgadas.
  3. El test se recorre en bloques; en cada uno se reentrena con lo ya conocido y
     se predice hacia adelante. Esas son las únicas predicciones que se miden.
  4. El modelo final usa esos mismos hiperparámetros y todos los datos.
Si la historia no alcanza, el horizonte queda "no evaluable" y no se predice.
"""
import xgboost as xgb
import optuna
from sklearn.metrics import mean_squared_error
import pandas as pd
import numpy as np
from typing import Dict, Tuple, List, Optional
import logging
import warnings

from config import DataConfig, EvaluationConfig, ModelConfig
from modules.metrics import tiene_senal
from modules.walk_forward import Bloque, NoEvaluable, datos_del_plazo, dividir_por_fecha

warnings.filterwarnings('ignore')

logger = logging.getLogger(__name__)


def preparar_features(dataset: pd.DataFrame) -> pd.DataFrame:
    """Matriz de features: numéricas, sin targets ni metadata, sin NaN ni inf."""
    columnas = [
        c for c in dataset.columns
        if not c.startswith('target_') and c not in ('date', 'ticker', 'vol_rango')
    ]
    X = dataset[columnas].select_dtypes(include=[np.number])
    return X.fillna(0).replace([np.inf, -np.inf], [1e6, -1e6])


# ===== Rangos =====
# No usan la predicción del modelo: parten de cuánto se mueve cada empresa por día y de cuántas
# veces ese movimiento se alejó el precio en la historia ya conocida de todo el panel.
# Cómo se eligió y cuánto acierta: investigacion/RESULTADOS.md.
CUANTILES_RANGO = (0.1, 0.9)


def calibrar(retornos: pd.Series, vol: pd.Series, horizonte: int) -> Tuple[float, float]:
    """Cuantiles del retorno medido en volatilidades de la propia empresa."""
    z = np.log1p(retornos) / (vol * np.sqrt(horizonte))
    z = z.replace([np.inf, -np.inf], np.nan).dropna()
    if z.empty:
        raise ValueError("no hay historia para calibrar el rango")
    return tuple(float(q) for q in np.quantile(z, CUANTILES_RANGO))


def rango(vol, horizonte: int, cuantiles: Tuple[float, float]):
    """(pesimista, optimista) como fracción del precio de hoy."""
    escala = vol * np.sqrt(horizonte)
    return np.expm1(cuantiles[0] * escala), np.expm1(cuantiles[1] * escala)


class ModelTrainer:
    """Entrenador de modelos con Optuna"""
    
    def __init__(self, n_trials: int = 50, use_gpu: bool = True):
        self.n_trials = n_trials
        self.device = 'cuda' if use_gpu else 'cpu'
        self.best_params: Dict[str, Dict] = {}
        self.models: Dict[str, xgb.XGBRegressor] = {}
    
    def _objective(
        self,
        trial: optuna.Trial,
        X: pd.DataFrame,
        y: pd.Series,
        bloques: List[Bloque]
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
        
        rmse_scores = []
        direction_scores = []
        
        # Validación walk-forward por fecha, con purga
        for bloque in bloques:
            X_train, X_val = X[bloque.train], X[bloque.test]
            y_train, y_val = y[bloque.train], y[bloque.test]
            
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
        horizon: str,
        bloques: List[Bloque]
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
            lambda trial: self._objective(trial, X, y, bloques),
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


def evaluar_y_entrenar(
    trainer: ModelTrainer,
    dataset: pd.DataFrame,
    horizon: str
) -> Tuple[xgb.XGBRegressor, Dict, pd.DataFrame]:
    """
    Evalúa un horizonte fuera de muestra y entrena el modelo final.

    Returns:
        modelo final, hiperparámetros, predicciones OOS
        [date, ticker, y_true, y_pred, pesimista, optimista]

    Raises:
        NoEvaluable: si la historia no alcanza
    """
    cfg = EvaluationConfig
    h = DataConfig.HORIZONS[horizon]
    datos = dataset[dataset[f'target_{horizon}'].notna()]
    fechas = datos['date']
    fin_etiqueta = datos[f'target_fin_{horizon}']

    n_periodos = int(fechas.dt.normalize().nunique() * cfg.FRACCION_TEST) // h
    if n_periodos < cfg.MIN_PERIODOS_TEST:
        raise NoEvaluable(
            f"solo entran {n_periodos} períodos de {h} ruedas sin solaparse en el test "
            f"(mínimo {cfg.MIN_PERIODOS_TEST})"
        )

    X = preparar_features(datos)
    y = datos[f'target_{horizon}']
    logger.info(f"  Samples: {len(X)} | Features: {len(X.columns)}")

    bloques = dividir_por_fecha(
        fechas, fin_etiqueta, h,
        cfg.FRACCION_TEST, cfg.N_BLOQUES_TEST, cfg.MIN_FECHAS_TRAIN
    )

    # Optuna solo ve el train del primer bloque: nada del período de test
    previo = bloques[0].train
    bloques_cv = dividir_por_fecha(
        fechas[previo], fin_etiqueta[previo], h,
        cfg.FRACCION_TEST, ModelConfig.CV_N_SPLITS, cfg.MIN_FECHAS_TRAIN_CV
    )
    params = trainer.optimize_hyperparameters(X[previo], y[previo], horizon, bloques_cv)

    partes = []
    for bloque in bloques:
        modelo = trainer.train_final_model(X[bloque.train], y[bloque.train], params)
        parte = datos.loc[bloque.test, ['date', 'ticker']].copy()
        parte['y_true'] = y[bloque.test]
        parte['y_pred'] = modelo.predict(X[bloque.test]).astype(float)
        cuantiles = calibrar(y[bloque.train], datos.loc[bloque.train, 'vol_rango'], h)
        parte['pesimista'], parte['optimista'] = rango(datos.loc[bloque.test, 'vol_rango'], h, cuantiles)
        partes.append(parte)
    oos = pd.concat(partes, ignore_index=True)
    logger.info(
        f"  Test fuera de muestra: {oos['date'].min().date()} → {oos['date'].max().date()} "
        f"({len(oos)} predicciones)"
    )

    logger.info("  Entrenando modelo final...")
    return trainer.train_final_model(X, y, params), params, oos


def train_models(
    dataset: pd.DataFrame,
    n_trials: int = 50,
    use_gpu: bool = True,
    largo: Optional[pd.DataFrame] = None
) -> Tuple[Dict[str, xgb.XGBRegressor], Dict[str, Dict], Dict[str, Dict]]:
    """
    Entrenar y evaluar modelos para todos los horizontes

    Args:
        largo: mismas columnas con más años, solo para DataConfig.HORIZONTE_LARGO
    
    Returns:
        models: Dict {horizon: model} (solo horizontes evaluables)
        best_params: Dict {horizon: params}
        evaluacion: Dict {horizon: {'oos': DataFrame} | {'motivo': str}}
    """
    logger.info("=" * 60)
    logger.info("FASE 4: ENTRENAMIENTO DE MODELOS")
    logger.info("=" * 60)
    
    trainer = ModelTrainer(n_trials=n_trials, use_gpu=use_gpu)
    evaluacion: Dict[str, Dict] = {}
    
    for horizon in DataConfig.HORIZONS:
        logger.info(f"\nEntrenando modelo {horizon}...")
        try:
            model, params, oos = evaluar_y_entrenar(
                trainer, datos_del_plazo(horizon, dataset, largo), horizon
            )
        except NoEvaluable as e:
            logger.info(f"  {horizon}: se omite, {e}")
            evaluacion[horizon] = {'motivo': str(e)}
            continue
        trainer.models[horizon] = model
        trainer.best_params[horizon] = params
        evaluacion[horizon] = {'oos': oos}
        logger.info(f"  ✓ Modelo {horizon} entrenado")
    
    logger.info("\n✓ FASE 4 COMPLETADA")
    return trainer.models, trainer.best_params, evaluacion


def make_predictions(
    models: Dict[str, xgb.XGBRegressor],
    dataset: pd.DataFrame,
    companies: List[Dict],
    metrics: Dict[str, Dict],
    largo: Optional[pd.DataFrame] = None
) -> Dict[str, Dict]:
    """
    Generar predicciones para todas las empresas

    El rango sale de la volatilidad de cada empresa (ver Rangos), no del modelo.
    return_pred es None ("sin señal") mientras el modelo no demuestre en su propia prueba
    que le gana a lo simple: medido con precios reales, su número erró más que decir 0 %.
    
    Returns:
        Dict {ticker: {horizon: {return_pred, rango_pesimista, rango_optimista}}} en %
    """
    logger.info("Generando predicciones...")
    
    cuantiles = {}
    for h in models:
        historia = datos_del_plazo(h, dataset, largo)  # el plazo largo se calibra con la suya
        cuantiles[h] = calibrar(historia[f'target_{h}'].dropna(), historia['vol_rango'], DataConfig.HORIZONS[h])
    con_senal = {h: tiene_senal(metrics[h]) for h in models}
    predictions = {}
    
    for company in companies:
        ticker = company['ticker']
        
        # Última fila (estado actual)
        company_data = dataset[dataset['ticker'] == ticker].tail(1)
        
        if len(company_data) == 0:
            logger.warning(f"  Sin datos para {ticker}")
            continue
        
        predictions[ticker] = {}
        for horizon, model in models.items():
            datos = datos_del_plazo(horizon, dataset, largo)
            fila = datos[datos['ticker'] == ticker].tail(1)
            if len(fila) == 0:
                continue  # sin historia larga para esta empresa
            abajo, arriba = rango(
                float(fila['vol_rango'].iloc[0]), DataConfig.HORIZONS[horizon], cuantiles[horizon]
            )
            predictions[ticker][horizon] = {
                'return_pred': float(model.predict(preparar_features(fila))[0]) * 100 if con_senal[horizon] else None,
                'rango_pesimista': abajo * 100,
                'rango_optimista': arriba * 100
            }
    
    logger.info(f"✓ Predicciones: {len(predictions)} empresas")
    return predictions


if __name__ == "__main__":
    import logging
    logging.basicConfig(level=logging.INFO)
    
    print("Test de model_trainer...")
    print("Para test completo, usar desde predictor.py")
