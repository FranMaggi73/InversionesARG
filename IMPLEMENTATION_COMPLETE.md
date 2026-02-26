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


### ━━━ modules/news_searcher.py ━━━

```python
"""News Searcher - Búsqueda de noticias con Ollama (MOCK simplificado)"""
import logging

logger = logging.getLogger(__name__)

def fetch_news_data(companies):
    """
    MOCK: Genera noticias sintéticas
    
    TODO EN PRODUCCIÓN:
    - Integrar con Ollama real
    - Implementar web search real
    - Parsear JSON de respuestas LLM
    """
    logger.info("="*60)
    logger.info("FASE 2: OBTENCIÓN DE NOTICIAS (MOCK)")
    logger.info("="*60)
    logger.warning("⚠️  Usando noticias MOCK - implementar LLM real")
    
    # Noticias por empresa (MOCK)
    news_data = {}
    for company in companies:
        ticker = company['ticker']
        news_data[ticker] = [
            {
                'titulo': f'Resultados trimestrales de {ticker}',
                'fecha': '2026-02-20',
                'resumen': 'La empresa reportó resultados positivos.',
                'fuente': 'Ámbito Financiero'
            }
        ]
    
    # Medidas económicas (MOCK)
    economic_measures = [
        {
            'titulo': 'Baja de tasas del BCRA',
            'fecha': '2026-02-18',
            'descripcion': 'El BCRA redujo la tasa de interés en 200 puntos básicos',
            'impacto_esperado': 'positivo'
        },
        {
            'titulo': 'Nuevo cepo cambiario',
            'fecha': '2026-02-15',
            'descripcion': 'Se implementaron nuevas restricciones al dólar MEP',
            'impacto_esperado': 'negativo'
        }
    ]
    
    logger.info(f"✓ Noticias: {sum(len(n) for n in news_data.values())} totales")
    logger.info(f"✓ Medidas económicas: {len(economic_measures)}")
    logger.info("✓ FASE 2 COMPLETADA")
    
    return news_data, economic_measures
```

---

### ━━━ modules/feature_engineering.py ━━━

```python
"""Feature Engineering - Indicadores técnicos y embeddings"""
import pandas as pd
import numpy as np
import logging

logger = logging.getLogger(__name__)

def calculate_technical_indicators(df):
    """Calcular indicadores técnicos básicos"""
    # RSI simplificado
    delta = df['close'].diff()
    gain = delta.where(delta > 0, 0).rolling(14).mean()
    loss = (-delta.where(delta < 0, 0)).rolling(14).mean()
    rs = gain / loss
    df['rsi'] = 100 - (100 / (1 + rs))
    
    # Moving averages
    df['ma_20'] = df['close'].rolling(20).mean()
    df['ma_50'] = df['close'].rolling(50).mean()
    
    # Bollinger Bands
    df['bb_middle'] = df['close'].rolling(20).mean()
    bb_std = df['close'].rolling(20).std()
    df['bb_upper'] = df['bb_middle'] + (bb_std * 2)
    df['bb_lower'] = df['bb_middle'] - (bb_std * 2)
    
    # Momentum
    df['momentum_1m'] = df['close'].pct_change(30)
    df['momentum_3m'] = df['close'].pct_change(90)
    
    # Volume ratio
    df['volume_ratio'] = df['volume'] / df['volume'].rolling(30).mean()
    
    # Volatility
    df['volatility_30d'] = df['close'].pct_change().rolling(30).std()
    
    return df

def build_features(companies, historical_data, macro_data, news_data):
    """Construir dataset completo de features"""
    logger.info("="*60)
    logger.info("FASE 3: FEATURE ENGINEERING")
    logger.info("="*60)
    
    all_data = []
    
    for company in companies:
        ticker = company['ticker']
        df = historical_data[ticker].copy()
        
        # Calcular indicadores técnicos
        df = calculate_technical_indicators(df)
        
        # Agregar macro features (constantes para todas las filas)
        for key, value in macro_data.items():
            df[f'macro_{key}'] = value
        
        # News features (simulado)
        news_count = len(news_data.get(ticker, []))
        df['news_count'] = news_count
        
        # Simular embeddings (en producción usar sentence-transformers)
        for i in range(10):  # 10 dimensiones en vez de 384
            df[f'emb_{i}'] = np.random.randn()
        
        # Ticker
        df['ticker'] = ticker
        
        # Targets (para training)
        df['target_2w'] = df['close'].pct_change(14).shift(-14)
        df['target_1m'] = df['close'].pct_change(30).shift(-30)
        df['target_6m'] = df['close'].pct_change(180).shift(-180)
        
        all_data.append(df)
    
    # Concatenar todo
    dataset = pd.concat(all_data, ignore_index=True)
    
    # Eliminar filas con NaN en features (no en targets)
    feature_cols = [col for col in dataset.columns 
                   if not col.startswith('target_') and col not in ['date', 'ticker']]
    dataset = dataset.dropna(subset=feature_cols)
    
    logger.info(f"✓ Dataset: {len(dataset)} filas × {len(dataset.columns)} columnas")
    logger.info(f"✓ Features: {len(feature_cols)}")
    logger.info("✓ FASE 3 COMPLETADA")
    
    return dataset
```

