"""
Tabla de RESULTADOS.md para una o más corridas de programa_original.py, y la diferencia entre las dos primeras.

    python comparar_fuentes.py <plazo: 10, 21 o 126> <prefijo>=<precios.parquet> [<prefijo>=<precios.parquet> ...]

Cada prefijo busca salidas/base/<prefijo>_*.pkl. Intervalos del 95 % por bloques de dos plazos.
"""
import glob
import pickle
import sys

import numpy as np
import pandas as pd

from experimento import bootstrap
from modules.feature_engineering import volatilidad
from modules.model_trainer import calibrar, rango

CLAVES = {10: '2w', 21: '1m', 126: '6m'}


def casos(prefijo, archivo, h):
    """Una fila por predicción con resultado conocido: qué dijo, qué pasó y el rango nuevo (como evaluar_rangos.py)."""
    c = pd.read_parquet(archivo).pivot(index='date', columns='ticker', values='close').sort_index()
    # a h ruedas de cada empresa, como el programa: un día sin dato no corre el plazo de las demás
    y = c.apply(lambda s: s.dropna().shift(-h) / s.dropna() - 1)
    dias, k, partes, senales = 3650 if h == 126 else 1095, CLAVES[h], [], []
    for f in sorted(glob.glob(f'salidas/base/{prefijo}_*.pkl')):
        with open(f, 'rb') as g:
            r = pickle.load(g)
        if k not in r['viv']:
            continue
        T, x, m = r['T'], r['viv'][k], r['met'][k]
        d = c.loc[(c.index >= T - pd.Timedelta(days=dias)) & (c.index < T + pd.DateOffset(months=3)), sorted(x.ticker.unique())]
        vol = d.apply(lambda s: volatilidad(s.dropna()))
        # solo resultados que ya se conocían en T
        previo = d[d.index < T].apply(lambda s: s.dropna().shift(-h) / s.dropna() - 1).stack()
        z = x.join(vol.stack().rename('vol'), on=['date', 'ticker']).join(y.stack().rename('y'), on=['date', 'ticker'])
        z['lo'], z['hi'] = rango(z.vol, h, calibrar(previo, vol.stack().reindex(previo.index), h))
        partes.append(z.dropna(subset=['y', 'vol']))
        senales.append(m['ventaja_ic_min'] > 0 and m['ventaja_baja_ic_min'] > 0)
    return pd.concat(partes), senales


def por_fecha(v):
    """Promedio diario de cada medida: las empresas de un mismo día no son datos independientes."""
    t = pd.DataFrame({'acierto': (v.y_pred > 0) == (v.y > 0), 'siempre_sube': v.y > 0,
                      'error': (v.y - v.y_pred).abs(), 'error_de_decir_0': v.y.abs(),
                      'debajo': v.y < v.lo, 'adentro': (v.y >= v.lo) & (v.y <= v.hi), 'encima': v.y > v.hi})
    t = t.astype(float).groupby(v.date).mean()
    t['ventaja'] = t.acierto - t.siempre_sube
    t['error_de_mas'] = t.error - t.error_de_decir_0
    return t * 100


def con_margen(x, h):
    """Media e intervalo; con menos de tres bloques de dos plazos el sorteo no dice nada y no se inventa uno."""
    x = x.dropna()
    if len(x) < 6 * h:
        return f'{x.mean():.1f} (sin margen)'
    return '{:.1f} [{:.1f}; {:.1f}]'.format(*bootstrap(x, bloque=2 * h)[:3])


if __name__ == '__main__':
    h = int(sys.argv[1])
    tablas, filas = {}, {}
    for prefijo, archivo in (a.split('=') for a in sys.argv[2:]):
        v, senales = casos(prefijo, archivo, h)
        t = tablas[prefijo] = por_fecha(v)
        filas[prefijo] = {'casos': len(v), 'fechas': f'{t.index[0].date()} a {t.index[-1].date()}',
                          'períodos sin superponer': round(len(t) / h, 1), 'con señal': f'{sum(senales)} de {len(senales)}'}
        filas[prefijo] |= {k: con_margen(t[k], h) for k in t}
    nombres = list(tablas)
    if len(nombres) > 1:
        a, b = tablas[nombres[0]].align(tablas[nombres[1]], join='inner')
        filas[f'{nombres[0]} - {nombres[1]}'] = {k: con_margen(a[k] - b[k], h) for k in a}
    pd.set_option('display.width', 250, 'display.max_columns', None)
    print(f'\n== {h} ruedas (en %, o puntos porcentuales) ==\n{pd.DataFrame(filas).fillna("").to_string()}')
