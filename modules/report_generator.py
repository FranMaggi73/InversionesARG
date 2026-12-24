"""
Report Generator - PDF con predicciones cuantitativas + noticias recientes por empresa
"""
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, PageBreak,
    Table, TableStyle, HRFlowable
)
from datetime import datetime
from typing import Dict, List, Optional
from xml.sax.saxutils import escape
import logging

from config import DataConfig, EvaluationConfig
from modules.metrics import (
    SIN_PLAZOS, formatear_sharpe, lectura_rango, tiene_senal, veredicto
)

logger = logging.getLogger(__name__)

HORIZON_NAMES = {'2w': '2 Semanas', '1m': '1 Mes', '6m': '6 Meses'}
HORIZON_LABELS = {h: f"{nombre} ({DataConfig.HORIZONS[h]} ruedas)" for h, nombre in HORIZON_NAMES.items()}


def _plazos(predictions: Dict[str, Dict]) -> List[str]:
    """Plazos con al menos una predicción. Los que no se pudieron medir no se muestran."""
    return [h for h in DataConfig.HORIZONS if any(h in p for p in predictions.values())]


def _ordenar(companies: List[Dict], predictions: Dict[str, Dict]) -> List[Dict]:
    """De mayor a menor en el primer plazo con señal; las empresas sin estimación, al final."""
    def valor(company, plazo):
        return predictions.get(company['ticker'], {}).get(plazo, {}).get('return_pred')

    plazo = next((h for h in _plazos(predictions) if any(valor(c, h) is not None for c in companies)), None)
    return sorted(
        companies,
        key=lambda c: -999.0 if valor(c, plazo) is None else valor(c, plazo),
        reverse=True
    )


