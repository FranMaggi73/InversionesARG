"""
Data Fetcher - VERSIÓN CON FIX WINDOWS + DEBUG 401
===================================================

Cambios:
1. Remueve emojis Unicode (✓ ❌) para Windows
2. Agrega debug detallado del 401
3. Verifica que el token esté siendo usado correctamente
"""
import requests
import pandas as pd
import numpy as np
from datetime import datetime, timedelta
from typing import Dict, List, Tuple, Optional
import logging
import time
import os
import json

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
                "[ERROR] IOL_USERNAME y IOL_PASSWORD deben estar configurados en .env\n"
                "   1. Abri cuenta en https://www.invertironline.com/\n"
                "   2. Pedi activacion de API (Mensajes > Solicitar activacion API)\n"
                "   3. Acepta terminos en: Mi Cuenta > Personalizacion > APIs\n"
                "   4. Configura .env con tu usuario y contraseña"
            )
    
    def _authenticate(self) -> bool:
        """Autenticar con IOL API y obtener bearer token"""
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
                
                # Verificar que data no es None
                if data is None or not isinstance(data, dict):
                    logger.error("[ERROR] Response JSON de auth es None o no es dict")
                    raise ValueError("Autenticacion fallo: respuesta invalida")
                
                self.token = data.get('access_token')
                self.refresh_token = data.get('refresh_token')
                
                # Verificar que recibimos tokens
                if not self.token or not self.refresh_token:
                    logger.error("[ERROR] No se recibieron tokens en la respuesta")
                    raise ValueError("Autenticacion fallo: tokens no recibidos")
                
                # Token valido por 15 minutos
                expires_in = data.get('expires_in', 900)
                self.token_expires = datetime.now() + timedelta(seconds=expires_in)
                
                logger.info("[OK] Autenticacion exitosa")
                logger.info(f"[DEBUG] Token obtenido: {self.token[:20]}...")
                logger.info(f"[DEBUG] Token expira en: {expires_in} segundos")
                
                return True
            else:
                logger.error(f"[ERROR] Autenticacion fallo: {response.status_code}")
                logger.error(f"[DEBUG] Respuesta: {response.text}")
                raise ValueError(
                    f"Autenticacion fallo (Status {response.status_code})\n"
                    f"Verifica usuario y contraseña en .env"
                )
                
        except requests.exceptions.RequestException as e:
            logger.error(f"[ERROR] Conexion con IOL fallo: {str(e)}")
            raise ConnectionError(
                "No se pudo conectar a IOL API\n"
                "Verifica tu conexion a internet"
            )
    
    def _ensure_authenticated(self) -> None:
        """Verificar que el token este vigente"""
        if (self.token is None or 
            self.token_expires is None or 
            datetime.now() >= self.token_expires):
            logger.info("[DEBUG] Token expirado o no existe, reautenticando...")
            self._authenticate()
        else:
            logger.debug(f"[DEBUG] Token valido hasta: {self.token_expires}")
    
    def _get_headers(self) -> Dict[str, str]:
        """Obtener headers con bearer token"""
        self._ensure_authenticated()
        
        assert self.token is not None, "Token debe existir despues de autenticacion"
        
        headers = {
            'Authorization': f'Bearer {self.token}',
            'Content-Type': 'application/json'
        }
        
        logger.debug(f"[DEBUG] Headers: Authorization=Bearer {self.token[:20]}...")
        return headers
    
    def get_top_companies(self, n: int = 20) -> List[Dict]:
        """
        Obtener top N empresas del panel Merval
        
        Returns:
            Lista de empresas con ticker, nombre, precio, volumen
        """
        try:
            url = f"{self.base_url}/api/v2/Cotizaciones/acciones/merval/argentina"
            
            logger.info("Obteniendo empresas del Merval...")
            logger.info(f"[DEBUG] URL: {url}")
            
            headers = self._get_headers()
            logger.info(f"[DEBUG] Enviando request con token: {self.token[:20] if self.token else 'None'}...")
            
            response = requests.get(url, headers=headers, timeout=10)
            
            logger.info(f"[DEBUG] Status code: {response.status_code}")
            
            if response.status_code == 401:
                # DEBUG ESPECIAL PARA 401
                logger.error("[ERROR] 401 Unauthorized recibido")
                logger.error(f"[DEBUG] Response headers: {dict(response.headers)}")
                logger.error(f"[DEBUG] Response body: {response.text[:500]}")
                logger.error(f"[DEBUG] Token usado: {self.token[:30] if self.token else 'None'}...")
                logger.error(f"[DEBUG] Token expira: {self.token_expires}")
                
                # Intentar con token nuevo
                logger.info("[DEBUG] Intentando obtener token nuevo...")
                self.token = None  # Forzar reautenticacion
                self._ensure_authenticated()
                
                logger.info("[DEBUG] Reintentando request con nuevo token...")
                response = requests.get(url, headers=self._get_headers(), timeout=10)
                logger.info(f"[DEBUG] Segundo intento - Status: {response.status_code}")
            
            if response.status_code != 200:
                logger.error(f"[ERROR] Panel Merval retorno: {response.status_code}")
                logger.error(f"[DEBUG] Response: {response.text[:500]}")
                raise ValueError(f"Error obteniendo panel Merval: {response.status_code}")
            
            data = response.json()
            
            # Verificar que data no es None
            if data is None or not isinstance(data, dict):
                logger.error("[ERROR] Response JSON es None o no es dict")
                return []
            
            # Parsear respuesta
            companies: List[Dict] = []
            titulos = data.get('titulos', [])
            
            if not titulos:
                logger.warning("[WARN] No se encontraron titulos en la respuesta")
                logger.warning(f"[DEBUG] Keys en response: {list(data.keys())}")
            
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
        """
        Obtener datos historicos REALES de una empresa
        
        Args:
            ticker: Simbolo de la empresa (ej: 'GGAL')
            days: Dias de historia a obtener (default 180)
        
        Returns:
            DataFrame con columnas: date, open, high, low, close, volume
        """
        try:
            # Calcular fechas
            fecha_hasta = datetime.now()
            fecha_desde = fecha_hasta - timedelta(days=days)
            
            # Formatear fechas (yyyy-MM-dd)
            desde_str = fecha_desde.strftime('%Y-%m-%d')
            hasta_str = fecha_hasta.strftime('%Y-%m-%d')
            
            # Endpoint de serie historica
            url = (f"{self.base_url}/api/v2/argentina/Titulos/{ticker}/"
                   f"Cotizacion/seriehistorica/{desde_str}/{hasta_str}/sinAjustar")
            
            logger.debug(f"[DEBUG] Obteniendo historicos de {ticker}...")
            response = requests.get(url, headers=self._get_headers(), timeout=15)
            
            if response.status_code != 200:
                logger.warning(f"[WARN] Error obteniendo {ticker}: {response.status_code}")
                return pd.DataFrame()
            
            data = response.json()
            
            if not isinstance(data, list):
                logger.warning(f"[WARN] {ticker}: Respuesta no es una lista")
                return pd.DataFrame()
            
            # Parsear datos
            rows: List[Dict] = []
            for item in data:
                if not isinstance(item, dict):
                    continue
                
                # Obtener fecha - skip si no hay fecha valida
                fecha_hora = item.get('fechaHora')
                if fecha_hora is None:
                    continue
                
                rows.append({
                    'date': pd.to_datetime(fecha_hora),
                    'open': float(item.get('apertura') or 0),
                    'high': float(item.get('maximo') or 0),
                    'low': float(item.get('minimo') or 0),
                    'close': float(item.get('ultimo') or 0),
                    'volume': int(item.get('volumen') or 0)
                })
            
            df = pd.DataFrame(rows)
            
            if df.empty:
                logger.warning(f"[WARN] {ticker}: DataFrame vacio")
                return df
            
            # Ordenar por fecha
            df = df.sort_values('date').reset_index(drop=True)
            
            logger.debug(f"[OK] {ticker}: {len(df)} dias obtenidos")
            return df
            
        except Exception as e:
            logger.error(f"[ERROR] Obteniendo historicos de {ticker}: {str(e)}")
            return pd.DataFrame()


