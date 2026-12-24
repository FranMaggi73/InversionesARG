import json,time,sys,requests,pathlib
sys.stdout.reconfigure(encoding='utf8')
d=json.load(open('openapi.json',encoding='utf8'))
print(d['paths']['/historical/stocks/{ticker}']['get']['description'][:1200])
S=requests.Session();S.headers['User-Agent']='python-requests (investigacion personal, sin fines comerciales)'
vivos=[x['symbol'] for x in S.get('https://data912.com/live/arg_stocks',timeout=20).json()]
print(len(vivos),vivos)
panel='ALUA BBAR BMA BYMA CEPU COME CRES ECOG EDN GGAL IRSA METR PAMP SUPV TECO2 TGNO4 TGSU2 TRAN TXAR YPFD'.split()
viejas='LOMA MIRG VALO AGRO HARG BOLT CVH AUSO BHIP MOLI LEDE SAMI MORI CTIO DGCU2 GCLA OEST CAPX CECO2 CELU FERR GARO INTR LONG PATA POLL RIGO ROSE SEMI TGLT APBR ERAR PETR BRIO FRAN PBR TS JMIN INDU IRCP DYCA GBAN CADO CARC FIPL GRIM HAVA HSAT INVJ MOLA MTR PGR RICH BPAT DOME EDSH ESME GAMI IEB BRIO DISCO ACIN PSUR CGPA2 A3 TECO REP STD'.split()
out=pathlib.Path('datos/crudo');out.mkdir(exist_ok=True)
for t in dict.fromkeys(panel+viejas):
    f=out/(t+'.json')
    if f.exists(): continue
    r=S.get('https://data912.com/historical/stocks/'+t,timeout=30)
    n=None
    if r.status_code==200:
        j=r.json(); n=len(j) if isinstance(j,list) else None
        if n: f.write_text(r.text); print(t,n,j[0]['date'],j[-1]['date'],flush=True)
    if not n: print(t,'-',r.status_code,r.text[:60],flush=True)
    if r.status_code==429: break
    time.sleep(0.7)