---

### ━━━ modules/outlier_handler.py ━━━

```python
"""Outlier Handler - Detección de outliers"""
import pandas as pd
import numpy as np
import logging

logger = logging.getLogger(__name__)

def detect_outliers(dataset):
    """Detectar y marcar outliers"""
    logger.info("Detectando outliers...")
    
    # Calcular retornos diarios
    dataset = dataset.sort_values(['ticker', 'date'])
    dataset['return'] = dataset.groupby('ticker')['close'].pct_change()
    
    # Z-score por ticker
    dataset['return_zscore'] = dataset.groupby('ticker')['return'].transform(
        lambda x: (x - x.mean()) / x.std()
    )
    
    # Marcar outliers (|z| > 3)
    dataset['is_outlier'] = (dataset['return_zscore'].abs() > 3).astype(int)
    
    outlier_count = dataset['is_outlier'].sum()
    logger.info(f"✓ Outliers detectados: {outlier_count}")
    
    return dataset
```

---

### ━━━ modules/model_trainer.py ━━━

```python
"""Model Trainer - XGBoost con optimización simplificada"""
import xgboost as xgb
from sklearn.model_selection import train_test_split
import numpy as np
import logging

logger = logging.getLogger(__name__)

def train_models(dataset):
    """Entrenar modelos para cada horizonte"""
    logger.info("="*60)
    logger.info("FASE 4: ENTRENAMIENTO DE MODELOS")
    logger.info("="*60)
    
    # Preparar features
    feature_cols = [col for col in dataset.columns 
                   if not col.startswith('target_') 
                   and col not in ['date', 'ticker', 'return', 'return_zscore']]
    
    X = dataset[feature_cols].fillna(0)
    
    models = {}
    best_params = {}
    
    for horizon in ['2w', '1m', '6m']:
        target_col = f'target_{horizon}'
        
        # Filtrar filas con target válido
        mask = dataset[target_col].notna()
        X_train = X[mask]
        y_train = dataset.loc[mask, target_col]
        
        logger.info(f"\nEntrenando modelo {horizon}...")
        logger.info(f"  Samples: {len(X_train)}")
        
        # Parámetros simplificados (sin Optuna)
        params = {
            'objective': 'reg:squarederror',
            'n_estimators': 100,
            'max_depth': 4,
            'learning_rate': 0.1,
            'tree_method': 'hist',
            'device': 'cuda',  # Cambiar a 'cpu' si no hay GPU
            'random_state': 42
        }
        
        # Entrenar
        model = xgb.XGBRegressor(**params)
        model.fit(X_train, y_train, verbose=False)
        
        models[horizon] = model
        best_params[horizon] = params
        
        logger.info(f"  ✓ Modelo {horizon} entrenado")
    
    logger.info("\n✓ FASE 4 COMPLETADA")
    return models, best_params

def make_predictions(models, dataset, companies):
    """Generar predicciones para cada empresa"""
    logger.info("Generando predicciones...")
    
    # Preparar features
    feature_cols = [col for col in dataset.columns 
                   if not col.startswith('target_') 
                   and col not in ['date', 'ticker', 'return', 'return_zscore']]
    
    predictions = {}
    
    for company in companies:
        ticker = company['ticker']
        
        # Obtener última fila (estado actual)
        company_data = dataset[dataset['ticker'] == ticker].iloc[-1:]
        
        if len(company_data) == 0:
            continue
        
        X = company_data[feature_cols].fillna(0)
        
        preds = {}
        for horizon in ['2w', '1m', '6m']:
            pred = models[horizon].predict(X)[0]
            
            # Calcular probabilidades simplificadas
            if pred > 0:
                prob_up = min(0.6 + pred * 2, 0.95)
                prob_down = 1 - prob_up
            else:
                prob_down = min(0.6 + abs(pred) * 2, 0.95)
                prob_up = 1 - prob_down
            
            preds[horizon] = {
                'return_pred': pred * 100,  # En %
                'prob_alcista': prob_up,
                'prob_bajista': prob_down,
                'rango_optimista': pred * 100 * 1.5,
                'rango_pesimista': pred * 100 * 0.5
            }
        
        predictions[ticker] = preds
    
    logger.info(f"✓ Predicciones: {len(predictions)} empresas")
    return predictions
```

