"""Lo mismo en la terminal y en el navegador. Escribe un JSON con cuatro comprobaciones."""
import json
import sys
from unittest.mock import patch

import numpy as np

import datos_ejemplo
import puente
from modules import model_trainer
from modules.feature_engineering import build_features
from modules.model_trainer import ModelTrainer, preparar_features
from modules.outlier_handler import detect_outliers


def _corrida():
    r = puente.entrenar_demo(5)
    return {'horizontes': r['informe']['horizontes'], 'predicciones': r['informe']['predicciones'],
            'metodo_viejo': r['metodo_viejo']}


def _corrida_sin_azar():
    """La corrida entera, con Optuna y todos los bloques, pero sin sortear filas ni columnas."""
    original = model_trainer.xgb.XGBRegressor
    with patch.object(model_trainer.xgb, 'XGBRegressor',
                      lambda **p: original(**{**p, 'subsample': 1.0, 'colsample_bytree': 1.0})):
        return _corrida()


def calcular():
    empresas, historicos, macro = datos_ejemplo.generar()
    dataset = detect_outliers(build_features(empresas, historicos, {}, macro))
    X = preparar_features(dataset)
    con_dato = dataset['target_2w'].notna()
    y = dataset['target_2w'][con_dato]

    # Sin submuestreo: XGBoost no usa números al azar, que dependen del sistema
    fijo = {'n_estimators': 100, 'max_depth': 4, 'learning_rate': 0.05, 'subsample': 1.0, 'colsample_bytree': 1.0}
    modelo = ModelTrainer(n_trials=0, use_gpu=False).train_final_model(X[con_dato], y, fijo)
    return {
        'columnas': list(X.columns),
        'filas': len(X),
        'datos': X.iloc[::25].astype(float).to_numpy().tolist(),
        'sin_azar': np.asarray(modelo.predict(X.iloc[::25]), dtype=float).tolist(),
        'completo': _corrida(),
        'completo_sin_azar': _corrida_sin_azar(),
    }


if __name__ == '__main__':
    with open(sys.argv[1], 'w', encoding='utf-8') as f:
        json.dump(calcular(), f)
