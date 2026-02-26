"""Validators - Validación de datos"""
import logging
logger = logging.getLogger(__name__)

def validate_all_data(companies, historical_data, macro_data):
    """Validación simplificada"""
    logger.info("="*60)
    logger.info("VALIDACIÓN DE DATOS")
    logger.info("="*60)
    
    # Validar companies
    assert len(companies) == 20, f"Expected 20 companies, got {len(companies)}"
    logger.info(f"✓ Companies: {len(companies)}")
    
    # Validar historical
    for ticker in [c['ticker'] for c in companies]:
        assert ticker in historical_data
        assert len(historical_data[ticker]) >= 150
    logger.info(f"✓ Historical: {len(historical_data)} tickers validated")
    
    # Validar macro
    required_macro = ['dolar_oficial', 'inflacion_mensual', 'cer_valor']
    for key in required_macro:
        assert key in macro_data
    logger.info(f"✓ Macro: {len(macro_data)} variables validated")
    
    logger.info("✓ VALIDACIÓN COMPLETADA")
    return True
