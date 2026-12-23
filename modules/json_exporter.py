"""
JSON Exporter - Último informe en outputs/ultimo_informe.json para la interfaz local
"""
import json
import math
import os
from datetime import datetime
from typing import Any, Dict, List, Optional
import logging

import pandas as pd

from config import DataConfig, EvaluationConfig, OutputConfig
from modules.metrics import veredicto

logger = logging.getLogger(__name__)

NOMBRE_ARCHIVO = 'ultimo_informe.json'


def _numero(valor: Any) -> Optional[float]:
    """float de Python, o None si falta o no es finito (JSON no admite NaN)."""
    if valor is None or not math.isfinite(valor):
        return None
    return round(float(valor), 4)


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
    }


def armar_informe(
    companies: List[Dict],
    predictions: Dict[str, Dict],
    metrics: Dict[str, Dict[str, Any]],
    macro_snapshot: Dict,
    datos_hasta: pd.Timestamp,
    pdf_path: Optional[str]
) -> Dict[str, Any]:
    """Informe con porcentajes en unidades de por ciento (2.1 = 2,1%)."""
    avisos = [f"Dato macro {v}: {m}" for v, m in macro_snapshot['problemas'].items()]
    avisos += [f"{h}: {veredicto(m)}" for h, m in metrics.items() if m['evaluable']]

    return {
        'version': 1,
        'generado_en': datetime.now().astimezone().isoformat(timespec='seconds'),
        'datos_hasta': datos_hasta.strftime('%Y-%m-%d'),
        'moneda': 'ARS nominal',
        'comision_por_lado_pct': _numero(EvaluationConfig.COMISION_POR_OPERACION * 100),
        'pdf': os.path.basename(pdf_path) if pdf_path else None,
        'avisos': avisos,
        'horizontes': {h: _horizonte(h, metrics[h]) for h in DataConfig.HORIZONS},
        'predicciones': [
            {
                'ticker': c['ticker'],
                'nombre': c['nombre'],
                'precio': _numero(c['precio']),
                **{
                    h: {'retorno_pct': _numero(
                        predictions.get(c['ticker'], {}).get(h, {}).get('return_pred')
                    )}
                    for h in DataConfig.HORIZONS
                }
            }
            for c in companies
        ],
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
