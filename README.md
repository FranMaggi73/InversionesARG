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
├── logs/                 # Logs de ejecución
└── outputs/              # Informes PDF generados
```

## 📖 Documentación

- **SETUP.md**: Guía completa de instalación y configuración
- **config.py**: Todos los parámetros configurables

## ⚡ Features

- Análisis de top 20 empresas del Merval
- Datos cuantitativos (IOL + ArgentStats APIs)
- Datos cualitativos (noticias vía LLM)
- Feature engineering con 400+ features
- Modelo XGBoost optimizado con Optuna
- Predicciones a 2 semanas, 1 mes y 6 meses
- Informe PDF profesional automático

## 🎯 Requisitos

- Python 3.10+
- NVIDIA GPU con CUDA 12.x (opcional pero recomendado)
- Ollama con llama3.1:8b
- Credenciales de IOL y ArgentStats

## 📊 Output

El sistema genera un PDF con:
- Predicciones por empresa y horizonte
- Probabilidades alcista/bajista
- Análisis sectorial
- Contexto macroeconómico
- Métricas de performance del modelo

