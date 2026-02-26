"""
Report Generator - Generación de PDF con ReportLab
Implementación COMPLETA
"""
from reportlab.lib.pagesizes import letter, A4
from reportlab.lib.units import inch
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib import colors
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, PageBreak,
    Table, TableStyle, Image
)
from reportlab.pdfgen import canvas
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
        """Setup estilos personalizados"""
        # Título principal
        self.styles.add(ParagraphStyle(
            name='CustomTitle',
            parent=self.styles['Heading1'],
            fontSize=24,
            textColor=colors.HexColor('#1a1a1a'),
            spaceAfter=30,
            alignment=TA_CENTER,
            fontName='Helvetica-Bold'
        ))
        
        # Subtítulos
        self.styles.add(ParagraphStyle(
            name='CustomHeading',
            parent=self.styles['Heading2'],
            fontSize=16,
            textColor=colors.HexColor('#2c3e50'),
            spaceAfter=12,
            spaceBefore=12,
            fontName='Helvetica-Bold'
        ))
        
        # Texto normal
        self.styles.add(ParagraphStyle(
            name='CustomBody',
            parent=self.styles['BodyText'],
            fontSize=11,
            spaceAfter=12,
            alignment=TA_LEFT
        ))
    
    def add_title_page(self):
        """Agregar página de título"""
        # Título
        title = Paragraph(
            "Predictor de Mercado Argentino",
            self.styles['CustomTitle']
        )
        self.story.append(title)
        self.story.append(Spacer(1, 0.3*inch))
        
        # Versión y fecha
        subtitle = Paragraph(
            f"v1.0 - {datetime.now().strftime('%d de %B de %Y')}",
            self.styles['CustomBody']
        )
        self.story.append(subtitle)
        self.story.append(Spacer(1, 0.5*inch))
        
        # Descripción
        desc = Paragraph(
            "Análisis automatizado del mercado de capitales argentino usando Machine Learning",
            self.styles['CustomBody']
        )
        self.story.append(desc)
        self.story.append(PageBreak())
    
    def add_executive_summary(
        self,
        predictions: Dict,
        metrics: Dict,
        companies: List[Dict]
    ):
        """Agregar resumen ejecutivo"""
        self.story.append(Paragraph("Resumen Ejecutivo", self.styles['CustomHeading']))
        
        # Top 3 oportunidades (2 semanas)
        sorted_companies = sorted(
            companies,
            key=lambda x: predictions.get(x['ticker'], {}).get('2w', {}).get('return_pred', -999),
            reverse=True
        )[:3]
        
        self.story.append(Paragraph("<b>Top 3 Oportunidades (2 semanas):</b>", self.styles['CustomBody']))
        
        for i, company in enumerate(sorted_companies, 1):
            ticker = company['ticker']
            pred = predictions.get(ticker, {}).get('2w', {})
            ret = pred.get('return_pred', 0)
            prob = pred.get('prob_alcista', 0)
            
            text = f"{i}. <b>{ticker}</b> - {company['nombre']}: {ret:+.1f}% (Probabilidad: {prob*100:.0f}%)"
            self.story.append(Paragraph(text, self.styles['CustomBody']))
        
        self.story.append(Spacer(1, 0.2*inch))
        
        # Performance del modelo
        self.story.append(Paragraph("<b>Performance del Modelo:</b>", self.styles['CustomBody']))
        
        for horizon in ['2w', '1m', '6m']:
            m = metrics.get(horizon, {})
            text = (f"<b>{horizon.upper()}:</b> "
                   f"Accuracy Direccional: {m.get('accuracy', 0):.1f}% | "
                   f"MAPE: {m.get('mape', 0):.1f}% | "
                   f"Sharpe: {m.get('sharpe_ratio', 0):.2f}")
            self.story.append(Paragraph(text, self.styles['CustomBody']))
        
        self.story.append(PageBreak())
    
    def add_predictions_table(
        self,
        predictions: Dict,
        companies: List[Dict]
    ):
        """Agregar tabla de predicciones"""
        self.story.append(Paragraph("Predicciones por Empresa", self.styles['CustomHeading']))
        
        # Ordenar por predicción 2w
        sorted_companies = sorted(
            companies,
            key=lambda x: predictions.get(x['ticker'], {}).get('2w', {}).get('return_pred', -999),
            reverse=True
        )
        
        # Datos de la tabla
        data = [['Ticker', 'Empresa', '2 Semanas', '1 Mes', '6 Meses', 'Prob. Alcista']]
        
        for company in sorted_companies:
            ticker = company['ticker']
            pred = predictions.get(ticker, {})
            
            pred_2w = pred.get('2w', {}).get('return_pred', 0)
            pred_1m = pred.get('1m', {}).get('return_pred', 0)
            pred_6m = pred.get('6m', {}).get('return_pred', 0)
            prob_2w = pred.get('2w', {}).get('prob_alcista', 0.5)
            
            data.append([
                ticker,
                company['nombre'][:30],  # Truncar nombres largos
                f"{pred_2w:+.1f}%",
                f"{pred_1m:+.1f}%",
                f"{pred_6m:+.1f}%",
                f"{prob_2w*100:.0f}%"
            ])
        
        # Crear tabla
        table = Table(data, colWidths=[1*inch, 2.5*inch, 1*inch, 1*inch, 1*inch, 1*inch])
        
        # Estilo de tabla
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.grey),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 10),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
            ('BACKGROUND', (0, 1), (-1, -1), colors.beige),
            ('GRID', (0, 0), (-1, -1), 1, colors.black),
            ('FONTSIZE', (0, 1), (-1, -1), 9),
        ]))
        
        self.story.append(table)
        self.story.append(PageBreak())
    
    def add_macro_context(self, macro_data: Dict):
        """Agregar contexto macroeconómico"""
        self.story.append(Paragraph("Contexto Macroeconómico", self.styles['CustomHeading']))
        
        # Dólar
        text = (f"<b>Tipo de Cambio:</b><br/>"
               f"• Oficial: ${macro_data.get('dolar_oficial', 0):.2f}<br/>"
               f"• MEP: ${macro_data.get('dolar_mep', 0):.2f}<br/>"
               f"• CCL: ${macro_data.get('dolar_ccl', 0):.2f}<br/>"
               f"• Brecha Cambiaria: {macro_data.get('brecha_cambiaria', 0):.1f}%")
        self.story.append(Paragraph(text, self.styles['CustomBody']))
        self.story.append(Spacer(1, 0.1*inch))
        
        # Inflación
        text = (f"<b>Inflación:</b><br/>"
               f"• Mensual: {macro_data.get('inflacion_mensual', 0):.1f}%<br/>"
               f"• Anual: {macro_data.get('inflacion_anual', 0):.1f}%")
        self.story.append(Paragraph(text, self.styles['CustomBody']))
        self.story.append(Spacer(1, 0.1*inch))
        
        # Otros indicadores
        text = (f"<b>Otros Indicadores:</b><br/>"
               f"• CER: {macro_data.get('cer_valor', 0):.2f}<br/>"
               f"• EMAE: {macro_data.get('emae_valor', 0):.2f}<br/>"
               f"• Pobreza: {macro_data.get('pobreza_pct', 0):.1f}%")
        self.story.append(Paragraph(text, self.styles['CustomBody']))
        
        self.story.append(PageBreak())
    
    def add_disclaimer(self):
        """Agregar disclaimer"""
        self.story.append(Paragraph("Disclaimer", self.styles['CustomHeading']))
        
        text = (
            "<b>IMPORTANTE:</b> Este informe es generado automáticamente por un sistema de Machine Learning "
            "y NO constituye asesoramiento financiero. Las predicciones se basan en datos históricos y "
            "modelos estadísticos que tienen limitaciones inherentes.<br/><br/>"
            "Los mercados financieros son impredecibles y están sujetos a múltiples factores no capturados "
            "por el modelo. Invertir conlleva riesgos, incluida la pérdida total o parcial del capital.<br/><br/>"
            "<b>Se recomienda:</b><br/>"
            "• Consultar con un asesor financiero profesional<br/>"
            "• Diversificar inversiones<br/>"
            "• Realizar análisis adicionales<br/>"
            "• Considerar su perfil de riesgo y horizonte temporal"
        )
        self.story.append(Paragraph(text, self.styles['CustomBody']))
    
    def build(self):
        """Construir el PDF"""
        doc = SimpleDocTemplate(
            self.filename,
            pagesize=letter,
            rightMargin=0.75*inch,
            leftMargin=0.75*inch,
            topMargin=0.75*inch,
            bottomMargin=0.75*inch
        )
        
        doc.build(self.story)


