"""
Data Fetcher - IOL para datos de mercado + ArgenStats para macro
"""
import requests
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from typing import Dict, List, Tuple, Optional
import logging
import time
import os

logger = logging.getLogger(__name__)


class IOLDataFetcher:
    """Fetch REAL data from InvertirOnline API"""

    def __init__(self):
        self.username: Optional[str] = os.getenv('IOL_USERNAME')
        self.password: Optional[str] = os.getenv('IOL_PASSWORD')
        self.base_url: str = 'https://api.invertironline.com'
        self.token: Optional[str] = None
        self.refresh_token: Optional[str] = None
        self.token_expires: Optional[datetime] = None

        if not (self.username and self.password):
            raise ValueError(
                "[ERROR] IOL_USERNAME y IOL_PASSWORD deben estar configurados en .env"
            )

    def _authenticate(self) -> bool:
        try:
            url = f"{self.base_url}/token"
            payload = {
                'username': self.username,
                'password': self.password,
                'grant_type': 'password'
            }

            logger.info("Autenticando con IOL...")
            response = requests.post(
                url,
                data=payload,
                headers={'Content-Type': 'application/x-www-form-urlencoded'},
                timeout=10
            )

            if response.status_code == 200:
                data = response.json()

                if data is None or not isinstance(data, dict):
                    raise ValueError("Autenticacion fallo: respuesta invalida")

                self.token = data.get('access_token')
                self.refresh_token = data.get('refresh_token')

                if not self.token or not self.refresh_token:
                    raise ValueError("Autenticacion fallo: tokens no recibidos")

                expires_in = data.get('expires_in', 900)
                self.token_expires = datetime.now() + timedelta(seconds=expires_in)

                logger.info("[OK] Autenticacion exitosa")
                logger.info(f"[DEBUG] Token obtenido: {self.token[:20]}...")
                logger.info(f"[DEBUG] Token expira en: {expires_in} segundos")
                return True
            else:
                raise ValueError(f"Autenticacion fallo (Status {response.status_code})")

        except requests.exceptions.RequestException as e:
            raise ConnectionError("No se pudo conectar a IOL API")

    def _ensure_authenticated(self) -> None:
        if (self.token is None or
            self.token_expires is None or
            datetime.now() >= self.token_expires):
            logger.info("[DEBUG] Token expirado o no existe, reautenticando...")
            self._authenticate()

    def _get_headers(self) -> Dict[str, str]:
        self._ensure_authenticated()
        assert self.token is not None
        return {
            'Authorization': f'Bearer {self.token}',
            'Content-Type': 'application/json'
        }

    def get_top_companies(self, n: int = 20) -> List[Dict]:
        try:
            url = f"{self.base_url}/api/v2/Cotizaciones/acciones/merval/argentina"
            logger.info("Obteniendo empresas del Merval...")
            logger.info(f"[DEBUG] URL: {url}")

            headers = self._get_headers()
            logger.info(f"[DEBUG] Enviando request con token: {self.token[:20] if self.token else 'None'}...")
            response = requests.get(url, headers=headers, timeout=10)
            logger.info(f"[DEBUG] Status code: {response.status_code}")

            if response.status_code == 401:
                self.token = None
                self._ensure_authenticated()
                response = requests.get(url, headers=self._get_headers(), timeout=10)

            if response.status_code != 200:
                raise ValueError(f"Error obteniendo panel Merval: {response.status_code}")

            data = response.json()
            if data is None or not isinstance(data, dict):
                return []

            companies: List[Dict] = []
            titulos = data.get('titulos', [])

            for item in titulos[:n]:
                companies.append({
                    'ticker': item.get('simbolo', ''),
                    'nombre': item.get('descripcion', ''),
                    'precio': float(item.get('ultimoPrecio') or 0),
                    'volumen': int(item.get('volumenNominal') or 0),
                    'cap_mercado': float(item.get('ultimoPrecio') or 0) * int(item.get('cantidadEspecies') or 0),
                    'variacion': float(item.get('variacion') or 0)
                })

            logger.info(f"[OK] Obtenidas {len(companies)} empresas del Merval")
            return companies

        except Exception as e:
            logger.error(f"[ERROR] Obteniendo empresas: {str(e)}")
            raise

    def get_historical_data(self, ticker: str, days: int = 180) -> pd.DataFrame:
        try:
            fecha_hasta = datetime.now()
            fecha_desde = fecha_hasta - timedelta(days=days)
            desde_str = fecha_desde.strftime('%Y-%m-%d')
            hasta_str = fecha_hasta.strftime('%Y-%m-%d')

            mercado = 'bCBA'
            ajustada = 'sinAjustar'
            url = (
                f"{self.base_url}/api/v2/{mercado}/Titulos/{ticker}"
                f"/Cotizacion/seriehistorica/{desde_str}/{hasta_str}/{ajustada}"
            )

            response = requests.get(url, headers=self._get_headers(), timeout=15)

            if response.status_code != 200:
                logger.warning(f"[WARN] Error obteniendo {ticker}: {response.status_code}")
                return pd.DataFrame()

            data = response.json()
            if not isinstance(data, list) or len(data) == 0:
                return pd.DataFrame()

            rows: List[Dict] = []
            for item in data:
                if not isinstance(item, dict):
                    continue
                fecha_hora = item.get('fechaHora')
                if fecha_hora is None:
                    continue
                rows.append({
                    'date': pd.to_datetime(fecha_hora),
                    'open': float(item.get('apertura') or 0),
                    'high': float(item.get('maximo') or 0),
                    'low': float(item.get('minimo') or 0),
                    'close': float(item.get('ultimoPrecio') or 0),
                    'volume': int(item.get('volumenNominal') or 0)
                })

            if len(rows) == 0:
                return pd.DataFrame()

            df = pd.DataFrame(rows)
            df = df.sort_values('date').reset_index(drop=True)
            logger.info(f"[OK] {ticker}: {len(df)} dias obtenidos")
            return df

        except Exception as e:
            logger.error(f"[ERROR] Obteniendo historicos de {ticker}: {str(e)}")
            return pd.DataFrame()


