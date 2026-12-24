"""H7 y H8 sobre las mismas corridas trimestrales del programa original.
uso: evaluar_rangos.py <precios.parquet> <prefijo de corridas, ej. salidas/base/n5> [6m]"""
import glob
import pickle
import sys

import numpy as np
import pandas as pd

from experimento import bootstrap
from modules.feature_engineering import volatilidad
from modules.model_trainer import calibrar, rango

D = pd.read_parquet(sys.argv[1])
C = D.pivot(index='date', columns='ticker', values='close').sort_index()
corridas = [pickle.load(open(f, 'rb')) for f in sorted(glob.glob(sys.argv[2] + '_*.pkl'))]
winkler = lambda y, lo, hi: (hi - lo) + 10 * np.maximum(lo - y, 0) + 10 * np.maximum(y - hi, 0)

LARGO = '6m' in sys.argv[3:]
for k, h in ((('6m', 126),) if LARGO else (('2w', 10), ('1m', 21))):
    partes = []
    for r in corridas:
        if k not in r['viv']:
            continue
        T, x = r['T'], r['viv'][k]
        c = C[sorted(x.ticker.unique())]
        c = c[(c.index >= T - pd.Timedelta(days=3650 if LARGO else 1095)) & (c.index < T + pd.DateOffset(months=3))]
        vol = c.apply(lambda s: volatilidad(s.dropna()))
        y = c[c.index < T].apply(lambda s: s.dropna().shift(-h) / s.dropna() - 1)
        q = calibrar(y.stack(), vol.loc[y.index].stack().reindex(y.stack().index), h)
        z = x.join(vol.stack().rename('vol'), on=['date', 'ticker'])
        z['nlo'], z['nhi'] = rango(z.vol, h, q)
        # el centro del rango nuevo en vez del número del modelo; y la regla "sin señal"
        m = r['met'][k]
        z['senal'] = m['ventaja_ic_min'] > 0 and m['ventaja_baja_ic_min'] > 0
        partes.append(z)
    V = pd.concat(partes)
    V = V.join((C.shift(-h) / C - 1).stack().rename('y'), on=['date', 'ticker']).dropna(subset=['y', 'vol'])
    f = V.date
    viejo, nuevo = winkler(V.y, V.lo, V.hi).groupby(f).mean(), winkler(V.y, V.nlo, V.nhi).groupby(f).mean()
    cv = ((V.y >= V.lo) & (V.y <= V.hi)).groupby(f).mean()
    cn = ((V.y >= V.nlo) & (V.y <= V.nhi)).groupby(f).mean()
    rng = np.random.default_rng(3)
    d = (nuevo - viejo).to_numpy()
    ini = rng.integers(0, len(d), (10000, len(d) // 63 + 1))
    s = np.concatenate([[0], np.cumsum(np.tile(d, 2))])
    ic = np.quantile((s[ini + 63] - s[ini]).mean(axis=1) / 63, [0.0125, 0.9875]) * 100
    tri = lambda x: np.quantile(x.groupby(x.index.to_period('Q')).mean(), [.1, .9]).round(2)
    poremp = lambda lo, hi: ((V.y >= V[lo]) & (V.y <= V[hi])).groupby(V.ticker).mean().agg(['min', 'max']).round(2).tolist()
    print(f'== {k}: {len(V)} casos')
    print('  contiene %: antes', np.round(np.array(bootstrap(cv)[:3]) * 100, 1), '| nuevo', np.round(np.array(bootstrap(cn)[:3]) * 100, 1))
    print('  por trimestre p10-p90: antes', tri(cv), 'nuevo', tri(cn), '| por empresa: antes', poremp('lo', 'hi'), 'nuevo', poremp('nlo', 'nhi'))
    print('  abajo/arriba nuevo %', round((V.y < V.nlo).mean() * 100, 1), round((V.y > V.nhi).mean() * 100, 1))
    print('  ancho medio pp', round((V.hi - V.lo).mean() * 100, 1), round((V.nhi - V.nlo).mean() * 100, 1),
          '| Winkler', round(viejo.mean() * 100, 1), round(nuevo.mean() * 100, 1), 'dif', round(d.mean() * 100, 2), 'IC97,5', ic.round(2))
    print('  H8: filas con señal', int(V.senal.sum()), '| error abs mostrando siempre', round((V.y - V.y_pred).abs().mean() * 100, 2),
          '| diciendo 0', round(V.y.abs().mean() * 100, 2))
