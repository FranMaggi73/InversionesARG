"""
Data Fetcher - IOL para datos de mercado + API oficial del BCRA para macro histórico

API oficial BCRA:
  - Base URL: https://api.bcra.gob.ar/estadisticas/v3.0/monetarias
  - Sin autenticación, sin token, sin registro
  - Actualización diaria directa desde el BCRA
  - Paginación: max 3000 registros por request
  - SSL: requiere verify=False + User-Agent (certificado del BCRA no verificable externamente)

IDs de variables usados:
  1  → Reservas internacionales (USD MM)
  4  → Tipo de cambio minorista - dólar oficial venta
  7  → Tasa BADLAR bancos privados
  27 → Inflación mensual IPC (%)
  28 → Inflación interanual IPC (%)
  30 → CER (Base 2.2.2002=1)

Nota sobre días históricos:
  La API de IOL devuelve todos los datos disponibles para el rango dado,
  pudiendo superar los 3000 días según el ticker. Esto es correcto y deseable:
  más historia = mejor entrenamiento del modelo XGBoost. DataConfig.HISTORICAL_WINDOW_DAYS
  es el mínimo requerido para validación, no el máximo a solicitar.
  fetch_all_data solicita HISTORICAL_FETCH_DAYS (10 años) para maximizar datos de entrenamiento.
"""
import requests
import pandas as pd
import urllib3
from datetime import datetime, timedelta
from typing import Dict, List, Tuple, Optional
import logging
import time
import os

# Suprimir warnings de SSL — el certificado del BCRA no es verificable externamente
urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

logger = logging.getLogger(__name__)

# Ventana de fetch: 10 años de historia para maximizar datos de entrenamiento
# (validación sigue usando DataConfig.HISTORICAL_WINDOW_DAYS como mínimo requerido)
HISTORICAL_FETCH_DAYS = 365 * 10


# ============================================================
# IOL DATA FETCHER
# ============================================================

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
        except requests.exceptions.RequestException:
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

    def get_historical_data(self, ticker: str, days: int = HISTORICAL_FETCH_DAYS) -> pd.DataFrame:
        """
        Obtener datos históricos de un ticker.

        Args:
            ticker: símbolo del papel
            days:   ventana en días hacia atrás desde hoy (default: 10 años)
                    La API de IOL puede devolver más o menos días según disponibilidad.

        Returns:
            DataFrame OHLCV ordenado por fecha ascendente.
        """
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


# ============================================================
# BCRA OFICIAL CLIENT
# ============================================================

class BCRAOficialClient:
    """
    Cliente para la API oficial del BCRA.

    URL: https://api.bcra.gob.ar/estadisticas/v3.0/monetarias
    - Sin token, sin registro, sin límite declarado
    - Datos actualizados diariamente por el propio BCRA
    - SSL verify=False requerido (certificado no verificable externamente)
    - Paginación automática (max 3000 registros por request)

    IDs de variables:
        1  → Reservas internacionales (USD MM)
        4  → Dólar oficial (tipo de cambio minorista venta)
        7  → Tasa BADLAR bancos privados
        27 → Inflación mensual IPC (%)
        28 → Inflación interanual IPC (%)
        30 → CER (Base 2.2.2002=1)
    """

    BASE_URL = 'https://api.bcra.gob.ar/estadisticas/v3.0/monetarias'

    # Header necesario para que el BCRA no rechace el request
    HEADERS = {
        'User-Agent': (
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
            'AppleWebKit/537.36 (KHTML, like Gecko) '
            'Chrome/120.0.0.0 Safari/537.36'
        )
    }

    # Mapa nombre_interno -> idVariable BCRA
    VARIABLES = {
        'dolar_oficial':        4,
        'inflacion_mensual':    27,
        'inflacion_interanual': 28,
        'cer':                  30,
        'reservas':             1,
        'tasa_badlar':          7,
    }

    def _fetch_variable(
        self,
        id_variable: int,
        desde: str,
        hasta: str
    ) -> pd.Series:
        """
        Descarga una serie histórica con paginación automática.

        Args:
            id_variable: ID de la variable BCRA
            desde: fecha inicio 'YYYY-MM-DD'
            hasta: fecha fin 'YYYY-MM-DD'

        Returns:
            pd.Series con índice DatetimeIndex y valores float.
            Serie vacía si falla.
        """
        all_results = []
        offset = 0
        limit = 3000  # máximo permitido por la API

        while True:
            try:
                url = (
                    f"{self.BASE_URL}/{id_variable}"
                    f"?desde={desde}&hasta={hasta}"
                    f"&limit={limit}&offset={offset}"
                )
                response = requests.get(
                    url,
                    headers=self.HEADERS,
                    verify=False,   # SSL del BCRA no verificable externamente
                    timeout=15
                )

                if response.status_code != 200:
                    logger.warning(
                        f"[WARN] BCRA variable {id_variable}: "
                        f"status {response.status_code}"
                    )
                    break

                data = response.json()
                results = data.get('results', [])
                if not results:
                    break

                all_results.extend(results)

                # Verificar si hay más páginas
                total = data.get('metadata', {}).get('resultset', {}).get('count', 0)
                if offset + limit >= total:
                    break

                offset += limit
                time.sleep(0.1)  # pausa entre páginas

            except Exception as e:
                logger.warning(f"[WARN] BCRA variable {id_variable}: {str(e)}")
                break

        if not all_results:
            return pd.Series(dtype=float)

        series = pd.Series(
            {pd.to_datetime(item['fecha']): float(item['valor'])
             for item in all_results
             if 'fecha' in item and 'valor' in item},
            dtype=float
        ).sort_index()

        return series

    def get_all_series(
        self,
        desde: str = '2015-01-01',
        hasta: Optional[str] = None
    ) -> Dict[str, pd.Series]:
        """
        Descarga todas las series históricas desde el BCRA oficial.

        Args:
            desde: fecha inicio (default: 2015-01-01)
            hasta: fecha fin (default: hoy)

        Returns:
            Dict {nombre_variable: pd.Series(index=DatetimeIndex, values=float)}
        """
        if hasta is None:
            hasta = datetime.now().strftime('%Y-%m-%d')

        logger.info("Descargando series históricas de API oficial BCRA...")

        result: Dict[str, pd.Series] = {}

        for nombre, id_var in self.VARIABLES.items():
            serie = self._fetch_variable(id_var, desde, hasta)
            if not serie.empty:
                result[nombre] = serie
                logger.info(
                    f"  [OK] {nombre} (id={id_var}): {len(serie)} registros "
                    f"({serie.index[0].date()} → {serie.index[-1].date()})"
                )
            else:
                logger.warning(f"  [WARN] {nombre} (id={id_var}): sin datos")
            time.sleep(0.3)  # pausa entre variables

        logger.info(f"[OK] BCRA oficial: {len(result)}/{len(self.VARIABLES)} series descargadas")
        return result

    def get_current_snapshot(
        self,
        all_series: Optional[Dict[str, pd.Series]] = None
    ) -> Dict:
        """
        Snapshot del valor más reciente de cada serie.
        Usado para el informe PDF — siempre refleja datos actuales del BCRA.

        Claves del dict retornado:
            dolar_oficial, dolar_oficial_fecha
            inflacion_mensual, inflacion_mensual_fecha
            inflacion_interanual, inflacion_interanual_fecha
            cer, cer_fecha
            reservas, reservas_fecha
            tasa_badlar, tasa_badlar_fecha
            fecha  (fecha de generación del snapshot)
        """
        if all_series is None:
            all_series = self.get_all_series()

        snapshot: Dict = {}
        for nombre, serie in all_series.items():
            if not serie.empty:
                snapshot[nombre] = float(serie.iloc[-1])
                snapshot[f'{nombre}_fecha'] = serie.index[-1].strftime('%Y-%m-%d')

        snapshot['fecha'] = datetime.now().strftime('%Y-%m-%d')
        return snapshot


