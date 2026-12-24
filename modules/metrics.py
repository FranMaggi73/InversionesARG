"""
Metrics - Métricas fuera de muestra, siempre comparadas contra un baseline

Solo recibe predicciones OOS (ver model_trainer.evaluar_y_entrenar); nunca un
modelo, para que no se pueda medir sobre las filas de entrenamiento.

Simulación de cartera (supuestos):
  - Se rebalancea cada h ruedas (h = horizonte): los períodos no se solapan.
  - Peso 1/N por ticker: comprado si la predicción es > 0; si no, en pesos sin
    rendir (o vendido en corto si EvaluationConfig.PERMITIR_CORTOS).
  - Se opera al cierre de la misma rueda de la señal, pagando
    EvaluationConfig.COMISION_POR_OPERACION sobre cada compra y cada venta.
  - Sharpe = media/desvío por período * sqrt(ruedas por año / h), sin descontar
    tasa libre de riesgo.
  - Todo en pesos nominales: no descuenta inflación ni devaluación.

Nota sobre MAPE: se calcula internamente pero NO se usa en el log principal
ni en el informe, porque predecimos *retornos* (valores cercanos a 0) donde
el MAPE explota matemáticamente (ej: predecir 0.04 cuando real es 0.01 → 300% error).
Se usa MAE en puntos porcentuales (pp) como métrica de magnitud de error.
"""
from sklearn.metrics import mean_squared_error, mean_absolute_error
import pandas as pd
import numpy as np
from numpy.typing import NDArray
from typing import Dict, List, Any, Optional
import logging

from config import DataConfig, EvaluationConfig
from modules.walk_forward import datos_del_plazo

logger = logging.getLogger(__name__)

RANGO_PROMETIDO = 80  # % de las veces; son los cuantiles 10 y 90 de model_trainer


def calculate_regression_metrics(
    y_true: NDArray[np.floating[Any]],
    y_pred: NDArray[np.floating[Any]]
) -> Dict[str, float]:
    """
    Calcular métricas de regresión

    Returns:
        Dict con RMSE, MAE (en puntos porcentuales), MAPE (solo referencia interna)
    """
    # RMSE
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))

    # MAE — se convierte a pp multiplicando por 100
    mae = float(mean_absolute_error(y_true, y_pred))

    # MAPE — solo para referencia interna, no usar con retornos pequeños
    mask = y_true != 0
    if mask.sum() > 0:
        mape = float(np.mean(np.abs((y_true[mask] - y_pred[mask]) / y_true[mask])) * 100)
    else:
        mape = float('nan')

    return {
        'rmse': rmse,
        'mae': mae,       # en fracción (ej: 0.05 = 5pp)
        'mape': mape      # solo referencia interna — no usar en informes
    }


def calculate_direction_metrics(
    y_true: NDArray[np.floating[Any]],
    y_pred: NDArray[np.floating[Any]]
) -> Dict[str, float]:
    """
    Calcular métricas de direccionalidad

    Returns:
        Dict con accuracy, precision, recall, F1
    """
    # Convertir a clases binarias (sube=1, baja=0)
    y_true_binary = (y_true > 0).astype(int)
    y_pred_binary = (y_pred > 0).astype(int)

    # Accuracy
    accuracy = float((y_true_binary == y_pred_binary).sum() / len(y_true) * 100)

    # Precision alcista
    pred_up = y_pred_binary == 1
    if pred_up.sum() > 0:
        precision_up = float((y_true_binary[pred_up] == 1).sum() / pred_up.sum() * 100)
    else:
        precision_up = 0.0

    # Recall alcista
    true_up = y_true_binary == 1
    if true_up.sum() > 0:
        recall_up = float((y_pred_binary[true_up] == 1).sum() / true_up.sum() * 100)
    else:
        recall_up = 0.0

    # F1-score alcista
    if precision_up + recall_up > 0:
        f1_up = float(2 * (precision_up * recall_up) / (precision_up + recall_up))
    else:
        f1_up = 0.0

    # Precision bajista
    pred_down = y_pred_binary == 0
    if pred_down.sum() > 0:
        precision_down = float((y_true_binary[pred_down] == 0).sum() / pred_down.sum() * 100)
    else:
        precision_down = 0.0

    # Recall bajista
    true_down = y_true_binary == 0
    if true_down.sum() > 0:
        recall_down = float((y_pred_binary[true_down] == 0).sum() / true_down.sum() * 100)
    else:
        recall_down = 0.0

    # F1-score bajista
    if precision_down + recall_down > 0:
        f1_down = float(2 * (precision_down * recall_down) / (precision_down + recall_down))
    else:
        f1_down = 0.0

    return {
        'accuracy': accuracy,
        'precision_alcista': precision_up,
        'recall_alcista': recall_up,
        'f1_alcista': f1_up,
        'precision_bajista': precision_down,
        'recall_bajista': recall_down,
        'f1_bajista': f1_down
    }


