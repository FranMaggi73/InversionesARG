"""
JSON Exporter - Último informe en outputs/ultimo_informe.json para la interfaz web (nube/)

Versión 2: conserva todos los campos de la versión 1 con el mismo significado y agrega
lo que antes solo estaba en el PDF: rangos, diferencia de acierto, macro y noticias.
"""
import json
import math
import os
from datetime import datetime
from typing import Any, Dict, List, Optional
import logging

import pandas as pd

from config import DataConfig, EvaluationConfig, OutputConfig
from modules.metrics import RANGO_PROMETIDO, lectura_rango, tiene_senal, ventaja_demostrable, veredicto

logger = logging.getLogger(__name__)

NOMBRE_ARCHIVO = 'ultimo_informe.json'
MAX_TITULARES = 5  # por empresa, igual que en el PDF

# Igual que la tabla del PDF; el orden es el de presentación
VARIABLES_MACRO = [
    'dolar_oficial', 'inflacion_mensual', 'inflacion_interanual', 'tasa_badlar', 'reservas', 'cer'
]


def _numero(valor: Any) -> Optional[float]:
    """float de Python, o None si falta o no es finito (JSON no admite NaN)."""
    if valor is None or not math.isfinite(valor):
        return None
    return round(float(valor), 4)


def _fiabilidad(m: Dict[str, Any]) -> Dict[str, Any]:
    f, r = m['fiabilidad'], m['fiabilidad']['rango']
    return {
        'acierto_ic95_min_pct': _numero(f['acierto_ic_min']),
        'acierto_ic95_max_pct': _numero(f['acierto_ic_max']),
        'error_cero_pp': _numero(m['mae_cero'] * 100),
        'rango': r and {
            'prometido_pct': RANGO_PROMETIDO,
            'adentro_pct': _numero(r['adentro']),
            'abajo_pct': _numero(r['abajo']),
            'arriba_pct': _numero(r['arriba']),
            'ic95_min_pct': _numero(r['ic_min']),
            'ic95_max_pct': _numero(r['ic_max']),
        },
        # % de empresas acertadas en una fecha de cada período: no se superponen
        'periodos': {
            'fechas': f['periodos']['fechas'],
            'modelo': [_numero(v) for v in f['periodos']['modelo']],
            'siempre_sube': [_numero(v) for v in f['periodos']['siempre_sube']],
        },
    }


def _horizonte(nombre: str, m: Dict[str, Any]) -> Dict[str, Any]:
    ok = m['evaluable']

    def bloque(prefijo: str, accuracy: str) -> Dict[str, Optional[float]]:
        return {
            'retorno_pct': _numero(m.get(f'{prefijo}cumulative_return')),
            'accuracy_pct': _numero(m.get(accuracy)),
            'sharpe': _numero(m.get(f'{prefijo}sharpe_ratio')),
            'max_drawdown_pct': _numero(m.get(f'{prefijo}max_drawdown')),
        }

    return {
        'ruedas': DataConfig.HORIZONS[nombre],
        'evaluable': ok,
        'motivo': None if ok else m['motivo'],
        'periodo_prueba': {'desde': m['test_desde'], 'hasta': m['test_hasta']} if ok else None,
        'n_periodos': m['n_periodos'] if ok else None,
        'modelo': bloque('', 'accuracy'),
        # Estar siempre comprado equivale a predecir siempre suba
        'comprar_y_mantener': bloque('bh_', 'accuracy_siempre_sube'),
        'siempre_sube_accuracy_pct': _numero(m.get('accuracy_siempre_sube')),
        'error_medio_pp': _numero(m['mae'] * 100) if ok else None,
        'ventaja': {
            'pp': _numero(m['ventaja']),
            'ic95_min_pp': _numero(m['ventaja_ic_min']),
            'ic95_max_pp': _numero(m['ventaja_ic_max']),
            # Mismo criterio que veredicto(): tiene que superar a las dos constantes
            'demostrable': ventaja_demostrable(m),
            'veredicto': veredicto(m),
        } if ok else None,
        # Opcional: los informes anteriores a este campo no lo traen
        'curva': {
            'fechas': m['curva']['fechas'],
            'modelo': [_numero(v) for v in m['curva']['modelo']],
            'mantener': [_numero(v) for v in m['curva']['mantener']],
        } if ok else None,
        'fiabilidad': _fiabilidad(m) if ok else None,
    }


