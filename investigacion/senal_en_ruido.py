"""H8: con precios al azar, ¿cuántas veces el programa diría que tiene señal? uso: ... parte/partes semillas"""
import logging
import sys
import warnings

from config import DataConfig
from modules.metrics import calculate_metrics
from modules.model_trainer import train_models
from tests.conftest import armar_dataset, precios_sinteticos

warnings.filterwarnings('ignore')
logging.disable(logging.CRITICAL)
DataConfig.HORIZONS = {'2w': 10, '1m': 21, '6m': 126}
i, k = map(int, sys.argv[1].split('/'))
for s in range(1000, 1000 + int(sys.argv[2]))[i::k]:
    ds = armar_dataset(precios_sinteticos(15, 750, seed=s))
    m = calculate_metrics(train_models(ds, n_trials=5, use_gpu=False)[2], ds)
    for h, x in ((h, x) for h, x in m.items() if x['evaluable']):
        dem = x['ventaja_ic_min'] > 0 and x['ventaja_baja_ic_min'] > 0
        print(s, h, int(dem), int(dem and x['cumulative_return'] > x['bh_cumulative_return']), round(x['accuracy'], 1), flush=True)
