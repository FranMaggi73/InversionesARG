import pytest

from modules import report_generator as rg
from modules.metrics import resumen_metricas

METRICA = {
    'evaluable': True, 'accuracy': 51.0, 'accuracy_siempre_sube': 55.0, 'ventaja': -4.0,
    'ventaja_ic_min': -9.0, 'ventaja_ic_max': 2.0, 'ventaja_baja_ic_min': -3.0, 'mae': 0.08, 'mae_cero': 0.07, 'cobertura_rango': 79.0, 'cumulative_return': 10.0,
    'bh_cumulative_return': 30.0, 'sharpe_ratio': float('nan'), 'bh_sharpe_ratio': 0.9,
    'max_drawdown': -12.0, 'bh_max_drawdown': -20.0, 'n_periodos': 20,
    'test_desde': '2024-01-02', 'test_hasta': '2024-12-30',
}
METRICAS = {'2w': METRICA, '6m': {'evaluable': False, 'motivo': 'solo entran 1 períodos (mínimo 6)'}}


def textos(story):
    out = []
    for f in story:
        if isinstance(f, rg.Paragraph):
            out.append(f.text)
        elif isinstance(f, rg.Table):
            out += [str(c) for fila in f._cellvalues for c in fila]
    return '\n'.join(out)


def test_pdf_muestra_baseline_alertas_y_no_evaluable(tmp_path):
    empresas = [{'ticker': 'A', 'nombre': 'Empresa A'}, {'ticker': 'B', 'nombre': 'Sin datos'}]
    preds = {'A': {'2w': {'return_pred': -2.0, 'rango_pesimista': -9.0, 'rango_optimista': 6.0}}}
    macro = {'fecha': '2024-12-30', 'problemas': {'cer': 'FALTANTE (HTTP <410>)'}}
    r = rg.ReportGenerator(str(tmp_path / 'x.pdf'))
    r.add_macro_alert(macro)
    r.add_executive_summary(preds, METRICAS, empresas)
    r.add_predictions_table(preds, empresas)
    r.add_macro_context(macro)
    t = textos(r.story)
    r.build()
    assert (tmp_path / 'x.pdf').stat().st_size > 1000
    for esperado in ['Siempre sube', 'Comprar y mantener', 'NO EVALUABLE', 'pesos nominales',
                     'ATENCIÓN', 'FALTANTE', '-9.0% a +6.0%', 'n/e', 'n/d']:
        assert esperado in t, esperado
    assert 'Prob' not in t


def test_pdf_sin_senal_no_muestra_numero_ni_ranking(tmp_path):
    empresas = [{'ticker': 'A', 'nombre': 'Empresa A'}]
    preds = {'A': {'2w': {'return_pred': None, 'rango_pesimista': -9.0, 'rango_optimista': 6.0}}}
    r = rg.ReportGenerator(str(tmp_path / 'x.pdf'))
    r.add_executive_summary(preds, METRICAS, empresas)
    r.add_predictions_table(preds, empresas)
    r.add_news_section({}, empresas, preds)
    t = textos(r.story)
    r.build()
    assert 'Sin señal' in t and 'sin señal' in t and '-9.0% a +6.0%' in t
    assert 'Oportunidades' not in t and '</b> predicho' not in t and 'None' not in t


def test_consola_muestra_baseline_y_no_evaluable():
    t = '\n'.join(resumen_metricas(METRICAS))
    for esperado in ['siempre sube 55.0%', 'comprar y mantener +30.0%', 'nominales', 'NO EVALUABLE']:
        assert esperado in t


def test_noticias_con_simbolos_o_etiquetas_se_ven_como_texto(tmp_path):
    malo = 'Sube <b>YPF & "Vaca" <img src="x"/> </font> 3 < 5'
    noticia = {'fuente': 'x<i>', 'fecha': '2026-01-14', 'titulo': malo, 'url': 'https://example.com'}
    r = rg.ReportGenerator(str(tmp_path / 'x.pdf'))
    r.add_news_section({'A': {'cantidad': 1, 'resumen': f'{malo}\notra línea', 'noticias': [noticia]}},
                       [{'ticker': 'A', 'nombre': 'S&P <Hijos>'}], {})
    planos = [f.getPlainText() for f in r.story if isinstance(f, rg.Paragraph)]
    r.build()
    assert sum(malo in t for t in planos) == 2
    assert any('S&P <Hijos>' in t for t in planos)
