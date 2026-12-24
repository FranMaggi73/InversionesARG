"""
Predictor de Mercado Argentino v1.0
Script principal

Uso:
    python predictor.py          # Modo normal (Optuna 50 trials)
    python predictor.py --quick  # Modo rápido (Optuna 5 trials)
"""
import logging
import sys
from datetime import datetime
import traceback
import argparse
import os

from config import LogConfig, OutputConfig, DataConfig, EvaluationConfig, validate_config


class ColoredFormatter(logging.Formatter):
    def format(self, record):
        if record.levelname in LogConfig.COLORS:
            record.levelname = (
                f"{LogConfig.COLORS[record.levelname]}"
                f"{record.levelname:8}"
                f"{LogConfig.COLORS['RESET']}"
            )
        return super().format(record)


# Setup logging
os.makedirs(OutputConfig.LOG_DIR, exist_ok=True)
os.makedirs(OutputConfig.OUTPUT_DIR, exist_ok=True)

log_file = f"{OutputConfig.LOG_DIR}/{OutputConfig.LOG_FILENAME}"
logging.basicConfig(
    level=getattr(logging, LogConfig.LEVEL),
    format=LogConfig.FORMAT,
    datefmt=LogConfig.DATE_FORMAT,
    handlers=[
        logging.FileHandler(log_file, encoding='utf-8'),
        logging.StreamHandler(sys.stdout)
    ]
)

console_handler = logging.getLogger().handlers[1]
console_handler.setFormatter(ColoredFormatter(LogConfig.FORMAT, LogConfig.DATE_FORMAT))

logger = logging.getLogger(__name__)

from modules.data_fetcher import fetch_all_data, fetch_long_history
from modules.validators import filtrar_validas, validate_all_data
from modules.splits import corregir_historia_larga, corregir_splits
from modules.news_searcher import fetch_news_data
from modules.feature_engineering import build_features
from modules.outlier_handler import detect_outliers
from modules.model_trainer import train_models, make_predictions
from modules.metrics import calculate_metrics, resumen_metricas
from modules.report_generator import generate_pdf_report
from modules.json_exporter import armar_informe, guardar_informe


def print_header():
    print()
    print("=" * 70)
    print("PREDICTOR DE MERCADO ARGENTINO v1.0")
    print("=" * 70)
    print()

    try:
        import torch
        if torch.cuda.is_available():
            gpu_name = torch.cuda.get_device_name(0)
            vram = torch.cuda.get_device_properties(0).total_memory / 1e9
            print(f"GPU: {gpu_name} | VRAM: {vram:.1f}GB")
        else:
            print("GPU: No disponible (usando CPU)")
    except:
        print("GPU: PyTorch no configurado")

    print("=" * 70)
    print()


