# 🚀 GUÍA DE SETUP COMPLETA - Predictor de Mercado Argentino

## 📋 Tabla de Contenidos
1. [Verificación de Hardware](#1-verificación-de-hardware)
2. [Instalación de NVIDIA CUDA](#2-instalación-de-nvidia-cuda)
3. [Instalación de Python y Entorno Virtual](#3-instalación-de-python-y-entorno-virtual)
4. [Instalación de Dependencias](#4-instalación-de-dependencias)
5. [Configuración de Ollama](#5-configuración-de-ollama)
6. [Configuración de APIs](#6-configuración-de-apis)
7. [Verificación Final](#7-verificación-final)

---

## 1. Verificación de Hardware

### Verificar GPU NVIDIA:
```bash
# En Linux/Windows, verificar que la GPU es detectada
nvidia-smi
```

**Output esperado:**
```
+-----------------------------------------------------------------------------+
| NVIDIA-SMI 535.xx       Driver Version: 535.xx       CUDA Version: 12.1   |
|-------------------------------+----------------------+----------------------+
| GPU  Name        Persistence-M| Bus-Id        Disp.A | Volatile Uncorr. ECC |
|   0  NVIDIA GeForce RTX 2060  Off  | 00000000:01:00.0 On |                  N/A |
```

Si no aparece, instalar drivers NVIDIA desde: https://www.nvidia.com/Download/index.aspx

---

## 2. Instalación de NVIDIA CUDA

### Para Ubuntu/Debian:
```bash
# 1. Descargar CUDA Toolkit 12.1
wget https://developer.download.nvidia.com/compute/cuda/repos/ubuntu2204/x86_64/cuda-keyring_1.1-1_all.deb
sudo dpkg -i cuda-keyring_1.1-1_all.deb
sudo apt-get update
sudo apt-get -y install cuda-toolkit-12-1

# 2. Agregar a PATH
echo 'export PATH=/usr/local/cuda-12.1/bin:$PATH' >> ~/.bashrc
echo 'export LD_LIBRARY_PATH=/usr/local/cuda-12.1/lib64:$LD_LIBRARY_PATH' >> ~/.bashrc
source ~/.bashrc

# 3. Verificar instalación
nvcc --version
```

### Para Windows:
1. Descargar CUDA Toolkit 12.1: https://developer.nvidia.com/cuda-12-1-0-download-archive
2. Ejecutar instalador (opción Express)
3. Reiniciar PC
4. Verificar: `nvcc --version` en CMD

---

## 3. Instalación de Python y Entorno Virtual

```bash
# 1. Verificar Python 3.10+ instalado
python3 --version  # Debe ser >= 3.10

# 2. Instalar venv si no está
sudo apt-get install python3-venv  # Ubuntu/Debian
# En Windows ya viene con Python

# 3. Crear entorno virtual
cd predictor_merval
python3 -m venv venv

# 4. Activar entorno
# Linux/Mac:
source venv/bin/activate
# Windows:
venv\Scripts\activate

# Deberías ver (venv) al inicio del prompt
```

---

## 4. Instalación de Dependencias

```bash
# Asegúrate de estar en el entorno virtual (venv)

# 1. Actualizar pip
pip install --upgrade pip

# 2. Instalar PyTorch con CUDA
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu121

# 3. Verificar que PyTorch detecta CUDA
python -c "import torch; print(f'CUDA available: {torch.cuda.is_available()}'); print(f'CUDA version: {torch.version.cuda}'); print(f'Device: {torch.cuda.get_device_name(0) if torch.cuda.is_available() else \"CPU\"}')"

# Output esperado:
# CUDA available: True
# CUDA version: 12.1
# Device: NVIDIA GeForce RTX 2060

# 4. Instalar resto de dependencias
pip install -r requirements.txt

# 5. Instalar XGBoost con soporte GPU
pip install xgboost --config-settings=use_cuda=True

# 6. (OPCIONAL) Instalar CuPy para aceleración GPU adicional
# pip install cupy-cuda12x

# 7. (OPCIONAL) Instalar RAPIDS para DataFrames en GPU
# pip install cudf-cu12 cuml-cu12
# Nota: RAPIDS requiere más memoria GPU y puede dar conflictos
```

---

## 5. Configuración de Ollama

### Instalar Ollama:

**Linux:**
```bash
curl -fsSL https://ollama.com/install.sh | sh
```

**Windows:**
1. Descargar desde: https://ollama.com/download
2. Ejecutar instalador

**Verificar instalación:**
```bash
ollama --version
```

### Descargar modelo Llama 3.1 8B:
```bash
# Este comando descarga ~4.7GB
ollama pull llama3.1:8b

# Verificar que está disponible
ollama list
```

### Iniciar servidor Ollama:
```bash
# En una terminal separada, dejar corriendo:
ollama serve

# O en background:
nohup ollama serve > /tmp/ollama.log 2>&1 &
```

### Probar Ollama:
```bash
# Test básico
ollama run llama3.1:8b "Hola, ¿puedes responder en JSON?"

# Debería responder en segundos
```

---

## 6. Configuración de APIs

### 6.1 Crear archivo .env:
```bash
# En la raíz del proyecto
touch .env
nano .env  # O usar tu editor favorito
```

### 6.2 Contenido del archivo .env:
```env
# ===== InvertirOnline API =====
# Registrarse en: https://www.invertironline.com/
IOL_USERNAME=tu_usuario_iol
IOL_PASSWORD=tu_password_iol

# ===== ArgentStats API =====
# Registrarse (gratis) en: https://argenstats.com.ar/
ARGENSTATS_API_KEY=tu_api_key_argenstats

# ===== Ollama =====
OLLAMA_HOST=http://localhost:11434

# ===== Configuración =====
LOG_LEVEL=INFO
ENABLE_GPU_ACCELERATION=true
```

### 6.3 Obtener credenciales:

**InvertirOnline (IOL):**
1. Ir a: https://www.invertironline.com/
2. Registrarse (gratis)
3. Usuario y contraseña son los de tu cuenta

**ArgentStats:**
1. Ir a: https://argenstats.com.ar/
2. Crear cuenta (gratis)
3. En tu perfil, generar API Key
4. Copiar la key

---

## 7. Verificación Final

### Script de verificación completa:
```bash
cd predictor_merval
python -c "
import sys
import torch
import requests
from sentence_transformers import SentenceTransformer
import pandas as pd
import numpy as np
import xgboost as xgb
from dotenv import load_dotenv
import os

print('=== VERIFICACIÓN DEL ENTORNO ===\n')

# 1. Python
print(f'✓ Python: {sys.version}')

# 2. CUDA
cuda_available = torch.cuda.is_available()
print(f'{"✓" if cuda_available else "✗"} CUDA: {cuda_available}')
if cuda_available:
    print(f'  - Device: {torch.cuda.get_device_name(0)}')
    print(f'  - VRAM: {torch.cuda.get_device_properties(0).total_memory / 1e9:.1f} GB')

# 3. XGBoost GPU
try:
    xgb_gpu = xgb.XGBRegressor(tree_method='hist', device='cuda')
    print('✓ XGBoost GPU: Disponible')
except:
    print('✗ XGBoost GPU: No disponible (usando CPU)')

# 4. Sentence Transformers
try:
    model = SentenceTransformer('paraphrase-multilingual-MiniLM-L12-v2')
    print('✓ Sentence Transformers: OK')
except Exception as e:
    print(f'✗ Sentence Transformers: Error - {e}')

# 5. Ollama
try:
    response = requests.get('http://localhost:11434/api/tags', timeout=2)
    if response.status_code == 200:
        models = response.json().get('models', [])
        llama_found = any('llama3.1' in m['name'] for m in models)
        print(f'{"✓" if llama_found else "✗"} Ollama: {"OK" if llama_found else "llama3.1:8b no encontrado"}')
    else:
        print('✗ Ollama: Servidor no responde')
except:
    print('✗ Ollama: No está corriendo (ejecutar: ollama serve)')

# 6. .env
load_dotenv()
iol_user = os.getenv('IOL_USERNAME')
argent_key = os.getenv('ARGENSTATS_API_KEY')
print(f'{"✓" if iol_user else "✗"} IOL Config: {"Configurado" if iol_user else "Falta .env"}')
print(f'{"✓" if argent_key else "✗"} ArgentStats Config: {"Configurado" if argent_key else "Falta .env"}')

print('\n=== FIN VERIFICACIÓN ===')
"
```

**Output esperado:**
```
=== VERIFICACIÓN DEL ENTORNO ===

✓ Python: 3.10.x
✓ CUDA: True
  - Device: NVIDIA GeForce RTX 2060
  - VRAM: 6.0 GB
✓ XGBoost GPU: Disponible
✓ Sentence Transformers: OK
✓ Ollama: OK
✓ IOL Config: Configurado
✓ ArgentStats Config: Configurado

=== FIN VERIFICACIÓN ===
```

---

## 🚨 Troubleshooting Común

### Problema: CUDA not available
```bash
# Verificar drivers
nvidia-smi

# Reinstalar PyTorch con CUDA
pip uninstall torch torchvision torchaudio
pip install torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu121
```

### Problema: Ollama no responde
```bash
# Verificar proceso
ps aux | grep ollama

# Iniciar manualmente
ollama serve

# En otra terminal
ollama pull llama3.1:8b
```

### Problema: Out of Memory GPU
```bash
# Reducir batch size en config.py
# Usar CPU para algunos procesos
# Cerrar otras aplicaciones usando GPU
```

### Problema: APIs no funcionan
```bash
# Verificar .env
cat .env

# Test manual
python -c "
from dotenv import load_dotenv
import os
load_dotenv()
print('IOL User:', os.getenv('IOL_USERNAME'))
print('ArgentStats Key:', os.getenv('ARGENSTATS_API_KEY')[:10] + '...')
"
```

---

## ✅ Siguiente Paso

Una vez que todo esté ✓, puedes ejecutar:
```bash
python predictor.py
```

¡El sistema debería arrancar sin errores!
