"""
Repite el estudio con los precios que la página guarda con «Descargar precios» y los compara con data912.

    python precios_iol.py <precios-iol-AAAA-MM-DD.json> [procesos]

Se corre en la carpeta de trabajo de RESULTADOS.md (fuera del repositorio), con datos/ y base/ ya
armados. El archivo de IOL también tiene que estar afuera: son precios de una cuenta y el
repositorio es público. No cambia hipótesis ni criterios. 2025-2026 ya se miró: cuenta como visto.
"""
import json
import logging
import pathlib
import subprocess
import sys

import numpy as np
import pandas as pd

from modules.data_fetcher import IOLDataFetcher
from modules.splits import CONFIRMADOS
from modules.validators import filtrar_validas

AQUI = pathlib.Path(__file__).resolve().parent
OHLC = ['open', 'high', 'low', 'close']
CAMPOS = {'fechaHora': 'date', 'apertura': 'open', 'maximo': 'high', 'minimo': 'low',
          'ultimoPrecio': 'close', 'volumenNominal': 'volume'}
SALTO = np.log(1.4)  # un cociente que cambia 40 % o más de un día al otro es un split, no un dividendo
SPLITS = {(s.ticker, s.fecha): s.proporcion for s in CONFIRMADOS}


def leer(archivo):
    """{(ticker, ajuste): tabla}. Si una serie vino en dos largos, queda la más larga."""
    ruta = pathlib.Path(archivo).resolve()
    if AQUI.parent in ruta.parents:
        raise SystemExit('Mové el archivo afuera del repositorio: es público y son precios de tu cuenta.')
    d = json.loads(ruta.read_text(encoding='utf-8'))
    if d.get('formato') != 'precios-iol' or d.get('version') != 1:
        raise SystemExit('No es un archivo de «Descargar precios».')
    print(f"Bajado el {d['bajado_en'][:10]}{'' if d['completo'] else ' (INCOMPLETO: faltan series)'}")
    if d.get('panel_fijo'):
        print('IOL no dio la lista de empresas: son las del panel del 24/12/2026.')
    for f in d.get('faltan', []):  # los archivos anteriores no lo traen
        print(f"  Falta {f['ticker']} {f['ajuste']} desde {f['desde']}: {f['motivo']}")
    series = {}
    for s in d['series']:
        t = pd.DataFrame(s['filas'])[list(CAMPOS)].rename(columns=CAMPOS)
        # como el programa: se ordena por hora, se sacan las filas rotas y recién ahí queda la última de cada día
        t['date'] = pd.to_datetime(t['date'], format='ISO8601').dt.tz_localize(None)
        t = IOLDataFetcher._drop_corrupt_rows(s['ticker'], t.fillna(0).sort_values('date', kind='stable'))
        t['date'] = t['date'].dt.normalize()
        t = t.drop_duplicates('date', keep='last').reset_index(drop=True)
        clave = s['ticker'], s['ajuste']
        if len(t) and len(t) > len(series.get(clave, ())):
            series[clave] = t
    return series


def cambios(cociente, ruedas=20):
    """
    Escalones del cociente entre dos series del mismo papel: (splits, ajustes chicos, como dividendos).
    Un ajuste cambia el nivel y se queda; dos cierres apenas distintos van y vienen. Por eso se comparan
    las medianas de las ruedas de antes y de después. Los de menos de 1 % no se distinguen del ruido, y dos
    a menos de `ruedas` de distancia cuentan como uno.
    """
    q = np.log(cociente)
    antes = q.rolling(ruedas, min_periods=5).median().shift(1)
    despues = q[::-1].rolling(ruedas, min_periods=5).median()[::-1]
    nivel, lugar = (despues - antes).to_numpy(), np.arange(len(q))
    altos = lugar[np.abs(np.nan_to_num(nivel)) > 0.01]
    paso, escalones = q.diff().abs().to_numpy(), {}
    for grupo in np.split(altos, np.flatnonzero(np.diff(altos) > ruedas) + 1) if len(altos) else []:
        dia = grupo[np.argmax(paso[grupo])]
        escalones[q.index[dia]] = nivel[grupo[np.argmax(np.abs(nivel[grupo]))]]
    e = pd.Series(escalones, dtype=float)
    return e[e.abs() >= SALTO], e[e.abs() < SALTO]


