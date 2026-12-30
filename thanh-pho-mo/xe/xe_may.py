"""Xe máy mẫu số 1: naked côn tay 155cc tự thiết kế, không theo hãng nào."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chung import *
clear()
out = sys.argv[sys.argv.index('--')+1]; quick = 'nhanh' in sys.argv
PAINT = mat('son', (.015, .075, .30), .5, .27, 1.); PAINT2 = mat('son_den', (.012, .012, .014), 0, .2, 1.)
MATTE = mat('nhua_den', (.02, .02, .022), 0, .5, noise=(400, .1)); FRAME = mat('khung', (.42, .018, .012), .2, .32, .8)
ALU = mat('nhom', (.42, .43, .45), 1, .38, noise=(180, .12)); DARK = mat('may_den', (.05, .05, .055), .85, .42, noise=(180, .15))
CHROME = mat('crom', (.78, .78, .8), 1, .1); GOLD = mat('phuoc_vang', (.72, .42, .09), 1, .24); STEEL = mat('thep', (.5, .5, .52), 1, .28)
TYRE = mat('lop', (.012, .012, .013), 0, .78, noise=(260, .15)); RIM = mat('mam', (.02, .02, .023), .7, .3, .6); GAP = mat('khe', (.002, .002, .002), 0, .9)
SEAT = mat('yen', (.022, .021, .021), 0, .62, noise=(700, .35)); RUB = mat('cao_su', (.015, .015, .015), 0, .8); LED = mat('led', (.86, .93, 1), emit=10)
LENS = mat('kinh_den', (.01, .012, .015), 0, .04, 1.); RED = mat('den_hau', (1, .012, .008), emit=5); AMB = mat('xi_nhan', (1, .28, .02), emit=1.2)
SCR = mat('man_hinh', (.05, .35, .6), emit=.6); EXH = mat('ong_po', (.32, .29, .27), 1, .3); SPR = mat('lo_xo', (.8, .55, .02), .1, .35, .8)
R = .30; F = (.685, R); B = (-.665, R)
hd = Vector((-.422, 0, .906)).normalized()          # trục phuộc
def fk(d, y=0, off=0): p = Vector((F[0], y, F[1]))+hd*d; return Vector((p.x-off*.906, y, p.z-off*.422))

def wheel(cx, w, front):
    old = set(bpy.data.objects); h = w/2; ri = .218
    a = np.linspace(-1, 1, 25); tr = [(R-(1-math.cos(q*1.22))*.052, q*h) for q in a]
    lathe('lop', [(ri, -h*.62), (ri+.014, -h*.80), (R-.052, -h)]+tr[1:-1]+[(R-.052, h), (ri+.014, h*.80), (ri, h*.62)], TYRE, 128)
    for k in range(26):                                # gai lốp
        for s in (-1, 1):
            t0 = 2*math.pi*(k+(.5 if s > 0 else 0))/26; pts = []
            for u in np.linspace(.12, .86, 9): q = s*u; rr = R-(1-math.cos(q*1.22))*.052+.0004; t = t0+u*.17; pts.append((rr*math.cos(t), q*h, rr*math.sin(t)))
            tube('gai', pts, .0024, GAP, radii=[.4, 1, 1, .3], res=2)
    lathe('vanh', [(ri+.005, h*.66), (ri+.003, h*.74), (ri-.008, h*.74), (ri-.016, h*.45), (ri-.030, h*.12), (ri-.030, -h*.12), (ri-.016, -h*.45), (ri-.008, -h*.74), (ri+.003, -h*.74), (ri+.005, -h*.66)], RIM, 128)
    for s in (-1, 1): ring_tube('vien', (0, 0), ri-.004, .0022, FRAME, y=s*h*.745)
    lathe('moay_o', [(0, h*.72), (.022, h*.72), (.03, h*.55), (.044, h*.4), (.044, -h*.4), (.03, -h*.55), (.022, -h*.72), (0, -h*.72)], RIM, 48)
    for k in range(5):
        a0 = 2*math.pi*k/5+math.pi/2
        for q in (-1, 1):
            ss = []
            for rr, da, th, hw in ((.036, .12, .020, .013), (.09, .07, .017, .010), (.14, .13, .013, .009), (.194, .22, .012, .012)):
                t = a0+q*da; c = np.array([math.cos(t), math.sin(t)]); n = np.array([-c[1], c[0]])
                P = lambda e, y: ((c*rr+n*e)[0], y, (c*rr+n*e)[1]); ss.append([P(hw, -th*.6), P(hw, th*.6), P(hw*.5, th), P(-hw*.5, th), P(-hw, th*.6), P(-hw, -th*.6), P(-hw*.5, -th), P(hw*.5, -th)])
            bevel(loft('nan', ss, RIM), .002, 2, 30)
    rd = .142 if front else .112; y = h*.72+.004; sd = 1 if front else -1     # đĩa phanh: trước trái, sau phải
    v = []; f = []; n = 180
    for i in range(n):
        t = 2*math.pi*i/n; w2 = .004*math.cos(10*t)
        for rr, yy in ((rd-.034-w2, y-.002), (rd+w2, y-.002), (rd+w2, y+.002), (rd-.034-w2, y+.002)): v.append((rr*math.cos(t), sd*yy, rr*math.sin(t)))
    f = [(i*4+j, i*4+(j+1) % 4, ((i+1) % n)*4+(j+1) % 4, ((i+1) % n)*4+j) for i in range(n) for j in range(4)]
    fix_normals(mesh('dia', v, f, STEEL, False))
    for k in range(30):
        for d in (.008, .018, .027): t = 2*math.pi*k/30+d*14; rr = rd-d; cyl('lo', (rr*math.cos(t), sd*(y-.0024), rr*math.sin(t)), (rr*math.cos(t), sd*(y+.0024), rr*math.sin(t)), .0026, GAP, 10, 0)
    for k in range(6): t = 2*math.pi*k/6; tube('tai_dia', [(.036*math.cos(t), sd*(y-.004), .036*math.sin(t)), ((rd-.03)*math.cos(t+.25), sd*y, (rd-.03)*math.sin(t+.25))], .005, DARK)
    e = bpy.data.objects.new('banh_truoc' if front else 'banh_sau', None); bpy.context.collection.objects.link(e)
    for o in set(bpy.data.objects)-old-{e}: o.parent = e
    e.location = (cx, 0, R)
wheel(F[0], .11, True); wheel(B[0], .15, False)

# ---- phuộc trước, chắn bùn
for s in (-1, 1):
    y = s*.098
    cyl('ti_phuoc', fk(.02, y), fk(.34, y), .0185, CHROME); cyl('vo_phuoc', fk(.27, y), fk(.66, y), .0265, GOLD, bv=.003); cyl('co_phuoc', fk(.262, y), fk(.285, y), .0295, PAINT2)
    cyl('nap_phuoc', fk(.66, y), fk(.676, y), .021, PAINT2); cyl('de_phuoc', fk(-.03, y), fk(.10, y), .025, DARK, bv=.005); cyl('truc', (F[0], s*.07, R), (F[0], s*.128, R), .013, STEEL)
for d in (.50, .635):
    p = fk(d, 0, .018); o = box('cang_ba', p, (.075, .262, .028), DARK, .008); o.rotation_euler = (0, -.436, 0)
cyl('co_lai', fk(.47, 0, .038), fk(.65, 0, .038), .032, FRAME)
o = bevel(loft('kep_truoc', [[(F[0]-.16+dx, y, R+.02+dz) for dx, dz in ((0, .0), (.055, -.01), (.075, .05), (.06, .105), (.01, .11), (-.015, .05))] for y in (.052, .062, .088, .094)], GOLD), .005, 2)
tube('day_phanh', [(F[0]-.12, .09, R+.13), (F[0]-.17, .11, .56), (.47, .13, .78), (.40, .16, .98), (.37, .24, 1.03)], .0042, RUB, smooth=True)
G = []
for t in np.linspace(math.radians(34), math.radians(154), 9):
    c, s_ = math.cos(t), math.sin(t); e = 1 if .5 < t < 2.4 else .8
    G.append([(F[0]+c*r_, y*e, R+s_*r_) for r_, y in ((R+.024, 0), (R+.023, .03), (R+.016, .054), (R-.006, .067), (R-.032, .070))])
net('chan_bun', G, PAINT2, thick=.003)
for s in (-1, 1): tube('gia_chan_bun', [fk(.25, s*.082), (F[0]-.05, s*.074, R+.30)], .009, PAINT2)

# ---- bình xăng, ốp, yên, đuôi
def sec(x, zt, zb, w, k=.55, tuck=1.): h = zt-zb; return [(x, 0, zt), (x, w*.45, zt-.003), (x, w*.86, zt-.12*h), (x, w, zt-.34*h), (x, w*.97, zt-k*h), (x, w*.80*tuck, zb+.13*h), (x, w*.62*tuck, zb)]
T = [sec(.405, .90, .80, .015), sec(.40, .945, .79, .075), sec(.34, .995, .775, .135), sec(.24, 1.018, .765, .168), sec(.12, 1.005, .755, .160, .5), sec(.0, .955, .75, .120, .5, .95), sec(-.09, .885, .745, .098, .5, .95), sec(-.13, .845, .745, .085)]
tank = net('binh_xang', T, PAINT, 110, 70); TS = Surf(tank)
cyl('nap_binh', TS.hit('+z', .20, 0)[0]+Vector((0, 0, -.006)), TS.hit('+z', .20, 0)[0]+Vector((.0, 0, .009)), .040, PAINT2, 64, .003); cyl('nap_binh2', TS.hit('+z', .20, 0)[0], TS.hit('+z', .20, 0)[0]+Vector((0, 0, .012)), .026, STEEL, 64, .002)
for sd, ax in ((1, '+y'), (-1, '-y')):
    TS.patch('op_goi', ax, [(.13, .955), (.03, .915), (-.06, .845), (-.02, .80), (.12, .80), (.18, .86)], MATTE, .0025, .006, .03)
    TS.line('soc', ax, [(.37, .895), (.24, .925), (.15, .965)], PAINT2, .0055, off=-.002)
    P = [[(.50, .150, .865), (.52, .178, .80), (.475, .188, .735), (.40, .170, .66)], [(.40, .160, .905), (.41, .196, .82), (.37, .200, .74), (.33, .178, .635)], [(.26, .165, .90), (.26, .186, .82), (.25, .188, .75), (.24, .172, .665)], [(.13, .150, .845), (.12, .163, .80), (.12, .164, .765), (.12, .155, .725)], [(.03, .118, .80), (.02, .124, .785), (.02, .124, .772), (.02, .118, .757)]]
    net('yem', [[(a, sd*b, c) for a, b, c in r] for r in P], PAINT, 60, 34, False, .006)
    tube('vien_yem', [(.505, sd*.185, .795), (.44, sd*.196, .80), (.33, sd*.199, .795), (.20, sd*.182, .79)], .0035, PAINT2, smooth=True)
    P = [[(.36, .165, .67), (.34, .172, .62), (.28, .165, .57)], [(.24, .165, .69), (.22, .166, .64), (.19, .158, .60)], [(.10, .150, .73), (.08, .150, .69), (.06, .145, .655)]]
    net('yem_duoi', [[(a, sd*b, c) for a, b, c in r] for r in P], MATTE, 40, 24, False, .005)
    cyl('xi_nhan_can', (.49, sd*.15, .80), (.50, sd*.235, .805), .007, RUB); ellipsoid('xi_nhan', (.503, sd*.262, .806), (.017, .034, .012), PAINT2, 3); ellipsoid('xi_nhan2', (.509, sd*.262, .806), (.014, .031, .009), AMB, 3)
S_ = [sec(-.06, .865, .80, .06), sec(-.09, .868, .785, .095), sec(-.20, .838, .765, .125), sec(-.32, .836, .765, .140), sec(-.40, .858, .775, .132), sec(-.45, .902, .80, .122), sec(-.56, .918, .835, .112), sec(-.70, .935, .875, .085), sec(-.76, .938, .895, .05), sec(-.775, .932, .905, .015)]
yen = net('yen', S_, SEAT, 110, 60); YS = Surf(yen)
for s in (-1, 1): YS.line('chi_yen', '+z', [(-.12, s*.066), (-.25, s*.094), (-.37, s*.098), (-.46, s*.09), (-.60, s*.076), (-.72, s*.05)], FRAME, .0016, off=.0004)
D_ = [sec(-.10, .785, .70, .085), sec(-.13, .79, .685, .118), sec(-.27, .775, .69, .140), sec(-.42, .80, .725, .138), sec(-.58, .855, .785, .118), sec(-.74, .905, .845, .088), sec(-.84, .935, .89, .055), sec(-.87, .94, .905, .02)]
duoi = net('duoi', D_, PAINT, 100, 56); DS = Surf(duoi)
for sd, ax in ((1, '+y'), (-1, '-y')):
    DS.patch('op_suon', ax, [(-.13, .765), (-.36, .765), (-.40, .745), (-.26, .705), (-.14, .705)], MATTE, .003, .006, .015)
    DS.line('soc_duoi', ax, [(-.44, .775), (-.60, .83), (-.74, .882)], PAINT2, .004, off=-.001)
    tube('tay_dat', [(-.50, sd*.112, .86), (-.60, sd*.140, .895), (-.74, sd*.118, .94), (-.80, sd*.06, .955)], .010, PAINT2, smooth=True)
    cyl('xi_nhan_can', (-.885, sd*.02, .800), (-.90, sd*.115, .800), .0065, RUB); ellipsoid('xi_nhan', (-.903, sd*.14, .800), (.016, .032, .011), PAINT2, 3); ellipsoid('xi_nhan2', (-.909, sd*.14, .800), (.013, .029, .0085), AMB, 3)
tube('tay_dat_sau', [(-.80, .06, .955), (-.815, 0, .958), (-.80, -.06, .955)], .010, PAINT2, smooth=True)
ellipsoid('den_hau', (-.855, 0, .905), (.022, .058, .017), LENS, 3, (0, .2, 0)); tube('den_hau_led', [(-.862, .046, .907), (-.880, .03, .908), (-.882, -.03, .908), (-.862, -.046, .907)], .005, RED, smooth=True)
net('chan_bun_sau', [[(x, y, z-abs(y)*.25) for y in (0, .03, .058, .066)] for x, z in ((-.70, .862), (-.78, .868), (-.87, .835), (-.94, .73), (-.985, .60), (-1.005, .54))], MATTE, 40, 24, thick=.004)
plate((-.984, 0, .665), (math.radians(68), 0, -math.pi/2), '14-B1\n2AM.01', .19, .14)

# ---- đầu đèn, đồng hồ, ghi đông
H = [[(.595+dx, y, .855+z*.9) for y, z in ((0, .078*k), (.05*k, .076*k), (.092*k, .045*k), (.098*k, -.005), (.075*k, -.055*k), (.03*k, -.088*k), (0, -.092*k))] for dx, k in ((-.13, .55), (-.10, .85), (-.05, 1.05), (.0, 1.03), (.028, .93), (.036, .80))]
dau = net('mat_na', H, PAINT2, 50, 50)
net('kinh_den', [[(.621+.018*(1-k*k), y*k, .855+z*.9*k) for y, z in ((0, .066), (.044, .064), (.078, .038), (.083, -.005), (.064, -.047), (.026, -.075), (0, -.079))] for k in (1., .7, .35, .02)], LENS, 30, 40)
for s in (-1, 1): tube('led_may', [(.636, s*.012, .868), (.632, s*.045, .876), (.622, s*.074, .892)], .0045, LED, smooth=True)
for z in (.838, .806): cyl('thau_kinh', (.625, 0, z), (.6405, 0, z), .0135 if z > .82 else .011, CHROME); ellipsoid('bong', (.640, 0, z), (.005, .0105, .0105) if z > .82 else (.004, .008, .008), LED)
net('kinh_gio', [[(x, y, z) for y in (0, .035, .07, .085)] for x, z in ((.60, .925), (.565, .965), (.52, 1.005))], LENS, 20, 20, thick=.003)
o = box('dong_ho', (.475, 0, 1.0), (.018, .135, .078), PAINT2, .008, (0, -.75, 0)); o = box('man_hinh', (.468, 0, 1.0085), (.004, .115, .060), SCR, .003, (0, -.75, 0))
top_ = fk(.665, 0, .018)
tube('ghi_dong', [(top_.x-.27, .375, top_.z+.095), (top_.x-.20, .30, top_.z+.10), (top_.x-.06, .20, top_.z+.085), (top_.x, .10, top_.z+.045), (top_.x, 0, top_.z+.045), (top_.x, -.10, top_.z+.045), (top_.x-.06, -.20, top_.z+.085), (top_.x-.20, -.30, top_.z+.10), (top_.x-.27, -.375, top_.z+.095)], .011, PAINT2, smooth=True)
for s in (-1, 1):
    box('kep_ghi', (top_.x, s*.04, top_.z+.022), (.036, .022, .055), DARK, .005)
    a = Vector((top_.x-.135, s*.250, top_.z+.098)); b = Vector((top_.x-.265, s*.372, top_.z+.0955)); d = (b-a).normalized()
    cyl('tay_nam', a, b, .0165, RUB, bv=.004); cyl('bit', b, b+d*.022, .0165, STEEL, bv=.004); cyl('cum_cong_tac', a-d*.045, a-d*.002, .021, PAINT2, bv=.006)
    for q in np.linspace(.1, .9, 11): p = a.lerp(b, q); cyl('van', p-d*.002, p+d*.002, .0178, RUB, 32, .0005)
    n = Vector((d.y*s, -d.x*s, 0)); n = n if n.x > 0 else -n
    tube('tay_phanh', [a-d*.03+n*.028, a+d*.02+n*.055, a+d*.09+n*.055, a+d*.155+n*.046], .0052, STEEL, smooth=True); ellipsoid('dau_tay', a+d*.155+n*.046, (.0075,)*3, STEEL)
    m0 = a-d*.055; m1 = m0+Vector((.03, s*.075, .14)); tube('can_guong', [m0, m0+Vector((.015, s*.02, .07)), m1], .0055, PAINT2, smooth=True)
    ellipsoid('guong', m1+Vector((0, s*.028, .018)), (.013, .062, .036), PAINT2, 3, (0, -.12, s*.10)); ellipsoid('mat_guong', m1+Vector((-.0065, s*.028, .018)), (.009, .056, .031), CHROME, 3, (0, -.12, s*.10))
cyl('binh_dau', (top_.x-.03, -.17, top_.z+.10), (top_.x-.025, -.17, top_.z+.145), .020, LENS, bv=.004)

box('gia_dong_ho', (.455, 0, .955), (.05, .05, .05), PAINT2, .008, (0, -.75, 0))
# ---- khung sườn mắt cáo, gắp, giảm xóc
pv = Vector((-.20, 0, .42))
for s in (-1, 1):
    h1 = fk(.62, s*.03, .045); h2 = fk(.49, s*.03, .045); t = lambda *p: tube('khung', [Vector(q) for q in p], .0135, FRAME, smooth=len(p) > 2)
    A = [Vector(q) for q in ((.22, s*.118, .765), (.02, s*.126, .665), (-.15, s*.118, .555))]; C = [Vector(q) for q in ((.24, s*.108, .625), (.08, s*.118, .565))]
    t(h1, A[0], A[1], A[2], (-.20, s*.105, .43)); t(h2, C[0], C[1], (-.16, s*.110, .47)); t(h2+Vector((-.01, 0, .02)), A[0]); t(A[0], C[0]); t(C[0], A[1]); t(A[1], C[1])
    t((-.06, s*.120, .60), (-.32, s*.115, .71), (-.60, s*.085, .80)); t((-.17, s*.112, .52), (-.44, s*.10, .735))
    bevel(loft('tam_gap', [[(x, y, z) for x, z in ((-.16, .52), (-.23, .50), (-.255, .40), (-.23, .335), (-.15, .34), (-.13, .43))] for y in (s*.098, s*.122)], DARK), .006, 3)
    cyl('truc_gap', (pv.x, s*.12, pv.z), (pv.x, s*.132, pv.z), .017, STEEL, 6)
    ss = [[(x, s*(y+dy), z+dz) for dy, dz in ((-.013, -h), (.013, -h), (.013, h), (-.013, h))] for x, y, z, h in ((-.18, .082, .42, .030), (-.33, .088, .405, .032), (-.52, .104, .345, .024), (-.70, .106, .30, .021))]
    bevel(loft('gap', ss, ALU), .006, 3, 30); cyl('truc_sau', (B[0], s*.10, R), (B[0], s*.134, R), .012, STEEL, 6); box('tang_sen', (B[0]-.03, s*.121, R), (.05, .006, .03), STEEL, .002)
    box('gac', (-.10, s*.185, .335), (.030, .095, .018), RUB, .004); tube('gac_can', [(-.16, s*.115, .40), (-.11, s*.135, .335), (-.10, s*.15, .335)], .009, ALU)
    tube('gac_sau_can', [(-.33, s*.108, .66), (-.40, s*.135, .50), (-.42, s*.145, .47)], .008, DARK, smooth=True); box('gac_sau', (-.42, s*.185, .47), (.026, .080, .016), RUB, .004)
tube('noi_gap', [(-.30, .085, .41), (-.30, -.085, .41)], .022, ALU)
a = Vector((-.30, 0, .43)); b = Vector((-.17, 0, .68)); cyl('giam_xoc', a, b, .017, STEEL); d = b-a; q = d.to_track_quat('Z', 'Y')
tube('lo_xo', [a+q @ Vector((.031*math.cos(t), .031*math.sin(t), d.length*(.16+.66*t/(14*math.pi)))) for t in np.linspace(0, 14*math.pi, 260)], .0055, SPR)

# ---- máy
def shell(name, P, ys, m, r=.02, bv=.008):
    P = rounded(P, r, 6); c = P.mean(0); return bevel(loft(name, [[(c[0]+(x-c[0])*k, y, c[1]+(z-c[1])*k) for x, z in P] for y, k in ys], m), bv*.4, 3, 40)
shell('cac_te', [(.21, .44), (.20, .30), (.13, .245), (-.12, .245), (-.20, .33), (-.18, .47), (-.06, .52), (.10, .51)], [(-.098, .94), (-.09, 1), (.09, 1), (.098, .94)], DARK, .04)
shell('lop_con', [(.13, .465), (.17, .37), (.12, .265), (0, .255), (-.07, .32), (-.07, .42), (0, .475)], [(-.09, 1), (-.128, 1), (-.142, .90)], ALU, .045); shell('vo_dien', [(.18, .42), (.17, .31), (.09, .27), (.0, .31), (.0, .42), (.09, .465)], [(.09, 1), (.122, 1), (.134, .88)], ALU, .045)
lathe('nap_con', [(.0, -.152), (.050, -.152), (.058, -.147), (.062, -.138)], DARK, 72, (.045, 0, .365)); lathe('nap_dien', [(.0, .142), (.036, .142), (.043, .138), (.046, .13)], DARK, 72, (.09, 0, .365))
for cx, cz, r_, y in ((.045, .365, .082, -.139), (.09, .365, .068, .131)):
    for k in range(7): t = 2*math.pi*k/7+.3; cyl('oc', (cx+r_*math.cos(t), y, cz+r_*math.sin(t)*.95), (cx+r_*math.cos(t), y+math.copysign(.008, y), cz+r_*math.sin(t)*.95), .0055, STEEL, 6, .0006)
ax = Vector((.42, 0, .907)).normalized(); o0 = Vector((.115, 0, .49)); rq = Vector((0, 0, 1)).rotation_difference(ax)
def cylbox(d, th, sx, sy, m, bv=.004):
    o = box('xi_lanh', o0+ax*d, (sx, sy, th), m, bv); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = rq; return o
cylbox(.055, .13, .105, .118, DARK, .01)
for k in range(9): cylbox(.006+k*.0135, .0045, .150-.002*(k % 2), .162, DARK, .0015)
cylbox(.158, .070, .135, .155, ALU, .012); cylbox(.205, .035, .105, .140, DARK, .012)
for s in (-1, 1): lathe('nap_cam', [(.0, s*.088), (.027, s*.088), (.033, s*.082), (.035, s*.07)], ALU, 48, tuple(o0+ax*.165))
tube('hong_xang', [o0+ax*.17+Vector((-.05, 0, 0)), (.06, 0, .68), (-.02, 0, .69)], .024, RUB, smooth=True); box('loc_gio', (-.10, 0, .66), (.16, .17, .11), MATTE, .02)
g = Vector((.355, 0, .575)); o = box('ket_nuoc', g, (.026, .225, .19), DARK, .004, (0, -.32, 0))
for k in range(17): o = box('la_ket', g+Vector((.012, 0, 0))+Vector((math.sin(.32)*-1, 0, math.cos(.32)))*(-.08+k*.01), (.008, .20, .0022), ALU, 0, (0, -.32, 0))
for s in (-1, 1): o = box('binh_ket', g+Vector((.002, s*.118, 0)), (.034, .024, .20), PAINT2, .008, (0, -.32, 0))
shell('op_gam', [(.26, .36), (.24, .27), (.12, .205), (-.12, .205), (-.16, .235), (.10, .25), (.20, .30)], [(-.10, .96), (-.095, 1), (.095, 1), (.10, .96)], PAINT, .012)

# ---- ống xả (bên phải)
ex = o0+ax*.15+Vector((.065, 0, 0))
tube('co_po', [ex, ex+Vector((.055, -.01, -.02)), (.325, -.045, .44), (.27, -.075, .29), (.13, -.125, .205), (-.05, -.135, .205), (-.20, -.140, .225), (-.29, -.152, .265)], .0185, EXH, smooth=True)
mu = [(-.27, .255, .020, .020), (-.31, .27, .040, .034), (-.36, .29, .058, .045), (-.55, .375, .064, .048), (-.66, .425, .060, .044), (-.685, .436, .044, .034)]
o = loft('po', [[(x+(-.38*b_*math.sin(t)), -.178+a_*math.cos(t)*.95, z+b_*math.sin(t)) for t in np.linspace(0, 2*math.pi, 48, False)] for x, z, b_, a_ in mu], PAINT2); bevel(o, .003, 3, 20)
net('op_nhiet', [[(x-.38*.064*math.sin(t), -.178-.054*math.cos(t), z+.071*math.sin(t)) for t in (-.55, -.2, .2, .6, .9)] for x, z in ((-.38, .30), (-.46, .335), (-.56, .378), (-.62, .405))], ALU, 40, 24, False, .003)
cyl('mieng_po', (-.675, -.178, .432), (-.705, -.178, .4455), .024, STEEL, 40, .003); cyl('mieng_po2', (-.69, -.178, .4387), (-.7056, -.178, .4458), .019, GAP, 40, 0)

# ---- nhông sên dĩa (bên trái)
yc = .088
def gear(cx, cz, r_, n, m):
    v = []; k = n*4
    for y in (yc-.003, yc+.003): v += [(cx+(r_+(.004 if i % 4 in (1, 2) else -.003))*math.cos(2*math.pi*i/k), y, cz+(r_+(.004 if i % 4 in (1, 2) else -.003))*math.sin(2*math.pi*i/k)) for i in range(k)]
    mesh('dia_sen', v, [(i, (i+1) % k, k+(i+1) % k, k+i) for i in range(k)]+[tuple(range(k))[::-1], tuple(range(k, 2*k))], m, False)
gear(B[0], R, .088, 42, STEEL); gear(-.125, .40, .033, 15, STEEL); lathe('tam_dia', [(.02, yc+.004), (.066, yc+.004), (.066, yc+.007), (.02, yc+.007)], DARK, 60, (B[0], 0, R), True)
P1 = Vector((B[0], 0, R)); P2 = Vector((-.125, 0, .40)); an = math.atan2(P2.z-P1.z, P2.x-P1.x); de = math.asin((.088-.033)/(P2-P1).length); lp = []
for t in np.linspace(an+math.pi/2-de+0, an+math.pi*1.5+de, 40): lp.append((P1.x+.088*math.cos(t), P1.z+.088*math.sin(t)))
for t in np.linspace(an-math.pi/2+de, an+math.pi/2-de, 16): lp.append((P2.x+.033*math.cos(t), P2.z+.033*math.sin(t)))
lp = densify(np.array(lp), .0005); L_ = np.r_[0, np.cumsum(np.hypot(*np.diff(lp, axis=0).T))]; nl = int(L_[-1]/.0127)
for k in range(nl):
    q0, q1 = [np.array([np.interp(((k+e) % nl)*L_[-1]/nl, L_, lp[:, j]) for j in (0, 1)]) for e in (0, 1)]
    c = (q0+q1)/2; t = math.atan2(*(q1-q0)[::-1]); y = .0055 if k % 2 else .0035
    for s in (-1, 1): box('mat_sen', (c[0], yc+s*y, c[1]), (.0165, .0014, .0085), STEEL, .0006, (0, -t, 0), 1)
net('chan_sen', [[(x, y, z) for y, z in ((.072, z0+.012), (.100, z0+.012), (.106, z0+.0), (.106, z0-.022))] for x, z0 in ((-.22, .455), (-.45, .44), (-.66, .412), (-.74, .392))], MATTE, 30, 20, False, .003)
tube('chong_nghieng', [(-.09, .125, .27), (-.13, .17, .15), (-.17, .215, .03)], .009, DARK, smooth=True); box('de_chong', (-.175, .222, .014), (.055, .035, .008), DARK, .003)
tube('can_so', [(-.03, .135, .33), (.02, .150, .31), (.05, .155, .325)], .0055, STEEL, smooth=True); cyl('dau_so', (.05, .14, .325), (.05, .185, .325), .0085, RUB)
tube('phanh_chan', [(-.13, -.145, .35), (-.02, -.175, .30), (.045, -.18, .325)], .0055, STEEL, smooth=True); box('ban_dap', (.05, -.185, .328), (.03, .035, .008), STEEL, .003)
bevel(loft('kep_sau', [[(B[0]+.05+dx, y, R+.075+dz) for dx, dz in ((0, 0), (.05, -.03), (.075, .0), (.05, .05), (.01, .05))] for y in (-.045, -.082)], DARK), .004, 2)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'xe_may_01.blend'))
studio([('xemay_truoc', (2.7, 2.1, 1.05), 52), ('xemay_ben', (-.02, -4.4, .75), 62), ('xemay_sau', (-2.6, -2.2, 1.15), 52)], out, (-.02, 0, .55), (960, 540) if quick else (1920, 1080), 48 if quick else 128, .55)
