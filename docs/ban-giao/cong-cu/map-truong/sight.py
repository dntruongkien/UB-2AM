# Lần đầu hai bên có thể thấy nhau (giây), nếu cả hai chạy tối ưu ngay từ đầu
import json,sys,heapq,math
import numpy as np
C=.5
def run(port):
    f=json.load(open(f'/tmp/t/frame_{port}.json'));x0,z0=-68,-54;W,H=int(142/C),int(108/C)
    def cells(b,p):return max(0,int((b[0]-p-x0)/C+.5)),min(W,int((b[1]+p-x0)/C+.5)),max(0,int((b[2]-p-z0)/C+.5)),min(H,int((b[3]+p-z0)/C+.5))
    walk=np.ones((W,H),bool)
    for k in f['colliders']:
        if k['maxY']>1.0+.72 -.2 and k['minY']<1.6 or (k['maxY']>.9 and k['minY']<.5 and k['maxX']-k['minX']<9 and k['maxZ']-k['minZ']<9):
            a,b,c,d=cells((k['minX'],k['maxX'],k['minZ'],k['maxZ']),.35);walk[a:b,c:d]=0
    F=.25;W2,H2=int(142/F),int(108/F);op=np.zeros((W2,H2),bool)
    for b in f['solids']:
        # che nếu phủ cả tầm mắt và ngực người đứng (1.35..1.62)
        if b[1]<1.35 and b[4]>1.62:
            a,c=int(round((b[0]-x0)/F)),int(round((b[3]-x0)/F));e,g=int(round((b[2]-z0)/F)),int(round((b[5]-z0)/F))
            op[max(0,a):max(c,a+1),max(0,e):max(g,e+1)]=1
    def dist(sp):
        D=np.full((W,H),1e9)
        q=[]
        R=sp.get('r',0)
        pts=[(sp['x']+a*.5,sp['z']+b*.5) for a in range(-10,11) for b in range(-10,11) if math.hypot(a*.5,b*.5)<=R] if R else [((sp['x'],sp['z']+o) if abs(abs(sp['yaw'])-1.5708)<.1 else (sp['x']+o,sp['z'])) for o in (-3.2,-1.6,0,1.6,3.2)]
        for x,z in pts:
            i,j=int((x-x0)/C),int((z-z0)/C);assert walk[i,j],('spawn kẹt',x,z);D[i,j]=0;q.append((0,i,j))
        heapq.heapify(q)
        while q:
            d,i,j=heapq.heappop(q)
            if d>D[i,j]:continue
            for a in(-1,0,1):
                for b in(-1,0,1):
                    m,n=i+a,j+b
                    if (a or b) and 0<=m<W and 0<=n<H and walk[m,n] and walk[m,j] and walk[i,n]:
                        e=d+C*(1.414 if a and b else 1)
                        if e<D[m,n]:D[m,n]=e;heapq.heappush(q,(e,m,n))
        return D/5.0
    A,D=dist(f['sp']['atk']),dist(f['sp']['def'])
    def at(M,x,z):return round(float(M[int((x-x0)/C),int((z-z0)/C)]),1)
    print(port,'tới A: công',at(A,-7,-22.2),'thủ',at(D,-7,-22.2),'| tới B: công',at(A,-6,29),'thủ',at(D,-6,29))
    def los(P,Q):
        n=int(max(np.hypot(*(P[0]-Q).T))/F*1.3)+2;t=np.linspace(0,1,n)[None,:]
        X=(P[0][0]+(Q[:,0:1]-P[0][0])*t-x0)/F;Z=(P[0][1]+(Q[:,1:2]-P[0][1])*t-z0)/F
        return ~op[np.clip(X.astype(int),0,W2-1),np.clip(Z.astype(int),0,H2-1)].any(1)
    def pts(M,T):
        i,j=np.where(M<=T);s=(i%3==0)&(j%3==0);i,j=i[s],j[s];return np.c_[x0+(i+.5)*C,z0+(j+.5)*C],M[i,j]
    pa,ta=pts(A,13);pd,td=pts(D,13);best=99;w=None
    seen={}
    for p,t in zip(map(tuple,pa),ta):
        if t>7:continue
        s=td<7
        v=los((np.array(p),),pd[s]);tt=np.maximum(td[s],t)[v]
        if len(tt):
            q=pd[s][v][tt.argmin()];k=(int(p[0]//5*5),int(p[1]//4*4));r=(round(float(tt.min()),1),tuple(map(float,p)),tuple(map(float,q)),round(float(100*v.mean())))
            if k not in seen or r<seen[k]:seen[k]=r
    for k in sorted(seen.values())[:14]:print('   ',k)
    for p,t in sorted(zip(map(tuple,pa),ta),key=lambda r:r[1]):
        if t>=best:break
        s=np.maximum(td,t)<best
        if not s.any():continue
        v=los((np.array(p),),pd[s]);tt=np.maximum(td[s],t)[v]
        if len(tt) and tt.min()<best:best=tt.min();w=(p,tuple(pd[s][v][tt.argmin()]))
    print('  lần đầu thấy nhau sau',round(float(best),1),'s',w)
for p in sys.argv[1:]:run(p)
