"""
Report Generator - Generación de informes PDF
"""
import pandas as pd
import numpy as np
from typing import Dict, List
import logging
from datetime import datetime
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
import os

logger = logging.getLogger(__name__)


def generate_report(predictions: pd.DataFrame, macro_data: Dict, 
                   model_metrics: Dict, medidas: List[Dict], 
                   news_data: Dict) -> str:
    """
    Generar informe PDF con predicciones
    
    Args:
        predictions: DataFrame con predicciones
        macro_data: Datos macroeconómicos
        model_metrics: Métricas de los modelos
        medidas: Medidas económicas recientes
        news_data: Datos de noticias por empresa
    
    Returns:
        Path del PDF generado
    """
    logger.info("="*60)
    logger.info("FASE 6: GENERACION DE INFORME")
    logger.info("="*60)
    
    # Crear directorio outputs si no existe
    os.makedirs('outputs', exist_ok=True)
    
    # Nombre del archivo
    filename = f"informe_mercado_{datetime.now():%Y-%m-%d_%H%M}.pdf"
    output_path = os.path.join('outputs', filename)
    
    # Crear documento
    doc = SimpleDocTemplate(output_path, pagesize=letter,
                          topMargin=0.75*inch, bottomMargin=0.75*inch,
                          leftMargin=0.75*inch, rightMargin=0.75*inch)
    
    # Estilos
    styles = getSampleStyleSheet()
    
    title_style = ParagraphStyle(
        'CustomTitle',
        parent=styles['Heading1'],
        fontSize=24,
        textColor=colors.HexColor('#1f4788'),
        alignment=TA_CENTER,
        spaceAfter=30
    )
    
    heading_style = ParagraphStyle(
        'CustomHeading',
        parent=styles['Heading2'],
        fontSize=16,
        textColor=colors.HexColor('#1f4788'),
        spaceAfter=12,
        spaceBefore=20
    )
    
    body_style = ParagraphStyle(
        'CustomBody',
        parent=styles['BodyText'],
        fontSize=11,
        alignment=TA_JUSTIFY,
        spaceAfter=12
    )
    
    # Elementos del documento
    elements = []
    
    # PORTADA
    elements.append(Spacer(1, 1*inch))
    elements.append(Paragraph("Predictor de Mercado Argentino", title_style))
    elements.append(Spacer(1, 0.3*inch))
    elements.append(Paragraph(
        f"Fecha: {datetime.now().strftime('%d de %B, %Y')}", 
        styles['Normal']
    ))
    elements.append(Spacer(1, 0.2*inch))
    elements.append(Paragraph("Analisis y Predicciones v1.0", styles['Normal']))
    elements.append(PageBreak())
    
    # RESUMEN EJECUTIVO
    elements.append(Paragraph("RESUMEN EJECUTIVO", heading_style))
    
    # Top 3 oportunidades
    top_3 = predictions.head(3)
    resumen_text = f"""
    <b>Top 3 Oportunidades de Inversion (Horizonte 2 semanas):</b><br/><br/>
    
    1. <b>{top_3.iloc[0]['ticker']}</b> - {top_3.iloc[0]['nombre']}<br/>
       Retorno esperado: {top_3.iloc[0]['pred_2w']*100:+.2f}%<br/>
       Precio actual: ${top_3.iloc[0]['precio_actual']:.2f}<br/>
       Precio objetivo: ${top_3.iloc[0]['target_price_2w']:.2f}<br/><br/>
    
    2. <b>{top_3.iloc[1]['ticker']}</b> - {top_3.iloc[1]['nombre']}<br/>
       Retorno esperado: {top_3.iloc[1]['pred_2w']*100:+.2f}%<br/>
       Precio actual: ${top_3.iloc[1]['precio_actual']:.2f}<br/>
       Precio objetivo: ${top_3.iloc[1]['target_price_2w']:.2f}<br/><br/>
    
    3. <b>{top_3.iloc[2]['ticker']}</b> - {top_3.iloc[2]['nombre']}<br/>
       Retorno esperado: {top_3.iloc[2]['pred_2w']*100:+.2f}%<br/>
       Precio actual: ${top_3.iloc[2]['precio_actual']:.2f}<br/>
       Precio objetivo: ${top_3.iloc[2]['target_price_2w']:.2f}<br/><br/>
    """
    
    elements.append(Paragraph(resumen_text, body_style))
    elements.append(Spacer(1, 0.2*inch))
    
    # CONTEXTO MACROECONOMICO
    elements.append(Paragraph("CONTEXTO MACROECONOMICO", heading_style))
    
    macro_text = f"""
    <b>Situacion Cambiaria:</b><br/>
    Dolar Oficial: ${macro_data.get('dolar_oficial', 0):.2f}<br/>
    Dolar MEP: ${macro_data.get('dolar_mep', 0):.2f}<br/>
    Brecha Cambiaria: {macro_data.get('brecha_cambiaria', 0):.1f}%<br/><br/>
    
    <b>Inflacion:</b><br/>
    Mensual: {macro_data.get('inflacion_mensual', 0):.1f}%<br/>
    Anual: {macro_data.get('inflacion_anual', 0):.1f}%<br/><br/>
    
    <b>Indicadores Economicos:</b><br/>
    CER: {macro_data.get('cer_valor', 0):.2f}<br/>
    EMAE: {macro_data.get('emae_valor', 0):.2f}<br/>
    """
    
    elements.append(Paragraph(macro_text, body_style))
    elements.append(Spacer(1, 0.2*inch))
    
    # PERFORMANCE DEL MODELO
    elements.append(Paragraph("PERFORMANCE DEL MODELO", heading_style))
    
    metrics_text = "<b>Metricas de Evaluacion:</b><br/><br/>"
    
    for horizon, metrics in model_metrics.items():
        metrics_text += f"""
        <b>Horizonte {horizon}:</b><br/>
        RMSE: {metrics['rmse']:.6f}<br/>
        MAE: {metrics['mae']:.6f}<br/>
        R²: {metrics['r2']:.4f}<br/>
        Precision Direccional: {metrics['direction_accuracy']:.2%}<br/><br/>
        """
    
    elements.append(Paragraph(metrics_text, body_style))
    
    # TABLA DE PREDICCIONES
    elements.append(PageBreak())
    elements.append(Paragraph("TABLA DE PREDICCIONES DETALLADAS", heading_style))
    elements.append(Spacer(1, 0.2*inch))
    
    # Preparar datos de tabla
    table_data = [['Ticker', 'Empresa', 'Pred 2w', 'Pred 1m', 'Pred 6m', 'Outlook']]
    
    for _, row in predictions.head(20).iterrows():
        table_data.append([
            row['ticker'],
            row['nombre'][:25],  # Truncar nombre
            f"{row['pred_2w']*100:+.1f}%",
            f"{row['pred_1m']*100:+.1f}%",
            f"{row['pred_6m']*100:+.1f}%",
            row['outlook_2w']
        ])
    
    # Crear tabla
    col_widths = [0.7*inch, 2.2*inch, 0.7*inch, 0.7*inch, 0.7*inch, 0.8*inch]
    table = Table(table_data, colWidths=col_widths)
    
    table.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1f4788')),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, 0), 9),
        ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
        ('BACKGROUND', (0, 1), (-1, -1), colors.beige),
        ('GRID', (0, 0), (-1, -1), 1, colors.black),
        ('FONTSIZE', (0, 1), (-1, -1), 8),
    ]))
    
    elements.append(table)
    
    # DISCLAIMER
    elements.append(Spacer(1, 0.5*inch))
    elements.append(Paragraph("DISCLAIMER", heading_style))
    
    disclaimer_text = """
    Este informe es generado automaticamente por un sistema de prediccion basado en 
    machine learning. Las predicciones tienen caracter informativo y no constituyen 
    asesoramiento financiero. La inversion en mercados de capitales conlleva riesgos 
    y el desempeno pasado no garantiza resultados futuros. Se recomienda consultar 
    con un asesor financiero profesional antes de tomar decisiones de inversion.
    """
    
    elements.append(Paragraph(disclaimer_text, body_style))
    
    # Construir PDF
    doc.build(elements)
    
    logger.info(f"PDF generado: {output_path}")
    logger.info("FASE 6 COMPLETADA")
    
    return output_path