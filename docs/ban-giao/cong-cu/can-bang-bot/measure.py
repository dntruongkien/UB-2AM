import json,sys,random,itertools,collections,math
from multiprocessing import Pool
import numpy as np, sim
IDS=['kien','dung','dat_trinh','vanh','the_anh','dang','bach','kai','minh','minh_anh']
LV=[3,8,14]
CFG=None
def init(p): 
    global CFG; CFG=json.load(open(p))
def jd(a): return a, sim.duel(CFG,*a)
def jt(a): X,Y,l,s=a; return a, sim.team(CFG,X,Y,l,s)
def jm(a): X,Y,s=a; return a, sim.match(CFG,X,Y,s,900)
def fit(rows, l2=.5):
    """logit P(xanh thắng)=sum(beta xanh)-sum(beta đỏ)"""
    A=np.zeros((len(rows),len(IDS))); y=np.zeros(len(rows))
    for i,(X,Y,w) in enumerate(rows):
        for h in X: A[i,IDS.index(h)]+=1
        for h in Y: A[i,IDS.index(h)]-=1
        y[i]=w
    b=np.zeros(len(IDS))
    for _ in range(30):
        p=1/(1+np.exp(-A@b)); g=A.T@(y-p)-l2*b; H=(A.T*(p*(1-p)))@A+l2*np.eye(len(IDS)); b+=np.linalg.solve(H,g)
    return b
def wr(rows):
    n=collections.Counter(); w=collections.Counter()
    for X,Y,r in rows:
        for h in X: n[h]+=1; w[h]+=r
        for h in Y: n[h]+=1; w[h]+=1-r
    return {h:100*w[h]/max(1,n[h]) for h in IDS}
def main(path,N=10,TN=1500,MN=0,quiet=False):
    out={}
    with Pool(4,init,(path,)) as p:
        jobs=[(a,b,l,d,s) if s%2==0 else (b,a,l,d,s) for a,b in itertools.combinations(IDS,2) for l in LV for d in (150,550) for s in range(N)]
        M={d:collections.defaultdict(list) for d in (150,550)}; T=collections.defaultdict(list); LVW=collections.defaultdict(list)
        for (a,b,l,d,s),(w,t) in p.imap_unordered(jd,jobs,chunksize=40):
            M[d][a,b].append(w); M[d][b,a].append(1-w); T[a].append(t);T[b].append(t); LVW[a,l].append(w); LVW[b,l].append(1-w)
        for d in M:
            print(f'\n1v1 cự ly {d} (%% thắng của hàng)\n'+' '*10+''.join(f'{x[:7]:>8}' for x in IDS)+'      TB')
            for a in IDS:
                v=[100*np.mean(M[d][a,b]) if a!=b else None for b in IDS]
                print(f'{a:10}'+''.join('       -' if q is None else f'{q:8.0f}' for q in v)+f'{np.mean([q for q in v if q is not None]):8.0f}')
        print('\n1v1 theo cấp  '+''.join(f'{l:>6}' for l in LV)+'   thời gian TB')
        for a in IDS: print(f'{a:13}'+''.join(f'{100*np.mean(LVW[a,l]):6.0f}' for l in LV)+f'{np.mean(T[a]):8.1f}s')
        rng=random.Random(7)
        for k in ((3,5) if TN else ()):
            jobs=[]
            for i in range(TN):
                X=rng.sample(IDS,k); Y=rng.sample(IDS,k); jobs.append((X,Y,rng.choice(LV),i))
            res=list(p.imap_unordered(jt,jobs,chunksize=10))
            rows=[(X,Y,w) for (X,Y,l,s),(w,t) in res]; W=wr(rows); B=fit(rows)
            out[k]=dict(zip(IDS,B)); out[f'wr{k}']=W
            print(f'\nGiao tranh {k}v{k}: tỉ lệ thắng | hệ số | hết giờ tb {np.mean([t for _,(w,t) in res]):.0f}s')
            for i,h in enumerate(IDS): print(f'{h:10}{W[h]:6.1f}{B[i]:7.2f}')
        if MN:
            jobs=[(rng.sample(IDS,5),rng.sample(IDS,5),i) for i in range(MN)]
            res=list(p.imap_unordered(jm,jobs,chunksize=1)); rows=[(X,Y,r[0]) for (X,Y,s),r in res]; W=wr(rows); B=fit(rows)
            print(f'\nTRẬN ĐẦY ĐỦ 5v5 x{MN}: dài tb {np.mean([r[1] for _,r in res])/60:.1f} phút, xanh thắng {np.mean([r[0] for _,r in res])*100:.0f}%'); K=collections.defaultdict(list)
            for _,r in res:
                for h,k,d,a,l in r[2].values(): K[h].append((k,d,a))
            for i,h in enumerate(IDS): print(f'{h:10}{W[h]:6.1f}{B[i]:7.2f}   K/D/A '+' / '.join(f'{q:.1f}' for q in np.mean(K[h],0)))
            out['match']=W
    return out
def teams(path,n,seed=11):
    rng=random.Random(seed); f={}
    with Pool(4,init,(path,)) as p:
        for k,m in((3,n),(5,n//2)):
            jobs=[(rng.sample(IDS,k),rng.sample(IDS,k),rng.choice(LV),rng.random()) for i in range(m)]
            rows=[(a[0],a[1],r[0]) for a,r in p.imap_unordered(jt,jobs,chunksize=10)]; f[k]=(wr(rows),fit(rows,1.))
    print('           3v3   hs   | 5v5   hs'); 
    for i,h in enumerate(IDS): print(f'{h:10}{f[3][0][h]:6.1f}{f[3][1][i]:+6.2f} |{f[5][0][h]:6.1f}{f[5][1][i]:+6.2f}')
if __name__=='__main__':
    a=sys.argv
    if a[1]=='teams': teams(a[2],int(a[3])); sys.exit()
    main(a[1],int(a[2]) if len(a)>2 else 10,int(a[3]) if len(a)>3 else 1500,int(a[4]) if len(a)>4 else 0)
