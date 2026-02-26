"""
Configuración del Predictor de Mercado Argentino
"""
import os
from datetime import datetime
from dotenv import load_dotenv

# Cargar variables de entorno
load_dotenv()

# ===== APIs =====
class APIConfig:
    """Configuración de APIs externas"""
    
    # InvertirOnline
    IOL_USERNAME = os.getenv('IOL_USERNAME')
    IOL_PASSWORD = os.getenv('IOL_PASSWORD')
    IOL_BASE_URL = 'https://api.invertironline.com'
    
    # ArgentStats
    ARGENSTATS_API_KEY = os.getenv('ARGENSTATS_API_KEY')
    ARGENSTATS_BASE_URL = 'https://argenstats.com.ar/api/v1'
    
    # Ollama
    OLLAMA_HOST = os.getenv('OLLAMA_HOST', 'http://localhost:11434')
    OLLAMA_MODEL = 'llama3.1:8b'
    OLLAMA_TEMPERATURE = 0.1  # Más determinista para JSON
    OLLAMA_TIMEOUT = 120  # segundos


# ===== Datos del Mercado =====
class DataConfig:
    """Configuración de datos de mercado"""
    
    TOP_N_COMPANIES = 20  # Top 20 empresas del Merval
    HISTORICAL_WINDOW_MONTHS = 6  # 6 meses de historia
    HISTORICAL_WINDOW_DAYS = 180
    NEWS_WINDOW_DAYS = 14  # Últimas 2 semanas
    
    # Horizontes de predicción (en días)
    HORIZONS = {
        '2w': 14,
        '1m': 30,
        '6m': 180
    }
    
    # Sectores del Merval
    SECTORES = {
        'Bancario': ['GGAL', 'BMA', 'BBAR', 'SUPV'],
        'Energético': ['YPFD', 'PAMP', 'TGSU2', 'TGNO4'],
        'Telecomunicaciones': ['TECO2'],
        'Industrial': ['TXAR', 'ALUA'],
        'Consumo': ['LOMA', 'EDN'],
        'Otros': []  # Se completa dinámicamente
    }


# ===== Features =====
class FeatureConfig:
    """Configuración de features"""
    
    # Embeddings
    EMBEDDING_MODEL = 'paraphrase-multilingual-MiniLM-L12-v2'
    EMBEDDING_DIM = 384
    EMBEDDING_BATCH_SIZE = 32
    
    # Indicadores técnicos
    RSI_PERIOD = 14
    MACD_FAST = 12
    MACD_SLOW = 26
    MACD_SIGNAL = 9
    BOLLINGER_PERIOD = 20
    BOLLINGER_STD = 2
    MA_PERIOD = 50
    
    # Momentum periods (days)
    MOMENTUM_PERIODS = [30, 90, 180]  # 1m, 3m, 6m
    VOLATILITY_WINDOW = 30
    
    # Feature importance threshold
    MIN_FEATURE_IMPORTANCE = 0.05  # 5%


# ===== Outliers =====
class OutlierConfig:
    """Configuración de detección de outliers"""
    
    STD_THRESHOLD = 3.0  # 3 desviaciones estándar
    MIN_HISTORY_DAYS = 30  # Mínimo de historia para calcular outliers


# ===== Validación =====
class ValidationConfig:
    """Umbrales de validación de datos"""
    
    # Datos cuantitativos
    MAX_MISSING_PCT = 0.05  # 5% máximo de datos faltantes
    MIN_DAYS_REQUIRED = 0.90  # 90% de días requeridos
    MAX_PRICE_JUMP_PCT = 0.50  # 50% máximo de salto de precio
    MIN_VOLUME_DAYS_PCT = 0.70  # 70% de días con volumen > 0
    
    # Datos cualitativos
    MIN_NEWS_COVERAGE = 0.30  # 30% de empresas con noticias mínimo
    MIN_NEWS_PER_COMPANY = 0  # Permitir 0 (pero avisar)
    MIN_ECONOMIC_MEASURES = 1  # Al menos 1 medida económica
    
    # Rangos macro esperados
    MACRO_RANGES = {
        'dolar_oficial': (500, 5000),
        'dolar_mep': (500, 5000),
        'dolar_ccl': (500, 5000),
        'inflacion_mensual': (-5, 50),  # %
        'inflacion_anual': (0, 500),  # %
        'cer': (0, 1000),
        'emae': (-20, 20)  # % variación
    }