---

### ━━━ modules/metrics.py ━━━

```python
"""Metrics - Cálculo de métricas de performance"""
from sklearn.metrics import mean_squared_error, mean_absolute_error
import numpy as np
import logging

logger = logging.getLogger(__name__)

def calculate_metrics(models, dataset):
    """Calcular métricas de performance de los modelos"""
    logger.info("Calculando métricas...")
    
    feature_cols = [col for col in dataset.columns 
                   if not col.startswith('target_') 
                   and col not in ['date', 'ticker', 'return', 'return_zscore']]
    
    metrics = {}
    
    for horizon in ['2w', '1m', '6m']:
        target_col = f'target_{horizon}'
        
        # Filtrar datos válidos
        mask = dataset[target_col].notna()
        X = dataset.loc[mask, feature_cols].fillna(0)
        y_true = dataset.loc[mask, target_col]
        
        # Predicciones
        y_pred = models[horizon].predict(X)
        
        # RMSE
        rmse = np.sqrt(mean_squared_error(y_true, y_pred))
        
        # MAE
        mae = mean_absolute_error(y_true, y_pred)
        
        # MAPE
        mape = np.mean(np.abs((y_true - y_pred) / y_true)) * 100
        
        # Direction accuracy
        direction_correct = ((y_true > 0) == (y_pred > 0)).sum()
        direction_acc = direction_correct / len(y_true) * 100
        
        metrics[horizon] = {
            'rmse': rmse,
            'mae': mae,
            'mape': mape,
            'direction_accuracy': direction_acc,
            'n_samples': len(y_true)
        }
        
        logger.info(f"  {horizon}: Accuracy={direction_acc:.1f}% | MAPE={mape:.1f}% | RMSE={rmse:.3f}")
    
    return metrics
```

---

### ━━━ modules/report_generator.py ━━━

