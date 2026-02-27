"""
Validators - Validación exhaustiva de datos
Adaptado para usar BCRAStatsClient en lugar de ArgenStats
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

    def validate_companies(self, companies: List[Dict]) -> bool:
        """Validar lista de empresas"""
        logger.info("Validando empresas...")

        if len(companies) != 20:
            self.errors.append(
                f"Se esperaban 20 empresas, se obtuvieron {len(companies)}"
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
            logger.info(f"✓ Empresas: {len(companies)} validadas")

        return len(self.errors) == 0

    def validate_historical_data(
        self,
        historical_data: Dict[str, pd.DataFrame]
    ) -> bool:
        """Validar datos históricos de todas las empresas"""
        logger.info("Validando datos históricos...")

        for ticker, df in historical_data.items():
            if not self._validate_single_historical(ticker, df):
                return False

        logger.info(f"✓ Históricos: {len(historical_data)} tickers validados")
        return True

    def _validate_single_historical(
        self,
        ticker: str,
        df: pd.DataFrame
    ) -> bool:
        """Validar datos históricos de una empresa"""

        # 1. Número mínimo de días
        if len(df) < 150:
            self.errors.append(f"{ticker}: solo {len(df)} días (mínimo 150)")
            return False

        # 2. Columnas requeridas
        required_cols = ['date', 'open', 'high', 'low', 'close', 'volume']
        missing_cols = set(required_cols) - set(df.columns)
        if missing_cols:
            self.errors.append(f"{ticker}: columnas faltantes {missing_cols}")
            return False

        # 3. Valores faltantes
        for col in ['open', 'high', 'low', 'close']:
            missing_pct = df[col].isna().sum() / len(df)
            if missing_pct > 0.05:
                self.errors.append(
                    f"{ticker}: {col} tiene {missing_pct*100:.1f}% NaN (máx 5%)"
                )
                return False

        # 4. Precios positivos
        for col in ['open', 'high', 'low', 'close']:
            if (df[col].dropna() <= 0).any():
                self.errors.append(f"{ticker}: {col} tiene valores <= 0")
                return False

        # 5. Volumen no negativo
        if (df['volume'] < 0).any():
            self.errors.append(f"{ticker}: volumen negativo")
            return False

        # 6. Días con volumen
        days_with_volume = (df['volume'] > 0).sum()
        volume_pct = days_with_volume / len(df)
        if volume_pct < 0.70:
            self.warnings.append(
                f"{ticker}: solo {volume_pct*100:.1f}% días con volumen"
            )

        # 7. OHLC lógico
        if not (df['high'] >= df['low']).all():
            self.errors.append(f"{ticker}: high < low en algunos días")
            return False

        close_in_range = (
            (df['close'] >= df['low'] * 0.99) &
            (df['close'] <= df['high'] * 1.01)
        )
        if not close_in_range.all():
            invalid_count = (~close_in_range).sum()
            if invalid_count > len(df) * 0.01:
                self.errors.append(
                    f"{ticker}: {invalid_count} días con close fuera de rango [low, high]"
                )
                return False

        # 8. Saltos extremos
        returns = df['close'].pct_change().abs()
        max_jump = returns.max()
        if max_jump > 0.50:
            self.warnings.append(
                f"{ticker}: salto de precio {max_jump*100:.1f}% (posible split o error)"
            )

        return True

    def validate_macro_snapshot(self, macro_snapshot: Dict) -> bool:
        """
        Validar snapshot macro actual (proveniente de BCRAStatsClient).

        A diferencia de la versión anterior con ArgenStats, aquí los datos
        vienen de BCRA directamente y son más confiables. La validación es
        más flexible — solo advertimos en lugar de fallar si algo falta.
        """
        logger.info("Validando datos macroeconómicos (BCRA)...")

        # Variables esperadas del snapshot BCRA
        expected = [
            'dolar_oficial', 'dolar_blue', 'brecha_cambiaria',
            'inflacion_mensual', 'inflacion_interanual',
            'cer', 'reservas', 'tasa_badlar'
        ]

        # Avisar si falta alguna — no es error crítico
        for var in expected:
            if var not in macro_snapshot:
                self.warnings.append(f"Macro BCRA: {var} no disponible")
            elif isinstance(macro_snapshot[var], float) and np.isnan(macro_snapshot[var]):
                self.warnings.append(f"Macro BCRA: {var} es NaN")

        # Rangos razonables para Argentina 2024-2026
        ranges = {
            'dolar_oficial':        (500, 10000),
            'dolar_blue':           (500, 15000),
            'brecha_cambiaria':     (-10, 500),   # % — puede ser negativa en cepo
            'inflacion_mensual':    (-5, 50),      # %
            'inflacion_interanual': (0, 1000),     # %
            'cer':                  (0, 100000),
            'reservas':             (0, 100000),   # USD MM
            'tasa_badlar':          (0, 500),      # %
        }

        for var, (min_val, max_val) in ranges.items():
            value = macro_snapshot.get(var)
            if value is None or value == 0.0:
                continue  # no disponible, ya avisado arriba
            if not (min_val <= value <= max_val):
                self.warnings.append(
                    f"Macro BCRA: {var}={value:.2f} fuera de rango esperado "
                    f"[{min_val}, {max_val}]"
                )

        # Consistencia: blue >= oficial (en condiciones normales)
        oficial = macro_snapshot.get('dolar_oficial', 0)
        blue = macro_snapshot.get('dolar_blue', 0)
        if oficial > 0 and blue > 0 and blue < oficial * 0.85:
            self.warnings.append(
                f"Macro: blue (${blue:.0f}) mucho menor que oficial (${oficial:.0f})"
            )

        vars_ok = sum(
            1 for v in expected
            if macro_snapshot.get(v, 0) not in (None, 0.0)
            and not (isinstance(macro_snapshot.get(v), float) and np.isnan(macro_snapshot.get(v, 0)))
        )
        logger.info(f"✓ Macro: {vars_ok}/{len(expected)} variables con datos reales")
        return True  # nunca es error crítico — el modelo puede correr sin macro

    def get_report(self) -> str:
        """Obtener reporte de validación"""
        report = []

        if self.errors:
            report.append("❌ ERRORES:")
            for error in self.errors:
                report.append(f"  - {error}")

        if self.warnings:
            report.append("\n⚠️  ADVERTENCIAS:")
            for warning in self.warnings:
                report.append(f"  - {warning}")

        if not self.errors and not self.warnings:
            report.append("✅ Todas las validaciones pasaron")

        return "\n".join(report)

    def raise_if_errors(self):
        """Lanzar excepción si hay errores críticos (fail-fast)"""
        if self.errors:
            report = self.get_report()
            raise ValueError(f"\n{report}")


def validate_all_data(
    companies: List[Dict],
    historical_data: Dict[str, pd.DataFrame],
    macro_snapshot: Dict
) -> bool:
    """
    Validar todos los datos.

    Args:
        companies:      lista de empresas del Merval
        historical_data: dict {ticker: DataFrame OHLCV}
        macro_snapshot: snapshot actual de BCRA (para validación e informe)

    Raises:
        ValueError si hay errores críticos en companies o historical_data
    """
    logger.info("=" * 60)
    logger.info("VALIDACIÓN DE DATOS")
    logger.info("=" * 60)

    validator = DataValidator()

    validator.validate_companies(companies)
    validator.validate_historical_data(historical_data)
    validator.validate_macro_snapshot(macro_snapshot)

    report = validator.get_report()
    if validator.warnings:
        logger.warning(f"\n{report}\n")
    else:
        logger.info(f"\n{report}\n")

    validator.raise_if_errors()

    logger.info("✓ VALIDACIÓN COMPLETADA")
    return True