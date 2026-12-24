"""
Configuración del Predictor de Mercado Argentino
"""
import os
from datetime import datetime
from dotenv import load_dotenv

load_dotenv()


# ===== APIs =====
class APIConfig:
    """Configuración de APIs externas"""

    # InvertirOnline
    IOL_USERNAME = os.getenv('IOL_USERNAME')
    IOL_PASSWORD = os.getenv('IOL_PASSWORD')
    IOL_BASE_URL = 'https://api.invertironline.com'

    # BCRA Oficial — sin token, sin registro
    BCRA_BASE_URL = 'https://api.bcra.gob.ar/estadisticas/v4.0/monetarias'

    # Ollama
    OLLAMA_HOST = os.getenv('OLLAMA_HOST', 'http://localhost:11434')
    OLLAMA_MODEL = 'llama3.1:8b'
    OLLAMA_TEMPERATURE = 0.1
    OLLAMA_TIMEOUT = 120


# ===== Datos del Mercado =====
class DataConfig:
    """Configuración de datos de mercado"""

    TOP_N_COMPANIES = 20
    HISTORICAL_WINDOW_MONTHS = 6
    HISTORICAL_WINDOW_DAYS = 180
    NEWS_WINDOW_DAYS = 14
    
    # Tickers excluidos por problemas de calidad de datos:
    # - BMA, ECOG: sin serie ajustada disponible en IOL
    # - COME, BYMA: saltos de precio >50% incluso en serie "ajustada" (sospechoso)
    # Total: 16 empresas con datos 100% confiables
    EXCLUDED_TICKERS = ['BMA', 'ECOG', 'COME', 'BYMA']

    # Ruedas de bolsa, no días corridos: una semana tiene 5 y un año, unas 252
    HORIZONS = {
        '2w': 10,
        '1m': 21,
        '6m': 126
    }

    # Los plazos cortos se entrenan con 3 años. En 3 años entran 2 períodos de 6 meses y la
    # evaluación pide 6, así que ese plazo usa una historia propia, solo si IOL la tiene.
    HORIZONTE_LARGO = '6m'
    DIAS_HISTORIA_LARGA = 365 * 10
    # Se pide primero la de este papel, que cotiza desde hace décadas: si no alcanza, no se
    # baja el resto
    SONDEO_HISTORIA = 'GGAL'

    SECTORES = {
        'Bancario': ['GGAL', 'BMA', 'BBAR', 'SUPV'],
        'Energético': ['YPFD', 'PAMP', 'TGSU2', 'TGNO4'],
        'Telecomunicaciones': ['TECO2'],
        'Industrial': ['TXAR', 'ALUA'],
        'Consumo': ['LOMA', 'EDN'],
        'Otros': []
    }

    # Período histórico para macro BCRA
    BCRA_DESDE = '2015-01-01'


    # Rezago (días corridos) entre la fecha que el BCRA le pone al dato y el día
    # en que se lo da por conocido. Son supuestos conservadores:
    # - inflación: fechada a fin de mes, el INDEC la publica a mediados del mes
    #   siguiente (~10 al 16) → 20 días.
    # - reservas: se publican con 2-3 días hábiles de demora → 7 días.
    # - BADLAR: 1-2 días hábiles → 5 días. Dólar minorista: 1 día hábil → 4 días.
    # - CER: se publica por adelantado (deriva de inflación ya conocida) → 0.
    REZAGO_PUBLICACION_DIAS = {
        'inflacion_mensual': 20,
        'inflacion_interanual': 20,
        'reservas': 7,
        'tasa_badlar': 5,
        'dolar_oficial': 4,
        'cer': 0,
    }


# ===== Features =====
class FeatureConfig:
    """Configuración de features"""

    RSI_PERIOD = 14
    MACD_FAST = 12
    MACD_SLOW = 26
    MACD_SIGNAL = 9
    BOLLINGER_PERIOD = 20
    BOLLINGER_STD = 2
    MA_PERIOD = 50

    MOMENTUM_PERIODS = [30, 90, 180]
    VOLATILITY_WINDOW = 30
    MIN_FEATURE_IMPORTANCE = 0.05


# ===== Outliers =====
class OutlierConfig:
    STD_THRESHOLD = 3.0
    MIN_HISTORY_DAYS = 30


# ===== Validación =====
class ValidationConfig:
    """Umbrales de validación de datos"""

    MAX_MISSING_PCT = 0.05
    MIN_DAYS_REQUIRED = 0.90
    MAX_PRICE_JUMP_PCT = 0.50
    MIN_VOLUME_DAYS_PCT = 0.70
    MIN_NEWS_COVERAGE = 0.30
    MIN_NEWS_PER_COMPANY = 0
    MIN_ECONOMIC_MEASURES = 1

    MACRO_RANGES = {
        'dolar_oficial':        (500, 10000),
        'inflacion_mensual':    (-5, 50),
        'inflacion_interanual': (0, 1000),
        'cer':                  (0, 1000000),
        'reservas':             (0, 100000),
        'tasa_badlar':          (0, 500),
    }