class ReportGenerator:
    """Generador de reportes PDF"""

    def __init__(self, filename: str):
        self.filename = filename
        self.styles = getSampleStyleSheet()
        self._setup_custom_styles()
        self.story = []

    def _setup_custom_styles(self):
        self.styles.add(ParagraphStyle(
            name='CustomTitle',
            parent=self.styles['Heading1'],
            fontSize=24,
            textColor=colors.HexColor('#1a1a1a'),
            spaceAfter=30,
            alignment=TA_CENTER,
            fontName='Helvetica-Bold'
        ))
        self.styles.add(ParagraphStyle(
            name='CustomHeading',
            parent=self.styles['Heading2'],
            fontSize=16,
            textColor=colors.HexColor('#2c3e50'),
            spaceAfter=12,
            spaceBefore=12,
            fontName='Helvetica-Bold'
        ))
        self.styles.add(ParagraphStyle(
            name='CustomSubheading',
            parent=self.styles['Heading3'],
            fontSize=12,
            textColor=colors.HexColor('#34495e'),
            spaceAfter=6,
            spaceBefore=10,
            fontName='Helvetica-Bold'
        ))
        self.styles.add(ParagraphStyle(
            name='CustomBody',
            parent=self.styles['BodyText'],
            fontSize=10,
            spaceAfter=8,
            alignment=TA_LEFT,
            leading=14
        ))
        self.styles.add(ParagraphStyle(
            name='NewsBody',
            parent=self.styles['BodyText'],
            fontSize=9,
            spaceAfter=6,
            alignment=TA_LEFT,
            leading=13,
            textColor=colors.HexColor('#2c2c2c')
        ))
        self.styles.add(ParagraphStyle(
            name='Disclaimer',
            parent=self.styles['BodyText'],
            fontSize=8,
            spaceAfter=6,
            textColor=colors.HexColor('#666666'),
            leading=12
        ))

        self.styles.add(ParagraphStyle(
            name='Alerta',
            parent=self.styles['BodyText'],
            fontSize=10,
            leading=14,
            spaceAfter=10,
            textColor=colors.HexColor('#b00020'),
            borderColor=colors.HexColor('#b00020'),
            borderWidth=1,
            borderPadding=6
        ))

    def add_macro_alert(self, macro_data: Dict):
        """Recuadro rojo si alguna serie del BCRA falta o está desactualizada"""
        problemas = macro_data['problemas']
        if problemas:
            detalle = '<br/>'.join(f"• {v}: {escape(m)}" for v, m in problemas.items())
            self.story.append(Spacer(1, 0.1 * inch))
            self.story.append(Paragraph(
                f"<b>ATENCIÓN: datos macro del BCRA con problemas</b><br/>{detalle}",
                self.styles['Alerta']
            ))

    def add_split_alert(self, avisos: List[str]):
        """Series corregidas o empresas excluidas por una división de acciones"""
        if avisos:
            detalle = '<br/>'.join(f"• {escape(a)}" for a in avisos)
            self.story.append(Spacer(1, 0.1 * inch))
            self.story.append(Paragraph(f"<b>Divisiones de acciones</b><br/>{detalle}", self.styles['Alerta']))

    def add_title_page(self):
        self.story.append(Spacer(1, 1 * inch))
        self.story.append(Paragraph(
            "Predictor de Mercado Argentino",
            self.styles['CustomTitle']
        ))
        self.story.append(Spacer(1, 0.2 * inch))
        self.story.append(Paragraph(
            f"v1.0 — {datetime.now().strftime('%d de %B de %Y')}",
            self.styles['CustomBody']
        ))
        self.story.append(Spacer(1, 0.3 * inch))
        self.story.append(Paragraph(
            "Análisis automatizado del mercado de capitales argentino usando Machine Learning. "
            "Las predicciones se basan exclusivamente en datos cuantitativos (precios, volúmenes, "
            "indicadores técnicos y variables macroeconómicas). Las noticias se presentan como "
            "contexto informativo y no forman parte del modelo predictivo.",
            self.styles['CustomBody']
        ))
        self.story.append(PageBreak())

    def add_executive_summary(
        self,
        predictions: Dict,
        metrics: Dict,
        companies: List[Dict]
    ):
        self.story.append(Paragraph("Resumen Ejecutivo", self.styles['CustomHeading']))

        plazos = _plazos(predictions)
        con_senal = [h for h in plazos if tiene_senal(metrics[h])]
        if plazos and not con_senal:
            self.story.append(Paragraph(
                "<b>Sin señal.</b> En su propia prueba el modelo no demostró ganarle a comprar "
                "todo el panel y esperar, así que no se muestran estimaciones ni un ranking. "
                "Más abajo está el rango en el que suele moverse cada empresa.",
                self.styles['CustomBody']
            ))
        if con_senal:
            self.story.append(Paragraph(
                f"<b>Top 3 Oportunidades — Horizonte {HORIZON_NAMES[con_senal[0]].lower()}:</b>",
                self.styles['CustomBody']
            ))

        for i, company in enumerate(_ordenar(companies, predictions)[:3] if con_senal else [], 1):
            ticker = company['ticker']
            pred = predictions.get(ticker, {}).get(con_senal[0])
            if not pred or pred['return_pred'] is None:
                continue
            ret = pred['return_pred']
            self.story.append(Paragraph(
                f"{i}. <b>{ticker}</b> — {company['nombre']}: "
                f"<b>{ret:+.1f}%</b> predicho (pesos nominales)",
                self.styles['CustomBody']
            ))

        self.story.append(Spacer(1, 0.2 * inch))

        self.add_evaluation(metrics)
        self.story.append(PageBreak())

    def add_evaluation(self, metrics: Dict):
        """Métricas fuera de muestra: modelo vs baseline en las mismas fechas"""
        self.story.append(Paragraph(
            "<b>Evaluación fuera de muestra: modelo vs baseline</b>",
            self.styles['CustomBody']
        ))

        if not any(m['evaluable'] for m in metrics.values()):
            self.story.append(Paragraph(SIN_PLAZOS, self.styles['CustomBody']))
            return

        for horizon, m in metrics.items():
            if not m['evaluable']:
                continue
            label = HORIZON_LABELS[horizon]
            self.story.append(Paragraph(
                f"<b>{label}</b> — test {m['test_desde']} a {m['test_hasta']}, "
                f"{m['n_periodos']} períodos sin solaparse — "
                f"<b>{'con señal' if tiene_senal(m) else 'sin señal'}</b>",
                self.styles['CustomBody']
            ))
            tabla = Table([
                ['', 'Modelo', 'Baseline', 'Baseline usado'],
                ['Acierto de dirección', f"{m['accuracy']:.1f}%",
                 f"{m['accuracy_siempre_sube']:.1f}%", 'Siempre sube'],
                ['Error medio (puntos)', f"{m['mae']*100:.2f}",
                 f"{m['mae_cero']*100:.2f}", 'Decir siempre 0%'],
                ['Retorno neto (pesos nominales)', f"{m['cumulative_return']:+.1f}%",
                 f"{m['bh_cumulative_return']:+.1f}%", 'Comprar y mantener'],
                ['Sharpe anualizado', formatear_sharpe(m['sharpe_ratio']),
                 formatear_sharpe(m['bh_sharpe_ratio']), 'Comprar y mantener'],
                ['Drawdown máximo', f"{m['max_drawdown']:.1f}%",
                 f"{m['bh_max_drawdown']:.1f}%", 'Comprar y mantener'],
            ], colWidths=[2.4*inch, 1.1*inch, 1.1*inch, 1.8*inch])
            tabla.setStyle(TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#2c3e50')),
                ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
                ('FONTSIZE', (0, 0), (-1, -1), 8),
                ('ALIGN', (1, 0), (2, -1), 'RIGHT'),
                ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#cccccc')),
            ]))
            self.story.append(tabla)
            self.story.append(Paragraph(
                f"Diferencia de acierto: {m['ventaja']:+.1f}pp (IC 95%: {m['ventaja_ic_min']:+.1f} "
                f"a {m['ventaja_ic_max']:+.1f}pp) — <b>{veredicto(m)}</b>. "
                f"Además, {lectura_rango(m)}.",
                self.styles['NewsBody']
            ))

        operatoria = (
            "comprado o vendido en corto" if EvaluationConfig.PERMITIR_CORTOS
            else "comprado si predice suba, si no en pesos sin rendir"
        )
        self.story.append(Paragraph(
            f"Supuestos: cartera 1/N por ticker, {operatoria}; comisión de "
            f"{EvaluationConfig.COMISION_POR_OPERACION*100:.2f}% por cada compra o venta; se opera al "
            f"cierre de la rueda de la señal; sin spread ni impuestos. El Sharpe no descuenta tasa "
            f"libre de riesgo. Los retornos son en pesos nominales: no descuentan inflación ni "
            f"devaluación. Se usan las empresas que hoy integran el panel, lo que favorece a los "
            f"resultados históricos (sesgo de supervivencia), también al baseline."
            + ''.join(
                f" No se midió el plazo de {HORIZON_NAMES[h].lower()}: {escape(m['motivo'])}."
                for h, m in metrics.items() if not m['evaluable']
            ),
            self.styles['Disclaimer']
        ))

    def add_predictions_table(
        self,
        predictions: Dict,
        companies: List[Dict]
    ):
        plazos = _plazos(predictions)
        if not plazos:
            return
        primero = HORIZON_NAMES[plazos[0]]
        self.story.append(Paragraph("Predicciones por Empresa", self.styles['CustomHeading']))
        self.story.append(Paragraph(
            "Retornos predichos por horizonte temporal, ordenados de mayor a menor oportunidad "
            f"a {primero.lower()}, en pesos nominales. «Sin señal» quiere decir que el modelo no "
            "demostró ganarle a lo simple y por eso no se muestra su número. Debajo va el rango, "
            "que sale de cuánto se mueve cada empresa: en la historia reciente del panel, 8 de cada "
            "10 veces el precio terminó adentro. Puede quedar corto si el mercado cambia, sobre "
            "todo en las caídas.",
            self.styles['CustomBody']
        ))

        def celda(p):
            if not p:
                return '-'
            valor = 'sin señal' if p['return_pred'] is None else f"{p['return_pred']:+.1f}%"
            return f"{valor}\n{p['rango_pesimista']:+.1f}% a {p['rango_optimista']:+.1f}%"

        data = [['Ticker', 'Empresa', *(HORIZON_NAMES[h] for h in plazos)]]

        for company in _ordenar(companies, predictions):
            pred = predictions.get(company['ticker'], {})
            data.append([
                company['ticker'],
                company['nombre'][:28],
                *(celda(pred.get(h)) for h in plazos)
            ])

        table = Table(data, colWidths=[0.7*inch, 2.2*inch, *([1.4*inch] * len(plazos))])
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#2c3e50')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 9),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('ALIGN', (1, 1), (1, -1), 'LEFT'),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 10),
            ('TOPPADDING', (0, 0), (-1, 0), 10),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#f5f5f5')]),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#cccccc')),
            ('FONTSIZE', (0, 1), (-1, -1), 8),
            ('TOPPADDING', (0, 1), (-1, -1), 5),
            ('BOTTOMPADDING', (0, 1), (-1, -1), 5),
        ]))

        self.story.append(table)
        self.story.append(PageBreak())

    def add_macro_context(self, macro_data: Dict):
        self.story.append(Paragraph("Contexto Macroeconómico", self.styles['CustomHeading']))
        self.story.append(Paragraph(
            f"Datos al {macro_data.get('fecha', datetime.now().strftime('%Y-%m-%d'))} "
            f"— Fuente: BCRA (API oficial)",
            self.styles['NewsBody']
        ))
        self.story.append(Spacer(1, 0.1 * inch))

        self.add_macro_alert(macro_data)

        # Claves que provienen de BCRAOficialClient.get_current_snapshot()
        # Variables disponibles: dolar_oficial, inflacion_mensual, inflacion_interanual,
        #                        cer, reservas, tasa_badlar
        macro_rows = []

        if macro_data.get('dolar_oficial'):
            fecha_dolar = macro_data.get('dolar_oficial_fecha', '')
            label = f"Dólar Oficial ({fecha_dolar})" if fecha_dolar else "Dólar Oficial"
            macro_rows.append([label, f"${macro_data['dolar_oficial']:.2f}"])

        if macro_data.get('inflacion_mensual'):
            fecha_inf = macro_data.get('inflacion_mensual_fecha', '')
            label = f"Inflación Mensual ({fecha_inf})" if fecha_inf else "Inflación Mensual"
            macro_rows.append([label, f"{macro_data['inflacion_mensual']:.1f}%"])

        if macro_data.get('inflacion_interanual'):
            macro_rows.append(['Inflación Interanual', f"{macro_data['inflacion_interanual']:.1f}%"])

        if macro_data.get('tasa_badlar'):
            macro_rows.append(['Tasa BADLAR', f"{macro_data['tasa_badlar']:.1f}%"])

        if macro_data.get('reservas'):
            macro_rows.append(['Reservas BCRA', f"USD {macro_data['reservas']:.0f} MM"])

        if macro_data.get('cer'):
            macro_rows.append(['CER (Base 2.2.2002=1)', f"{macro_data['cer']:.4f}"])

        if macro_rows:
            table = Table(macro_rows, colWidths=[2.8*inch, 2*inch])
            table.setStyle(TableStyle([
                ('ALIGN', (0, 0), (-1, -1), 'LEFT'),
                ('ALIGN', (1, 0), (1, -1), 'RIGHT'),
                ('FONTSIZE', (0, 0), (-1, -1), 9),
                ('ROWBACKGROUNDS', (0, 0), (-1, -1), [colors.white, colors.HexColor('#f9f9f9')]),
                ('GRID', (0, 0), (-1, -1), 0.3, colors.HexColor('#dddddd')),
                ('TOPPADDING', (0, 0), (-1, -1), 5),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
                ('FONTNAME', (0, 0), (0, -1), 'Helvetica-Bold'),
            ]))
            self.story.append(table)
        else:
            self.story.append(Paragraph(
                "Datos macroeconómicos no disponibles.",
                self.styles['NewsBody']
            ))

        self.story.append(PageBreak())

    def add_news_section(
        self,
        news_data: Dict[str, Dict],
        companies: List[Dict],
        predictions: Dict
    ):
        """
        Sección de noticias recientes por empresa (últimas 2 semanas)
        Ordenadas igual que la tabla de predicciones
        """
        self.story.append(Paragraph(
            "Noticias Recientes por Empresa",
            self.styles['CustomHeading']
        ))
        self.story.append(Paragraph(
            "Resumen de noticias de las últimas 2 semanas obtenidas de Ámbito, "
            "El Cronista y La Nación. Esta sección es contexto informativo y "
            "<b>no influye en las predicciones del modelo</b>.",
            self.styles['CustomBody']
        ))
        self.story.append(Spacer(1, 0.15 * inch))

        # Ordenar igual que predicciones
        sorted_companies = _ordenar(companies, predictions)

        for company in sorted_companies:
            ticker = company['ticker']
            nombre = company['nombre']
            data = news_data.get(ticker, {})
            resumen = data.get('resumen', 'Sin noticias relevantes en las últimas 2 semanas.')
            cantidad = data.get('cantidad', 0)
            noticias = data.get('noticias', [])

            # Encabezado por empresa
            self.story.append(HRFlowable(
                width="100%", thickness=0.5,
                color=colors.HexColor('#bdc3c7'), spaceAfter=4
            ))
            self.story.append(Paragraph(
                f"<b>{escape(ticker)}</b> — {escape(nombre)} "
                f"<font size='8' color='#888888'>({cantidad} noticias encontradas)</font>",
                self.styles['CustomSubheading']
            ))

            # Los textos de los medios van escapados: Paragraph interpreta etiquetas
            # Resumen generado por Ollama (o fallback)
            self.story.append(Paragraph(escape(resumen).replace('\n', '<br/>'), self.styles['NewsBody']))

            # Titulares individuales si hay noticias
            if noticias:
                self.story.append(Spacer(1, 0.05 * inch))
                for noticia in noticias[:5]:  # Máximo 5 titulares
                    fuente = noticia.get('fuente', '').capitalize()
                    fecha = noticia.get('fecha', '')
                    titulo = noticia.get('titulo', '')
                    self.story.append(Paragraph(
                        f"<font size='8' color='#555555'>• [{escape(fuente)} — {escape(fecha)}] {escape(titulo)}</font>",
                        self.styles['Disclaimer']
                    ))

            self.story.append(Spacer(1, 0.1 * inch))

        self.story.append(PageBreak())

    def add_disclaimer(self):
        self.story.append(Paragraph("Aviso Legal", self.styles['CustomHeading']))
        self.story.append(Paragraph(
            "Este informe es generado <b>automáticamente</b> por un sistema de Machine Learning "
            "y <b>NO constituye asesoramiento financiero</b>. Las predicciones se basan en datos "
            "históricos y modelos estadísticos con limitaciones inherentes. Los mercados "
            "financieros son impredecibles y están sujetos a múltiples factores no capturados "
            "por el modelo. Invertir conlleva riesgos, incluida la pérdida total o parcial "
            "del capital invertido.",
            self.styles['CustomBody']
        ))
        self.story.append(Spacer(1, 0.1 * inch))
        self.story.append(Paragraph(
            "Se recomienda: consultar con un asesor financiero profesional matriculado, "
            "diversificar inversiones, realizar análisis adicionales, y considerar su "
            "perfil de riesgo y horizonte temporal antes de tomar cualquier decisión.",
            self.styles['CustomBody']
        ))

    def build(self):
        doc = SimpleDocTemplate(
            self.filename,
            pagesize=letter,
            rightMargin=0.75 * inch,
            leftMargin=0.75 * inch,
            topMargin=0.75 * inch,
            bottomMargin=0.75 * inch
        )
        doc.build(self.story)


