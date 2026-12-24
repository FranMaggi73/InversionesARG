"""Junta lo que bajó bajar.py en datos/precios.parquet y baja las series del BCRA. Necesita PYTHONPATH al repositorio."""
import json
import pathlib
import pickle

import pandas as pd

from modules.data_fetcher import BCRAOficialClient

partes = []
for f in sorted(pathlib.Path('datos/crudo').glob('*.json')):
    d = pd.DataFrame(json.loads(f.read_text()))
    d['date'] = pd.to_datetime(d['date'])
    partes.append(d.assign(ticker=f.stem))
pd.concat(partes, ignore_index=True).to_parquet('datos/precios.parquet')

BCRAOficialClient.HEADERS = {'User-Agent': 'python-requests (investigacion personal)'}
with open('datos/macro.pkl', 'wb') as f:
    pickle.dump(BCRAOficialClient().get_all_series(desde='2003-01-01'), f)