def generate_pdf_report(
    companies: List[Dict],
    predictions: Dict,
    metrics: Dict,
    macro_data: Dict,
    news_data: Dict[str, List],
    economic_measures: List[Dict]
) -> str:
    """
    Generar informe PDF completo
    
    Returns:
        Path del PDF generado
    """
    logger.info("=" * 60)
    logger.info("FASE 5: GENERACIÓN DE INFORME PDF")
    logger.info("=" * 60)
    
    filename = f"outputs/informe_mercado_{datetime.now():%Y-%m-%d}.pdf"
    
    # Crear generador
    report = ReportGenerator(filename)
    
    # Agregar secciones
    logger.info("  Generando portada...")
    report.add_title_page()
    
    logger.info("  Generando resumen ejecutivo...")
    report.add_executive_summary(predictions, metrics, companies)
    
    logger.info("  Generando tabla de predicciones...")
    report.add_predictions_table(predictions, companies)
    
    logger.info("  Generando contexto macroeconómico...")
    report.add_macro_context(macro_data)
    
    logger.info("  Generando disclaimer...")
    report.add_disclaimer()
    
    # Construir PDF
    logger.info("  Construyendo PDF...")
    report.build()
    
    logger.info(f"✓ PDF generado: {filename}")
    logger.info("✓ FASE 5 COMPLETADA")
    
    return filename


