"""
Une la página con los módulos del repositorio. Corre dentro de Pyodide (y en los tests).

No reescribe el modelo: llama a las mismas funciones que predictor.py. Lo único que no usa
es lo que un navegador no tiene (red de Python, GPU, archivos y PDF).
"""
import json
import logging

import numpy as np
import optuna

import datos_ejemplo
from config import DataConfig
from metodo_viejo import evaluar_sobre_lo_ya_visto
from modules.feature_engineering import build_features
from modules.json_exporter import armar_informe
from modules.metrics import calculate_metrics
from modules.model_trainer import make_predictions, train_models
from modules.outlier_handler import detect_outliers


class _Avance(logging.Handler):
    """Traduce los mensajes que ya emiten el entrenador y Optuna a (plazo, intentos)."""

    def __init__(self, avisar):
        super().__init__(logging.INFO)
        self.avisar, self.plazo, self.intentos = avisar, None, 0

    def emit(self, registro):
        texto = registro.getMessage()
        if texto.strip().startswith('Entrenando modelo ') and texto.strip().endswith('...'):
            plazo = texto.split()[2].rstrip('.')
            if plazo in DataConfig.HORIZONS:
                self.plazo, self.intentos = plazo, 0
                self.avisar(self.plazo, 0)
        elif texto.startswith('Trial ') and self.plazo:
            self.intentos += 1
            self.avisar(self.plazo, self.intentos)


def entrenar_demo(intentos: int, avisar=lambda plazo, intentos: None, semilla: int = datos_ejemplo.SEMILLA) -> dict:
    """Entrena con precios inventados. Devuelve el informe corregido y la evaluación vieja."""
    empresas, historicos, macro = datos_ejemplo.generar(semilla)
    dataset = detect_outliers(build_features(empresas, historicos, {}, macro))

    avance = _Avance(avisar)
    registros = [logging.getLogger('modules.model_trainer'), logging.getLogger('optuna')]
    for r in registros:
        r.setLevel(logging.INFO)
        r.addHandler(avance)
        r.propagate = False
    optuna.logging.disable_default_handler()
    try:
        modelos, _, evaluacion = train_models(dataset, n_trials=intentos, use_gpu=False)
    finally:
        for r in registros:
            r.removeHandler(avance)

    predicciones = make_predictions(modelos, dataset, empresas, evaluacion)
    metricas = calculate_metrics(evaluacion, dataset)
    snapshot = {'fecha': str(datos_ejemplo.HASTA), 'problemas': {}}
    for nombre, serie in macro.items():
        snapshot[nombre] = float(serie.iloc[-1])
        snapshot[f'{nombre}_fecha'] = serie.index[-1].strftime('%Y-%m-%d')

    return {
        'semilla': semilla,
        'intentos': intentos,
        'informe': armar_informe(empresas, predicciones, metricas, snapshot, dataset['date'].max(), None),
        'metodo_viejo': {h: evaluar_sobre_lo_ya_visto(m, dataset, h) for h, m in modelos.items()},
    }


def entrenar_demo_json(intentos: int, avisar) -> str:
    return json.dumps(entrenar_demo(intentos, avisar), ensure_ascii=False, allow_nan=False)
