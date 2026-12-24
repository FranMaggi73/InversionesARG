"""
Data Fetcher - IOL para datos de mercado + API oficial del BCRA para macro histórico

API oficial BCRA:
  - Base URL: https://api.bcra.gob.ar/estadisticas/v4.0/monetarias
  - Sin autenticación, sin token, sin registro
  - Actualización diaria directa desde el BCRA
  - Paginación: max 3000 registros por request
  - v3.0 fue dada de baja (HTTP 410). En v4.0 las filas vienen en results[].detalle[]

IDs de variables usados:
  1  → Reservas internacionales (USD MM)
  4  → Tipo de cambio minorista - dólar oficial venta
  7  → Tasa BADLAR bancos privados
  27 → Inflación mensual IPC (%)
  28 → Inflación interanual IPC (%)
  30 → CER (Base 2.2.2002=1)

Nota sobre ventana histórica:
  Se usan 3 años (1095 días), salvo para el plazo de 6 meses (ver fetch_long_history). Razones:
    1. Los indicadores técnicos más largos necesitan 180 días para estabilizarse.
       Con 3 años hay margen suficiente para features + targets.
    2. Argentina tiene regímenes macroeconómicos muy distintos cada pocos años.
       Historia más larga introduce ruido, no señal.
    3. La serie 'ajustada' de IOL tiene cobertura para la mayoría de los tickers
       dentro de este rango. Para los que no (BMA, ECOG), se hace fallback a
       'sinAjustar' — con 3 años el riesgo de splits no ajustados es bajo.

Nota sobre ajustada vs sinAjustar:
  Se intenta primero 'ajustada' para evitar saltos por splits.
  Si no está disponible para el ticker (IOL no la publica para todos),
  se hace fallback automático a 'sinAjustar' con log explícito.
  En ambos casos se descartan filas con OHLC corruptos (ceros) — sin imputación.
"""
import requests
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from typing import Dict, List, Tuple, Optional
import logging
import time
import os

from config import DataConfig
from modules.walk_forward import ruedas_necesarias

logger = logging.getLogger(__name__)

