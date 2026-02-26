#!/usr/bin/env python3
"""
Predictor de Mercado Argentino v1.0
Script principal que orquesta todo el pipeline
"""
import sys
import logging
import argparse
from datetime import datetime
import torch

import config
from modules import data_fetcher, news_searcher, validators
from modules import feature_engineering, model_trainer, metrics, report_generator

# Configurar logging
logging.basicConfig(
    level=getattr(logging, config.LOG_LEVEL),
    format=config.LOG_FORMAT,
    handlers=[
        logging.FileHandler(config.LOG_FILE),
        logging.StreamHandler(sys.stdout)
    ]
)

logger = logging.getLogger(__name__)


def check_gpu():
    """Verificar disponibilidad de GPU"""
    if config.USE_GPU:
        if torch.cuda.is_available():
            gpu_name = torch.cuda.get_device_name(0)
            gpu_memory = torch.cuda.get_device_properties(0).total_memory / 1e9
            logger.info(f"GPU: {gpu_name} | VRAM: {gpu_memory:.1f}GB")
            return True
        else:
            logger.warning("⚠ GPU configurada pero no disponible, usando CPU")
            config.USE_GPU = False
            config.XGBOOST_BASE_PARAMS['device'] = 'cpu'
            return False
    else:
        logger.info("GPU: Deshabilitada (usando CPU)")
        return False


def pre_flight_checks():
    """Verificaciones previas al inicio"""
    logger.info("="*60)
    logger.info("🚀 Predictor de Mercado Argentino v1.0")
    logger.info("="*60)
    
    # GPU
    check_gpu()
    
    # Verificar credenciales
    if config.IOL_USERNAME == "tu_usuario":
        logger.error("✗ Configurar IOL_USERNAME y IOL_PASSWORD en config.py o variables de entorno")
        return False
    
    if config.ARGENSTATS_API_KEY == "tu_api_key":
        logger.error("✗ Configurar ARGENSTATS_API_KEY en config.py o variables de entorno")
        return False
    
    # Verificar Ollama
    try:
        searcher = news_searcher.NewsSearcher()
        if not searcher.check_ollama():
            return False
    except Exception as e:
        logger.error(f"✗ Error verificando Ollama: {e}")
        return False
    
    logger.info("="*60)
    logger.info("✓ Pre-flight checks: OK")
    logger.info("="*60)
    
    return True


def main(retune: bool = False, skip_news: bool = False):
    """
    Pipeline principal
    
    Args:
        retune: Forzar re-tuning de hiperparámetros
        skip_news: Saltar búsqueda de noticias (para testing)
    """
    start_time = datetime.now()
    
    try:
        # Pre-flight checks
        if not pre_flight_checks():
            logger.error("Pre-flight checks failed")
            return 1
        
        # FASE 1: Obtener datos cuantitativos
        logger.info("\n[1/6] Obteniendo datos cuantitativos...")
        empresas, historicos, macro_data = data_fetcher.fetch_all_data()
        validators.validate_all_data(empresas, historicos, macro_data)
        
        # FASE 2: Obtener datos cualitativos (noticias)
        if not skip_news:
            logger.info("\n[2/6] Buscando noticias con LLM...")
            news_data, medidas = news_searcher.fetch_news_data(empresas)
            validators.validate_all_data(empresas, historicos, macro_data, 
                                       news_data=news_data)
        else:
            logger.info("\n[2/6] Saltando búsqueda de noticias (modo testing)")
            news_data = {e['ticker']: [] for e in empresas}
            medidas = []
        
        # FASE 3: Ingeniería de features
        logger.info("\n[3/6] Creando features...")
        dataset = feature_engineering.create_all_features(
            empresas, historicos, macro_data, news_data
        )
        
        # FASE 4: Entrenamiento de modelos
        logger.info("\n[4/6] Entrenando modelos...")
        trainer, models = model_trainer.train_models(dataset, retune=retune)
        
        # Guardar modelos
        trainer.save_models()
        
        # FASE 5: Evaluación y predicción
        logger.info("\n[5/6] Evaluando y prediciendo...")
        model_metrics, predictions = metrics.evaluate_and_predict(
            dataset, trainer, empresas
        )
        
        # FASE 6: Generar informe
        logger.info("\n[6/6] Generando informe...")
        pdf_path = report_generator.generate_report(
            predictions, macro_data, model_metrics, medidas, news_data
        )
        
        # Resumen final
        elapsed = (datetime.now() - start_time).total_seconds()
        logger.info("\n" + "="*60)
        logger.info("✅ PROCESO COMPLETADO")
        logger.info("="*60)
        logger.info(f"Tiempo total: {elapsed/60:.1f} minutos")
        logger.info(f"Output: {pdf_path}")
        logger.info(f"Logs: {config.LOG_FILE}")
        logger.info("="*60)
        
        return 0
        
    except Exception as e:
        logger.error("="*60)
        logger.error(f"❌ ERROR FATAL: {e}")
        logger.error("="*60)
        logger.exception("Stack trace:")
        return 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Predictor de Mercado Argentino v1.0"
    )
    parser.add_argument(
        '--retune',
        action='store_true',
        help='Forzar re-tuning de hiperparámetros (ignorar cache)'
    )
    parser.add_argument(
        '--skip-news',
        action='store_true',
        help='Saltar búsqueda de noticias (para testing rápido)'
    )
    
    args = parser.parse_args()
    
    exit_code = main(retune=args.retune, skip_news=args.skip_news)
    sys.exit(exit_code)