class ArgenStatsClient:
    """Cliente para la API de ArgenStats - datos macroeconómicos reales"""

    def __init__(self):
        self.api_key = os.getenv('ARGENSTATS_API_KEY')
        self.base_url = 'https://argenstats.com/api/v1'
        self.headers = {'x-api-key': self.api_key}

        if not self.api_key:
            raise ValueError("[ERROR] ARGENSTATS_API_KEY no configurado en .env")

    def _get(self, endpoint: str, params: Optional[Dict] = None) -> Optional[Dict]:
        try:
            url = f"{self.base_url}{endpoint}"
            response = requests.get(url, headers=self.headers, params=params, timeout=10)
            if response.status_code == 200:
                return response.json()
            else:
                logger.warning(f"[WARN] ArgenStats {endpoint}: status {response.status_code}")
                return None
        except Exception as e:
            logger.warning(f"[WARN] ArgenStats {endpoint}: {str(e)}")
            return None

    def get_dollar(self) -> Dict:
        data = self._get('/dollar', {'view': 'current'})
        result = {}

        if data and data.get('success'):
            payload = data.get('data', {})

            # La API devuelve claves en MAYÚSCULAS con campos sellPrice/buyPrice/averagePrice
            # Ejemplo: payload['OFICIAL']['sellPrice'], payload['MEP']['sellPrice']
            def _price(key: str) -> float:
                entry = payload.get(key) or payload.get(key.lower(), {})
                if isinstance(entry, dict):
                    # Preferir sellPrice, luego averagePrice, luego venta (formato viejo)
                    return float(
                        entry.get('sellPrice')
                        or entry.get('averagePrice')
                        or entry.get('venta')
                        or 0
                    )
                return 0.0

            result['dolar_oficial'] = _price('OFICIAL')
            result['dolar_mep']     = _price('MEP')
            result['dolar_ccl']     = _price('CCL')
            result['dolar_blue']    = _price('BLUE')

            if result['dolar_oficial'] > 0 and result['dolar_mep'] > 0:
                result['brecha_cambiaria'] = (
                    (result['dolar_mep'] - result['dolar_oficial']) /
                    result['dolar_oficial'] * 100
                )
            else:
                result['brecha_cambiaria'] = 0.0

            logger.info(
                f"  [OK] Dólar oficial: ${result['dolar_oficial']:.2f} | "
                f"MEP: ${result['dolar_mep']:.2f}"
            )
        else:
            logger.warning("  [WARN] No se pudo obtener tipos de cambio de ArgenStats")

        return result

    def get_inflation(self) -> Dict:
        data = self._get('/inflation', {'view': 'current'})
        result = {}

        if data and data.get('success'):
            payload = data.get('data', {})
            # Intentar distintos campos posibles según la respuesta real de la API
            result['inflacion_mensual'] = float(
                payload.get('monthly')
                or payload.get('monthly_rate')
                or payload.get('inflacion_mensual')
                or 0
            )
            result['inflacion_anual'] = float(
                payload.get('annual')
                or payload.get('annual_rate')
                or payload.get('inflacion_anual')
                or 0
            )
            logger.info(
                f"  [OK] Inflación mensual: {result['inflacion_mensual']:.1f}% | "
                f"Anual: {result['inflacion_anual']:.1f}%"
            )
        else:
            logger.warning("  [WARN] No se pudo obtener inflación de ArgenStats")
            result['inflacion_mensual'] = 0.0
            result['inflacion_anual'] = 0.0

        return result

    def get_cer(self) -> Dict:
        data = self._get('/cer', {'view': 'current'})
        result = {}

        if data and data.get('success'):
            payload = data.get('data', {})
            result['cer_valor'] = float(
                payload.get('value')
                or payload.get('cer')
                or payload.get('valor')
                or 0
            )
            logger.info(f"  [OK] CER: {result['cer_valor']:.4f}")
        else:
            logger.warning("  [WARN] No se pudo obtener CER de ArgenStats")
            result['cer_valor'] = 0.0

        return result

    def get_emae(self) -> Dict:
        data = self._get('/economic-activity', {'view': 'current'})
        result = {}

        if data and data.get('success'):
            payload = data.get('data', {})
            result['emae_valor'] = float(payload.get('value', 0) or 0)
            result['emae_variacion_mensual'] = float(payload.get('monthly_change', 0) or 0)
            result['emae_variacion_anual'] = float(payload.get('annual_change', 0) or 0)
            logger.info(
                f"  [OK] EMAE: {result['emae_valor']:.2f} | "
                f"Var. mensual: {result['emae_variacion_mensual']:.1f}%"
            )
        else:
            logger.warning("  [WARN] No se pudo obtener EMAE de ArgenStats")
            result['emae_valor'] = 0.0
            result['emae_variacion_mensual'] = 0.0
            result['emae_variacion_anual'] = 0.0

        return result

    def get_poverty(self) -> Dict:
        data = self._get('/poverty', {'view': 'current'})
        result = {}

        if data and data.get('success'):
            payload = data.get('data', {})
            result['pobreza_pct'] = float(payload.get('poverty_rate', 0) or 0)
            result['indigencia_pct'] = float(payload.get('indigence_rate', 0) or 0)
            logger.info(f"  [OK] Pobreza: {result['pobreza_pct']:.1f}%")
        else:
            logger.warning("  [WARN] No se pudo obtener pobreza de ArgenStats")
            result['pobreza_pct'] = 0.0
            result['indigencia_pct'] = 0.0

        return result

    def get_labor(self) -> Dict:
        data = self._get('/labor', {'view': 'current'})
        result = {}

        if data and data.get('success'):
            payload = data.get('data', {})
            result['desempleo_pct'] = float(payload.get('unemployment_rate', 0) or 0)
            result['empleo_pct'] = float(payload.get('employment_rate', 0) or 0)
            logger.info(f"  [OK] Desempleo: {result['desempleo_pct']:.1f}%")
        else:
            logger.warning("  [WARN] No se pudo obtener mercado laboral de ArgenStats")
            result['desempleo_pct'] = 0.0
            result['empleo_pct'] = 0.0

        return result

    def get_all_macro(self) -> Dict:
        """Obtener todos los indicadores macro"""
        logger.info("Obteniendo datos macroeconómicos (ArgenStats)...")
        macro = {}

        macro.update(self.get_dollar())
        macro.update(self.get_inflation())
        macro.update(self.get_cer())
        macro.update(self.get_emae())
        macro.update(self.get_poverty())
        macro.update(self.get_labor())

        macro['fecha'] = datetime.now().strftime('%Y-%m-%d')

        variables_ok = len([
            v for k, v in macro.items()
            if k != 'fecha' and isinstance(v, (int, float)) and v != 0.0
        ])
        logger.info(f"[OK] Macro: {len(macro)} variables obtenidas ({variables_ok} con datos reales)")
        return macro


