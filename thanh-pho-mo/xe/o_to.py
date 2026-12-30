"""Ô tô mẫu số 1: coupe thể thao tự thiết kế, không theo hãng nào."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chung import *
clear()
out = sys.argv[sys.argv.index('--')+1]; quick = 'nhanh' in sys.argv
PAINT = mat('son', (.36, .012, .016), .45, .28, 1.)
BLACK = mat('den_bong', (.008, .008, .01), 0, .12, 1.); MATTE = mat('nhua_den', (.018, .018, .02), 0, .55)
GLASS = mat('kinh', (.006, .008, .01), 0, .03, 1.); GAP = mat('khe', (.002, .002, .002), 0, .9)
CHROME = mat('crom', (.75, .76, .78), 1, .12); RIM = mat('mam', (.10, .105, .115), 1, .27, .5)
TYRE = mat('lop', (.012, .012, .013), 0, .75, noise=(220, .15)); DISC = mat('dia_phanh', (.45, .45, .47), 1, .3)
CAL = mat('cum_phanh', (.75, .32, .01), 0, .3, 1.); LED = mat('led', (.85, .93, 1), emit=9); RED = mat('den_hau', (1, .012, .008), emit=5)
REDG = mat('vo_den_hau', (.10, .002, .003), 0, .08, 1.); AMB = mat('xi_nhan', (1, .3, .02), emit=1.5)
L = 2.24; W0 = .935; XF = 1.36; XR = -1.30; R = .345

# ---- thân dưới
th = np.linspace(-math.pi/2, math.pi/2, 261)[1:-1]; T = np.sign(np.sin(th))*(1-np.abs(np.cos(th))**1.0)**0
u = np.sin(th); xs = L*u
def se(u, n): return (1-np.abs(u)**n)**(1/n)
wid = W0*np.where(u > 0, se(u, 4.6), se(u, 6.5))
wid *= curve1([-2.3, -1.3, 0, 1.3, 2.3], [.965, 1.0, .965, .985, .93], xs, .2)
ztop = curve1([-2.4, -2.18, -2.0, -1.6, -.9, .3, .95, 1.5, 1.95, 2.24], [1.0, 1.0, .965, .955, .94, .90, .875, .80, .715, .62], xs, .09)
fen = .055*np.exp(-((xs-1.33)/.42)**2)+.03*np.exp(-((xs+1.35)/.5)**2)
zbot = curve1([-2.3, -1.9, -1.0, 1.0, 2.0, 2.3], [.30, .22, .15, .15, .15, .17], xs, .1)
secs = []
for i, x in enumerate(xs):
    w = wid[i]; zt = ztop[i]; zb = zbot[i]; f = fen[i]; h = zt-zb; zz = lambda k: zb+h*k
    bul = .028*(math.exp(-((x-XF)/.40)**2)+1.25*math.exp(-((x-XR)/.45)**2))*w/W0
    P = [(0, zb), (w*.55, zb), (w*.93-.01, zb+.0), (w*.955, zb+.035), (w*.948+bul*.6, zz(.28)), (w*.945+bul, zz(.46)), (w*.99+bul, zz(.66)),
         (w*.985+bul, zz(.76)), (w*.935+bul*.7, zz(.90)+f*.8), (w*.84, zz(.985)+f*1.15), (w*.66, zt+.004+f*.45), (w*.40, zt+.018), (0, zt+.022)]
    A = bspline(P, 90); B = A[-2:0:-1]*[-1, 1]; S = np.vstack([A, B])
    dx = -.20*np.clip((S[:, 1]-.50)/.42, -1, 1.3)**2 if x > 0 else .16*np.clip((S[:, 1]-.80)/.55, -1.2, .5)**2
    wgt = abs(u[i])**7
    secs.append(np.column_stack([x+dx*wgt, S[:, 0], S[:, 1]]))
def close(S):
    o=[]
    for k in (0,.2,.4,.6,.8):
        q=S.copy(); q[:,1]*=k; o.append(q)
    return o
for q in (secs[0], secs[-1]): q[:, 0] += 0
secs = close(secs[0])+secs+close(secs[-1])[::-1]
body = loft('than_xe', secs, PAINT, caps=False)
low = Surf(body)

# ---- khoang kính
N = 170; s = np.linspace(0, 1, N); gx = 1.02-s*3.02
roof = curve1([1.1, 1.02, .22, -.1, -.45, -.9, -1.9, -2.1], [.83, .855, 1.262, 1.312, 1.318, 1.262, .985, .93], gx, .085)
wb = curve1([1.1, .7, 0, -.8, -1.5, -2.1], [.70, .765, .80, .80, .73, .60], gx, .15)
gsec = []
for i, x in enumerate(gx):
    zt = roof[i]; z0 = .80; w = wb[i]; h = max(zt-.90, .0); wt = w-.42*h
    P = [(w+.035, z0-.03), (w+.03, z0), (w+.012, .90), (w-.17*h, .90+.45*h), (wt+.0, .90+.86*h), (wt-.05, zt-.012), (wt-.17, zt+.004), (wt*.45, zt+.016), (0, zt+.02)]
    A = bspline(P, 70); S = np.vstack([A, A[-2::-1]*[-1, 1]])
    bow = -.20*(S[:, 0]/.75)**2*np.clip((x+.1)/.6, 0, 1)+.14*(S[:, 0]/.75)**2*np.clip((-x-1.0)/.6, 0, 1)
    gsec.append(np.column_stack([x+bow, S[:, 0], S[:, 1]]))
GS = np.array(gsec); g_ = np.exp(-(np.arange(-9, 10)/4.)**2/2); g_ /= g_.sum()
GP = np.concatenate([np.repeat(GS[:1], 9, 0)+np.arange(-9, 0)[:, None, None]*(GS[1]-GS[0]), GS, np.repeat(GS[-1:], 9, 0)+np.arange(1, 10)[:, None, None]*(GS[-1]-GS[-2])])
gsec = list(sum(w*GP[k:k+N] for k, w in enumerate(g_)))
cab = loft('khoang', gsec, PAINT, closed=False)
top = Surf(cab)
def gpatch(name, i0, i1, j0, j1, m, off=.003):
    G = np.array(gsec)[i0:i1, :, :]; J = G.shape[1]; G = G[:, j0:J-j0]; v = G.reshape(-1, 3); a, b = G.shape[:2]
    f = [(i*b+j, i*b+j+1, (i+1)*b+j+1, (i+1)*b+j) for i in range(a-1) for j in range(b-1)]
    o = mesh(name, v, f, m)
    if o.data.polygons[len(f)//2].normal.z < 0: o.data.flip_normals()
    d = o.modifiers.new('d', 'DISPLACE'); d.mid_level = 0; d.strength = off
    q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .006; bevel(o, .002, 2, 50); return o
i = lambda x: int(np.argmin(np.abs(gx-x)))
gpatch('kinh_lai', i(1.0), i(.20), 42, 0, GLASS); gpatch('noc_den', i(.17), i(-.72), 47, 0, BLACK, .002); gpatch('kinh_sau', i(-.77), i(-1.78), 47, 0, GLASS)

# ---- hốc bánh
tools = []
for x in (XF, XR):
    for sd in (-1, 1): tools.append(cyl('t', (x, sd*.60, R+.005), (x, sd*1.2, R+.005), R+.042, None, 96, 0))
cut(body, *tools)
body.data.polygons.foreach_set('use_smooth', [True]*len(body.data.polygons)); bevel(body, .006, 3, 40)
for x in (XF, XR):
    for sd in (-1, 1):
        hb = lathe('hoc_banh', [(R+.046, -.18), (R+.046, .09), (.05, .09)] if sd < 0 else [(R+.046, .18), (R+.046, -.09), (.05, -.09)], MATTE, 72, (x, sd*(.61 if x > 0 else .66), R+.005))
        import bmesh
        bm = bmesh.new(); bm.from_mesh(hb.data); bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=(0, 0, .19), plane_no=(0, 0, 1), clear_inner=True); bm.to_mesh(hb.data); bm.free()
full = Surf(body, cab)

# ---- kính bên, khe cửa
for sd, ax in ((1, '+y'), (-1, '-y')):
    top.patch('vien_kinh', ax, [(.66, .908), (.12, 1.217), (-.28, 1.262), (-.72, 1.238), (-1.30, 1.055), (-1.40, .955), (-1.1, .925)], BLACK, .001, .006, .05)
    top.patch('kinh_ben', ax, [(.62, .922), (.12, 1.205), (-.28, 1.252), (-.46, 1.248), (-.50, .934)], GLASS, .004, .005, .03)
    top.patch('kinh_ben2', ax, [(-.535, .936), (-.50, 1.244), (-.72, 1.227), (-1.27, 1.045), (-1.35, .962), (-1.1, .944)], GLASS, .004, .005, .03)
    low.line('khe_cua', ax, [(.72, .895), (.80, .80), (.80, .40), (.74, .27), (-.60, .27), (-.74, .42), (-.80, .62), (-.66, .90)], GAP, .0032)
    low.patch('tay_nam', ax, [(-.40, .725), (-.62, .735), (-.62, .757), (-.40, .747)], BLACK, .006, .01, .01)
    low.patch('khe_gio', ax, [(.94, .60), (.86, .44), (.835, .44), (.885, .62)], BLACK, .003, .01, .012)
    low.patch('op_suon', ax, [(.90, .165), (.90, .235), (-.82, .245), (-.82, .165)], MATTE, .010, .02, .02)
    # gương
    ellipsoid('guong', (.60, sd*.985, .985), (.075, .115, .066), PAINT, 2.9, (0, 0, sd*-.12)); ellipsoid('mat_guong', (.545, sd*.99, .985), (.026, .100, .053), BLACK, 3, (0, 0, sd*-.12))
    tube('chan_guong', [(.62, sd*.80, .91), (.61, sd*.87, .925), (.60, sd*.93, .955)], .016, BLACK, smooth=True)
    low.patch('xi_nhan', ax, [(1.86, .56), (1.96, .55), (1.96, .565), (1.86, .575)], AMB, .003, .006, .005)

# ---- đầu xe
def m2(P, sd): return [(sd*a, b) for a, b in P]
full.patch('luoi_tren', '+x', [(-.50, .43), (-.58, .53), (.58, .53), (.50, .43)], BLACK, .002, .02, .02)
full.patch('luoi_duoi', '+x', [(-.56, .205), (-.50, .375), (.50, .375), (.56, .205)], MATTE, .003, .02, .03)
for z in np.arange(.228, .37, .026): full.line('nan', '+x', [(-.49, z), (.49, z)], BLACK, .0045, off=.008)
for z in (.455, .48, .505): full.line('nan', '+x', [(-.5, z), (.5, z)], MATTE, .004, off=.004)
full.line('vien_luoi', '+x', [(-.56, .205), (-.50, .375), (.50, .375), (.56, .205)], BLACK, .007, True, .002)
for sd in (-1, 1):
    full.patch('den_truoc', '+x', m2([(.56, .545), (.62, .612), (.815, .645), (.825, .60), (.77, .555)], sd), BLACK, .003, .02, .02, .012)
    full.line('led', '+x', m2([(.585, .556), (.76, .565), (.80, .60), (.79, .632)], sd), LED, .0055, off=.007)
    for y in (.665, .735):
        h = full.hit('+x', sd*y, .607)[0]; cyl('chup', h+Vector((-.02, 0, 0)), h+Vector((.011, 0, 0)), .021, CHROME); ellipsoid('thau', h+Vector((.009, 0, 0)), (.010, .017, .017), LED)
    full.patch('hut_gio', '+x', m2([(.64, .22), (.63, .39), (.77, .41), (.80, .25)], sd), MATTE, .003, .02, .03)
    full.line('canh_gio', '+x', m2([(.66, .30), (.775, .32)], sd), BLACK, .006, off=.012)
    full.line('khe_capo', '+z', [(.98, sd*.70), (1.55, sd*.69), (1.88, sd*.60)], GAP, .003)
    full.line('gan_capo', '+z', [(1.05, sd*.36), (1.6, sd*.31), (1.95, sd*.27)], PAINT, .022, off=-.0195)
    full.patch('gio_capo', '+z', [(1.22, sd*.40), (1.42, sd*.385), (1.40, sd*.52), (1.24, sd*.55)], BLACK, .002, .01, .025)
full.line('khe_capo', '+z', [(1.88, -.60), (1.93, -.3), (1.945, 0), (1.93, .3), (1.88, .60)], GAP, .003)
sp = [full.hit('+x', y, .185)[0] for y in np.linspace(-.84, .84, 41)]
loft('luoi_gat', [[(p.x-.15, p.y, .13), (p.x+.035, p.y, .13), (p.x+.045, p.y, .138), (p.x+.035, p.y, .146), (p.x-.15, p.y, .15)] for p in sp], BLACK)
ch = full.hit('+x', 0, .48)[0]; plate((full.hit('+x', 0, .40)[0].x+.02, 0, .40), (math.pi/2, 0, math.pi/2), '30K-2AM.01', .44, .10)

# ---- đuôi xe
full.patch('dai_den', '-x', [(-.86, .80), (-.84, .885), (.84, .885), (.86, .80), (.6, .785), (-.6, .785)], BLACK, .002, .02, .03, .015)
full.line('led_hau', '-x', [(-.83, .815), (-.815, .862), (.815, .862), (.83, .815)], RED, .0065, off=.006)
for sd in (-1, 1):
    for k in range(4): full.line('led_hau2', '-x', m2([(.79-k*.055, .808), (.775-k*.055, .846)], sd), RED, .005, off=.006)
    full.patch('gio_sau', '-x', m2([(.76, .40), (.74, .56), (.80, .56), (.83, .42)], sd), MATTE, .003, .01, .02)
    for y in (.50, .62):
        h = full.hit('-x', sd*y, .345)[0]; cyl('po', h+Vector((.05, 0, 0)), h+Vector((-.05, 0, 0)), .047, CHROME, 48, .004); cyl('po_trong', h+Vector((.0, 0, 0)), h+Vector((-.0506, 0, 0)), .040, GAP)
full.patch('khuech_tan', '-x', [(-.74, .255), (-.70, .42), (-.40, .43), (-.34, .36), (.34, .36), (.40, .43), (.70, .42), (.74, .255)], MATTE, .006, .02, .03)
for y in (-.27, -.09, .09, .27): box('canh_tan', (full.hit('-x', y, .29)[0].x+.05, y, .26), (.20, .010, .11), BLACK, .003)
full.patch('hoc_bien', '-x', [(-.29, .53), (-.27, .67), (.27, .67), (.29, .53)], MATTE, .002, .01, .025)
plate((full.hit('-x', 0, .60)[0].x-.014, 0, .60), (math.pi/2, 0, -math.pi/2), '30K-2AM.01', .44, .10)
full.line('khe_cop', '-x', [(-.70, .93), (-.70, .72), (.70, .72), (.70, .93)], GAP, .003)
full.line('khe_can', '-x', [(-.88, .70), (.88, .70)], GAP, .0025)

# ---- bánh xe
def wheel(x, sd, w=.245):
    before = set(bpy.data.objects); h = w/2; r = R; ri = .245
    lathe('lop', [(ri, -h*.80), (ri+.012, -h*.93), (ri+.045, -h*1.0), (r-.035, -h*.99), (r-.012, -h*.92), (r-.003, -h*.80), (r, -h*.5), (r, h*.5), (r-.003, h*.8), (r-.012, h*.92), (r-.035, h*.99), (ri+.045, h), (ri+.012, h*.93), (ri, h*.8)], TYRE, 128)
    for y in (-.058, -.02, .02, .058): lathe('ranh', [(r+.0008, y-.004), (r+.0008, y+.004)], GAP, 128)
    lathe('vanh', [(ri+.004, h*.93), (ri+.004, h*.86), (ri-.012, h*.80), (ri-.018, h*.4), (ri-.035, -h*.3), (ri-.02, -h*.85), (ri+.004, -h*.9)], RIM, 128)
    lathe('vien_vanh', [(ri+.006, h*.90), (ri+.004, h*.955), (ri-.006, h*.955), (ri-.012, h*.90)], CHROME, 128, closed=True)
    lathe('moay_o', [(.0, h*.66), (.030, h*.66), (.034, h*.62), (.072, h*.56), (.078, h*.40), (.05, 0)], RIM, 64); lathe('nap', [(0, h*.70), (.024, h*.70), (.028, h*.65)], BLACK, 40)
    for k in range(5):
        a0 = 2*math.pi*k/5+math.pi/2
        for q in (-1, 1):
            pr = [(.055, .10, .62, .020), (.12, .13, .60, .017), (.19, .165, .72, .014), (.236, .19, .86, .015)]; ss = []
            for rr, da, y, hw in pr:
                a = a0+q*da*1.15; c = np.array([math.cos(a), math.sin(a)]); t = np.array([-c[1], c[0]]); y *= h
                ss.append([(*(c*rr+t*hw), y)[:1]+(y-.03,)+((c*rr+t*hw)[1],), ((c*rr+t*hw*.75)[0], y, (c*rr+t*hw*.75)[1]), ((c*rr-t*hw*.75)[0], y, (c*rr-t*hw*.75)[1]), ((c*rr-t*hw)[0], y-.03, (c*rr-t*hw)[1])])
            o = loft('nan_hoa', ss, RIM); bevel(o, .003, 2, 30)
        a = a0+math.pi/5; cyl('oc', (.052*math.cos(a), h*.45, .052*math.sin(a)), (.052*math.cos(a), h*.62, .052*math.sin(a)), .0085, CHROME, 6, .001)
    lathe('dia', [(.07, .022), (.185, .022), (.187, .018), (.187, -.004), (.185, -.008), (.07, -.008)], DISC, 96, closed=True)
    for k in range(40):
        for rr in (.115, .14, .165):
            a = 2*math.pi*k/40+rr*9; cyl('lo', (rr*math.cos(a), .02, rr*math.sin(a)), (rr*math.cos(a), .0226, rr*math.sin(a)), .0032, GAP, 8, 0)
    ss = []
    for a in np.linspace(-.5, .5, 14):
        a += math.pi if x > 0 else 0; c = (math.cos(a), math.sin(a)); ss.append([(c[0]*rr, y, c[1]*rr) for rr, y in ((.125, -.03), (.125, .045), (.14, .054), (.18, .054), (.202, .04), (.202, -.03))])
    bevel(loft('cum_phanh', ss, CAL), .004, 2)
    e = bpy.data.objects.new(f'banh_{"truoc" if x>0 else "sau"}_{"trai" if sd>0 else "phai"}', None); bpy.context.collection.objects.link(e)
    for o in set(bpy.data.objects)-before-{e}: o.parent = e
    e.location = (x, sd*(.918-h), R); e.rotation_euler = (0, 0, 0 if sd > 0 else math.pi)
for x in (XF, XR):
    for sd in (-1, 1): wheel(x, sd)
box('gam', (0, 0, .20), (3.6, 1.15, .10), GAP)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'o_to_01.blend'))
CH = [a for a in sys.argv if a.startswith('oto_')]
studio([q for q in [('oto_truoc', (5.2, 3.9, 1.35), 50), ('oto_sau', (-5.4, 3.7, 1.55), 50), ('oto_ben', (0, 9.5, 1.0), 62)] if not CH or q[0] in CH], out, (0, 0, .58), (960, 540) if quick else (1600, 900), 48 if quick else 80)
