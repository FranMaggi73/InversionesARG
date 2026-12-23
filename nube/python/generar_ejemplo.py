"""
Guarda la corrida que la página muestra al abrir: modo rápido, con la semilla de siempre.

Uso, desde la raíz del repositorio: python nube/python/generar_ejemplo.py
"""
import json
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path[:0] = [str(AQUI.parents[1]), str(AQUI)]

import puente  # noqa: E402

if __name__ == '__main__':
    resultado = puente.entrenar_demo(5)
    resultado['informe']['generado_en'] = '2026-01-15T18:30:00-03:00'  # fecha de ejemplo, fija
    destino = AQUI.parent / 'src' / 'ejemplo' / 'resultado.json'
    destino.write_text(json.dumps(resultado, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
