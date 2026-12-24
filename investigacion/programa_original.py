"""Aprieta el botón del programa original en cada trimestre y guarda qué dijo y qué pasó. uso: base_sim.py archivo intentos salida parte/partes h2 h1 [desde hasta]"""
import sys,os,time,logging,pickle,warnings
sys.path.insert(0,os.path.abspath('base'));warnings.filterwarnings('ignore')
import pandas as pd,numpy as np,optuna
from config import DataConfig
from modules.feature_engineering import build_features
from modules.outlier_handler import detect_outliers
from modules.model_trainer import train_models,make_predictions,preparar_features
from modules.metrics import calculate_metrics
DIAS=int(os.environ.get('DIAS','1095')) # 3650 y PLAZO=6m: solo 6 meses, con diez años (exploratorio)
optuna.logging.set_verbosity(optuna.logging.ERROR);logging.disable(logging.CRITICAL)
arch,n,sal,parte,a,b=sys.argv[1:7];n=int(n);i,k=map(int,parte.split('/'))
desde,hasta=sys.argv[7:9] if len(sys.argv)>7 else ('2010-01-01','2024-10-01')
DataConfig.HORIZONS={'2w':int(a),'1m':int(b),'6m':126 if a=='10' else 180}
if DIAS>1095:
    import modules.model_trainer as _mt;_e=_mt.evaluar_y_entrenar
    def _solo6(t,d,h):
        if h!='6m':raise _mt.NoEvaluable('se omite')
        return _e(t,d,h)
    _mt.evaluar_y_entrenar=_solo6
PANEL=[t for t in 'ALUA BBAR BMA BYMA CEPU COME CRES ECOG EDN GGAL IRSA METR PAMP SUPV TECO2 TGNO4 TGSU2 TRAN TXAR YPFD'.split() if t not in DataConfig.EXCLUDED_TICKERS]
D=pd.read_parquet(arch);D=D[D.ticker.isin(PANEL)];M=pickle.load(open('datos/macro.pkl','rb'))
for T in list(pd.date_range(desde,hasta,freq='QS'))[i::k]:
    f=f'{sal}_{T.date()}.pkl'
    if os.path.exists(f): continue
    t0=time.time();sig=T+pd.DateOffset(months=3)
    H={t:d[(d.date<T)&(d.date>=T-pd.Timedelta(days=DIAS))].drop(columns='ticker').reset_index(drop=True) for t,d in D.groupby('ticker')}
    H={t:d for t,d in H.items() if len(d)>=150}
    mac={v:s[(s.index<T)&(s.index>=T-pd.Timedelta(days=DIAS+405))] for v,s in M.items()}
    mac={v:s for v,s in mac.items() if len(s)and (DIAS>1095 or s.index[0]<T-pd.Timedelta(days=1130))}
    E=[{'ticker':t,'nombre':t,'precio':1.} for t in H]
    ds=detect_outliers(build_features(E,H,{},mac))
    mod,par,ev=train_models(ds,n_trials=n,use_gpu=False)
    met=calculate_metrics(ev,ds);pred=make_predictions(mod,ds,E,ev)
    # trimestre siguiente, con el modelo final de esa corrida (features solo miran atrás)
    H2={t:D[(D.ticker==t)&(D.date<sig)&(D.date>=T-pd.Timedelta(days=DIAS))].drop(columns='ticker').reset_index(drop=True) for t in H}
    mac2={v:M[v][(M[v].index<sig)&(M[v].index>=T-pd.Timedelta(days=DIAS+405))] for v in mac}
    d2=detect_outliers(build_features(E,H2,{},mac2));d2=d2[d2.date>=T]
    viv={}
    for h,m in mod.items():
        x=d2[['date','ticker','close']].copy();x['y_pred']=m.predict(preparar_features(d2)).astype(float)
        e=ev[h]['oos'];q=np.quantile(e.y_true-e.y_pred,[.1,.9]);x['lo'],x['hi']=x.y_pred+q[0],x.y_pred+q[1];viv[h]=x
    pickle.dump(dict(T=T,met=met,par=par,viv=viv,motivo={h:v.get('motivo') for h,v in ev.items()},oos={h:v['oos'] for h,v in ev.items() if 'oos' in v},n=len(H),seg=time.time()-t0),open(f,'wb'))
    print(T.date(),len(H),list(mod),round(time.time()-t0),flush=True)
