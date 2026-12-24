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
import datos_reales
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


def _entrenar(empresas, historicos, macro_actual, series, intentos, avisar, largas=None):
    """Los pasos 5 a 7 de predictor.py. Devuelve (dataset, modelos, predicciones, métricas)."""
    dataset = detect_outliers(build_features(empresas, historicos, macro_actual, series))
    largo = detect_outliers(build_features(empresas, largas, macro_actual, series)) if largas else None

    avance = _Avance(avisar)
    registros = [logging.getLogger('modules.model_trainer'), logging.getLogger('optuna')]
    for r in registros:
        r.setLevel(logging.INFO)
        r.addHandler(avance)
        r.propagate = False
    optuna.logging.disable_default_handler()
    try:
        modelos, _, evaluacion = train_models(dataset, n_trials=intentos, use_gpu=False, largo=largo)
    finally:
        for r in registros:
            r.removeHandler(avance)
    metricas = calculate_metrics(evaluacion, dataset, largo)
    return dataset, modelos, make_predictions(modelos, dataset, empresas, metricas, largo), metricas


def entrenar_demo(intentos: int, avisar=lambda plazo, intentos: None, semilla: int = datos_ejemplo.SEMILLA) -> dict:
    """Entrena con precios inventados. Devuelve el informe corregido y la evaluación vieja."""
    empresas, historicos, macro = datos_ejemplo.generar(semilla)
    dataset, modelos, predicciones, metricas = _entrenar(empresas, historicos, {}, macro, intentos, avisar)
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


def entrenar_real(bajado: dict, intentos: int, avisar, pedir_publico) -> dict:
    """Entrena con los precios que la página bajó de IOL. Devuelve el informe."""
    empresas, historicos, macro_actual, series, sin_precios, largas, splits = datos_reales.obtener(bajado, pedir_publico)
    dataset, _, predicciones, metricas = _entrenar(empresas, historicos, macro_actual, series, intentos, avisar, largas)
    informe = armar_informe(empresas, predicciones, metricas, macro_actual, dataset['date'].max(), None, avisos_splits=splits)
    if sin_precios:
        informe['avisos'].insert(0, f"IOL no dio precios históricos de: {', '.join(sin_precios)}")
    return informe


def entrenar_real_json(bajado: str, intentos: int, avisar, pedir_publico) -> str:
    return json.dumps(entrenar_real(json.loads(bajado), intentos, avisar, pedir_publico), ensure_ascii=False, allow_nan=False)