def simular_cartera(
    precios: pd.DataFrame,
    pesos: pd.DataFrame,
    comision: float
) -> NDArray[np.floating[Any]]:
    """
    Retorno neto de cada período de una cartera.

    Args:
        precios: filas = fechas de rebalanceo + fecha final, columnas = tickers
        pesos:   filas = fechas de rebalanceo; una fila NaN significa no operar
        comision: fracción cobrada sobre el monto de cada operación

    Returns:
        Array con un retorno por período; el último incluye la liquidación
    """
    crecimiento = (precios.shift(-1) / precios).fillna(1.0).to_numpy()
    objetivo = pesos.to_numpy(dtype=float)
    tenencias = np.zeros(precios.shape[1])
    efectivo = 1.0
    valores = [1.0]

    for k in range(len(objetivo)):
        if not np.isnan(objetivo[k]).any():
            total = efectivo + tenencias.sum()
            costo = comision * np.abs(objetivo[k] * total - tenencias).sum()
            tenencias = objetivo[k] * (total - costo)
            efectivo = total - costo - tenencias.sum()
        tenencias = tenencias * crecimiento[k]
        valores.append(efectivo + tenencias.sum())

    valores[-1] -= comision * np.abs(tenencias).sum()
    return np.diff(valores) / np.array(valores[:-1])


def calculate_trading_metrics(
    retornos: NDArray[np.floating[Any]],
    horizonte: int
) -> Dict[str, float]:
    """
    Métricas de una serie de retornos por período NO solapados de `horizonte` ruedas

    Returns:
        Dict con cumulative_return, sharpe_ratio (NaN si no hay variación),
        max_drawdown (medido solo en los rebalanceos) y win_rate
    """
    desvio = np.std(retornos, ddof=1) if len(retornos) > 1 else 0.0
    sharpe = (
        float(np.mean(retornos) / desvio * np.sqrt(EvaluationConfig.RUEDAS_POR_ANIO / horizonte))
        if desvio > 1e-12 else float('nan')
    )
    valor = np.concatenate([[1.0], np.cumprod(1 + retornos)])
    drawdown = valor / np.maximum.accumulate(valor) - 1

    return {
        'cumulative_return': float(valor[-1] - 1) * 100,
        'sharpe_ratio': sharpe,
        'max_drawdown': float(drawdown.min()) * 100,
        'win_rate': float((retornos > 0).mean() * 100)
    }


