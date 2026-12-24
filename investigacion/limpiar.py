import pandas as pd,numpy as np
D=pd.read_parquet('datos/precios.parquet').drop(columns=['dr','sa']).rename(columns=dict(o='open',h='high',l='low',c='close',v='volume'))
D=D[~D.date.isin(pd.to_datetime(['2023-08-03','2015-12-04','2022-01-01','2001-03-10','2025-11-20']))]
D=D[(D[['open','high','low','close']]>0).all(axis=1)].copy()
# desdoblamientos que la fuente no ajustó (YPFD y BYMA confirmados en prensa/BYMA; MIRG y COME inferidos del salto)
for t,f,k in [('YPFD','2026-08-03',10),('MIRG','2026-08-03',10),('BYMA','2025-05-26',2),('COME','2025-08-13',2)]:
    m=(D.ticker==t)&(D.date<f); D.loc[m,['open','high','low','close']]/=k; D.loc[m,'volume']*=k
# ruedas de un solo papel que saltan y vuelven al dia siguiente (error de carga)
D=D.sort_values(['ticker','date']);g=D.groupby('ticker').close
a,b=D.close/g.shift(1)-1,g.shift(-1)/g.shift(1)-1
malo=(a.abs()>.3)&(b.abs()<.1);print('picos descartados',int(malo.sum()));D=D[~malo]
D=D[D.date>='2006-01-01'].reset_index(drop=True)
D.to_parquet('datos/todo.parquet');D[D.date<'2025-01-01'].to_parquet('datos/dev.parquet');print(len(D))
