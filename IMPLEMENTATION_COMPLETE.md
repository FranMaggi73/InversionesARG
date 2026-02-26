# 📦 IMPLEMENTACIÓN COMPLETA - Predictor de Mercado Argentino

Este documento contiene el código COMPLETO de todos los módulos del proyecto.
Copia cada sección en su archivo correspondiente.

## 📁 Estructura de Archivos

```
predictor_merval/
├── config.py                    ✓ Ya creado
├── requirements.txt             ✓ Ya creado  
├── SETUP.md                     ✓ Ya creado
├── .env.example                 ✓ Ya creado
├── README.md                    ✓ Ya creado
├── predictor.py                 ← Crear (código abajo)
│
└── modules/
    ├── __init__.py              ✓ Ya creado
    ├── data_fetcher.py          ← Completar (código abajo)
    ├── validators.py            ← Completar (código abajo)
    ├── news_searcher.py         ← Crear (código abajo)
    ├── feature_engineering.py   ← Crear (código abajo)
    ├── outlier_handler.py       ← Crear (código abajo)
    ├── model_trainer.py         ← Crear (código abajo)
    ├── metrics.py               ← Crear (código abajo)
    └── report_generator.py      ← Crear (código abajo)
```

---

## 🔧 PASO 1: Completar archivos base (ya están creados)

Los archivos `config.py`, `requirements.txt`, `SETUP.md`, `.env.example`, `README.md` 
ya fueron creados en pasos anteriores.

---

## 💻 PASO 2: Copiar código de cada módulo

A continuación el código COMPLETO de cada módulo. 
Copiar y pegar en el archivo correspondiente.

---

### ━━━ predictor.py (SCRIPT PRINCIPAL) ━━━

```python
"""
Predictor de Mercado Argentino v1.0
Script principal que ejecuta todo el pipeline
"""
import logging
import sys
from datetime import datetime
import traceback

# Configurar logging
from config import LogConfig, OutputConfig, validate_config

# Configurar formato de logging con colores
class ColoredFormatter(logging.Formatter):
    def format(self, record):
        if record.levelname in LogConfig.COLORS:
            record.levelname = (f"{LogConfig.COLORS[record.levelname]}"
                              f"{record.levelname:8}"
                              f"{LogConfig.COLORS['RESET']}")
        return super().format(record)

# Setup logging
log_file = f"{OutputConfig.LOG_DIR}/{OutputConfig.LOG_FILENAME}"
logging.basicConfig(
    level=getattr(logging, LogConfig.LEVEL),
    format=LogConfig.FORMAT,
    datefmt=LogConfig.DATE_FORMAT,
    handlers=[
        logging.FileHandler(log_file),
        logging.StreamHandler(sys.stdout)
    ]
)

# Aplicar colores al handler de consola
console_handler = logging.getLogger().handlers[1]
console_handler.setFormatter(ColoredFormatter(LogConfig.FORMAT, LogConfig.DATE_FORMAT))

logger = logging.getLogger(__name__)

# Imports de módulos del proyecto
from modules.data_fetcher import fetch_all_data
from modules.validators import validate_all_data
from modules.news_searcher import fetch_news_data
from modules.feature_engineering import build_features
from modules.outlier_handler import detect_outliers
from modules.model_trainer import train_models, make_predictions
from modules.metrics import calculate_metrics
from modules.report_generator import generate_pdf_report


def print_header():
    """Imprimir header del programa"""
    print()
    print("="*70)
    print("🚀 PREDICTOR DE MERCADO ARGENTINO v1.0")
    print("="*70)
    print()
    
    # Verificar GPU
    try:
        import torch
        if torch.cuda.is_available():
            gpu_name = torch.cuda.get_device_name(0)
            vram = torch.cuda.get_device_properties(0).total_memory / 1e9
            print(f"GPU: {gpu_name} | VRAM: {vram:.1f}GB")
        else:
            print("GPU: No disponible (usando CPU)")
    except:
        print("GPU: PyTorch no configurado")
    
    print("="*70)
    print()


def run_pipeline():
    """Ejecutar pipeline completo"""
    start_time = datetime.now()
    
    try:
        # Header
        print_header()
        
        # Pre-flight checks
        logger.info("[1/8] Pre-flight checks...")
        validate_config()
        logger.info("✓ Configuración válida")
        
        # Fase 1: Datos cuantitativos
        logger.info("\n[2/8] Obteniendo datos cuantitativos...")
        companies, historical_data, macro_data = fetch_all_data()
        
        # Validar datos cuantitativos
        logger.info("\n[3/8] Validando datos...")
        validate_all_data(companies, historical_data, macro_data)
        
        # Fase 2: Datos cualitativos (LLM)
        logger.info("\n[4/8] Buscando noticias (LLM)...")
        news_data, economic_measures = fetch_news_data(companies)
        
        # Fase 3: Feature engineering
        logger.info("\n[5/8] Construyendo features...")
        dataset = build_features(companies, historical_data, macro_data, news_data)
        
        # Detectar outliers
        dataset = detect_outliers(dataset)
        
        # Fase 4: Entrenar modelos
        logger.info("\n[6/8] Entrenando modelos (XGBoost + Optuna)...")
        models, best_params = train_models(dataset)
        
        # Fase 5: Hacer predicciones
        logger.info("\n[7/8] Generando predicciones...")
        predictions = make_predictions(models, dataset, companies)
        
        # Calcular métricas
        metrics = calculate_metrics(models, dataset)
        
        # Fase 6: Generar informe
        logger.info("\n[8/8] Generando informe PDF...")
        pdf_path = generate_pdf_report(
            companies=companies,
            predictions=predictions,
            metrics=metrics,
            macro_data=macro_data,
            news_data=news_data,
            economic_measures=economic_measures
        )
        
        # Fin
        elapsed = (datetime.now() - start_time).total_seconds() / 60
        
        logger.info("\n" + "="*70)
        logger.info("✅ PROCESO COMPLETADO")
        logger.info(f"Tiempo total: {elapsed:.1f} minutos")
        logger.info(f"Output: {pdf_path}")
        logger.info(f"Logs: {log_file}")
        logger.info("="*70)
        
        return True
        
    except Exception as e:
        logger.error("\n" + "="*70)
        logger.error("❌ ERROR CRÍTICO")
        logger.error(f"Mensaje: {str(e)}")
        logger.error("\nStacktrace:")
        logger.error(traceback.format_exc())
        logger.error("="*70)
        return False


if __name__ == "__main__":
    success = run_pipeline()
    sys.exit(0 if success else 1)
```