# 3 años — suficiente para todos los indicadores y dentro del rango donde
# la mayoría de tickers del Merval tienen serie ajustada en IOL
HISTORICAL_FETCH_DAYS = 365 * 3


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

    def _fetch_serie(
        self,
        ticker: str,
        desde_str: str,
        hasta_str: str,
        ajustada: str
    ) -> pd.DataFrame:
        """
        Fetch de una serie histórica para un ticker con un modo de ajuste dado.

        Returns:
            DataFrame OHLCV ordenado por fecha, o DataFrame vacío si no hay datos.
        """
        mercado = 'bCBA'
        url = (
            f"{self.base_url}/api/v2/{mercado}/Titulos/{ticker}"
            f"/Cotizacion/seriehistorica/{desde_str}/{hasta_str}/{ajustada}"
        )
        response = requests.get(url, headers=self._get_headers(), timeout=15)
        if response.status_code != 200:
            logger.warning(f"[WARN] {ticker} ({ajustada}): status {response.status_code}")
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
                'date':   pd.to_datetime(fecha_hora),
                'open':   float(item.get('apertura') or 0),
                'high':   float(item.get('maximo') or 0),
                'low':    float(item.get('minimo') or 0),
                'close':  float(item.get('ultimoPrecio') or 0),
                'volume': int(item.get('volumenNominal') or 0)
            })

        if not rows:
            return pd.DataFrame()

        return pd.DataFrame(rows).sort_values('date').reset_index(drop=True)

    @staticmethod
    def _drop_corrupt_rows(ticker: str, df: pd.DataFrame) -> pd.DataFrame:
        """
        Descarta filas con datos OHLC corruptos (ceros o negativos).
        No imputa — preferimos menos datos reales que datos fabricados.
        """
        before = len(df)
        mask_valid = (
            (df['open']  > 0) &
            (df['high']  > 0) &
            (df['low']   > 0) &
            (df['close'] > 0)
        )
        df_clean = df[mask_valid].reset_index(drop=True)
        dropped = before - len(df_clean)
        if dropped > 0:
            logger.warning(
                f"[WARN] {ticker}: {dropped} filas descartadas por OHLC corruptos "
                f"({dropped / before * 100:.1f}% del total)"
            )
        return df_clean

    def get_historical_data(self, ticker: str, days: int = HISTORICAL_FETCH_DAYS) -> pd.DataFrame:
        """
        Obtener datos históricos de un ticker.

        Estrategia:
          1. Intenta 'ajustada' — sin saltos artificiales por splits.
          2. Si IOL no publica serie ajustada para ese ticker (BMA, ECOG, etc.),
             fallback automático a 'sinAjustar'. Con 3 años de ventana el riesgo
             de splits sin ajustar es bajo.
          3. En ambos casos descarta filas con OHLC corruptos (ceros).
             Sin imputación — preferimos menos datos reales.

        Args:
            ticker: símbolo del papel
            days:   ventana en días (default: HISTORICAL_FETCH_DAYS = 3 años)

        Returns:
            DataFrame OHLCV limpio ordenado por fecha, o vacío si no hay datos.
        """
        fecha_hasta = datetime.now()
        fecha_desde = fecha_hasta - timedelta(days=days)
        desde_str = fecha_desde.strftime('%Y-%m-%d')
        hasta_str = fecha_hasta.strftime('%Y-%m-%d')

        try:
            # Intento 1: ajustada
            df = self._fetch_serie(ticker, desde_str, hasta_str, 'ajustada')

            if df.empty:
                # Fallback: sinAjustar — IOL no publica serie ajustada para todos los tickers
                logger.info(
                    f"[DEBUG] {ticker}: serie ajustada no disponible en IOL, "
                    f"usando sinAjustar (ventana 3 años — riesgo de splits bajo)"
                )
                df = self._fetch_serie(ticker, desde_str, hasta_str, 'sinAjustar')

            if df.empty:
                return pd.DataFrame()

            # Descartar filas corruptas — sin imputación
            df = self._drop_corrupt_rows(ticker, df)

            if df.empty:
                return pd.DataFrame()

            logger.info(f"[OK] {ticker}: {len(df)} dias obtenidos")
            return df

        except Exception as e:
            logger.error(f"[ERROR] Obteniendo historicos de {ticker}: {str(e)}")
            return pd.DataFrame()

    def get_long_history(self, ticker: str) -> pd.DataFrame:
        """
        Hasta DIAS_HISTORIA_LARGA de precios, solo de la serie ajustada: en tantos años, una
        sin ajustar traería saltos por splits. Vacío si no hay o si falla el pedido.
        """
        hasta = datetime.now()
        desde = hasta - timedelta(days=DataConfig.DIAS_HISTORIA_LARGA)
        try:
            df = self._fetch_serie(
                ticker, desde.strftime('%Y-%m-%d'), hasta.strftime('%Y-%m-%d'), 'ajustada'
            )
            return df if df.empty else self._drop_corrupt_rows(ticker, df)
        except Exception as e:
            logger.warning(f"[WARN] Historia larga de {ticker}: {str(e)}")
            return pd.DataFrame()


# ============================================================
# BCRA OFICIAL CLIENT
# ============================================================

