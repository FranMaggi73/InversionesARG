"""
Banco de pruebas de las hipótesis de HIPOTESIS.md. Solo para investigar: el programa no lo usa.

    python experimento.py <precios.parquet> <variante> <salida.pkl> [desde hasta]

Panel de cada trimestre: las 20 empresas más operadas en las 126 ruedas ANTERIORES (no las
de hoy), con al menos 252 ruedas de historia. Se reentrena cada trimestre solo con filas
cuyo resultado ya se conocía. Se decide al cierre de t y se opera al cierre de t+1.
"""
import pickle
import sys

import numpy as np
import pandas as pd

HORIZONTES = {'2w': 10, '1m': 21}
CHICAS = ['r5', 'r21', 'r63', 'r126', 'mom', 'vol', 'dist', 'volumen']
VARIANTES = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6']
VENTANA = 756  # tres años, lo que baja el programa


def cargar(archivo):
    d = pd.read_parquet(archivo)
    c = d.pivot(index='date', columns='ticker', values='close').sort_index()
    v = d.pivot(index='date', columns='ticker', values='volume').reindex(c.index)
    return c, v


def paneles(c, v, desde, hasta):
    """{inicio de trimestre: tickers}, elegidos con datos anteriores a esa fecha."""
    monto = c * v
    out = {}
    for t in pd.date_range(desde, hasta, freq='QS'):
        previas = c.index[c.index < t]
        ult = previas[-126:]
        ok = c.loc[previas].notna().sum() >= 252
        ok &= c.loc[ult].notna().mean() > 0.9
        out[t] = list(monto.loc[ult].median()[ok].nlargest(20).index)
    return out


def variables(c, v):
    """Variables chicas, sin escala de precios, como puesto (0 a 1) entre empresas del día."""
    p = c.ffill(limit=5)
    r = np.log(p).diff()
    return {
        'r5': np.log(p / p.shift(5)), 'r21': np.log(p / p.shift(21)), 'r63': np.log(p / p.shift(63)),
        'r126': np.log(p / p.shift(126)), 'mom': np.log(p.shift(21) / p.shift(252)),
        'vol': r.rolling(63, min_periods=40).std(), 'dist': p / p.rolling(252, min_periods=126).max() - 1,
        'volumen': np.log((v * p).rolling(5).mean() / (v * p).rolling(63, min_periods=40).mean()),
    }


def tabla(c, v, tickers, h, dias):
    """Filas (fecha, ticker) con variables en puestos y objetivo relativo a la mediana del panel."""
    dias = dias[-(VENTANA * 10):]
    X = {k: (x[tickers].loc[dias].rank(axis=1, pct=True) - 0.5).fillna(0.0) for k, x in variables(c, v).items()}
    p = c[tickers].ffill(limit=5)
    y = np.log(p.shift(-h - 1) / p.shift(-1)).loc[dias]
    df = pd.concat({k: x.stack() for k, x in X.items()}, axis=1)
    df['y'] = y.sub(y.median(axis=1), axis=0).stack()
    df['activo'] = p.loc[dias].notna().stack()
    return df[df.activo].drop(columns='activo')


def xgb(prof=3):
    import xgboost
    return xgboost.XGBRegressor(n_estimators=150, max_depth=prof, learning_rate=0.03, subsample=0.8,
                                colsample_bytree=0.8, min_child_weight=50, reg_lambda=5.0,
                                tree_method='hist', random_state=42, n_jobs=1)


def ridge():
    from sklearn.linear_model import Ridge
    return Ridge(alpha=1000.0)


def predecir(variante, c, v, panel, desde, hasta, barajar=None):
    """{horizonte: DataFrame fecha x ticker con la señal}. H1 usa las columnas del programa."""
    out = {}
    for nombre, h in HORIZONTES.items():
        partes = []
        for t, tk in panel.items():
            fin = t + pd.DateOffset(months=3)
            dias = c.index[c.index < min(fin, pd.Timestamp(hasta) + pd.Timedelta(days=1))]
            antes = dias[dias < t]
            largo = len(antes) if variante == 'H4' else VENTANA
            usar = dias[dias >= antes[-min(largo, len(antes))]]
            df = (columnas_programa if variante == 'H1' else tabla)(c, v, tk, h, usar)
            fechas = df.index.get_level_values(0)
            # el resultado de la fila t se conoce en t+1+h: la última útil es h+2 ruedas antes
            tr = df[fechas <= antes[-(h + 2)]].dropna(subset=['y'])
            te = df[fechas >= t]
            cols = [x for x in df.columns if x != 'y']
            y = tr.y.clip(*tr.y.quantile([0.01, 0.99]))
            modelos = {'H1': [xgb], 'H2': [xgb], 'H3': [ridge], 'H4': [ridge], 'H6': [ridge],
                       'H5': [ridge, xgb, lambda: xgb(2)]}[variante]
            preds = []
            for m in modelos:
                m = m().fit(tr[cols], y)
                preds.append(pd.Series(m.predict(te[cols]).astype(float), te.index))
            partes.append(sum(preds) / len(preds))
        out[nombre] = pd.concat(partes).unstack().sort_index()
    return out


