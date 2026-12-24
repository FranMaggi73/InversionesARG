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
from modules.validators import filtrar_validas

AQUI = pathlib.Path(__file__).resolve().parent
OHLC = ['open', 'high', 'low', 'close']
CAMPOS = {'fechaHora': 'date', 'apertura': 'open', 'maximo': 'high', 'minimo': 'low',
          'ultimoPrecio': 'close', 'volumenNominal': 'volume'}
SALTO = np.log(1.4)  # un cociente que cambia 40 % o más de un día al otro es un split, no un dividendo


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
        t['hora'] = pd.to_datetime(t['date'], format='ISO8601').dt.tz_localize(None)
        t['date'] = t['hora'].dt.normalize()
        # Como el programa: primero se sacan las filas en cero y de las que quedan vale la última del día
        t = IOLDataFetcher._drop_corrupt_rows(s['ticker'], t.fillna(0).sort_values('hora'))
        t = t.drop_duplicates('date', keep='last').drop(columns='hora').reset_index(drop=True)
        clave = s['ticker'], s['ajuste']
        if len(t) and len(t) > len(series.get(clave, ())):
            series[clave] = t
    return series


def cambios(cociente):
    """Días en que cambia el cociente entre dos series del mismo papel: (splits, ajustes chicos)."""
    d = np.log(cociente).diff()
    # se compara con el nivel de los días vecinos: un dato suelto errado no es un ajuste
    antes, despues = np.log(cociente).rolling(5).median().shift(1), np.log(cociente)[::-1].rolling(5).median()[::-1]
    nivel = (despues - antes).where(d.abs() > 0.003)
    return nivel[nivel.abs() >= SALTO], nivel[(nivel.abs() > 0.003) & (nivel.abs() < SALTO)]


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
                     'ajustes_chicos': len(chicos), 'faltan_en_iol': len(b2.index.difference(a2.index)),
                     'faltan_en_data912': len(a2.index.difference(b2.index))}
        filas.append(fila)
    return pd.DataFrame(filas)


def dividendos(series):
    """Compara la serie ajustada de IOL con la suya sin ajustar: ¿qué descuenta?"""
    for ticker in sorted({t for t, _ in series}):
        if {(ticker, 'ajustada'), (ticker, 'sinAjustar')} <= set(series):
            a, s = (series[ticker, x].set_index('date')['close'] for x in ('ajustada', 'sinAjustar'))
            splits, chicos = cambios((a / s).dropna())
            print(f'  {ticker}: {len(splits)} splits y {len(chicos)} ajustes chicos (dividendos u otros)')


def correr(guion, *args):
    subprocess.run([sys.executable, str(AQUI / guion), *map(str, args)], check=True)


def medir(tabla, procesos):
    """Las mismas corridas trimestrales de RESULTADOS.md, en las fechas que la historia permite."""
    archivo = 'datos/iol.parquet'
    tabla.to_parquet(archivo)
    largo = tabla.groupby('ticker')['date'].agg(['min', 'max', 'size'])
    primera, ultima = largo['min'].min(), largo['max'].max()
    trimestres = pd.date_range(primera + pd.Timedelta(days=1095), ultima - pd.Timedelta(days=45), freq='QS')
    if len(trimestres) < 4:
        print(f'\nCon historia desde {primera.date()} entran {len(trimestres)} trimestres después de los 3 años de '
              'entrenamiento: no alcanza para repetir las mediciones. Bajá la historia larga.')
        return
    desde, hasta = trimestres[0].date(), trimestres[-1].date()
    print(f'\nMediciones con {tabla.ticker.nunique()} empresas, {len(trimestres)} trimestres de {desde} a {hasta}. '
          'Ninguna fecha es nueva: todo cuenta como visto.', flush=True)
    for viejo in pathlib.Path('salidas/base').glob('iol_*.pkl'):
        viejo.unlink()  # corridas de otro archivo de IOL
    pathlib.Path('salidas/base').mkdir(parents=True, exist_ok=True)
    corridas = [subprocess.Popen([sys.executable, str(AQUI / 'programa_original.py'), archivo, '5', 'salidas/base/iol',
                                  f'{i}/{procesos}', '10', '21', str(desde), str(hasta)]) for i in range(procesos)]
    if any([c.wait() for c in corridas]):
        raise SystemExit('Falló una corrida del programa original.')
    correr('resumen_original.py', 'iol', 10, 21, archivo)
    correr('evaluar_rangos.py', archivo, 'salidas/base/iol')
    print('\nNo se repiten H1 a H6: eligen entre 62 empresas y el archivo trae solo las del panel de hoy.')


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
    tabla = pd.concat([d.assign(ticker=t) for t, d in validas.items()], ignore_index=True)
    medir(tabla, int(sys.argv[2]) if len(sys.argv) > 2 else 1)
