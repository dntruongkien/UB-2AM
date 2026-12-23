import sys,random,time,json,collections,numpy as np,measure as M
from multiprocessing import Pool
if __name__=='__main__':
    T0=time.time(); r=random.Random(5); rows=[];K=collections.defaultdict(list);tm=[];L=collections.defaultdict(list)
    js=[(r.sample(M.IDS,5),r.sample(M.IDS,5),i+int(sys.argv[3])) for i in range(int(sys.argv[2]))]
    with Pool(4,M.init,(sys.argv[1],)) as p:
        for a,x in p.imap_unordered(M.jm,js):
            rows.append((a[0],a[1],x[0]));tm.append(x[1])
            for h,k,d,s,l in x[2].values(): K[h].append((k,d,s,l))
            for m,v in x[3].items(): L[m].append(v)
    W=M.wr(rows);B=M.fit(rows,1.)
    print(f'{len(rows)} trận, tb {np.mean(tm)/60:.1f} phút (min {min(tm)/60:.1f} max {max(tm)/60:.1f}), xanh {np.mean([x[2] for x in rows])*100:.0f}%, {time.time()-T0:.0f}s; cấp/phút',{m:round(np.mean(v),1) for m,v in L.items() if m%2==0})
    for i,h in enumerate(M.IDS): print(f'{h:10}{W[h]:6.1f}{B[i]:+6.2f}  '+' / '.join(f'{q:.1f}' for q in np.mean(K[h],0)))