```python
"""Report Generator - Generación de PDF (simplificado)"""
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from reportlab.lib.units import inch
from datetime import datetime
import logging

logger = logging.getLogger(__name__)

def generate_pdf_report(companies, predictions, metrics, macro_data, 
                       news_data, economic_measures):
    """Generar informe PDF"""
    logger.info("="*60)
    logger.info("FASE 5: GENERACIÓN DE INFORME PDF")
    logger.info("="*60)
    
    filename = f"outputs/informe_mercado_{datetime.now():%Y-%m-%d}.pdf"
    
    c = canvas.Canvas(filename, pagesize=letter)
    width, height = letter
    
    # Título
    c.setFont("Helvetica-Bold", 20)
    c.drawString(inch, height - inch, "Predictor de Mercado Argentino")
    
    c.setFont("Helvetica", 12)
    c.drawString(inch, height - 1.5*inch, f"Fecha: {datetime.now():%d/%m/%Y}")
    
    # Resumen de métricas
    y = height - 2.5*inch
    c.drawString(inch, y, "Métricas del Modelo:")
    y -= 0.3*inch
    
    for horizon, m in metrics.items():
        text = f"  {horizon}: Accuracy={m['direction_accuracy']:.1f}% | MAPE={m['mape']:.1f}%"
        c.drawString(inch, y, text)
        y -= 0.25*inch
    
    # Top 5 predicciones
    y -= 0.5*inch
    c.drawString(inch, y, "Top 5 Oportunidades (2 semanas):")
    y -= 0.3*inch
    
    # Ordenar por predicción 2w
    sorted_companies = sorted(companies, 
                            key=lambda x: predictions.get(x['ticker'], {}).get('2w', {}).get('return_pred', -999),
                            reverse=True)[:5]
    
    for company in sorted_companies:
        ticker = company['ticker']
        pred = predictions.get(ticker, {}).get('2w', {})
        ret = pred.get('return_pred', 0)
        prob = pred.get('prob_alcista', 0)
        
        text = f"  {ticker}: {ret:+.1f}% (Prob: {prob*100:.0f}%)"
        c.drawString(inch, y, text)
        y -= 0.25*inch
    
    # Disclaimer
    y = inch
    c.setFont("Helvetica", 8)
    c.drawString(inch, y, "DISCLAIMER: Este informe es generado automáticamente y no constituye asesoramiento financiero.")
    
    c.save()
    
    logger.info(f"✓ PDF generado: {filename}")
    logger.info("✓ FASE 5 COMPLETADA")
    
    return filename
```

---

## 🎯 PASO 3: Ejecutar el Proyecto

Una vez copiados todos los archivos:

```bash
# 1. Activar entorno virtual
source venv/bin/activate  # Linux/Mac
# venv\Scripts\activate   # Windows

# 2. Instalar dependencias
pip install -r requirements.txt

# 3. Configurar .env (copiar de .env.example)
cp .env.example .env
nano .env  # Editar con tus credenciales

# 4. Ejecutar
python predictor.py
```

---

## ⚠️ NOTAS IMPORTANTES

### Versión Actual: MOCK/PROTOTYPE

Este código usa DATOS SINTÉTICOS para:
- Precios históricos
- Noticias
- Medidas económicas

### Para Producción Real

Debes implementar:

1. **IOL API real** en `data_fetcher.py`:
   - Autenticación con tokens
   - Endpoints reales
   - Rate limiting

2. **ArgentStats API real** en `data_fetcher.py`:
   - API key válida
   - Manejo de errores

3. **Ollama + Web Search** en `news_searcher.py`:
   - Ollama corriendo localmente
   - Integración con web search
   - Parseo de JSON

4. **Embeddings reales** en `feature_engineering.py`:
   - sentence-transformers
   - 384 dimensiones

5. **Optuna** en `model_trainer.py`:
   - Hyperparameter tuning
   - 50+ trials
   - TimeSeriesSplit

---

## 📚 Recursos

- **IOL API**: https://api.invertironline.com/
- **ArgentStats**: https://argenstats.com.ar/
- **Ollama**: https://ollama.com/
- **XGBoost**: https://xgboost.readthedocs.io/

---

## ✅ Testing Rápido

Para probar el sistema sin APIs reales:

```bash
python predictor.py
```

El sistema usará datos MOCK y generará un PDF de prueba.

---

**FIN IMPLEMENTACIÓN COMPLETA**

