"""El guion que estudia el archivo de «Descargar precios», con precios inventados."""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

RAIZ = Path(__file__).resolve().parents[1]
sys.path.append(str(RAIZ / 'investigacion'))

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
