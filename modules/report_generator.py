"""
Módulo de generación de informes con LLM y PDF
"""
import pandas as pd
import numpy as np
from typing import Dict, List
import logging
import json
import requests
from datetime import datetime
from reportlab.lib.pagesizes import letter, A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_JUSTIFY
import os

import config

logger = logging.getLogger(__name__)


class ReportGenerator:
    """Generador de informes en PDF"""
    
    def __init__(self):
        self.ollama_url = config.OLLAMA_BASE_URL
        self.model = config.OLLAMA_MODEL
        
    def analyze_by_sector(self, predictions: pd.DataFrame) -> Dict:
        """
        Analizar predicciones por sector
        
        Returns:
            {sector: {outlook_2w, outlook_1m, outlook_6m, best_ticker, worst_ticker}}
        """
        sector_analysis = {}
        
        for sector, tickers in config.SECTORES.items():
            # Filtrar empresas del sector
            sector_data = predictions[predictions['ticker'].isin(tickers)]
            
            if len(sector_data) == 0:
                continue
            
            analysis = {
                'sector': sector,
                'n_empresas': len(sector_data)
            }
            
            # Outlook por horizonte
            for horizon in ['2w', '1m', '6m']:
                pred_col = f'pred_{horizon}'
                avg_pred = sector_data[pred_col].mean()
                
                if avg_pred > 0.03:
                    outlook = "positivo"
                elif avg_pred < -0.01:
                    outlook = "negativo"
                else:
                    outlook = "neutral"
                
                analysis[f'outlook_{horizon}'] = outlook
                analysis[f'avg_return_{horizon}'] = avg_pred
            
            # Mejor y peor empresa
            best_idx = sector_data['pred_2w'].idxmax()
            worst_idx = sector_data['pred_2w'].idxmin()
            
            analysis['best_ticker'] = sector_data.loc[best_idx, 'ticker']
            analysis['best_return'] = sector_data.loc[best_idx, 'pred_2w']
            analysis['worst_ticker'] = sector_data.loc[worst_idx, 'ticker']
            analysis['worst_return'] = sector_data.loc[worst_idx, 'pred_2w']
            
            sector_analysis[sector] = analysis
        
        return sector_analysis
    
    def generate_markdown_report(self, predictions: pd.DataFrame, sector_analysis: Dict,
                                macro_data: Dict, metrics: Dict, 
                                medidas: List[Dict], news_data: Dict) -> str:
        """
        Generar informe en Markdown usando LLM
        
        Returns:
            Markdown string
        """
        logger.info("Generando informe con LLM...")
        
        # Preparar contexto para el LLM
        context = {
            'predicciones': predictions.to_dict('records'),
            'sector_analysis': sector_analysis,
            'macro_data': macro_data,
            'metrics': metrics,
            'medidas_economicas': medidas,
            'top_news': {}
        }
        
        # Top 3 noticias por empresa
        for ticker, noticias in list(news_data.items())[:5]:  # Solo top 5 empresas
            if noticias:
                context['top_news'][ticker] = noticias[:2]  # 2 noticias por empresa
        
        # Crear prompt
        prompt = f"""Eres un analista financiero senior especializado en el mercado argentino.

PREDICCIONES DEL MODELO:
{json.dumps(context['predicciones'][:10], indent=2, ensure_ascii=False)}

ANÁLISIS SECTORIAL:
{json.dumps(context['sector_analysis'], indent=2, ensure_ascii=False)}

CONTEXTO MACROECONÓMICO:
- Dólar oficial: ${macro_data.get('dolar_oficial', 0):.2f}
- Dólar MEP: ${macro_data.get('dolar_mep', 0):.2f}
- Brecha cambiaria: {macro_data.get('brecha_cambiaria', 0):.1f}%
- Inflación mensual: {macro_data.get('inflacion_mensual', 0):.1f}%
- Inflación anual: {macro_data.get('inflacion_anual', 0):.1f}%

MEDIDAS ECONÓMICAS RECIENTES:
{json.dumps(context['medidas_economicas'], indent=2, ensure_ascii=False)}

PERFORMANCE DEL MODELO:
{json.dumps(metrics, indent=2, ensure_ascii=False)}

Genera un informe profesional y conciso con esta estructura:

# RESUMEN EJECUTIVO

Escribe 3-4 párrafos con:
- Top 3 oportunidades de inversión con justificación
- Outlook general del mercado argentino
- Principales riesgos a considerar

# ANÁLISIS POR SECTOR

Para cada sector, escribe 1-2 párrafos cubriendo:
- Outlook 2 semanas, 1 mes y 6 meses
- Mejor empresa del sector y por qué
- Factores clave que influyen

# CONTEXTO MACROECONÓMICO

2-3 párrafos sobre:
- Estado actual de la economía argentina
- Impacto esperado de medidas económicas recientes
- Outlook macro para próximos meses

# DISCLAIMER

Un párrafo breve recordando que:
- Es un modelo predictivo con limitaciones
- No constituye asesoramiento financiero
- Invertir conlleva riesgos

IMPORTANTE:
- Tono profesional pero accesible (español argentino)
- Justificar con datos concretos
- Ser honesto sobre incertidumbre
- NO usar markdown decorativo como ** o ###, solo # para títulos
- Párrafos completos, no bullets
"""
        
        try:
            # Llamar a Ollama
            url = f"{self.ollama_url}/api/generate"
            payload = {
                'model': self.model,
                'prompt': prompt,
                'temperature': 0.3,
                'stream': False
            }
            
            response = requests.post(url, json=payload, timeout=300)
            response.raise_for_status()
            
            data = response.json()
            markdown = data.get('response', '')
            
            logger.info(f"✓ Informe generado ({len(markdown)} caracteres)")
            return markdown
            
        except Exception as e:
            logger.error(f"✗ Error generando informe con LLM: {e}")
            # Fallback: informe básico
            return self._generate_fallback_markdown(predictions, sector_analysis, macro_data)
    
    def _generate_fallback_markdown(self, predictions: pd.DataFrame, 
                                   sector_analysis: Dict, macro_data: Dict) -> str:
        """Generar informe básico si falla el LLM"""
        
        # Ordenar por predicción 2w descendente
        top_3 = predictions.nlargest(3, 'pred_2w')
        
        markdown = f"""# RESUMEN EJECUTIVO

El mercado argentino muestra oportunidades en los siguientes valores:

Top 3 oportunidades:
1. {top_3.iloc[0]['ticker']} - Retorno esperado 2 semanas: {top_3.iloc[0]['pred_2w']*100:.1f}%
2. {top_3.iloc[1]['ticker']} - Retorno esperado 2 semanas: {top_3.iloc[1]['pred_2w']*100:.1f}%
3. {top_3.iloc[2]['ticker']} - Retorno esperado 2 semanas: {top_3.iloc[2]['pred_2w']*100:.1f}%

# ANÁLISIS POR SECTOR

"""
        
        for sector, analysis in sector_analysis.items():
            markdown += f"""
{sector}: Outlook {analysis['outlook_2w']} en el corto plazo. 
Mejor empresa: {analysis['best_ticker']} con retorno esperado de {analysis['best_return']*100:.1f}%.

"""
        
        markdown += f"""
# CONTEXTO MACROECONÓMICO

Dólar oficial: ${macro_data.get('dolar_oficial', 0):.2f}
Inflación mensual: {macro_data.get('inflacion_mensual', 0):.1f}%

# DISCLAIMER

Este informe es generado automáticamente y no constituye asesoramiento financiero.
"""
        
        return markdown
    
    def markdown_to_pdf(self, markdown: str, predictions: pd.DataFrame, 
                       output_path: str):
        """
        Convertir markdown a PDF
        
        Args:
            markdown: Texto en markdown
            predictions: Tabla de predicciones
            output_path: Ruta del PDF de salida
        """
        logger.info(f"Creando PDF: {output_path}")
        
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
        
        # Portada
        elements.append(Spacer(1, 1*inch))
        elements.append(Paragraph("Predictor de Mercado Argentino", title_style))
        elements.append(Spacer(1, 0.3*inch))
        elements.append(Paragraph(f"Fecha: {datetime.now().strftime('%d de %B, %Y')}", 
                                styles['Normal']))
        elements.append(Spacer(1, 0.2*inch))
        elements.append(Paragraph("Análisis y Predicciones v1.0", styles['Normal']))
        elements.append(PageBreak())
        
        # Parsear markdown simple
        lines = markdown.split('\n')
        
        for line in lines:
            line = line.strip()
            
            if not line:
                elements.append(Spacer(1, 0.1*inch))
                continue
            
            if line.startswith('# '):
                # Heading
                text = line[2:].strip()
                elements.append(Paragraph(text, heading_style))
            else:
                # Body
                elements.append(Paragraph(line, body_style))
        
        # Tabla de predicciones
        elements.append(PageBreak())
        elements.append(Paragraph("Tabla de Predicciones Detalladas", heading_style))
        elements.append(Spacer(1, 0.2*inch))
        
        # Preparar datos de tabla
        table_data = [['Ticker', 'Empresa', 'Pred 2w', 'Pred 1m', 'Pred 6m']]
        
        for _, row in predictions.head(20).iterrows():
            table_data.append([
                row['ticker'],
                row['nombre'][:30],  # Truncar nombre
                f"{row['pred_2w']*100:.1f}%",
                f"{row['pred_1m']*100:.1f}%",
                f"{row['pred_6m']*100:.1f}%"
            ])
        
        # Crear tabla
        table = Table(table_data, colWidths=[0.8*inch, 2.5*inch, 0.8*inch, 0.8*inch, 0.8*inch])
        table.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1f4788')),
            ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
            ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
            ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
            ('FONTSIZE', (0, 0), (-1, 0), 10),
            ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
            ('BACKGROUND', (0, 1), (-1, -1), colors.beige),
            ('GRID', (0, 0), (-1, -1), 1, colors.black),
            ('FONTSIZE', (0, 1), (-1, -1), 9),
        ]))
        
        elements.append(table)
        
        # Construir PDF
        doc.build(elements)
        
        logger.info(f"✓ PDF creado: {output_path}")
    
    def generate_report(self, predictions: pd.DataFrame, macro_data: Dict,
                       metrics: Dict, medidas: List[Dict], 
                       news_data: Dict) -> str:
        """
        Función principal para generar informe completo
        
        Returns:
            Path del PDF generado
        """
        logger.info("="*60)
        logger.info("FASE 6: Generación de informe")
        logger.info("="*60)
        
        # Análisis sectorial
        sector_analysis = self.analyze_by_sector(predictions)
        
        # Generar markdown con LLM
        markdown = self.generate_markdown_report(
            predictions, sector_analysis, macro_data, 
            metrics, medidas, news_data
        )
        
        # Convertir a PDF
        output_filename = f"informe_mercado_{datetime.now():%Y-%m-%d}.pdf"
        output_path = os.path.join(config.OUTPUTS_DIR, output_filename)
        
        self.markdown_to_pdf(markdown, predictions, output_path)
        
        logger.info("="*60)
        logger.info("✓ FASE 6 COMPLETADA")
        logger.info("="*60)
        
        return output_path


def generate_report(predictions: pd.DataFrame, macro_data: Dict, metrics: Dict,
                   medidas: List[Dict], news_data: Dict) -> str:
    """
    Función principal para generar informe
    
    Returns:
        Path del PDF generado
    """
    generator = ReportGenerator()
    return generator.generate_report(predictions, macro_data, metrics, medidas, news_data)