# ===== Modelo ML =====
class ModelConfig:
    """Configuración del modelo XGBoost y Optuna"""
    
    # Optuna
    OPTUNA_N_TRIALS = 50
    OPTUNA_TIMEOUT = 1200  # 20 minutos máximo
    OPTUNA_METRIC_WEIGHTS = {
        'rmse': 0.6,
        'direction_accuracy': 0.4
    }
    
    # XGBoost base params (serán optimizados por Optuna)
    XGBOOST_BASE_PARAMS = {
        'objective': 'reg:squarederror',
        'tree_method': 'hist',
        'device': 'cuda',  # Cambiar a 'cpu' si no hay GPU
        'random_state': 42,
        'n_jobs': -1
    }
    
    # Search space para Optuna
    OPTUNA_SEARCH_SPACE = {
        'n_estimators': (50, 300),
        'max_depth': (2, 6),
        'learning_rate': (0.01, 0.2),
        'subsample': (0.6, 1.0),
        'colsample_bytree': (0.6, 1.0),
        'gamma': (0, 1.0),
        'min_child_weight': (1, 7),
        'reg_alpha': (0, 1.0),  # L1
        'reg_lambda': (0, 2.0)  # L2
    }
    
    # Cross-validation
    CV_N_SPLITS = 5
    CV_TEST_SIZE = 0.2  # 20% para validación
    
    # Umbrales de calidad
    MIN_DIRECTION_ACCURACY = 0.52  # 52% mínimo (mejor que random)
    MAX_MAPE = 15.0  # 15% máximo de error
    MIN_SHARPE_RATIO = 0.0  # Mejor que no hacer nada


# ===== GPU =====
class GPUConfig:
    """Configuración de GPU"""
    
    ENABLE_GPU = os.getenv('ENABLE_GPU_ACCELERATION', 'true').lower() == 'true'
    CUDA_DEVICE = 0  # Primera GPU
    GPU_MEMORY_FRACTION = 0.8  # Usar 80% de VRAM disponible


# ===== Procesamiento Paralelo =====
class ProcessingConfig:
    """Configuración de procesamiento paralelo"""
    
    NEWS_PARALLEL_COMPANIES = 4  # Procesar 4 empresas en paralelo
    MAX_WORKERS = 4  # Threads para procesamiento
    BATCH_SIZE = 32  # Para embeddings


# ===== Output =====
class OutputConfig:
    """Configuración de salidas"""
    
    # Directorios
    OUTPUT_DIR = 'outputs'
    LOG_DIR = 'logs'
    
    # Nombres de archivos
    REPORT_FILENAME = f'informe_mercado_{datetime.now():%Y-%m-%d}.pdf'
    LOG_FILENAME = f'predictor_{datetime.now():%Y%m%d_%H%M%S}.log'
    
    # PDF
    PDF_TITLE = 'Predictor de Mercado Argentino'
    PDF_VERSION = 'v1.0'
    PDF_AUTHOR = 'Sistema Automático de Predicción'
    
    # LLM para informe
    REPORT_LLM_MAX_TOKENS = 4000
    REPORT_LLM_TEMPERATURE = 0.3


# ===== Logging =====
class LogConfig:
    """Configuración de logging"""
    
    LEVEL = os.getenv('LOG_LEVEL', 'INFO')
    FORMAT = '%(asctime)s | %(levelname)-8s | %(name)-20s | %(message)s'
    DATE_FORMAT = '%Y-%m-%d %H:%M:%S'
    
    # Colores para consola
    COLORS = {
        'DEBUG': '\033[36m',    # Cyan
        'INFO': '\033[32m',     # Green
        'WARNING': '\033[33m',  # Yellow
        'ERROR': '\033[31m',    # Red
        'CRITICAL': '\033[35m', # Magenta
        'RESET': '\033[0m'
    }


# ===== Validación de Configuración =====
def validate_config():
    """Valida que la configuración esté completa"""
    errors = []
    
    # Validar APIs
    if not APIConfig.IOL_USERNAME:
        errors.append("IOL_USERNAME no configurado en .env")
    if not APIConfig.IOL_PASSWORD:
        errors.append("IOL_PASSWORD no configurado en .env")
    if not APIConfig.ARGENSTATS_API_KEY:
        errors.append("ARGENSTATS_API_KEY no configurado en .env")
    
    # Validar directorios
    os.makedirs(OutputConfig.OUTPUT_DIR, exist_ok=True)
    os.makedirs(OutputConfig.LOG_DIR, exist_ok=True)
    
    if errors:
        raise ValueError("Errores de configuración:\n" + "\n".join(f"  - {e}" for e in errors))
    
    return True


# Exportar todas las configs
__all__ = [
    'APIConfig',
    'DataConfig',
    'FeatureConfig',
    'OutlierConfig',
    'ValidationConfig',
    'ModelConfig',
    'GPUConfig',
    'ProcessingConfig',
    'OutputConfig',
    'LogConfig',
    'validate_config'
]
LOG_LEVEL = LogConfig.LEVEL
LOG_FORMAT = LogConfig.FORMAT
LOG_FILE = f"{OutputConfig.LOG_DIR}/{OutputConfig.LOG_FILENAME}"

USE_GPU = GPUConfig.ENABLE_GPU
XGBOOST_BASE_PARAMS = ModelConfig.XGBOOST_BASE_PARAMS

IOL_USERNAME = APIConfig.IOL_USERNAME
ARGENSTATS_API_KEY = APIConfig.ARGENSTATS_API_KEY
