"""El guion que estudia el archivo de «Descargar precios», con precios inventados."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

RAIZ = Path(__file__).resolve().parents[1]
sys.path.append(str(RAIZ / 'investigacion'))

import comparar_fuentes as cf  # noqa: E402
import precios_iol as pi  # noqa: E402

FECHAS = pd.bdate_range('2024-01-01', periods=200)
CIERRE = 100 * np.exp(np.cumsum(np.random.default_rng(1).normal(0, 0.02, 200)))


def archivo(tmp_path, **cambios):
    filas = [{'fechaHora': f'{f:%Y-%m-%d}T17:00:00.123', 'apertura': c, 'maximo': c, 'minimo': c, 'ultimoPrecio': c,
              'volumenNominal': 5.0, 'moneda': 'peso'} for f, c in zip(FECHAS, CIERRE)][::-1]
    serie = {'ticker': 'AAA', 'desde': '', 'hasta': ''}
    d = {'formato': 'precios-iol', 'version': 1, 'bajado_en': '2024-12-01T00:00:00Z', 'completo': True, 'panel': {},
         'series': [{**serie, 'ajuste': 'ajustada', 'filas': filas[:50]}, {**serie, 'ajuste': 'ajustada', 'filas': filas},
                    {**serie, 'ajuste': 'sinAjustar', 'filas': [{**filas[0], 'ultimoPrecio': 0}, *filas[1:]]}], **cambios}
    (tmp_path / 'p.json').write_text(json.dumps(d), encoding='utf-8')
    return tmp_path / 'p.json'


def test_lee_la_serie_mas_larga_y_descarta_filas_rotas(tmp_path):
    s = pi.leer(archivo(tmp_path))
    assert set(s) == {('AAA', 'ajustada'), ('AAA', 'sinAjustar')}
    assert len(s['AAA', 'ajustada']) == 200 and len(s['AAA', 'sinAjustar']) == 199
    assert s['AAA', 'ajustada']['close'].to_numpy() == pytest.approx(CIERRE)


def test_no_acepta_otra_cosa_ni_un_archivo_dentro_del_repositorio(tmp_path):
    with pytest.raises(SystemExit, match='No es un archivo'):
        pi.leer(archivo(tmp_path, formato='otro'))
    with pytest.raises(SystemExit, match='afuera del repositorio'):
        pi.leer(RAIZ / 'precios-iol-2026-01-01.json')


def test_distingue_split_dividendo_error_suelto_y_hueco(tmp_path):
    s = pi.leer(archivo(tmp_path))
    otra = CIERRE.copy()
    otra[:60] *= 10      # split que data912 no ajustó
    otra[:120] *= 1.04   # dividendo que IOL descuenta
    otra[150] *= 1.5     # un día mal cargado
    data912 = pd.DataFrame({'ticker': 'AAA', 'date': FECHAS, 'close': otra}).drop(index=[170, 171])
    f = pi.comparar({('AAA', 'ajustada'): s['AAA', 'ajustada']}, data912).iloc[0]
    assert f['splits'].startswith(f'{FECHAS[60].date()}(x10') and f['splits'].count('(') == 1
    assert f['ajustes_chicos'] == 1
    assert (f['faltan_en_iol'], f['faltan_en_data912'], f['comunes']) == (0, 2, 198)


def test_dice_que_falta_y_por_que(tmp_path, capsys):
    falta = {'ticker': 'GGAL', 'ajuste': 'sinAjustar', 'desde': '2016-12-26', 'hasta': '2026-12-24', 'motivo': 'IOL respondió con un error 500'}
    pi.leer(archivo(tmp_path, completo=False, faltan=[falta], panel_fijo=True))
    dicho = capsys.readouterr().out
    assert 'INCOMPLETO' in dicho and 'Falta GGAL sinAjustar desde 2016-12-26: IOL respondió con un error 500' in dicho
    assert 'no dio la lista de empresas' in dicho
    pi.leer(archivo(tmp_path))  # los archivos anteriores no traen esos campos
    assert 'Falta' not in capsys.readouterr().out


def test_de_un_dia_repetido_queda_la_ultima_hora_con_precios_sanos(tmp_path):
    """IOL manda días operación por operación, en cualquier orden y con filas a medio cargar."""
    base = {'apertura': 10, 'maximo': 11, 'minimo': 9, 'ultimoPrecio': 10, 'moneda': 'peso'}
    filas = [{**base, 'fechaHora': '2022-05-17T17:00:03.03', 'volumenNominal': 900},
             *({**base, 'fechaHora': f'2022-05-17T12:{i // 60:02}:{i % 60:02}', 'volumenNominal': i} for i in range(600)),
             {**base, 'fechaHora': '2022-05-17T18:00:00', 'maximo': 0, 'minimo': 0, 'volumenNominal': 5},
             {**base, 'fechaHora': '2022-05-16T17:00:00', 'volumenNominal': 7}]
    serie = {'ticker': 'AAA', 'ajuste': 'ajustada', 'desde': '', 'hasta': '', 'filas': filas}
    for orden in (filas, filas[::-1]):
        t = pi.leer(archivo(tmp_path, series=[{**serie, 'filas': orden}]))['AAA', 'ajustada']
        assert t['date'].tolist() == [pd.Timestamp('2022-05-16'), pd.Timestamp('2022-05-17')]
        assert t['volume'].tolist() == [7, 900]


def test_cierres_apenas_distintos_no_cuentan_como_dividendos():
    ruido = np.random.default_rng(2).choice([-0.004, 0, 0, 0.004], 200)
    splits, chicos = pi.cambios(pd.Series(np.exp(ruido), FECHAS))
    assert splits.empty and chicos.empty
    escalon = np.where(np.arange(200) < 90, -0.03, 0)
    splits, chicos = pi.cambios(pd.Series(np.exp(ruido + escalon), FECHAS))
    assert splits.empty and len(chicos) == 1 and chicos.iloc[0] == pytest.approx(0.03, abs=0.005)
    assert abs(FECHAS.get_loc(chicos.index[0]) - 90) <= 3


def panel_con_split(ticker='YPFD', dia='2026-08-03'):
    fechas = pd.bdate_range(end='2026-12-23', periods=200)
    mercado = np.random.default_rng(3).normal(0, 0.02, 200)
    mercado[50] = -0.65  # un derrumbe de todo el panel no es un split
    tablas = {}
    for i, t in enumerate([ticker, 'BBB', 'CCC', 'DDD']):
        c = 100 * np.exp(np.cumsum(mercado + np.random.default_rng(i).normal(0, 0.01, 200)))
        tablas[t] = pd.DataFrame({'date': fechas, 'open': c, 'high': c, 'low': c, 'close': c, 'volume': 10})
    tablas['BBB'].loc[120, 'close'] *= 3  # un dato suelto errado tampoco
    sano = tablas[ticker].copy()
    antes = fechas < dia
    tablas[ticker].loc[antes, pi.OHLC] *= 10
    return tablas, sano, antes


def test_corrige_el_split_confirmado_que_las_dos_fuentes_se_olvidaron(capsys):
    tablas, sano, antes = panel_con_split()
    assert list(pi.splits_sin_ajustar(tablas)) == [('YPFD', pd.Timestamp('2026-08-03'))]
    t = pi.corregir_splits(tablas)['YPFD']
    assert t['close'].to_numpy() == pytest.approx(sano['close'].to_numpy())
    assert (t['volume'].to_numpy() == np.where(antes, 100, 10)).all()
    assert tablas['YPFD'].loc[0, 'close'] == pytest.approx(sano.loc[0, 'close'] * 10)  # no toca lo recibido


def test_un_split_sin_confirmar_se_avisa_y_no_se_corrige(capsys):
    tablas, _, _ = panel_con_split('ZZZ', '2026-07-01')
    pd.testing.assert_frame_equal(pi.corregir_splits(tablas)['ZZZ'], tablas['ZZZ'])
    assert 'ZZZ 2026-07-01' in (s := capsys.readouterr().out) and 'NO se corrige' in s


def test_empareja_las_mismas_empresas_y_fechas():
    t = panel_con_split()[0]
    iol = pd.concat([d.assign(ticker=k) for k, d in t.items()], ignore_index=True)
    a, b = pi.emparejar(iol.drop(index=[3]), iol[iol.ticker != 'DDD'].drop(index=[7]))
    assert len(a) == len(b) == 598
    assert a[['ticker', 'date']].equals(b[['ticker', 'date']])


def test_la_tabla_promedia_por_dia_y_no_inventa_un_margen():
    v = pd.DataFrame({'date': [FECHAS[0]] * 3 + [FECHAS[1]], 'y_pred': [.1, .1, -.1, .1], 'y': [.2, -.2, -.1, .3],
                      'lo': -.15, 'hi': .25})
    t = cf.por_fecha(v)
    assert t['acierto'].tolist() == pytest.approx([200 / 3, 100])
    assert t['siempre_sube'].tolist() == pytest.approx([100 / 3, 100])
    assert t[['debajo', 'adentro', 'encima']].iloc[0].tolist() == pytest.approx([100 / 3, 200 / 3, 0])
    assert t['encima'].iloc[1] == 100
    assert cf.con_margen(pd.Series(np.ones(59)), 10) == '1.0 (sin margen)'
    assert cf.con_margen(pd.Series(np.ones(60)), 10) == '1.0 [1.0; 1.0]'
