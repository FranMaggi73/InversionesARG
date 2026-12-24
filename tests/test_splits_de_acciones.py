"""Divisiones de acciones que IOL no ajustó: se corrigen las confirmadas y no se adivina el resto."""
import json

import numpy as np
import pandas as pd
import pytest

from conftest import armar_dataset
from modules.splits import CONFIRMADOS, PRECIOS, corregir_historia_larga, corregir_splits, saltos
from test_datos_reales import TICKERS, sin_bcra
import puente

# Cambios de un día de la serie ajustada de IOL el 12/08/2019, en %
CRISIS_2019 = {'TRAN': -49.4, 'EDN': -48.9, 'SUPV': -47.8, 'CEPU': -47.2, 'GGAL': -47.1, 'BBAR': -47.0, 'PAMP': -44.9, 'METR': -44.6,
               'TGSU2': -36.2, 'TGNO4': -35.4, 'IRSA': -25.5, 'TXAR': -24.7, 'CRES': -24.5, 'TECO2': -21.0, 'ALUA': -17.4, 'YPFD': -16.9}


def panel(tickers=tuple(CRISIS_2019), hasta='2026-12-23', n=400):
    fechas = pd.bdate_range(end=hasta, periods=n)
    mercado = np.random.default_rng(3).normal(0, 0.015, n)
    datos = {}
    for i, t in enumerate(tickers):
        c = 100 * np.exp(np.cumsum(mercado + np.random.default_rng(i).normal(0, 0.01, n)))
        datos[t] = pd.DataFrame({'date': fechas + pd.Timedelta(hours=17), 'open': c * 0.99, 'high': c * 1.02, 'low': c * 0.98,
                                 'close': c, 'volume': 1000 + np.arange(n)})
    return datos


def dividir(df, fecha, k):
    """La serie como llega de IOL: lo anterior al split, en precios viejos."""
    df = df.astype({'volume': float})
    antes = df['date'] < fecha
    df.loc[antes, PRECIOS] *= k
    df.loc[antes, 'volume'] /= k
    return df


@pytest.mark.parametrize('split', CONFIRMADOS, ids=lambda s: s.ticker)
def test_corrige_el_confirmado_y_no_lo_corrige_dos_veces(split):
    sano = panel((split.ticker, 'AAA', 'BBB', 'CCC', 'DDD'), n=600)
    crudo = {**sano, split.ticker: dividir(sano[split.ticker], split.fecha, split.proporcion)}
    recibido = crudo[split.ticker].copy()
    bien, excluidas, avisos = corregir_splits(crudo)
    for c in [*PRECIOS, 'volume']:
        assert bien[split.ticker][c].to_numpy() == pytest.approx(sano[split.ticker][c].to_numpy()), c
    pd.testing.assert_frame_equal(crudo[split.ticker], recibido)  # no toca lo recibido
    assert not excluidas and len(avisos) == 1 and split.ticker in avisos[0] and f'{split.proporcion} a 1' in avisos[0]
    for ya_ajustada in (sano, bien):
        igual, excluidas, avisos = corregir_splits(ya_ajustada)
        assert not excluidas and not avisos
        pd.testing.assert_frame_equal(igual[split.ticker], ya_ajustada[split.ticker])
    assert split.fuente.startswith('https://')


def test_corrige_aunque_ese_dia_no_haya_operado_y_con_filas_repetidas():
    sano = panel()
    d = dividir(sano['YPFD'], '2026-08-03', 10)
    d = d[d['date'].dt.normalize() != '2026-08-03']
    primera = d[d['date'].dt.normalize() == '2026-07-31'].assign(date=pd.Timestamp('2026-07-31T11:00:00'))
    d = pd.concat([d, primera]).sort_values('date').reset_index(drop=True)
    bien, excluidas, avisos = corregir_splits({**sano, 'YPFD': d})
    assert not excluidas and len(avisos) == 1
    assert bien['YPFD']['close'].max() == pytest.approx(sano['YPFD']['close'].max(), rel=0.05)
    assert not saltos(bien)