def evaluar_cartera(
    oos: pd.DataFrame,
    dataset: pd.DataFrame,
    horizonte: int
) -> Dict[str, Any]:
    """Cartera del modelo vs comprar y mantener, en las mismas fechas y tickers."""
    cierres = dataset.assign(dia=dataset['date'].dt.normalize()).pivot(
        index='dia', columns='ticker', values='close'
    ).sort_index().ffill()
    senales = oos.assign(dia=oos['date'].dt.normalize()).pivot(
        index='dia', columns='ticker', values='y_pred'
    )

    # Rebalanceos cada h ruedas dentro del test; el último período termina h después
    inicio = cierres.index.get_loc(senales.index[0])
    ultimo = min(cierres.index.get_loc(senales.index[-1]) + horizonte, len(cierres) - 1)
    posiciones = np.arange(inicio, ultimo + 1, horizonte)
    precios = cierres.iloc[posiciones]
    senales = senales.reindex(index=precios.index[:-1], columns=precios.columns)

    disponibles = senales.notna()
    direccion = (senales > 0).astype(float)
    if EvaluationConfig.PERMITIR_CORTOS:
        direccion = np.sign(senales).fillna(0.0)
    pesos = direccion.div(disponibles.sum(axis=1).clip(lower=1), axis=0)

    # Comprar y mantener: 1/N el primer día y no se vuelve a operar
    pesos_bh = pd.DataFrame(np.nan, index=pesos.index, columns=pesos.columns)
    pesos_bh.iloc[0] = disponibles.iloc[0] / disponibles.iloc[0].sum()

    comision = EvaluationConfig.COMISION_POR_OPERACION
    r_modelo, r_bh = (simular_cartera(precios, p, comision) for p in (pesos, pesos_bh))
    modelo = calculate_trading_metrics(r_modelo, horizonte)
    buy_hold = calculate_trading_metrics(r_bh, horizonte)

    def acumulado(retornos: NDArray) -> List[float]:
        return [0.0, *((np.cumprod(1 + retornos) - 1) * 100).tolist()]

    return {
        **modelo,
        **{f'bh_{k}': v for k, v in buy_hold.items()},
        'n_periodos': len(pesos),
        # En % desde el inicio de la prueba, en cada rebalanceo
        'curva': {
            'fechas': [d.strftime('%Y-%m-%d') for d in precios.index],
            'modelo': acumulado(r_modelo),
            'mantener': acumulado(r_bh),
        }
    }


def intervalo_por_bloques(valores: pd.Series, fechas: pd.Series, horizonte: int, n_boot: int = 2000) -> NDArray:
    """
    IC 95% del promedio de `valores`, en por ciento.

    Bootstrap por bloques de `horizonte` ruedas consecutivas: las filas vecinas y los
    tickers de una misma fecha no son observaciones independientes.
    """
    por_fecha = valores.astype(float).groupby(fechas.dt.normalize()).agg(['sum', 'count']).to_numpy()
    n = len(por_fecha)
    rng = np.random.default_rng(42)
    inicios = rng.integers(0, n, size=(n_boot, int(np.ceil(n / horizonte))))
    indices = (inicios[:, :, None] + np.arange(horizonte)).reshape(n_boot, -1)[:, :n] % n
    sumas = por_fecha[indices].sum(axis=1)
    return np.quantile(sumas[:, 0] / sumas[:, 1] * 100, [0.025, 0.975])


def intervalo_ventaja(oos: pd.DataFrame, horizonte: int, constante_sube: bool = True) -> NDArray:
    """
    IC 95% de (acierto del modelo - acierto de predecir siempre lo mismo) en puntos
    porcentuales. La constante es "siempre sube" o, con constante_sube=False,
    "siempre baja".
    """
    sube = oos['y_true'] > 0
    dif = ((oos['y_pred'] > 0) == sube).astype(float) - (sube == constante_sube).astype(float)
    return intervalo_por_bloques(dif, oos['date'], horizonte)