# ============================================================
# FETCH ALL DATA — Entry point principal
# ============================================================

def fetch_all_data() -> Tuple[List[Dict], Dict[str, pd.DataFrame], Dict, Dict[str, pd.Series]]:
    """
    Obtener todos los datos reales.

    Returns:
        companies:       List[Dict] con info actual de cada empresa
        historical_data: Dict {ticker: DataFrame OHLCV}
        macro_snapshot:  Dict {variable: valor_actual} para el PDF
        bcra_series:     Dict {variable: pd.Series histórica} para feature engineering
    """
    logger.info("=" * 60)
    logger.info("FASE 1: OBTENCION DE DATOS REALES")
    logger.info("=" * 60)

    # ---- IOL ----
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
        # Solicitar ventana completa de 10 años — más historia = mejor modelo
        df = iol.get_historical_data(ticker, days=HISTORICAL_FETCH_DAYS)
        if not df.empty:
            historical_data[ticker] = df
            logger.info(f"  [{i}/{len(companies)}] [OK] {ticker}: {len(df)} dias")
        else:
            logger.warning(f"  [{i}/{len(companies)}] [WARN] {ticker}: Sin datos")
    if len(historical_data) == 0:
        raise ValueError("No se pudieron obtener datos históricos para ninguna empresa.")

    # ---- BCRA Oficial ----
    bcra = BCRAOficialClient()
    bcra_series = bcra.get_all_series(desde='2015-01-01')
    macro_snapshot = bcra.get_current_snapshot(all_series=bcra_series)

    logger.info("  Snapshot macro actual (BCRA oficial):")
    logger.info(f"    Dólar oficial:      ${macro_snapshot.get('dolar_oficial', 0):.2f}  ({macro_snapshot.get('dolar_oficial_fecha', 'N/A')})")
    logger.info(f"    Inflación mensual:  {macro_snapshot.get('inflacion_mensual', 0):.1f}%  ({macro_snapshot.get('inflacion_mensual_fecha', 'N/A')})")
    logger.info(f"    Inflación interan.: {macro_snapshot.get('inflacion_interanual', 0):.1f}%")
    logger.info(f"    CER:                {macro_snapshot.get('cer', 0):.4f}")
    logger.info(f"    Reservas:           USD {macro_snapshot.get('reservas', 0):.0f}MM")
    logger.info(f"    BADLAR:             {macro_snapshot.get('tasa_badlar', 0):.1f}%")

    logger.info("[OK] FASE 1 COMPLETADA")
    return companies, historical_data, macro_snapshot, bcra_series