class BCRAOficialClient:
    """
    Cliente para la API oficial del BCRA.

    URL: https://api.bcra.gob.ar/estadisticas/v4.0/monetarias
    - Sin token, sin registro, sin límite declarado
    - Datos actualizados diariamente por el propio BCRA
    - Paginación automática (max 3000 registros por request)

    IDs de variables:
        1  → Reservas internacionales (USD MM)
        4  → Dólar oficial (tipo de cambio minorista venta)
        7  → Tasa BADLAR bancos privados
        27 → Inflación mensual IPC (%)
        28 → Inflación interanual IPC (%)
        30 → CER (Base 2.2.2002=1)
    """

    BASE_URL = 'https://api.bcra.gob.ar/estadisticas/v4.0/monetarias'

    HEADERS = {
        'User-Agent': (
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
            'AppleWebKit/537.36 (KHTML, like Gecko) '
            'Chrome/120.0.0.0 Safari/537.36'
        )
    }

    VARIABLES = {
        'dolar_oficial':        4,
        'inflacion_mensual':    27,
        'inflacion_interanual': 28,
        'cer':                  30,
        'reservas':             1,
        'tasa_badlar':          7,
    }

    # Texto que debe aparecer en la descripción oficial de cada id. Si el BCRA
    # renumera las variables, la serie se descarta en vez de usar otro dato.
    DESCRIPCION_ESPERADA = {
        'dolar_oficial':        'tipo de cambio minorista',
        'inflacion_mensual':    'inflación mensual',
        'inflacion_interanual': 'inflación interanual',
        'cer':                  'coeficiente de estabilización de referencia',
        'reservas':             'reservas internacionales',
        'tasa_badlar':          'badlar de bancos privados',
    }

    # Antigüedad máxima (días corridos) del último dato antes de avisar
    MAX_ANTIGUEDAD_DIAS = {'inflacion_mensual': 80, 'inflacion_interanual': 80}
    MAX_ANTIGUEDAD_DEFAULT = 20

    def __init__(self):
        # {variable: motivo} — se muestra en consola y en el PDF
        self.problemas: Dict[str, str] = {}

    def _get_json(self, url: str, params: Dict) -> Dict:
        response = requests.get(url, params=params, headers=self.HEADERS, timeout=15)
        if response.status_code != 200:
            raise ValueError(f"HTTP {response.status_code}")
        return response.json()

    def _fetch_descripciones(self) -> Dict[int, str]:
        """Descripción oficial vigente de cada id de 'Principales Variables'."""
        data = self._get_json(
            self.BASE_URL, {'categoria': 'Principales Variables', 'limit': 1000}
        )
        return {v['idVariable']: v['descripcion'] for v in data['results']}

    def _fetch_variable(
        self,
        id_variable: int,
        desde: str,
        hasta: str
    ) -> pd.Series:
        """
        Descarga una serie completa. Si falla alguna página lanza excepción:
        una serie truncada en silencio es peor que una serie faltante.
        """
        filas: List[Dict] = []
        limit = 3000

        while True:
            data = self._get_json(
                f"{self.BASE_URL}/{id_variable}",
                {'desde': desde, 'hasta': hasta, 'limit': limit, 'offset': len(filas)}
            )
            pagina = [
                fila
                for resultado in data['results']
                if resultado['idVariable'] == id_variable
                for fila in resultado['detalle']
            ]
            filas.extend(pagina)

            total = data['metadata']['resultset']['count']
            if len(filas) >= total:
                break
            if not pagina:
                raise ValueError(f"serie incompleta: {len(filas)} de {total} registros")
            time.sleep(0.1)

        return pd.Series(
            {pd.to_datetime(f['fecha']): float(f['valor']) for f in filas},
            dtype=float
        ).sort_index()

    def get_all_series(
        self,
        desde: str = '2015-01-01',
        hasta: Optional[str] = None
    ) -> Dict[str, pd.Series]:
        """
        Descarga todas las series. Las que fallan NO se incluyen en el resultado
        y quedan registradas en self.problemas con su motivo.
        """
        if hasta is None:
            hasta = datetime.now().strftime('%Y-%m-%d')

        logger.info("Descargando series históricas de API oficial BCRA...")

        result: Dict[str, pd.Series] = {}
        self.problemas = {}

        try:
            descripciones = self._fetch_descripciones()
        except Exception as e:
            descripciones = None
            logger.error(f"  [ERROR] BCRA: no se pudo leer el listado de variables: {e}")

        for nombre, id_var in self.VARIABLES.items():
            try:
                if descripciones is None:
                    raise ValueError("no se pudo verificar el significado del id")
                descripcion = descripciones.get(id_var, '')
                if self.DESCRIPCION_ESPERADA[nombre] not in descripcion.lower():
                    raise ValueError(f"el id {id_var} ahora es '{descripcion or 'inexistente'}'")
                serie = self._fetch_variable(id_var, desde, hasta)
                if serie.empty:
                    raise ValueError("la API no devolvió datos")
            except Exception as e:
                self.problemas[nombre] = f"FALTANTE, excluida del modelo ({e})"
                logger.error(f"  [ERROR] BCRA {nombre} (id={id_var}): {self.problemas[nombre]}")
                continue

            result[nombre] = serie
            antiguedad = (pd.Timestamp(hasta) - serie.index[-1]).days
            if antiguedad > self.MAX_ANTIGUEDAD_DIAS.get(nombre, self.MAX_ANTIGUEDAD_DEFAULT):
                self.problemas[nombre] = (
                    f"DESACTUALIZADA, último dato {serie.index[-1].date()}"
                )
                logger.error(f"  [ERROR] BCRA {nombre}: {self.problemas[nombre]}")
            logger.info(
                f"  [OK] {nombre} (id={id_var}): {len(serie)} registros "
                f"({serie.index[0].date()} → {serie.index[-1].date()})"
            )
            time.sleep(0.3)

        logger.info(f"[OK] BCRA oficial: {len(result)}/{len(self.VARIABLES)} series descargadas")
        return result

    def get_current_snapshot(
        self,
        all_series: Optional[Dict[str, pd.Series]] = None
    ) -> Dict:
        if all_series is None:
            all_series = self.get_all_series()

        snapshot: Dict = {}
        for nombre, serie in all_series.items():
            if not serie.empty:
                snapshot[nombre] = float(serie.iloc[-1])
                snapshot[f'{nombre}_fecha'] = serie.index[-1].strftime('%Y-%m-%d')

        snapshot['fecha'] = datetime.now().strftime('%Y-%m-%d')
        snapshot['problemas'] = dict(self.problemas)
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
    for nombre in bcra.VARIABLES:
        if nombre in macro_snapshot:
            logger.info(f"    {nombre}: {macro_snapshot[nombre]:.2f} ({macro_snapshot[f'{nombre}_fecha']})")
        else:
            logger.error(f"    {nombre}: SIN DATOS")

    logger.info("[OK] FASE 1 COMPLETADA")
    return companies, historical_data, macro_snapshot, bcra_series


def fetch_long_history(companies: List[Dict]) -> Dict[str, pd.DataFrame]:
    """
    Historia para el plazo de 6 meses, aparte de la que usan los demás plazos.

    Primero pide la de un solo papel. Si con esas ruedas no se llega al mínimo de la
    evaluación, devuelve {} sin bajar nada más y el plazo no aparece en el informe.
    """
    minimo = ruedas_necesarias(DataConfig.HORIZONTE_LARGO)
    tickers = sorted((c['ticker'] for c in companies), key=lambda t: t != DataConfig.SONDEO_HISTORIA)
    iol = IOLDataFetcher()
    historia: Dict[str, pd.DataFrame] = {}
    for i, ticker in enumerate(tickers):
        time.sleep(0.5)
        df = iol.get_long_history(ticker)
        ruedas = 0 if df.empty else df['date'].dt.normalize().nunique()
        if i == 0 and ruedas < minimo:
            logger.info(f"  Historia larga: {ticker} tiene {ruedas} ruedas y hacen falta {minimo}, no se baja")
            return {}
        if ruedas:
            historia[ticker] = df
    logger.info(f"[OK] Historia larga: {len(historia)} empresas")
    return historia