def fiabilidad(oos: pd.DataFrame, rebalanceos: List[str], horizonte: int) -> Dict[str, Any]:
    """
    Lo medido en la prueba que la interfaz muestra en gráficos: margen del acierto, dónde
    terminó el precio respecto del rango y aciertos en cada período sin superponer.
    """
    sube = oos['y_true'] > 0
    acierto = (oos['y_pred'] > 0) == sube
    ic_min, ic_max = map(float, intervalo_por_bloques(acierto, oos['date'], horizonte))
    salida: Dict[str, Any] = {'acierto_ic_min': ic_min, 'acierto_ic_max': ic_max, 'rango': None}

    con_rango = oos.dropna(subset=['pesimista', 'optimista'])
    if len(con_rango):
        abajo = con_rango['y_true'] < con_rango['pesimista']
        arriba = con_rango['y_true'] > con_rango['optimista']
        adentro = ~abajo & ~arriba
        r_min, r_max = map(float, intervalo_por_bloques(adentro, con_rango['date'], horizonte))
        salida['rango'] = {'adentro': float(adentro.mean() * 100), 'abajo': float(abajo.mean() * 100),
                           'arriba': float(arriba.mean() * 100), 'ic_min': r_min, 'ic_max': r_max}

    # Una sola fecha por período: las mismas en que opera la cartera
    dia = oos['date'].dt.strftime('%Y-%m-%d')
    por_dia = pd.DataFrame({'modelo': acierto, 'siempre_sube': sube}).groupby(dia).mean() * 100
    por_dia = por_dia.loc[por_dia.index.isin(rebalanceos)]
    salida['periodos'] = {'fechas': por_dia.index.tolist(), **{c: por_dia[c].tolist() for c in por_dia}}
    return salida


def calculate_metrics(
    evaluacion: Dict[str, Dict],
    dataset: pd.DataFrame,
    largo: Optional[pd.DataFrame] = None
) -> Dict[str, Dict[str, Any]]:
    """
    Calcular métricas OOS y baselines para cada horizonte

    Args:
        evaluacion: salida de train_models, {horizon: {'oos': df} | {'motivo': str}}
        dataset:    solo se usan sus precios de cierre para simular la cartera
        largo:      lo mismo para el plazo largo, si se entrenó con más historia

    Returns:
        Dict {horizon: {'evaluable': True, métricas...} | {'evaluable': False, 'motivo'}}
    """
    logger.info("Calculando métricas fuera de muestra...")

    all_metrics: Dict[str, Dict[str, Any]] = {}

    for horizon, resultado in evaluacion.items():
        if 'oos' not in resultado:
            all_metrics[horizon] = {'evaluable': False, 'motivo': resultado['motivo']}
            continue

        oos = resultado['oos']
        h = DataConfig.HORIZONS[horizon]
        y_true = oos['y_true'].to_numpy(dtype=np.float64)
        y_pred = oos['y_pred'].to_numpy(dtype=np.float64)

        metrics: Dict[str, Any] = {'evaluable': True}
        metrics.update(calculate_regression_metrics(y_true, y_pred))
        metrics.update(calculate_direction_metrics(y_true, y_pred))
        metrics['mae_cero'] = float(np.abs(y_true).mean())  # error de decir siempre 0 %
        metrics['accuracy_siempre_sube'] = float((y_true > 0).mean() * 100)
        metrics['ventaja'] = metrics['accuracy'] - metrics['accuracy_siempre_sube']
        metrics['ventaja_ic_min'], metrics['ventaja_ic_max'] = map(float, intervalo_ventaja(oos, h))
        metrics['ventaja_baja_ic_min'] = float(intervalo_ventaja(oos, h, constante_sube=False)[0])
        metrics.update(evaluar_cartera(oos, datos_del_plazo(horizon, dataset, largo), h))
        metrics['fiabilidad'] = fiabilidad(oos, metrics['curva']['fechas'][:-1], h)
        dentro = metrics['fiabilidad']['rango']
        metrics['cobertura_rango'] = dentro['adentro'] if dentro else float('nan')

        metrics['n_samples'] = len(y_true)
        metrics['test_desde'] = oos['date'].min().strftime('%Y-%m-%d')
        metrics['test_hasta'] = oos['date'].max().strftime('%Y-%m-%d')
        all_metrics[horizon] = metrics

    for linea in resumen_metricas(all_metrics):
        logger.info(f"  {linea}")

    return all_metrics


