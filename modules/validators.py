"""
Validators - Validación exhaustiva de datos
Implementación COMPLETA con validaciones detalladas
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
            self.errors.append(
                f"{ticker}: solo {len(df)} días (mínimo 150)"
            )
            return False

        # 2. Columnas requeridas
        required_cols = ['date', 'open', 'high', 'low', 'close', 'volume']
        missing_cols = set(required_cols) - set(df.columns)

        if missing_cols:
            self.errors.append(
                f"{ticker}: columnas faltantes {missing_cols}"
            )
            return False

        # 3. Valores faltantes
        for col in ['open', 'high', 'low', 'close']:
            missing_pct = df[col].isna().sum() / len(df)
            if missing_pct > 0.05:  # 5% máximo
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

        if volume_pct < 0.70:  # 70% mínimo
            self.warnings.append(
                f"{ticker}: solo {volume_pct*100:.1f}% días con volumen"
            )

        # 7. Validar OHLC lógico
        if not (df['high'] >= df['low']).all():
            self.errors.append(f"{ticker}: high < low en algunos días")
            return False

        # Verificar close entre low y high (permitir pequeños errores)
        close_in_range = (
            (df['close'] >= df['low'] * 0.99) &
            (df['close'] <= df['high'] * 1.01)
        )
        if not close_in_range.all():
            invalid_count = (~close_in_range).sum()
            if invalid_count > len(df) * 0.01:  # Más de 1% inválido
                self.errors.append(
                    f"{ticker}: {invalid_count} días con close fuera de rango [low, high]"
                )
                return False

        # 8. Detectar jumps extremos (posibles errores)
        returns = df['close'].pct_change().abs()
        max_jump = returns.max()

        if max_jump > 0.50:  # 50% en un día
            self.warnings.append(
                f"{ticker}: salto de precio {max_jump*100:.1f}% (posible split o error)"
            )

        return True

    def validate_macro_data(self, macro_data: Dict) -> bool:
        """Validar datos macroeconómicos"""
        logger.info("Validando datos macroeconómicos...")

        # Variables requeridas
        required = [
            'dolar_oficial', 'dolar_mep', 'dolar_ccl',
            'inflacion_mensual', 'inflacion_anual',
            'cer_valor', 'emae_valor', 'pobreza_pct'
        ]

        # 1. Todas presentes
        missing = set(required) - set(macro_data.keys())
        if missing:
            self.errors.append(f"Macro: variables faltantes {missing}")
            return False

        # 2. No NaN o None
        for var in required:
            value = macro_data.get(var)
            if value is None:
                self.errors.append(f"Macro: {var} es None")
                return False
            if isinstance(value, float) and np.isnan(value):
                self.errors.append(f"Macro: {var} es NaN")
                return False

        # 3. Rangos razonables — solo advertir si el dato es no-cero
        ranges = {
            'dolar_oficial': (500, 5000),
            'dolar_mep': (500, 5000),
            'dolar_ccl': (500, 5000),
            'inflacion_mensual': (-5, 50),
            'inflacion_anual': (0, 500),
            'cer_valor': (0, 1000),
            'emae_valor': (50, 200),
            'pobreza_pct': (0, 100)
        }

        for var, (min_val, max_val) in ranges.items():
            if var in macro_data:
                value = macro_data[var]
                # Si el valor es 0 es porque la API no lo devolvió — no alertar de rango
                if value == 0.0:
                    self.warnings.append(
                        f"Macro: {var}=0.0 (API no devolvió dato real)"
                    )
                elif not (min_val <= value <= max_val):
                    self.warnings.append(
                        f"Macro: {var}={value} fuera de rango esperado [{min_val}, {max_val}]"
                    )

        # 4. Consistencia lógica — solo si hay datos reales
        oficial = macro_data.get('dolar_oficial', 0)
        mep = macro_data.get('dolar_mep', 0)
        ccl = macro_data.get('dolar_ccl', 0)

        if oficial > 0:
            # MEP y CCL suelen ser >= oficial
            if mep > 0 and mep < oficial * 0.9:
                self.warnings.append(
                    f"Macro: MEP ({mep}) mucho menor que oficial ({oficial})"
                )
            if ccl > 0 and ccl < oficial * 0.9:
                self.warnings.append(
                    f"Macro: CCL ({ccl}) mucho menor que oficial ({oficial})"
                )

            # Brecha cambiaria consistente — SOLO si oficial > 0 (evita ZeroDivisionError)
            if 'brecha_cambiaria' in macro_data and mep > 0:
                brecha_calc = (mep - oficial) / oficial * 100
                brecha_data = macro_data['brecha_cambiaria']
                if abs(brecha_calc - brecha_data) > 1:  # 1% tolerancia
                    self.warnings.append(
                        f"Macro: brecha cambiaria inconsistente "
                        f"(data={brecha_data:.1f}%, calc={brecha_calc:.1f}%)"
                    )
        else:
            self.warnings.append(
                "Macro: dolar_oficial=0, no se pueden validar brechas cambiarias"
            )

        logger.info(f"✓ Macro: {len(macro_data)} variables validadas")
        return True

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
        """Lanzar excepción si hay errores (fail-fast)"""
        if self.errors:
            report = self.get_report()
            raise ValueError(f"\n{report}")


def validate_all_data(
    companies: List[Dict],
    historical_data: Dict[str, pd.DataFrame],
    macro_data: Dict
) -> bool:
    """
    Validar todos los datos

    Raises:
        ValueError si hay errores críticos
    """
    logger.info("=" * 60)
    logger.info("VALIDACIÓN DE DATOS")
    logger.info("=" * 60)

    validator = DataValidator()

    # Validar datos cuantitativos
    validator.validate_companies(companies)
    validator.validate_historical_data(historical_data)
    validator.validate_macro_data(macro_data)

    # Mostrar reporte
    report = validator.get_report()
    if validator.warnings:
        logger.warning(f"\n{report}\n")
    else:
        logger.info(f"\n{report}\n")

    # Fail-fast si hay errores
    validator.raise_if_errors()

    logger.info("✓ VALIDACIÓN COMPLETADA")

    return True


if __name__ == "__main__":
    # Test
    import logging
    logging.basicConfig(level=logging.INFO)

    # Datos de prueba
    companies = [
        {'ticker': f'TEST{i}', 'nombre': f'Empresa {i}',
         'precio': 100, 'volumen': 1000, 'cap_mercado': 1e9}
        for i in range(20)
    ]

    df_test = pd.DataFrame({
        'date': pd.date_range('2023-07-01', periods=180),
        'open': np.random.uniform(90, 110, 180),
        'high': np.random.uniform(95, 115, 180),
        'low': np.random.uniform(85, 105, 180),
        'close': np.random.uniform(90, 110, 180),
        'volume': np.random.randint(1000, 10000, 180)
    })

    # Asegurar OHLC válido
    df_test['high'] = df_test[['open', 'high', 'close']].max(axis=1)
    df_test['low'] = df_test[['open', 'low', 'close']].min(axis=1)

    historical_data = {f'TEST{i}': df_test.copy() for i in range(20)}

    macro_data = {
        'dolar_oficial': 1000,
        'dolar_mep': 1100,
        'dolar_ccl': 1150,
        'brecha_cambiaria': 10,
        'inflacion_mensual': 5.5,
        'inflacion_anual': 150,
        'cer_valor': 500,
        'emae_valor': 105,
        'pobreza_pct': 40
    }

    try:
        validate_all_data(companies, historical_data, macro_data)
        print("\n✓ Validación exitosa")
    except ValueError as e:
        print(f"\n✗ Error:\n{e}")