def fetch_all_data() -> Tuple[List[Dict], Dict[str, pd.DataFrame], Dict]:
    """Obtener todos los datos reales: IOL (mercado) + ArgenStats (macro)"""
    logger.info("=" * 60)
    logger.info("FASE 1: OBTENCION DE DATOS REALES (IOL API)")
    logger.info("=" * 60)

    iol = IOLDataFetcher()

    companies = iol.get_top_companies(n=20)
    logger.info(f"[OK] Empresas: {len(companies)} obtenidas")

    if len(companies) == 0:
        raise ValueError("No se pudieron obtener empresas del Merval")

    logger.info("Obteniendo datos historicos...")
    historical_data: Dict[str, pd.DataFrame] = {}

    for i, company in enumerate(companies, 1):
        ticker = company.get('ticker')
        if not ticker:
            continue
        if i > 1:
            time.sleep(0.5)

        df = iol.get_historical_data(ticker, days=180)
        if not df.empty:
            historical_data[ticker] = df
            logger.info(f"  [{i}/{len(companies)}] [OK] {ticker}: {len(df)} dias")
        else:
            logger.warning(f"  [{i}/{len(companies)}] [WARN] {ticker}: Sin datos")

    if len(historical_data) == 0:
        raise ValueError("No se pudieron obtener datos históricos para ninguna empresa.")

    argenstats = ArgenStatsClient()
    macro_data = argenstats.get_all_macro()

    logger.info("[OK] FASE 1 COMPLETADA")
    return companies, historical_data, macro_data