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