def test_la_caida_del_12_de_agosto_de_2019_queda_intacta():
    datos = panel(hasta='2020-06-30')
    for t, cambio in CRISIS_2019.items():
        d = datos[t]
        i = d.index[d['date'].dt.normalize() == '2019-08-12'][0]
        d.loc[i:, PRECIOS] *= (1 + cambio / 100) * d.loc[i - 1, 'close'] / d.loc[i, 'close']
    originales = {t: d.copy() for t, d in datos.items()}
    igual, excluidas, avisos = corregir_splits(datos)
    assert not excluidas and not avisos
    for t in datos:
        pd.testing.assert_frame_equal(igual[t], originales[t])
    # Ni la crisis tapa un split de verdad ese mismo día
    datos['GGAL'] = dividir(datos['GGAL'], '2019-08-12', 10)
    assert corregir_splits(datos)[1] == ['GGAL']


@pytest.mark.parametrize('ticker,fecha,k', [('GGAL', '2026-08-03', 10), ('GGAL', '2026-05-05', 2), ('GGAL', '2026-05-05', 0.1),
                                            ('YPFD', '2026-08-04', 10), ('YPFD', '2026-08-03', 2)])
def test_un_salto_sin_confirmar_no_se_adivina(ticker, fecha, k):
    datos = panel()
    datos[ticker] = dividir(datos[ticker], fecha, k)
    quedan, excluidas, avisos = corregir_splits(datos)
    assert excluidas == [ticker] and set(quedan) == set(datos) - {ticker}
    assert len(avisos) == 1 and f'{ticker} quedó afuera' in avisos[0] and pd.Timestamp(fecha).strftime('%d/%m/%Y') in avisos[0]


def test_una_caida_real_grande_de_una_empresa_no_la_excluye():
    datos = panel()
    datos['SUPV'] = dividir(datos['SUPV'], '2026-05-05', 1 / 0.695)  # lo que cayó SUPV el 24/08/2018
    assert corregir_splits(datos)[1:] == ([], [])


def test_en_la_historia_larga_no_repite_el_aviso_y_aclara_el_plazo():
    datos = panel()
    datos['YPFD'] = dividir(datos['YPFD'], '2026-08-03', 10)
    _, _, avisos = corregir_splits(datos)
    datos['ALUA'] = dividir(datos['ALUA'], '2026-02-02', 5)
    largas = corregir_historia_larga(datos, avisos)
    assert 'ALUA' not in largas and len(avisos) == 2 and 'ALUA quedó afuera del plazo de 6 meses' in avisos[1]


def test_variables_objetivos_y_rango_son_los_de_la_serie_sana():
    sano = panel()
    crudo = {**sano, 'YPFD': dividir(sano['YPFD'], '2026-08-03', 10)}
    a, b = (armar_dataset(x) for x in (sano, corregir_splits(crudo)[0]))
    pd.testing.assert_frame_equal(a, b, check_dtype=False, rtol=1e-6)
    assert armar_dataset(crudo).query('ticker == "YPFD"')['target_1m'].min() < -0.8


def test_el_informe_del_navegador_corrige_excluye_y_avisa():
    nombres = TICKERS[:4] + ['YPFD', 'MALA'] + TICKERS[6:]
    series = panel(tuple(nombres), hasta=pd.Timestamp.now().normalize(), n=500)
    series['MALA'] = dividir(series['MALA'], '2026-03-02', 3)
    sano = series['YPFD']
    series['YPFD'] = dividir(sano, '2026-08-03', 10)

    def filas(d):
        return json.dumps([{'fechaHora': f'{f.date:%Y-%m-%dT%H:%M:%S}', 'apertura': f.open, 'maximo': f.high, 'minimo': f.low,
                            'ultimoPrecio': f.close, 'volumenNominal': f.volume} for f in d.itertuples()])
    d = {'panel': json.dumps({'titulos': [{'simbolo': t, 'descripcion': t, 'ultimoPrecio': None if t == 'YPFD' else 10} for t in nombres]}),
         'series': {f'{t}/ajustada': filas(s) for t, s in series.items()}}
    i = puente.entrenar_real(d, 1, lambda *a: None, sin_bcra)
    p = {x['ticker']: x for x in i['predicciones']}
    assert len(p) == 15 and 'MALA' not in p and i['splits_revisados'] is True
    assert p['YPFD']['precio'] == pytest.approx(sano['close'].iloc[-1], rel=1e-4)
    otros = [x['2w']['rango_pct']['pesimista'] for t, x in p.items() if t != 'YPFD']
    assert min(otros) * 1.5 < p['YPFD']['2w']['rango_pct']['pesimista'] < 0  # con el split serían más de 60 puntos
    texto = '\n'.join(i['avisos'])
    assert 'YPFD: IOL no ajustó la división de acciones 10 a 1 del 03/08/2026' in texto and 'MALA quedó afuera' in texto