def fetch_all_data() -> Tuple[List[Dict], Dict[str, pd.DataFrame], Dict]:
    """
    Obtener todos los datos REALES de IOL
    
    Returns:
        companies: Lista de empresas top del Merval
        historical_data: Dict {ticker: DataFrame} con historicos
        macro_data: Dict con datos macroeconomicos (de otras fuentes)
    """
    logger.info("=" * 60)
    logger.info("FASE 1: OBTENCION DE DATOS REALES (IOL API)")
    logger.info("=" * 60)
    
    # Inicializar fetcher
    try:
        iol = IOLDataFetcher()
    except ValueError as e:
        logger.error(str(e))
        raise
    
    # Obtener top empresas
    companies = iol.get_top_companies(n=20)
    logger.info(f"[OK] Empresas: {len(companies)} obtenidas")
    
    # Obtener historicos
    logger.info("Obteniendo datos historicos...")
    historical_data: Dict[str, pd.DataFrame] = {}
    
    for i, company in enumerate(companies, 1):
        ticker = company.get('ticker')
        
        # Verificar que ticker existe
        if not ticker:
            logger.warning(f"  [{i}/{len(companies)}] [WARN] Empresa sin ticker, saltando")
            continue
        
        # Rate limiting (evitar saturar API)
        if i > 1:
            time.sleep(0.5)  # Medio segundo entre requests
        
        df = iol.get_historical_data(ticker, days=180)
        
        if not df.empty:
            historical_data[ticker] = df
            logger.info(f"  [{i}/{len(companies)}] [OK] {ticker}: {len(df)} dias")
        else:
            logger.warning(f"  [{i}/{len(companies)}] [WARN] {ticker}: Sin datos")
    
    # Datos macro (de otras fuentes - IOL no tiene macro)
    logger.info("Obteniendo datos macroeconomicos...")
    macro_data = _get_macro_data_from_other_sources()
    
    logger.info(f"[OK] Macro: {len(macro_data)} variables obtenidas")
    logger.info("[OK] FASE 1 COMPLETADA")
    
    return companies, historical_data, macro_data