def _prediccion(p: Optional[Dict[str, float]]) -> Dict[str, Any]:
    """retorno_pct null con rango_pct presente significa "sin señal"."""
    p = p or {}
    rango = [_numero(p.get('rango_pesimista')), _numero(p.get('rango_optimista'))]
    return {
        'retorno_pct': _numero(p.get('return_pred')),
        'rango_pct': None if None in rango else {'pesimista': rango[0], 'optimista': rango[1]},
    }


def _macro(snapshot: Dict) -> Dict[str, Any]:
    return {
        'fecha': snapshot.get('fecha'),
        'variables': [
            {'clave': v, 'valor': _numero(snapshot[v]), 'fecha': snapshot.get(f'{v}_fecha')}
            for v in VARIABLES_MACRO if _numero(snapshot.get(v)) is not None
        ],
        'problemas': [{'variable': v, 'motivo': m} for v, m in snapshot['problemas'].items()],
    }


def _noticias(ticker: str, datos: Dict) -> Dict[str, Any]:
    return {
        'ticker': ticker,
        'cantidad': datos.get('cantidad', 0),
        'resumen': datos.get('resumen'),
        'titulares': [
            {
                'titulo': n['titulo'],
                'fuente': n['fuente'],
                'fecha': n['fecha'],
                'url': n['url'] if n['url'].startswith(('https://', 'http://')) else None,
            }
            for n in datos.get('noticias', [])[:MAX_TITULARES]
        ],
    }


def armar_informe(
    companies: List[Dict],
    predictions: Dict[str, Dict],
    metrics: Dict[str, Dict[str, Any]],
    macro_snapshot: Dict,
    datos_hasta: pd.Timestamp,
    pdf_path: Optional[str],
    news_data: Optional[Dict[str, Dict]] = None,
    avisos_splits: Optional[List[str]] = None
) -> Dict[str, Any]:
    """
    Informe con porcentajes en unidades de por ciento (2.1 = 2,1%).
    avisos_splits: los de corregir_splits(), aunque sea vacía. None si no se revisó.
    """
    avisos = (avisos_splits or []) + [f"Dato macro {v}: {m}" for v, m in macro_snapshot['problemas'].items()]
    for h, m in metrics.items():
        if m['evaluable']:
            sin_senal = '' if tiene_senal(m) else 'sin señal, no se muestra estimación; '
            avisos.append(f"{h}: {sin_senal}{veredicto(m)}; {lectura_rango(m)}")

    return {
        'version': 2,
        'generado_en': datetime.now().astimezone().isoformat(timespec='seconds'),
        'datos_hasta': datos_hasta.strftime('%Y-%m-%d'),
        'moneda': 'ARS nominal',
        'comision_por_lado_pct': _numero(EvaluationConfig.COMISION_POR_OPERACION * 100),
        'pdf': os.path.basename(pdf_path) if pdf_path else None,
        'avisos': avisos,
        # Los informes anteriores no lo traen: pueden tener el split de YPFD sin corregir
        **({} if avisos_splits is None else {'splits_revisados': True}),
        'horizontes': {h: _horizonte(h, metrics[h]) for h in DataConfig.HORIZONS},
        'predicciones': [
            {
                'ticker': c['ticker'],
                'nombre': c['nombre'],
                'precio': _numero(c['precio']),
                **{
                    h: _prediccion(predictions.get(c['ticker'], {}).get(h))
                    for h in DataConfig.HORIZONS
                }
            }
            for c in companies
        ],
        'ventas_en_corto': EvaluationConfig.PERMITIR_CORTOS,
        'macro': _macro(macro_snapshot),
        'noticias': [_noticias(c['ticker'], (news_data or {}).get(c['ticker'], {})) for c in companies],
    }


def guardar_informe(informe: Dict[str, Any], carpeta: str = OutputConfig.OUTPUT_DIR) -> str:
    """Escritura atómica: quien lea ve el informe anterior o el nuevo, nunca uno a medias."""
    destino = os.path.join(carpeta, NOMBRE_ARCHIVO)
    temporal = destino + '.tmp'
    with open(temporal, 'w', encoding='utf-8') as f:
        json.dump(informe, f, ensure_ascii=False, indent=2, allow_nan=False)
    os.replace(temporal, destino)
    logger.info(f"[OK] JSON generado: {destino}")
    return destino