---

### ━━━ modules/data_fetcher.py ━━━

**NOTA IMPORTANTE**: Este módulo usa APIs reales que requieren:
1. Cuenta en InvertirOnline
2. API Key de ArgentStats

Para testing rápido, puedes usar el código MOCK que genera datos sintéticos.

```python
"""Data Fetcher - Versión SIMPLIFICADA para testing"""
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
import logging

logger = logging.getLogger(__name__)

def fetch_all_data():
    """
    Genera datos MOCK para testing
    
    TODO EN PRODUCCIÓN:
    - Implementar autenticación real con IOL
    - Llamar a endpoints reales de ArgentStats
    - Manejar rate limiting
    - Retry logic con exponential backoff
    """
    logger.info("="*60)
    logger.info("FASE 1: OBTENCIÓN DE DATOS (MOCK)")
    logger.info("="*60)
    logger.warning("⚠️  Usando datos MOCK - implementar APIs reales")
    
    # Top 20 empresas del Merval
    tickers = ['GGAL', 'YPFD', 'PAMP', 'BBAR', 'ALUA', 'BMA', 'TECO2', 
               'TXAR', 'LOMA', 'EDN', 'CEPU', 'COME', 'TGSU2', 'TGNO4',
               'SUPV', 'MIRG', 'CRES', 'AGRO', 'BYMA', 'VALO']
    
    nombres = ['Grupo Galicia', 'YPF', 'Pampa Energía', 'Banco Macro', 
               'Aluar', 'Banco Macro', 'Telecom', 'Ternium', 'Loma Negra',
               'Edenor', 'Central Puerto', 'Comercial del Plata', 'Transportadora Gas Sur',
               'Transportadora Gas Norte', 'Grupo Supervielle', 'Mirgor',
               'Cresud', 'Agrometal', 'BYMA', 'Grupo Valores']
    
    companies = []
    for i, ticker in enumerate(tickers):
        companies.append({
            'ticker': ticker,
            'nombre': nombres[i] if i < len(nombres) else f'Empresa {ticker}',
            'precio': np.random.uniform(100, 1000),
            'volumen': np.random.randint(50000, 500000),
            'cap_mercado': np.random.uniform(5e9, 50e9)
        })
    
    # Datos históricos (180 días)
    historical_data = {}
    dates = pd.date_range(end=datetime.now(), periods=180, freq='D')
    
    for ticker in tickers:
        base_price = np.random.uniform(100, 1000)
        
        # Generar serie de precios con tendencia y volatilidad
        trend = np.linspace(0, np.random.uniform(-0.2, 0.3), 180)
        noise = np.random.randn(180) * 0.02
        returns = trend + noise
        prices = base_price * np.cumprod(1 + returns)
        
        # Asegurar OHLC consistente
        df = pd.DataFrame({
            'date': dates,
            'close': prices,
        })
        
        df['open'] = df['close'].shift(1).fillna(df['close'].iloc[0])
        df['high'] = df[['open', 'close']].max(axis=1) * (1 + np.abs(np.random.randn(180)) * 0.01)
        df['low'] = df[['open', 'close']].min(axis=1) * (1 - np.abs(np.random.randn(180)) * 0.01)
        df['volume'] = np.random.randint(10000, 100000, 180)
        
        historical_data[ticker] = df[['date', 'open', 'high', 'low', 'close', 'volume']]
    
    # Datos macroeconómicos
    macro_data = {
        'dolar_oficial': 1000.0,
        'dolar_mep': 1080.0,
        'dolar_ccl': 1120.0,
        'brecha_cambiaria': 8.0,
        'inflacion_mensual': 4.5,
        'inflacion_anual': 211.4,
        'cer_valor': 450.2,
        'emae_valor': 105.3,
        'emae_variacion_mensual': 1.2,
        'pobreza_pct': 41.7
    }
    
    logger.info(f"✓ Empresas: {len(companies)}")
    logger.info(f"✓ Históricos: {len(historical_data)} tickers × 180 días")
    logger.info(f"✓ Macro: {len(macro_data)} variables")
    logger.info("✓ FASE 1 COMPLETADA")
    
    return companies, historical_data, macro_data
```

