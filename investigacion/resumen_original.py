"""Resumen del programa original usado cada trimestre. Ejecución en T+1 al medir plata; IC por bootstrap de bloques."""
import sys,glob,pickle,pandas as pd,numpy as np
pre,h2,h1,arch=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]
D=pd.read_parquet(arch);C=D.pivot(index='date',columns='ticker',values='close').sort_index()
R=[pickle.load(open(f,'rb')) for f in sorted(glob.glob(f'salidas/base/{pre}_*.pkl'))]
def boot(x,L,n=4000,s=1):
    x=np.asarray(x,float);N=len(x);g=np.random.default_rng(s);k=int(np.ceil(N/L))
    i=(g.integers(0,N,(n,k))[:,:,None]+np.arange(L)).reshape(n,-1)[:,:N]%N;return np.quantile(np.nanmean(x[i],axis=1),[.025,.975])
print(pre,'corridas',len(R),R[0]['T'].date(),'a',R[-1]['T'].date(),'empresas',R[0]['n'],'-',R[-1]['n'],'| evaluable 2w',sum('2w' in r['met'] and r['met']['2w']['evaluable'] for r in R),'6m',sum(r['met'].get('6m',{}).get('evaluable',False) for r in R))
for k,h in (('2w',h2),('1m',h1)):
    V=pd.concat([r['viv'][k] for r in R if k in r['viv']]);F=(C.shift(-h)/C-1).stack().rename('y');V=V.join(F,on=['date','ticker']).dropna(subset=['y'])
    ok=(V.y_pred>0)==(V.y>0);s=V.y>0
    fe=V.date;d=ok.groupby(fe).mean()-s.groupby(fe).mean();db=ok.groupby(fe).mean()-(1-s.groupby(fe).mean());L=2*h
    ic=V.groupby('date').apply(lambda x:x.y_pred.rank().corr(x.y.rank()) if x.y_pred.nunique()>1 else np.nan)
    er=(V.y-V.y_pred).abs().groupby(fe).mean();e0=V.y.abs().groupby(fe).mean()
    cub=((V.y>=V.lo)&(V.y<=V.hi)).groupby(fe).mean()
    f=lambda x,m=100:f'{np.nanmean(x)*m:.2f} [{boot(x,L)[0]*m:.2f};{boot(x,L)[1]*m:.2f}]'
    print(f'\n== {k} ({h} ruedas): {len(V)} predicciones, {V.date.nunique()} fechas, ~{V.date.nunique()//h} períodos sin solapar')
    print(' acierto',round(ok.mean()*100,2),'siempre sube',round(s.mean()*100,2),'| ventaja pp vs sube',f(d),'| vs baja',f(db))
    print(' IC ranking',f(ic,1),'| error abs medio pp',round(er.mean()*100,2),'vs decir 0%:',round(e0.mean()*100,2),'dif',f(er-e0))
    print(' cobertura del rango "80%"',f(cub),'| cobertura por trimestre, p10-p90',np.quantile(cub.groupby(cub.index.to_period('Q')).mean(),[.1,.9]).round(2))
    # plata: rebalanceo cada h, comprado si pred>0, 1/N, entra al cierre siguiente, 0,6% por lado; contra panel 1/N rebalanceado y contra liquidez 0
    P=V.pivot(index='date',columns='ticker',values='y_pred');res=[]
    for off in range(0,h,max(1,h//5)):
        fs=P.index[off::h];w0=wb=None;rm=[];rb=[]
        for a in fs:
            i=C.index.get_loc(a)
            if i+1+h>=len(C):break
            p=P.loc[a].dropna();r=(C.iloc[i+1+h]/C.iloc[i+1]-1).reindex(p.index).fillna(0);n=len(p)
            w=(p>0)/n;b=pd.Series(1/n,p.index)
            for W,prev,L_ in ((w,w0,rm),(b,wb,rb)):
                t=W.sub(prev if prev is not None else 0,fill_value=0).abs().sum();L_.append((1+(W*r).sum())*(1-.006*t)-1)
            q=1+(w*r).sum();w0=w*(1+r)/q;wb=b*(1+r)/(1+(b*r).sum())
        rm,rb=np.array(rm),np.array(rb);ex=np.log1p(rm)-np.log1p(rb);res.append((ex,np.log1p(rm).sum(),np.log1p(rb).sum()))
    an=252/h;ex=res[0][0];ci=boot(ex,3)
    print(' exceso log anual neto vs panel (por fecha de arranque):',[round(e.mean()*an*100,1) for e,_,_ in res],'IC95 arranque 0: [%.1f;%.1f]'%(ci[0]*an*100,ci[1]*an*100),'| modelo x%.1f panel x%.1f'%(np.exp(res[0][1]),np.exp(res[0][2])))
    M=[r['met'][k] for r in R if r['met'].get(k,{}).get('evaluable')]
    print(' lo que el programa dice de sí mismo: ventaja media pp',round(np.mean([m['ventaja'] for m in M]),2),'| corridas con ventaja "demostrable"',sum(m['ventaja_ic_min']>0 and m['ventaja_baja_ic_min']>0 for m in M),'de',len(M),'| le gana a comprar y mantener',sum(m['cumulative_return']>m['bh_cumulative_return'] for m in M))
