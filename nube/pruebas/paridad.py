"""Lo mismo en la terminal y en el navegador. Escribe un JSON con tres comprobaciones."""
import json
import sys

import numpy as np

import datos_ejemplo
import puente
from modules.feature_engineering import build_features
from modules.model_trainer import ModelTrainer, preparar_features
from modules.outlier_handler import detect_outliers


def calcular():
    empresas, historicos, macro = datos_ejemplo.generar()
    dataset = detect_outliers(build_features(empresas, historicos, {}, macro))
    X = preparar_features(dataset)
    con_dato = dataset['target_2w'].notna()
    y = dataset['target_2w'][con_dato]

    # Sin submuestreo: XGBoost no usa números al azar, que dependen del sistema
    fijo = {'n_estimators': 100, 'max_depth': 4, 'learning_rate': 0.05, 'subsample': 1.0, 'colsample_bytree': 1.0}
    modelo = ModelTrainer(n_trials=0, use_gpu=False).train_final_model(X[con_dato], y, fijo)
    r = puente.entrenar_demo(5)
    return {
        'columnas': list(X.columns),
        'filas': len(X),
        'datos': X.iloc[::25].astype(float).to_numpy().tolist(),
        'sin_azar': np.asarray(modelo.predict(X.iloc[::25]), dtype=float).tolist(),
        'completo': {'horizontes': r['informe']['horizontes'], 'predicciones': r['informe']['predicciones'],
                     'metodo_viejo': r['metodo_viejo']},
    }


if __name__ == '__main__':
    with open(sys.argv[1], 'w', encoding='utf-8') as f:
        json.dump(calcular(), f)