def run_pipeline(quick_mode: bool = False):
    start_time = datetime.now()

    try:
        print_header()

        logger.info("[1/8] Pre-flight checks...")
        validate_config()
        logger.info("[OK] Config OK")

        logger.info("\n[2/8] Obteniendo datos...")
        # fetch_all_data ahora retorna 4 valores:
        #   companies, historical_data, macro_snapshot, bcra_series
        companies, historical_data, macro_snapshot, bcra_series = fetch_all_data()
        
        # Filtrar tickers excluidos
        if DataConfig.EXCLUDED_TICKERS:
            logger.info(f"\n[EXCLUSIÓN] Removiendo tickers sin serie ajustada confiable: {DataConfig.EXCLUDED_TICKERS}")
            companies = [c for c in companies if c['ticker'] not in DataConfig.EXCLUDED_TICKERS]
            for ticker in DataConfig.EXCLUDED_TICKERS:
                if ticker in historical_data:
                    del historical_data[ticker]
            logger.info(f"  → {len(companies)} empresas restantes para análisis")

        logger.info("\n[3/8] Validando...")
        historical_data, excluidas, avisos = corregir_splits(historical_data)
        companies = [c for c in companies if c['ticker'] not in excluidas]
        validate_all_data(companies, historical_data, macro_snapshot, len(excluidas))
        historia_larga = corregir_historia_larga(filtrar_validas(fetch_long_history(companies)), avisos)

        logger.info("\n[4/8] Buscando noticias...")
        news_data = fetch_news_data(companies)

        logger.info("\n[5/8] Feature engineering...")
        # build_features ahora recibe bcra_series para el join histórico sin leakage
        dataset = build_features(companies, historical_data, macro_snapshot, bcra_series)
        dataset = detect_outliers(dataset)
        largo = detect_outliers(
            build_features(companies, historia_larga, macro_snapshot, bcra_series)
        ) if historia_larga else None

        logger.info("\n[6/8] Entrenando modelos...")
        n_trials = 5 if quick_mode else 50
        try:
            import torch
            use_gpu = torch.cuda.is_available()
        except:
            use_gpu = False

        models, best_params, evaluacion = train_models(
            dataset, n_trials=n_trials, use_gpu=use_gpu, largo=largo
        )

        # Liberar VRAM entre fases
        try:
            import torch
            torch.cuda.empty_cache()
        except:
            pass

        logger.info("\n[7/8] Generando predicciones...")
        metrics = calculate_metrics(evaluacion, dataset, largo)
        predictions = make_predictions(models, dataset, companies, metrics, largo)

        logger.info("\n[8/8] Generando PDF...")
        pdf_path = generate_pdf_report(
            companies, predictions, metrics, macro_snapshot, news_data, avisos
        )

        json_path = guardar_informe(armar_informe(
            companies, predictions, metrics, macro_snapshot, dataset['date'].max(), pdf_path,
            news_data, avisos
        ))

        # Resumen final
        elapsed = (datetime.now() - start_time).total_seconds() / 60

        print("\n" + "=" * 70)
        print("[OK] COMPLETADO")
        print("=" * 70)
        print(f"Tiempo: {elapsed:.1f} min")
        print(f"PDF: {pdf_path}")
        print(f"JSON: {json_path}")
        print(f"Logs: {log_file}")

        if avisos:
            print("\n[!] DIVISIONES DE ACCIONES:")
            for aviso in avisos:
                print(f"  [!] {aviso}")

        if macro_snapshot['problemas']:
            print("\n[!] ATENCIÓN - DATOS MACRO DEL BCRA CON PROBLEMAS:")
            for variable, motivo in macro_snapshot['problemas'].items():
                print(f"  [!] {variable}: {motivo}")

        print("\nMétricas fuera de muestra (modelo vs baseline):")
        for linea in resumen_metricas(metrics):
            print(f"  {linea}")
        print(f"  Comisión supuesta: {EvaluationConfig.COMISION_POR_OPERACION*100:.2f}% por operación")

        plazo = next(iter(models), None)
        if plazo:
            con_dato = [
                c for c in companies
                if predictions.get(c['ticker'], {}).get(plazo, {}).get('return_pred') is not None
            ]
            con_dato.sort(key=lambda c: predictions[c['ticker']][plazo]['return_pred'], reverse=True)
            print(f"\nTop 3 ({plazo}):" if con_dato else
                  f"\nSin señal ({plazo}): el modelo no demostró ganarle a lo simple, no hay recomendación.")
            for i, c in enumerate(con_dato[:3], 1):
                p = predictions[c['ticker']][plazo]
                print(f"  {i}. {c['ticker']}: {p['return_pred']:+.1f}% (pesos nominales)")

        print("=" * 70)
        return True

    except Exception as e:
        logger.error("\n" + "=" * 70)
        logger.error("[ERROR]")
        logger.error("=" * 70)
        logger.error(str(e))
        logger.error(traceback.format_exc())
        logger.error("=" * 70)
        return False


def main():
    parser = argparse.ArgumentParser(description='Predictor Merval v1.0')
    parser.add_argument('--quick', action='store_true', help='Modo rápido (5 trials Optuna)')
    args = parser.parse_args()

    success = run_pipeline(quick_mode=args.quick)
    sys.exit(0 if success else 1)


if __name__ == "__main__":
    main()
