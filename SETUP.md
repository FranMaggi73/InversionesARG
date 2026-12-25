# Preparar el predictor

Esto es solo para el predictor de la terminal. Para la página, ver [nube/README.md](nube/README.md).

## Qué hace falta

- Python 3.10 o más nuevo.
- Una cuenta de [InvertirOnline](https://www.invertironline.com), con acceso a su API.
- Opcional: una placa NVIDIA. Sin ella usa el procesador.
- Opcional: [Ollama](https://ollama.com/download), para resumir las noticias. Sin él, el informe trae los titulares sin resumir.

## Instalar

```
python -m venv venv
```

Activá el entorno con `venv\Scripts\activate` en Windows, o `source venv/bin/activate` en Linux y Mac. Después:

```
pip install -r requirements.txt
```

Para usar la placa NVIDIA, PyTorch tiene que estar instalado con CUDA: el comando para tu equipo está en [pytorch.org](https://pytorch.org/get-started/locally/). Se comprueba con:

```
python -c "import torch; print(torch.cuda.is_available())"
```

## Configurar

Copiá `.env.example` como `.env` y completalo:

| Variable | Para qué |
|---|---|
| `IOL_USERNAME`, `IOL_PASSWORD` | Tu cuenta de InvertirOnline. Obligatorias |
| `OLLAMA_HOST` | Dónde está Ollama. Por defecto, `http://localhost:11434` |
| `LOG_LEVEL` | Cuánto detalle muestra. Por defecto, `INFO` |

Git ignora el archivo `.env`: no lo subas ni lo compartas. El Banco Central no pide cuenta ni clave.

Si vas a usar Ollama, bajá el modelo una vez:

```
ollama pull llama3.1:8b
```

## Usar

```
python predictor.py --quick   # 5 intentos para configurar el modelo
python predictor.py           # 50 intentos: tarda más
```

Deja un PDF y `ultimo_informe.json` en `outputs/`, y el registro en `logs/`.

## Probar

No usa la red ni tu cuenta:

```
python -m pytest
```

## Si algo falla

- **«IOL_USERNAME no configurado en .env»:** falta el archivo `.env` en la raíz o está incompleto.
- **`torch.cuda.is_available()` da `False`:** revisá el controlador con `nvidia-smi` y reinstalá PyTorch con CUDA. Igual funciona sin la placa.
- **Ollama no disponible:** abrilo o corré `ollama serve`. No frena el informe.