if __name__ == "__main__":
    # Test
    import logging
    logging.basicConfig(level=logging.INFO)
    
    # Datos de prueba
    companies = [
        {'ticker': 'GGAL', 'nombre': 'Grupo Financiero Galicia'},
        {'ticker': 'YPFD', 'nombre': 'YPF'}
    ]
    
    predictions = {
        'GGAL': {
            '2w': {'return_pred': 5.2, 'prob_alcista': 0.65},
            '1m': {'return_pred': 8.1, 'prob_alcista': 0.62},
            '6m': {'return_pred': 15.3, 'prob_alcista': 0.58}
        },
        'YPFD': {
            '2w': {'return_pred': -2.1, 'prob_alcista': 0.42},
            '1m': {'return_pred': 1.5, 'prob_alcista': 0.52},
            '6m': {'return_pred': 10.2, 'prob_alcista': 0.55}
        }
    }
    
    metrics = {
        '2w': {'accuracy': 58.3, 'mape': 8.2, 'sharpe_ratio': 0.42},
        '1m': {'accuracy': 56.1, 'mape': 11.7, 'sharpe_ratio': 0.35},
        '6m': {'accuracy': 53.8, 'mape': 18.4, 'sharpe_ratio': 0.21}
    }
    
    macro_data = {
        'dolar_oficial': 1050,
        'dolar_mep': 1145,
        'dolar_ccl': 1180,
        'brecha_cambiaria': 9.05,
        'inflacion_mensual': 3.8,
        'inflacion_anual': 189.4,
        'cer_valor': 487.3,
        'emae_valor': 108.7,
        'pobreza_pct': 39.2
    }
    
    try:
        pdf = generate_pdf_report(companies, predictions, metrics, macro_data, {}, [])
        print(f"\n✓ PDF de prueba generado: {pdf}")
    except Exception as e:
        print(f"\n✗ Error: {e}")