def columnas_programa(c, v, tickers, h, dias):
    """H1: las columnas técnicas de hoy (con su escala en pesos), cambia solo el objetivo."""
    import contextlib
    import io
    from modules.feature_engineering import calculate_technical_indicators
    partes = []
    for t in tickers:
        d = pd.DataFrame({'close': c[t], 'volume': v[t]}).loc[dias].dropna()
        with contextlib.redirect_stdout(io.StringIO()):
            partes.append(calculate_technical_indicators(d).assign(ticker=t))
    df = pd.concat(partes).set_index('ticker', append=True)
    y = tabla(c, v, tickers, h, dias)['y']
    y.index.names = df.index.names
    return df.replace([np.inf, -np.inf], np.nan).fillna(0).join(y)


def cartera(senal, c, panel, h, corrimiento, comision=0.006, umbral=None):
    """
    (exceso log por período, rotación, fechas) contra el panel en partes iguales, que también paga.
    Compra el tercio con mejor señal; con `umbral`, donde no lo supera queda en el panel.
    """
    p = c.ffill()
    pos = {d: i for i, d in enumerate(c.index)}
    inicios = np.array(sorted(panel))
    w0 = b0 = pd.Series(dtype=float)
    ex, rot, fechas = [], [], []
    for a in senal.index[corrimiento::h]:
        i = pos[a]
        if i + 1 + h >= len(p):
            break
        s = senal.loc[a].dropna()
        s = s[s.index.isin(panel[inicios[inicios <= a][-1]])]
        r = p.iloc[i + 1 + h][s.index] / p.iloc[i + 1][s.index] - 1
        b = pd.Series(1 / len(s), s.index)
        k = max(1, round(len(s) / 3))
        w = pd.Series(0.0, s.index)
        w[s.nlargest(k).index] = 1 / k
        if umbral is not None and s.nlargest(k).mean() <= umbral:
            w = b.copy()
        neto = []
        for actual, previo in ((w, w0), (b, b0)):
            t = actual.sub(previo, fill_value=0).abs().sum()
            neto.append(np.log1p((actual * r).sum()) + np.log1p(-comision * t))
            if actual is w:
                rot.append(t)
        ex.append(neto[0] - neto[1])
        fechas.append(a)
        w0, b0 = w * (1 + r) / (1 + (w * r).sum()), b * (1 + r) / (1 + (b * r).sum())
    return np.array(ex), np.array(rot), pd.DatetimeIndex(fechas)


def exceso_diario(senal, c, panel, h, umbral=None):
    """Promedio de 5 fechas de arranque, como serie mensual de exceso log neto."""
    series = []
    for k in np.linspace(0, h, 5, endpoint=False).astype(int):
        ex, rot, f = cartera(senal, c, panel, h, k, umbral=umbral)
        series.append(pd.Series(ex / h, f).reindex(c.index[(c.index >= f[0])]).ffill(limit=h - 1))
    return pd.concat(series, axis=1).mean(axis=1).dropna(), rot.mean()


def ic_diario(senal, c, h):
    p = c.ffill(limit=5)
    y = np.log(p.shift(-h - 1) / p.shift(-1)).reindex(senal.index)[senal.columns].where(senal.notna())
    s = senal.where(y.notna())
    return s.rank(axis=1).corrwith(y.rank(axis=1), axis=1).dropna()


def bootstrap(x, bloque=63, n=10000, semilla=7):
    """(media, ic_min, ic_max, p de una cola de que la media sea <= 0), por bloques de fechas."""
    x = np.asarray(x, float)
    N = len(x)
    rng = np.random.default_rng(semilla)
    ini = rng.integers(0, N, (n, int(np.ceil(N / bloque))))
    acum = np.concatenate([[0], np.cumsum(np.tile(x, 2))])
    medias = (acum[ini + bloque] - acum[ini]).mean(axis=1) / bloque
    lo, hi = np.quantile(medias, [0.025, 0.975])
    return x.mean(), lo, hi, (np.sum(medias - x.mean() >= x.mean()) + 1) / (n + 1)


def momentum(c, v, panel, desde, hasta):
    m = variables(c, v)['r126']
    m = m[(m.index >= desde) & (m.index <= hasta)]
    ini = np.array(sorted(panel))
    out = m.copy() * np.nan
    for t, tk in panel.items():
        f = (m.index >= t) & (m.index < t + pd.DateOffset(months=3))
        out.loc[f, tk] = m.loc[f, tk]
    return {k: out for k in HORIZONTES}


UMBRAL = 0.006 * 2  # H6: solo opina si el exceso estimado paga una ida y vuelta


def evaluar(variante, senales, c, panel):
    filas = []
    for k, h in HORIZONTES.items():
        d, rot = exceso_diario(senales[k], c, panel, h, UMBRAL if variante == 'H6' else None)
        m = np.array(bootstrap(d)[:3]) * 252 * 100
        ic = bootstrap(ic_diario(senales[k], c, h))
        filas.append(dict(variante=variante, plazo=k, exceso_anual=m[0], exc_min=m[1], exc_max=m[2],
                          p=bootstrap(d)[3], ic=ic[0], ic_min=ic[1], ic_max=ic[2], rotacion=rot, dias=len(d)))
    return filas


if __name__ == '__main__':
    archivo, variante, salida = sys.argv[1:4]
    desde, hasta = sys.argv[4:6] if len(sys.argv) > 4 else ('2010-01-01', '2024-12-31')
    c, v = cargar(archivo)
    pan = paneles(c, v, desde, hasta)
    s = momentum(c, v, pan, desde, hasta) if variante == 'momentum' else predecir(variante, c, v, pan, desde, hasta)
    pickle.dump({'senales': s, 'filas': evaluar(variante, s, c, pan)}, open(salida, 'wb'))
    print(pd.DataFrame(evaluar(variante, s, c, pan)).round(4).to_string(index=False))