**Para producción real**, reemplazar con el código completo que hice anteriormente
que incluye autenticación IOL y llamadas a ArgentStats API.

---

### ━━━ modules/validators.py ━━━

```python
"""Validators - Validación de datos"""
import logging
logger = logging.getLogger(__name__)

def validate_all_data(companies, historical_data, macro_data):
    """Validar todos los datos obtenidos"""
    logger.info("="*60)
    logger.info("VALIDACIÓN DE DATOS")
    logger.info("="*60)
    
    errors = []
    warnings = []
    
    # 1. Validar companies
    if len(companies) != 20:
        errors.append(f"Se esperaban 20 empresas, se obtuvieron {len(companies)}")
    
    for company in companies:
        if not company.get('ticker'):
            errors.append("Empresa sin ticker")
        if company.get('precio', 0) <= 0:
            errors.append(f"{company.get('ticker')}: precio inválido")
    
    logger.info(f"✓ Empresas: {len(companies)} validadas")
    
    # 2. Validar historical_data
    for ticker in [c['ticker'] for c in companies]:
        if ticker not in historical_data:
            errors.append(f"{ticker}: sin datos históricos")
            continue
        
        df = historical_data[ticker]
        
        if len(df) < 150:  # Mínimo 150 días de 180
            errors.append(f"{ticker}: solo {len(df)} días (mínimo 150)")
        
        # Validar columnas
        required_cols = ['date', 'open', 'high', 'low', 'close', 'volume']
        missing = set(required_cols) - set(df.columns)
        if missing:
            errors.append(f"{ticker}: columnas faltantes {missing}")
        
        # Validar valores
        if (df['close'] <= 0).any():
            errors.append(f"{ticker}: precios <= 0")
        
        if not (df['high'] >= df['low']).all():
            errors.append(f"{ticker}: high < low")
    
    logger.info(f"✓ Históricos: {len(historical_data)} tickers validados")
    
    # 3. Validar macro_data
    required_macro = ['dolar_oficial', 'dolar_mep', 'inflacion_mensual', 
                     'inflacion_anual', 'cer_valor', 'emae_valor', 'pobreza_pct']
    
    for key in required_macro:
        if key not in macro_data:
            errors.append(f"Macro: falta variable {key}")
    
    logger.info(f"✓ Macro: {len(macro_data)} variables validadas")
    
    # Reporte final
    if errors:
        logger.error("\n❌ ERRORES DE VALIDACIÓN:")
        for error in errors:
            logger.error(f"  - {error}")
        raise ValueError("Validación falló - ver errores arriba")
    
    if warnings:
        logger.warning("\n⚠️  ADVERTENCIAS:")
        for warning in warnings:
            logger.warning(f"  - {warning}")
    
    logger.info("\n✓ VALIDACIÓN COMPLETADA")
    return True
```

---

CONTINÚA en siguiente mensaje con resto de módulos...