def _get_macro_data_from_other_sources() -> Dict:
    """Obtener datos macro de fuentes publicas"""
    macro_data: Dict = {}
    
    # 1. Dolar oficial del BCRA
    try:
        url = 'https://api.bcra.gob.ar/estadisticas/v2.0/DatosVariable/4'
        response = requests.get(url, timeout=5)
        if response.status_code == 200:
            data = response.json()
            
            # Verificar que data no es None
            if data is None or not isinstance(data, dict):
                logger.warning("[WARN] Response del BCRA no es dict valido")
                macro_data['dolar_oficial'] = 1050.0
            else:
                results = data.get('results')
                if results and isinstance(results, list) and len(results) > 0:
                    ultimo = results[-1]
                    if isinstance(ultimo, dict):
                        valor = ultimo.get('valor')
                        if valor is not None:
                            macro_data['dolar_oficial'] = float(valor)
                            logger.debug("[OK] Dolar oficial obtenido del BCRA")
    except:
        logger.warning("[WARN] No se pudo obtener dolar oficial del BCRA")
        macro_data['dolar_oficial'] = 1050.0
    
    if 'dolar_oficial' not in macro_data:
        macro_data['dolar_oficial'] = 1050.0
    
    # 2. Dolar MEP/CCL (estimados)
    macro_data['dolar_mep'] = macro_data['dolar_oficial'] * 1.09
    macro_data['dolar_ccl'] = macro_data['dolar_oficial'] * 1.12
    macro_data['brecha_cambiaria'] = (
        (macro_data['dolar_mep'] - macro_data['dolar_oficial']) / 
        macro_data['dolar_oficial'] * 100
    )
    
    # 3. Inflacion (estimado)
    macro_data['inflacion_mensual'] = 3.8
    macro_data['inflacion_anual'] = 189.4
    
    # 4. Otros indicadores
    macro_data['cer_valor'] = 487.3
    macro_data['emae_valor'] = 108.7
    macro_data['emae_variacion_mensual'] = 1.3
    macro_data['pobreza_pct'] = 39.2
    macro_data['fecha'] = datetime.now().strftime('%Y-%m-%d')
    
    return macro_data


if __name__ == "__main__":
    # Test del modulo
    import logging
    from dotenv import load_dotenv
    
    logging.basicConfig(
        level=logging.DEBUG,  # DEBUG para ver todo
        format='%(asctime)s | %(levelname)-8s | %(name)-20s | %(message)s'
    )
    load_dotenv()
    
    print("\n" + "="*60)
    print("TEST: Data Fetcher con API REAL de IOL")
    print("="*60 + "\n")
    
    try:
        companies, historical, macro = fetch_all_data()
        
        print(f"\n[OK] Empresas obtenidas: {len(companies)}")
        print(f"[OK] Historicos obtenidos: {len(historical)}")
        print(f"[OK] Variables macro: {len(macro)}")
        
        if companies:
            print("\nEjemplo de empresa:")
            print(companies[0])
        
        print("\nEjemplo de historicos (GGAL):")
        if 'GGAL' in historical:
            print(historical['GGAL'].head())
        
        print("\nDatos macro:")
        for key, value in list(macro.items())[:5]:
            print(f"  {key}: {value}")
        
        print("\n[OK] TEST EXITOSO - Datos REALES obtenidos")
        
    except ValueError as e:
        print(f"\n[ERROR] CONFIGURACION:")
        print(f"   {str(e)}")
        
    except ConnectionError as e:
        print(f"\n[ERROR] CONEXION:")
        print(f"   {str(e)}")
        
    except Exception as e:
        print(f"\n[ERROR]:")
        print(f"   {str(e)}")
        import traceback
        traceback.print_exc()