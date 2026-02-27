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
from typing import Dict, List
import logging

logger = logging.getLogger(__name__)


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

        # Top 3 oportunidades
        sorted_companies = sorted(
            companies,
            key=lambda x: predictions.get(x['ticker'], {}).get('2w', {}).get('return_pred', -999),
            reverse=True
        )[:3]

        self.story.append(Paragraph(
            "<b>Top 3 Oportunidades — Horizonte 2 semanas:</b>",
            self.styles['CustomBody']
        ))

        for i, company in enumerate(sorted_companies, 1):
            ticker = company['ticker']
            pred = predictions.get(ticker, {}).get('2w', {})
            ret = pred.get('return_pred', 0)
            prob = pred.get('prob_alcista', 0)
            self.story.append(Paragraph(
                f"{i}. <b>{ticker}</b> — {company['nombre']}: "
                f"<b>{ret:+.1f}%</b> predicho | Prob. alcista: {prob*100:.0f}%",
                self.styles['CustomBody']
            ))

        self.story.append(Spacer(1, 0.2 * inch))

        # Performance del modelo
        self.story.append(Paragraph(
            "<b>Performance del Modelo (datos históricos):</b>",
            self.styles['CustomBody']
        ))

        horizon_labels = {'2w': '2 Semanas', '1m': '1 Mes', '6m': '6 Meses'}
        for horizon, label in horizon_labels.items():
            m = metrics.get(horizon, {})
            if not m:
                continue
            self.story.append(Paragraph(
                f"<b>{label}:</b> "
                f"Accuracy direccional: {m.get('accuracy', 0):.1f}% | "
                f"MAE: {m.get('mae', 0)*100:.2f}% | "
                f"Sharpe simulado: {m.get('sharpe_ratio', 0):.2f}",
                self.styles['CustomBody']
            ))

        self.story.append(PageBreak())

    def add_predictions_table(
        self,
        predictions: Dict,
        companies: List[Dict]
    ):
        self.story.append(Paragraph("Predicciones por Empresa", self.styles['CustomHeading']))
        self.story.append(Paragraph(
            "Retornos predichos por horizonte temporal, ordenados de mayor a menor oportunidad "
            "a 2 semanas. Basado exclusivamente en análisis cuantitativo.",
            self.styles['CustomBody']
        ))

        sorted_companies = sorted(
            companies,
            key=lambda x: predictions.get(x['ticker'], {}).get('2w', {}).get('return_pred', -999),
            reverse=True
        )

        data = [['Ticker', 'Empresa', '2 Semanas', '1 Mes', '6 Meses', 'P. Alcista']]

        for company in sorted_companies:
            ticker = company['ticker']
            pred = predictions.get(ticker, {})

            pred_2w = pred.get('2w', {}).get('return_pred', 0)
            pred_1m = pred.get('1m', {}).get('return_pred', 0)
            pred_6m = pred.get('6m', {}).get('return_pred', 0)
            prob_2w = pred.get('2w', {}).get('prob_alcista', 0.5)

            data.append([
                ticker,
                company['nombre'][:28],
                f"{pred_2w:+.1f}%",
                f"{pred_1m:+.1f}%",
                f"{pred_6m:+.1f}%",
                f"{prob_2w*100:.0f}%"
            ])

        table = Table(
            data,
            colWidths=[0.9*inch, 2.4*inch, 1.0*inch, 1.0*inch, 1.0*inch, 0.9*inch]
        )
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
            f"— Fuente: ArgenStats",
            self.styles['NewsBody']
        ))
        self.story.append(Spacer(1, 0.1 * inch))

        # Tabla macro
        macro_rows = []

        if macro_data.get('dolar_oficial'):
            macro_rows.append(['Dólar Oficial', f"${macro_data['dolar_oficial']:.2f}"])
        if macro_data.get('dolar_mep'):
            macro_rows.append(['Dólar MEP', f"${macro_data['dolar_mep']:.2f}"])
        if macro_data.get('dolar_ccl'):
            macro_rows.append(['Dólar CCL', f"${macro_data['dolar_ccl']:.2f}"])
        if macro_data.get('dolar_blue'):
            macro_rows.append(['Dólar Blue', f"${macro_data['dolar_blue']:.2f}"])
        if macro_data.get('brecha_cambiaria'):
            macro_rows.append(['Brecha Cambiaria', f"{macro_data['brecha_cambiaria']:.1f}%"])
        if macro_data.get('inflacion_mensual'):
            macro_rows.append(['Inflación Mensual', f"{macro_data['inflacion_mensual']:.1f}%"])
        if macro_data.get('inflacion_anual'):
            macro_rows.append(['Inflación Anual', f"{macro_data['inflacion_anual']:.1f}%"])
        if macro_data.get('cer_valor'):
            macro_rows.append(['CER', f"{macro_data['cer_valor']:.4f}"])
        if macro_data.get('emae_valor'):
            macro_rows.append(['EMAE', f"{macro_data['emae_valor']:.2f}"])
        if macro_data.get('emae_variacion_mensual'):
            macro_rows.append(['EMAE Var. Mensual', f"{macro_data['emae_variacion_mensual']:.1f}%"])
        if macro_data.get('pobreza_pct'):
            macro_rows.append(['Pobreza', f"{macro_data['pobreza_pct']:.1f}%"])
        if macro_data.get('desempleo_pct'):
            macro_rows.append(['Desempleo', f"{macro_data['desempleo_pct']:.1f}%"])

        if macro_rows:
            table = Table(macro_rows, colWidths=[2.5*inch, 2*inch])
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
        sorted_companies = sorted(
            companies,
            key=lambda x: predictions.get(x['ticker'], {}).get('2w', {}).get('return_pred', -999),
            reverse=True
        )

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
                f"<b>{ticker}</b> — {nombre} "
                f"<font size='8' color='#888888'>({cantidad} noticias encontradas)</font>",
                self.styles['CustomSubheading']
            ))

            # Resumen generado por Ollama (o fallback)
            self.story.append(Paragraph(resumen, self.styles['NewsBody']))

            # Titulares individuales si hay noticias
            if noticias:
                self.story.append(Spacer(1, 0.05 * inch))
                for noticia in noticias[:5]:  # Máximo 5 titulares
                    fuente = noticia.get('fuente', '').capitalize()
                    fecha = noticia.get('fecha', '')
                    titulo = noticia.get('titulo', '')
                    self.story.append(Paragraph(
                        f"<font size='8' color='#555555'>• [{fuente} — {fecha}] {titulo}</font>",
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
    news_data: Dict[str, Dict]
) -> str:
    """
    Generar informe PDF completo

    Args:
        news_data: Dict {ticker: {'resumen': str, 'noticias': List, 'cantidad': int}}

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