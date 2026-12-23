"""
SOLO PARA LA DEMO: la forma equivocada de evaluar que usaba este proyecto (commit 830fdf0).

Mide el modelo final sobre las mismas filas con las que se entrenó. No debe usarse nunca
en un informe real: su resultado no tiene la forma que espera json_exporter y ningún
módulo de modules/ lo importa (hay un test que lo comprueba).

Para que la comparación muestre solo el efecto de medir mal, el modelo y las columnas son
los del programa actual. La versión vieja tenía además otras fugas en las columnas.
"""
import numpy as np

from modules.model_trainer import preparar_features


def evaluar_sobre_lo_ya_visto(modelo, dataset, horizonte: str) -> dict:
    """Las tres cifras que mostraba el informe viejo, con sus fórmulas originales."""
    datos = dataset[dataset[f'target_{horizonte}'].notna()]
    real = datos[f'target_{horizonte}'].to_numpy(dtype=float)
    estimado = modelo.predict(preparar_features(datos)).astype(float)
    # Una operación por fila, aunque se superpongan en el tiempo, y sin comisiones
    retornos = np.where(estimado > 0, real, -real)
    return {
        'aciertos_pct': float(((real > 0) == (estimado > 0)).mean() * 100),
        'error_medio_pp': float(np.abs(real - estimado).mean() * 100),
        'sharpe': float(retornos.mean() / retornos.std() * np.sqrt(252)),
    }
