import sys,json,random,collections,numpy as np,measure as M,sim
from multiprocessing import Pool
V=json.loads(sys.argv[1]); C0=json.load(open('../cur/shared/game_config.json')); H='dang'
CF={}
for n,ch in V.items():
    c=json.loads(json.dumps(C0)); h=c['heroes'][H]
    for k,v in ch.items():
        ks=k.split('.'); o=h if len(ks)==1 else h['passive'] if ks[0]=='P' else h['skills'][ks[0]]
        o[ks[-1]]=v
    CF[n]=c
E_=[x for x in M.IDS if x!=H]
def g(a):
    t,n,*r=a
    if t=='d':
        b,l,d,s=r; w=sim.duel(CF[n],H,b,l,d,s)[0] if s%2==0 else 1-sim.duel(CF[n],b,H,l,d,s)[0]
    else:
        k,X,Y,l,s=r; w=sim.team(CF[n],X,Y,l,s)[0]
    return a,w
def main():
    R=random.Random(3); J=[]
    ND,NT=int(sys.argv[2]),int(sys.argv[3])
    T=[]
    for i in range(NT):
        k=3 if i%3 else 5; X=[H]+R.sample(E_,k-1); Y=R.sample(E_,k); T.append((k,X,Y,R.choice(M.LV),i))
    for n in CF:
        J+=[('d',n,b,l,d,s) for b in E_ for l in M.LV for d in (150,550) for s in range(ND)]
        J+=[('t',n)+t for t in T]
    D=collections.defaultdict(list)
    with Pool(4) as p:
        for a,w in p.imap_unordered(g,J,chunksize=12):
            if a[0]=='d': D[a[1],a[4],a[2]].append(w); D[a[1],'L',a[3]].append(w)
            else: D[a[1],'T',a[2]].append(w)
    print(' '*14+''.join(f'{x[:6]:>7}' for x in E_)+'    TB | cấp 3/8/14 | 3v3 5v5')
    for n in CF:
        for d in (150,550):
            v=[100*np.mean(D[n,d,b]) for b in E_]
            print(f'{n[:9]:9}{d:4} '+''.join(f'{q:7.0f}' for q in v)+f'{np.mean(v):6.0f} | '+('/'.join(f"{100*np.mean(D[n,'L',l]):.0f}" for l in M.LV)+' | '+' '.join(f"{100*np.mean(D[n,'T',k]):.1f}" for k in (3,5)) if d==550 else ''))
if __name__=='__main__': main()