def splits_sin_ajustar(tablas):
    """
    {(ticker, fecha): factor} de los saltos de 40 % o más contra el resto del panel que no se revierten.
    Hace falta mirar cada serie sola: si las dos fuentes se olvidan del mismo split, el cociente no lo muestra.
    """
    c = np.log(pd.concat({t: d.set_index('date')['close'] for t, d in tablas.items()}, axis=1).sort_index())
    dia = c.diff()
    propio = dia.sub(dia.median(axis=1), axis=0)
    salida = {}
    for t in c:
        for f in propio.index[propio[t].abs() >= SALTO]:
            i = c.index.get_loc(f)
            if abs(c[t].iloc[i:i + 5].median() - c[t].iloc[max(0, i - 5):i].median()) >= SALTO:
                salida[t, f] = float(np.exp(-dia.loc[f, t]))
    return salida


def corregir_splits(tablas):
    """Copia con los splits confirmados llevados a precios de hoy. Los demás saltos solo se avisan."""
    tablas = dict(tablas)
    for (t, f), factor in splits_sin_ajustar(tablas).items():
        k = SPLITS.get((t, f'{f.date()}'))
        print(f'  {t} {f.date()}: el precio se dividió por {factor:.1f} de un día al otro.',
              f'Split de {k} a 1 confirmado: se corrige.' if k else 'Sin confirmar: NO se corrige.')
        if k:
            d = tablas[t].astype({x: float for x in [*OHLC, 'volume']})
            antes = d['date'] < f
            d.loc[antes, OHLC] /= k
            d.loc[antes, 'volume'] *= k
            tablas[t] = d
    return tablas


def comparar(series, otra):
    """Por empresa y ajuste: diferencias de cierre, splits, dividendos y huecos contra data912."""
    filas = []
    for (ticker, ajuste), t in sorted(series.items()):
        a = t.set_index('date')['close']
        b = otra[otra['ticker'] == ticker].drop_duplicates('date').set_index('date')['close']
        desde, hasta = max(a.index.min(), b.index.min()) if len(b) else None, min(a.index.max(), b.index.max()) if len(b) else None
        fila = {'empresa': ticker, 'ajuste': ajuste, 'desde': a.index.min().date(), 'ruedas': len(a)}
        if len(b) and desde <= hasta:
            a2, b2 = a.loc[desde:hasta], b.loc[desde:hasta]
            juntas = pd.concat({'iol': a2, 'otra': b2}, axis=1, join='inner')
            c = juntas['iol'] / juntas['otra']
            splits, chicos = cambios(c)
            # el retorno diario no depende de cómo se ajustó hacia atrás
            r = np.log(juntas).diff()
            fila |= {'comunes': len(juntas), 'cierre_igual_%': (c.sub(1).abs() < 0.005).mean() * 100,
                     'dif_diaria_>1pp_%': ((r['iol'] - r['otra']).abs() > 0.01).mean() * 100,
                     'splits': ' '.join(f'{f.date()}(x{np.exp(v):.2f})' for f, v in splits.items()) or '-',
                     'ajustes_chicos': len(chicos), 'ultimo_ajuste': chicos.index.max().date() if len(chicos) else '-',
                     'faltan_en_iol': len(b2.index.difference(a2.index)),
                     'faltan_en_data912': len(a2.index.difference(b2.index))}
        filas.append(fila)
    return pd.DataFrame(filas)


def dividendos(series):
    """Compara la serie ajustada de IOL con la suya sin ajustar: ¿qué descuenta?"""
    if not any(a == 'sinAjustar' for _, a in series):
        print('  Pendiente: el archivo no trae series sin ajustar.')
    for ticker in sorted({t for t, _ in series}):
        if {(ticker, 'ajustada'), (ticker, 'sinAjustar')} <= set(series):
            a, s = (series[ticker, x].set_index('date')['close'] for x in ('ajustada', 'sinAjustar'))
            splits, chicos = cambios((a / s).dropna())
            print(f'  {ticker}: {len(splits)} splits y {len(chicos)} ajustes chicos (dividendos u otros)')