def formatear_sharpe(valor: float) -> str:
    return 'n/d' if np.isnan(valor) else f'{valor:.2f}'


def ventaja_demostrable(m: Dict[str, Any]) -> bool:
    """Acertó la dirección más que "siempre sube" y que "siempre baja", más allá del azar."""
    return bool(m['ventaja_ic_min'] > 0 and m['ventaja_baja_ic_min'] > 0)


def tiene_senal(m: Dict[str, Any]) -> bool:
    """
    Si corresponde mostrar el número del modelo: ventaja demostrable y, además, más
    retorno neto que comprar y mantener. Si no, el informe dice "sin señal".
    """
    return bool(
        m['evaluable'] and ventaja_demostrable(m) and m['cumulative_return'] > m['bh_cumulative_return']
    )


def lectura_rango(m: Dict[str, Any]) -> str:
    return (
        f"el rango contuvo el resultado {m['cobertura_rango']:.0f}% de las veces "
        f"en la prueba (se busca {RANGO_PROMETIDO}%)"
    )


def veredicto(m: Dict[str, Any]) -> str:
    """
    Lectura en palabras del intervalo de la ventaja direccional.

    Si el mercado cayó durante el test, hasta una moneda le gana a "siempre sube";
    por eso la ventaja solo se reconoce si también supera a "siempre baja".
    """
    if m['ventaja_ic_min'] > 0:
        if m['ventaja_baja_ic_min'] > 0:
            return 'acierta más que "siempre sube" y que "siempre baja"'
        return (
            f'sin ventaja demostrable: supera a "siempre sube" pero no a "siempre baja" '
            f'({100 - m["accuracy_siempre_sube"]:.1f}%)'
        )
    if m['ventaja_ic_max'] < 0:
        return 'acierta MENOS que "siempre sube"'
    return 'sin ventaja demostrable sobre "siempre sube"'


SIN_PLAZOS = 'Con esta historia de precios no se pudo medir el modelo, así que no hay predicciones.'


def resumen_metricas(metrics: Dict[str, Dict[str, Any]]) -> List[str]:
    """Líneas de texto modelo vs baseline para la consola."""
    lineas = []
    for horizon, m in metrics.items():
        titulo = f"{horizon} ({DataConfig.HORIZONS[horizon]} ruedas)"
        if not m['evaluable']:
            continue
        lineas += [
            f"{titulo}: test {m['test_desde']} a {m['test_hasta']}, "
            f"{m['n_periodos']} períodos sin solaparse | "
            f"{'CON SEÑAL' if tiene_senal(m) else 'SIN SEÑAL'}",
            f"    Error medio: modelo {m['mae']*100:.2f}pp vs decir siempre 0% "
            f"{m['mae_cero']*100:.2f}pp | {lectura_rango(m)}",
            f"    Dirección: modelo {m['accuracy']:.1f}% vs siempre sube "
            f"{m['accuracy_siempre_sube']:.1f}% = {m['ventaja']:+.1f}pp "
            f"(IC95% {m['ventaja_ic_min']:+.1f} a {m['ventaja_ic_max']:+.1f}): {veredicto(m)}",
            f"    Retorno neto (pesos nominales): modelo {m['cumulative_return']:+.1f}% vs "
            f"comprar y mantener {m['bh_cumulative_return']:+.1f}%",
            f"    Sharpe: {formatear_sharpe(m['sharpe_ratio'])} vs "
            f"{formatear_sharpe(m['bh_sharpe_ratio'])} | Drawdown máx: "
            f"{m['max_drawdown']:.1f}% vs {m['bh_max_drawdown']:.1f}%",
        ]
    return lineas or [SIN_PLAZOS]
