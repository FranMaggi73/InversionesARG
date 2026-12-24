"""
Validators - Validación exhaustiva de datos
"""
import pandas as pd
import numpy as np
from typing import Dict, List
import logging

logger = logging.getLogger(__name__)


class DataValidator:
    """Validador de datos con filosofía fail-fast"""

    def __init__(self):
        self.errors = []
        self.warnings = []

    def validate_companies(self, companies: List[Dict], sin_datos: int = 0) -> bool:
        """sin_datos: empresas del panel que ya se sacaron de la lista por no tener ni precio ni historia."""
        logger.info("Validando empresas...")

        # Ajustar expectativa si hay exclusiones configuradas
        from config import DataConfig
        expected_count = 20 - len(DataConfig.EXCLUDED_TICKERS) - sin_datos
        
        if len(companies) != expected_count:
            self.errors.append(
                f"Se esperaban {expected_count} empresas "
                f"(20 - {len(DataConfig.EXCLUDED_TICKERS)} excluidas), "
                f"se obtuvieron {len(companies)}"
            )
            return False

        for i, company in enumerate(companies):
            if not company.get('ticker'):
                self.errors.append(f"Empresa {i} sin ticker")
            if not company.get('nombre'):
                self.warnings.append(f"Empresa {i} sin nombre")
            if company.get('precio', 0) <= 0:
                self.errors.append(f"{company.get('ticker')}: precio <= 0")
            if company.get('volumen', 0) < 0:
                self.errors.append(f"{company.get('ticker')}: volumen negativo")

        if not self.errors:
            logger.info(f"  [OK] Empresas: {len(companies)} validadas")

        return len(self.errors) == 0

    def validate_historical_data(self, historical_data: Dict[str, pd.DataFrame]) -> bool:
        logger.info("Validando datos históricos...")

        for ticker, df in historical_data.items():
            if not self._validate_single_historical(ticker, df):
                return False

        logger.info(f"  [OK] Históricos: {len(historical_data)} tickers validados")
        return True

    def _validate_single_historical(self, ticker: str, df: pd.DataFrame) -> bool:

        if len(df) < 150:
            self.errors.append(f"{ticker}: solo {len(df)} días (mínimo 150)")
            return False

        required_cols = ['date', 'open', 'high', 'low', 'close', 'volume']
        missing_cols = set(required_cols) - set(df.columns)
        if missing_cols:
            self.errors.append(f"{ticker}: columnas faltantes {missing_cols}")
            return False

        for col in ['open', 'high', 'low', 'close']:
            missing_pct = df[col].isna().sum() / len(df)
            if missing_pct > 0.05:
                self.errors.append(f"{ticker}: {col} tiene {missing_pct*100:.1f}% NaN (máx 5%)")
                return False

        for col in ['open', 'high', 'low', 'close']:
            if (df[col].dropna() <= 0).any():
                self.errors.append(f"{ticker}: {col} tiene valores <= 0")
                return False

        if (df['volume'] < 0).any():
            self.errors.append(f"{ticker}: volumen negativo")
            return False

        days_with_volume = (df['volume'] > 0).sum()
        volume_pct = days_with_volume / len(df)
        if volume_pct < 0.70:
            self.warnings.append(f"{ticker}: solo {volume_pct*100:.1f}% días con volumen")

        # high >= low: error crítico siempre
        if not (df['high'] >= df['low']).all():
            self.errors.append(f"{ticker}: high < low en algunos días")
            return False

        # close fuera de rango OHLC:
        # - WARNING si <= 5% de días (inconsistencia histórica menor, común con historiales largos)
        # - ERROR si > 5% (datos probablemente corruptos)
        close_in_range = (
            (df['close'] >= df['low'] * 0.99) &
            (df['close'] <= df['high'] * 1.01)
        )
        if not close_in_range.all():
            invalid_count = int((~close_in_range).sum())
            invalid_pct = invalid_count / len(df)
            if invalid_pct > 0.05:
                self.errors.append(
                    f"{ticker}: {invalid_count} días ({invalid_pct*100:.1f}%) con close "
                    f"fuera de rango [low, high] — revisar datos"
                )
                return False
            else:
                self.warnings.append(
                    f"{ticker}: {invalid_count} días ({invalid_pct*100:.1f}%) con close "
                    f"fuera de rango [low, high] (inconsistencia histórica menor, ignorada)"
                )

        # Saltos extremos de precio
        returns = df['close'].pct_change().abs()
        max_jump = returns.max()
        if max_jump > 0.50:
            self.warnings.append(
                f"{ticker}: salto de precio {max_jump*100:.1f}% (posible split o error)"
            )

        return True

    def validate_macro_snapshot(self, macro_snapshot: Dict) -> bool:
        logger.info("Validando datos macroeconómicos (BCRA)...")

        expected = [
            'dolar_oficial',
            'inflacion_mensual',
            'inflacion_interanual',
            'cer',
            'reservas',
            'tasa_badlar',
        ]

        for var in expected:
            if var not in macro_snapshot:
                self.warnings.append(f"Macro BCRA: {var} no disponible")
            elif isinstance(macro_snapshot[var], float) and np.isnan(macro_snapshot[var]):
                self.warnings.append(f"Macro BCRA: {var} es NaN")

        ranges = {
            'dolar_oficial':        (5, 10000),
            'inflacion_mensual':    (-5, 50),
            'inflacion_interanual': (0, 1000),
            'cer':                  (0, 1_000_000),
            'reservas':             (0, 100_000),
            'tasa_badlar':          (0, 500),
        }

        for var, (min_val, max_val) in ranges.items():
            value = macro_snapshot.get(var)
            if value is None or value == 0.0:
                continue
            if not (min_val <= value <= max_val):
                self.warnings.append(
                    f"Macro BCRA: {var}={value:.2f} fuera de rango esperado [{min_val}, {max_val}]"
                )

        vars_ok = sum(
            1 for v in expected
            if macro_snapshot.get(v) not in (None, 0.0)
            and not (isinstance(macro_snapshot.get(v), float) and np.isnan(macro_snapshot.get(v, 0)))
        )
        logger.info(f"  [OK] Macro: {vars_ok}/{len(expected)} variables con datos reales")
        return True

    def get_report(self) -> str:
        report = []
        if self.errors:
            report.append("ERRORES:")
            for error in self.errors:
                report.append(f"  - {error}")
        if self.warnings:
            report.append("\nADVERTENCIAS:")
            for warning in self.warnings:
                report.append(f"  - {warning}")
        if not self.errors and not self.warnings:
            report.append("[OK] Todas las validaciones pasaron")
        return "\n".join(report)

    def raise_if_errors(self):
        if self.errors:
            raise ValueError(f"\n{self.get_report()}")


def validate_all_data(
    companies: List[Dict],
    historical_data: Dict[str, pd.DataFrame],
    macro_snapshot: Dict,
    sin_datos: int = 0
) -> bool:
    logger.info("=" * 60)
    logger.info("VALIDACIÓN DE DATOS")
    logger.info("=" * 60)

    validator = DataValidator()
    validator.validate_companies(companies, sin_datos)
    validator.validate_historical_data(historical_data)
    validator.validate_macro_snapshot(macro_snapshot)

    report = validator.get_report()
    if validator.warnings:
        logger.warning(f"\n{report}\n")
    else:
        logger.info(f"\n{report}\n")

    validator.raise_if_errors()
    logger.info("[OK] VALIDACIÓN COMPLETADA")
    return True


def filtrar_validas(historia: Dict[str, pd.DataFrame]) -> Dict[str, pd.DataFrame]:
    """Con las mismas reglas de validate_all_data, saca las series dañadas en vez de cortar todo."""
    validas = {}
    for ticker, df in historia.items():
        validator = DataValidator()
        if validator._validate_single_historical(ticker, df):
            validas[ticker] = df
        else:
            logger.warning(f"Historia larga descartada: {'; '.join(validator.errors)}")
    return validas