# ===== Modelo ML =====
class ModelConfig:
    """Configuración del modelo XGBoost y Optuna"""

    OPTUNA_N_TRIALS = 50
    OPTUNA_TIMEOUT = 1200
    OPTUNA_METRIC_WEIGHTS = {
        'rmse': 0.6,
        'direction_accuracy': 0.4
    }

    XGBOOST_BASE_PARAMS = {
        'objective': 'reg:squarederror',
        'tree_method': 'hist',
        'device': 'cuda',
        'random_state': 42,
        'n_jobs': -1
    }

    OPTUNA_SEARCH_SPACE = {
        'n_estimators': (50, 300),
        'max_depth': (2, 6),
        'learning_rate': (0.01, 0.2),
        'subsample': (0.6, 1.0),
        'colsample_bytree': (0.6, 1.0),
        'gamma': (0, 1.0),
        'min_child_weight': (1, 7),
        'reg_alpha': (0, 1.0),
        'reg_lambda': (0, 2.0)
    }

    CV_N_SPLITS = 5
    CV_TEST_SIZE = 0.2
    MIN_DIRECTION_ACCURACY = 0.52
    MAX_MAPE = 15.0
    MIN_SHARPE_RATIO = 0.0


# ===== Evaluación fuera de muestra =====
class EvaluationConfig:
    """Cómo se mide el modelo. No afecta qué predice, solo qué se reporta."""

    # Tramo final de fechas reservado para medir. Nunca lo ve Optuna.
    FRACCION_TEST = 0.4
    # El modelo se reentrena (sin re-optimizar) al inicio de cada bloque de test
    N_BLOQUES_TEST = 4
    # Mínimos para informar un número; si no se cumplen → "no evaluable"
    MIN_FECHAS_TRAIN = 252
    MIN_PERIODOS_TEST = 6
    # Mínimo de fechas de train en cada fold interno de Optuna
    MIN_FECHAS_TRAIN_CV = 60

    # SUPUESTO: 0.6% por operación (≈0.5% + IVA), se paga al comprar y al vender.
    # Ajustar a la comisión real de cada cuenta. No incluye spread ni impacto.
    COMISION_POR_OPERACION = 0.006
    # False: sin señal alcista queda en pesos sin rendir. True: además vende en corto.
    PERMITIR_CORTOS = False
    RUEDAS_POR_ANIO = 252


# ===== GPU =====
class GPUConfig:
    ENABLE_GPU = os.getenv('ENABLE_GPU_ACCELERATION', 'true').lower() == 'true'
    CUDA_DEVICE = 0
    GPU_MEMORY_FRACTION = 0.8


# ===== Procesamiento Paralelo =====
class ProcessingConfig:
    NEWS_PARALLEL_COMPANIES = 4
    MAX_WORKERS = 4
    BATCH_SIZE = 32


# ===== Output =====
class OutputConfig:
    OUTPUT_DIR = 'outputs'
    LOG_DIR = 'logs'
    REPORT_FILENAME = f'informe_mercado_{datetime.now():%Y-%m-%d}.pdf'
    LOG_FILENAME = f'predictor_{datetime.now():%Y%m%d_%H%M%S}.log'
    PDF_TITLE = 'Predictor de Mercado Argentino'
    PDF_VERSION = 'v1.0'
    PDF_AUTHOR = 'Sistema Automático de Predicción'
    REPORT_LLM_MAX_TOKENS = 4000
    REPORT_LLM_TEMPERATURE = 0.3


# ===== Logging =====
class LogConfig:
    LEVEL = os.getenv('LOG_LEVEL', 'INFO')
    FORMAT = '%(asctime)s | %(levelname)-8s | %(name)-20s | %(message)s'
    DATE_FORMAT = '%Y-%m-%d %H:%M:%S'
    COLORS = {
        'DEBUG': '\033[36m',
        'INFO': '\033[32m',
        'WARNING': '\033[33m',
        'ERROR': '\033[31m',
        'CRITICAL': '\033[35m',
        'RESET': '\033[0m'
    }


# ===== Validación de Configuración =====
def validate_config():
    """Valida que la configuración esté completa"""
    errors = []

    if not APIConfig.IOL_USERNAME:
        errors.append("IOL_USERNAME no configurado en .env")
    if not APIConfig.IOL_PASSWORD:
        errors.append("IOL_PASSWORD no configurado en .env")

    os.makedirs(OutputConfig.OUTPUT_DIR, exist_ok=True)
    os.makedirs(OutputConfig.LOG_DIR, exist_ok=True)

    if errors:
        raise ValueError("Errores de configuración:\n" + "\n".join(f"  - {e}" for e in errors))

    return True


__all__ = [
    'APIConfig', 'DataConfig', 'FeatureConfig', 'OutlierConfig',
    'ValidationConfig', 'ModelConfig', 'EvaluationConfig', 'GPUConfig', 'ProcessingConfig',
    'OutputConfig', 'LogConfig', 'validate_config'
]