def generate_pdf_report(
    companies: List[Dict],
    predictions: Dict,
    metrics: Dict,
    macro_data: Dict,
    news_data: Dict[str, Dict],
    avisos_splits: Optional[List[str]] = None
) -> str:
    """
    Generar informe PDF completo

    Args:
        news_data: Dict {ticker: {'resumen': str, 'noticias': List, 'cantidad': int}}
        avisos_splits: los de corregir_splits()

    Returns:
        Path del PDF generado
    """
    logger.info("=" * 60)
    logger.info("FASE 5: GENERACIÓN DE INFORME PDF")
    logger.info("=" * 60)

    filename = f"outputs/informe_mercado_{datetime.now():%Y-%m-%d}.pdf"

    report = ReportGenerator(filename)

    logger.info("  Generando portada...")
    report.add_title_page()

    logger.info("  Generando resumen ejecutivo...")
    report.add_macro_alert(macro_data)
    report.add_split_alert(avisos_splits or [])
    report.add_executive_summary(predictions, metrics, companies)

    logger.info("  Generando tabla de predicciones...")
    report.add_predictions_table(predictions, companies)

    logger.info("  Generando contexto macroeconómico...")
    report.add_macro_context(macro_data)

    logger.info("  Generando sección de noticias...")
    report.add_news_section(news_data, companies, predictions)

    logger.info("  Generando disclaimer...")
    report.add_disclaimer()

    logger.info("  Construyendo PDF...")
    report.build()

    logger.info(f"[OK] PDF generado: {filename}")
    logger.info("[OK] FASE 5 COMPLETADA")

    return filename