def correr(guion, *args):
    subprocess.run([sys.executable, str(AQUI / guion), *map(str, args)], check=True)


def emparejar(iol, data912):
    """Las dos fuentes con exactamente las mismas empresas y fechas: así la diferencia es solo de la fuente."""
    columnas, claves = ['ticker', 'date', *OHLC, 'volume'], ['ticker', 'date']
    comunes = iol[claves].merge(data912[claves].drop_duplicates())
    return tuple(d[columnas].drop_duplicates(claves, keep='last').merge(comunes).sort_values(claves).reset_index(drop=True)
                 for d in (iol, data912))


def medir(tabla, procesos, nombre='iol'):
    """Las mismas corridas trimestrales de RESULTADOS.md, en las fechas que la historia permite."""
    archivo = f'datos/{nombre}.parquet'
    tabla.to_parquet(archivo)
    largo = tabla.groupby('ticker')['date'].agg(['min', 'max', 'size'])
    primera, ultima = largo['min'].min(), largo['max'].max()
    trimestres = pd.date_range(primera + pd.Timedelta(days=1095), ultima - pd.Timedelta(days=45), freq='QS')
    if len(trimestres) < 4:
        print(f'\nCon historia desde {primera.date()} entran {len(trimestres)} trimestres después de los 3 años de '
              'entrenamiento: no alcanza para repetir las mediciones. Bajá la historia larga.')
        return
    desde, hasta = trimestres[0].date(), trimestres[-1].date()
    print(f'\nMediciones de {nombre} con {tabla.ticker.nunique()} empresas, {len(trimestres)} trimestres de {desde} a {hasta}. '
          'Ninguna fecha es nueva: todo cuenta como visto.', flush=True)
    for viejo in pathlib.Path('salidas/base').glob(f'{nombre}_*.pkl'):
        viejo.unlink()  # corridas de otro archivo de precios
    pathlib.Path('salidas/base').mkdir(parents=True, exist_ok=True)
    corridas = [subprocess.Popen([sys.executable, str(AQUI / 'programa_original.py'), archivo, '5', f'salidas/base/{nombre}',
                                  f'{i}/{procesos}', '10', '21', str(desde), str(hasta)]) for i in range(procesos)]
    if any([c.wait() for c in corridas]):
        raise SystemExit('Falló una corrida del programa original.')
    correr('resumen_original.py', nombre, 10, 21, archivo)
    correr('evaluar_rangos.py', archivo, f'salidas/base/{nombre}')


if __name__ == '__main__':
    logging.disable(logging.WARNING)
    pd.set_option('display.width', 220, 'display.max_columns', None, 'display.max_rows', None)
    series = leer(sys.argv[1])
    crudo = pd.read_parquet('datos/precios.parquet').rename(columns={'c': 'close'})
    print('\nContra data912 tal como viene (cociente de cierres IOL / data912):')
    print(comparar(series, crudo).round(1).to_string(index=False))
    print('\nSerie ajustada de IOL contra la suya sin ajustar:')
    dividendos(series)
    ajustadas = {t: d for (t, a), d in series.items() if a == 'ajustada'}
    validas = filtrar_validas(ajustadas)
    if fuera := sorted(set(ajustadas) - set(validas)):
        print('\nEl programa descarta por datos dañados:', ', '.join(fuera))
    print('\nSaltos propios de la serie ajustada (el programa solo los avisa: entrena con ellos):')
    validas = corregir_splits(validas)
    tabla = pd.concat([d.assign(ticker=t) for t, d in validas.items()], ignore_index=True)
    par = dict(zip(('iol', 'data912'), emparejar(tabla, pd.read_parquet('datos/todo.parquet'))))
    print(f"\nPara medir quedan {len(par['iol'])} de {len(tabla)} filas de IOL: las que también tiene data912.")
    for nombre, t in par.items():
        medir(t, int(sys.argv[2]) if len(sys.argv) > 2 else 1, nombre)
    if list(pathlib.Path('salidas/base').glob('iol_*.pkl')):
        for h in (10, 21):
            correr('comparar_fuentes.py', h, *(f'{n}=datos/{n}.parquet' for n in par))
    print('\nNo se repiten H1 a H6: eligen entre 62 empresas y el archivo trae solo las del panel de hoy.')
