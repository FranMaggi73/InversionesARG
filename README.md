# 📊 Predictor de Mercado Argentino v1.0

Sistema de predicción de acciones del Merval usando ML + LLM.

## 🚀 Quick Start

1. Configurar entorno (ver SETUP.md)
2. Copiar .env.example a .env y completar credenciales
3. Ejecutar: `python predictor.py`

## 📁 Estructura

```
predictor_merval/
├── predictor.py          # Script principal
├── config.py             # Configuración
├── modules/              # Módulos del sistema
├── tests/                # Tests (sin red ni credenciales)
├── logs/                 # Logs de ejecución
└── outputs/              # Informes PDF generados
```

## 📖 Documentación

- **SETUP.md**: Guía completa de instalación y configuración
- **config.py**: Todos los parámetros configurables

## ⚡ Features

- Análisis de top 20 empresas del Merval
- Datos cuantitativos (IOL + API oficial del BCRA v4.0)
- Datos cualitativos (noticias vía LLM)
- Feature engineering con 400+ features
- Modelo XGBoost optimizado con Optuna
- Predicciones a 14, 30 y 180 ruedas ("2 semanas", "1 mes", "6 meses")
- Informe PDF profesional automático

## 🎯 Requisitos

- Python 3.10+
- NVIDIA GPU con CUDA 12.x (opcional pero recomendado)
- Ollama con llama3.1:8b
- Credenciales de IOL (el BCRA no pide credenciales)

## 📊 Output

El sistema genera un PDF con:
- Predicciones por empresa y horizonte
- Rango de error medido fuera de muestra
- Análisis sectorial
- Contexto macroeconómico
- Métricas fuera de muestra: modelo vs "siempre sube" y vs comprar y mantener
- Alerta en rojo si falta o está vieja una serie del BCRA

También escribe `outputs/ultimo_informe.json` con los mismos resultados, para la interfaz local.

## 🔬 Cómo se mide el modelo

- El 40% final de las fechas se reserva para medir; Optuna solo ve fechas anteriores.
- Todos los tickers se cortan en la misma fecha y se purgan las filas cuyo retorno
  objetivo termina dentro del período de test.
- La cartera simulada rebalancea cada 14 o 30 ruedas (sin solaparse), paga comisión y
  se compara con comprar y mantener. Los retornos son en **pesos nominales**.
- Si la historia no alcanza, se informa "no evaluable" y no se predice ese horizonte.
  Con 3 años de datos, eso pasa siempre con 6 meses.

Comisión supuesta (0,6% por operación), tamaño del test y ventas en corto se configuran en
`EvaluationConfig`; los rezagos de publicación del BCRA, en `DataConfig` (`config.py`).

**Limitaciones:** se usan las empresas que hoy integran el panel (sesgo de supervivencia),
la serie ajustada de IOL se recalcula con dividendos y splits posteriores, y las series del
BCRA son las vigentes hoy, con sus revisiones.

## 🧪 Tests

```
pip install -r requirements.txt
python -m pytest
```
