"""Hàm dùng chung để dựng xe bằng Blender (chạy ở chế độ nền). Đơn vị: mét. +X là đầu xe, +Z là lên."""
import bpy, math, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, color, metal=0., rough=.5, coat=0., emit=0., trans=0., noise=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = .03
    b.inputs['Transmission Weight'].default_value = trans
    if emit:
        b.inputs['Emission Color'].default_value = (*color, 1)
        b.inputs['Emission Strength'].default_value = emit
    if noise:
        t = m.node_tree; n = t.nodes.new('ShaderNodeTexNoise'); bp = t.nodes.new('ShaderNodeBump')
        n.inputs['Scale'].default_value = noise[0]; bp.inputs['Strength'].default_value = noise[1]
        bp.inputs['Distance'].default_value = .002
        t.links.new(n.outputs[0], bp.inputs['Height']); t.links.new(bp.outputs[0], b.inputs['Normal'])
    return m

def mesh(name, v, f, m, smooth=True, parent=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f])
    me.validate(); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    if m: me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth', [True]*len(me.polygons))
    if parent: o.parent = parent
    return o

def apply(o):
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear(); o.data = me

def fix_normals(o):
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free()

def bevel(o, w=.004, seg=3, angle=35):
    m = o.modifiers.new('b', 'BEVEL'); m.width = w; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(angle)
    m.harden_normals = True; return o

def bspline(P, n):
    """B-spline bậc 3 đi qua hai đầu; P: (k,2|3)"""
    P = np.asarray(P, float); P = np.vstack([2*P[0]-P[1], P, 2*P[-1]-P[-2]])
    k = len(P)-3; t = np.linspace(0, k-1e-9, n); i = t.astype(int); u = (t-i)[:, None]
    return ((1-u)**3*P[i]+(3*u**3-6*u**2+4)*P[i+1]+(-3*u**3+3*u**2+3*u+1)*P[i+2]+u**3*P[i+3])/6

def curve1(xs, ys, x, s=.06):
    """nội suy rồi làm mượt bằng Gauss, s tính bằng mét"""
    g = np.linspace(-3*s, 3*s, 41); w = np.exp(-(g/s)**2/2); w /= w.sum()
    o = np.argsort(xs); X = np.asarray(xs)[o]; Y = np.asarray(ys)[o]
    return sum(wi*np.interp(np.asarray(x)+gi, X, Y) for gi, wi in zip(g, w))

def rounded(pts, r=.02, n=6):
    P = [np.array(p, float) for p in pts]; out = []
    for i, p in enumerate(P):
        a = P[i-1]-p; b = P[(i+1) % len(P)]-p; la = np.linalg.norm(a); lb = np.linalg.norm(b)
        ra = min(r, la*.45); rb = min(r, lb*.45); A = p+a/la*ra; B = p+b/lb*rb
        for t in np.linspace(0, 1, n): out.append((1-t)**2*A+2*t*(1-t)*p+t*t*B)
    return np.array(out)

def densify(P, d=.015, closed=True):
    out = []; n = len(P)
    for i in range(n if closed else n-1):
        a = P[i]; b = P[(i+1) % n]; k = max(1, int(np.linalg.norm(b-a)/d))
        out += [a+(b-a)*j/k for j in range(k)]
    if not closed: out.append(P[-1])
    return np.array(out)

class Surf:
    """Bắn tia lên bề mặt để dán đèn, kính, khe cửa đúng theo độ cong thân xe"""
    def __init__(s, *objs):
        V = []; F = []
        for o in objs:
            k = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]; F += [[k+i for i in p.vertices] for p in o.data.polygons]
        s.t = BVHTree.FromPolygons(V, F)
    def hit(s, axis, a, b):
        return s._hit(axis, a, b) or s._hit(axis, a+3e-5, b+2e-5) or s._hit(axis, a-3e-5, b-2e-5)
    def _hit(s, axis, a, b):
        far = 6
        org, d = {'+y': ((a, far, b), (0, -1, 0)), '-y': ((a, -far, b), (0, 1, 0)), '+x': ((far, a, b), (-1, 0, 0)),
                  '-x': ((-far, a, b), (1, 0, 0)), '+z': ((a, b, far), (0, 0, -1))}[axis]
        p, n, _, _ = s.t.ray_cast(Vector(org), Vector(d))
        if p is None: return None
        if n.dot(Vector(d)) > 0: n = -n
        return p, n
    def patch(s, name, axis, outline, m, off=.002, thick=.012, r=.02, grid=.02, rim=0):
        P = densify(rounded(outline, r)); lo = P.min(0); hi = P.max(0); N = len(P)
        pts = [Vector(p) for p in P]
        def inside(q):
            c = False
            for i in range(N):
                x1, y1 = P[i]; x2, y2 = P[i-1]
                if (y1 > q[1]) != (y2 > q[1]) and q[0] < (x2-x1)*(q[1]-y1)/(y2-y1)+x1: c = not c
            return c
        for x in np.arange(lo[0]+grid/2, hi[0], grid):
            for y in np.arange(lo[1]+grid/2, hi[1], grid):
                if inside((x, y)) and np.min(np.hypot(P[:, 0]-x, P[:, 1]-y)) > grid*.45: pts.append(Vector((x, y)))
        vs, _, fs, *_ = delaunay_2d_cdt(pts, [(i, (i+1) % N) for i in range(N)], [], 1, 1e-6)
        v = []; bad = set()
        for i, q in enumerate(vs):
            h = s.hit(axis, q[0], q[1])
            if h is None: bad.add(i); v.append((0, 0, 0))
            else: v.append(h[0]+h[1]*off)
        o = mesh(name, v, [f for f in fs if not bad & set(f)], m); 
        if bad: print('patch hụt', name, len(bad))
        sg = 1
        q = o.data.polygons[len(o.data.polygons)//2]; h = s.hit(axis, *[(q.center.x, q.center.z), (q.center.y, q.center.z), (q.center.x, q.center.y)][0 if axis[1] == 'y' else 1 if axis[1] == 'x' else 2])
        if h and q.normal.dot(h[1]) < 0: o.data.flip_normals()
        if thick:
            a = o.modifiers.new('s', 'SOLIDIFY'); a.thickness = thick; a.offset = -1
            bevel(o, min(.0025, thick*.2), 2, 50)
        return o
    def line(s, name, axis, P, m, r=.003, closed=False, off=0., rr=.03):
        P = np.array(P, float)
        P = densify(rounded(P, rr), .012) if closed else densify(P, .012, False)
        pts = []
        for a, b in P:
            h = s.hit(axis, a, b)
            if h: pts.append(h[0]+h[1]*off)
        return tube(name, pts, r, m, closed)

def tube(name, pts, r, m, closed=False, smooth=False, res=4, radii=None):
    if smooth: pts = bspline(pts, 14*len(pts))
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = res; c.use_fill_caps = True
    sp = c.splines.new('POLY'); sp.points.add(len(pts)-1)
    for i, (q, p) in enumerate(zip(sp.points, pts)):
        q.co = (*p, 1)
        if radii is not None: q.radius = float(np.interp(i/(len(pts)-1), np.linspace(0, 1, len(radii)), radii))
    sp.use_cyclic_u = closed; sp.use_smooth = True
    o = bpy.data.objects.new(name, c); bpy.context.collection.objects.link(o); c.materials.append(m); return o

def lathe(name, prof, m, n=96, loc=(0, 0, 0), closed=False):
    """xoay biên dạng (r, y) quanh trục Y"""
    prof = np.array(prof, float); k = len(prof); v = []; f = []
    for i in range(n):
        a = 2*math.pi*i/n
        v += [(p[0]*math.cos(a)+loc[0], p[1]+loc[1], p[0]*math.sin(a)+loc[2]) for p in prof]
    for i in range(n):
        for j in range(k if closed else k-1):
            f.append((i*k+j, i*k+(j+1) % k, ((i+1) % n)*k+(j+1) % k, ((i+1) % n)*k+j))
    o = mesh(name, v, f, m); fix_normals(o)
    e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(38); return o

def box(name, loc, size, m, bv=.004, rot=(0, 0, 0), seg=3):
    v = [(x*size[0]/2, y*size[1]/2, z*size[2]/2) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    o = mesh(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m)
    o.location = loc; o.rotation_euler = rot
    return bevel(o, bv, seg) if bv else o

def cyl(name, a, b, r, m, n=40, bv=.002, r2=None):
    a = Vector(a); b = Vector(b); d = b-a; q = d.to_track_quat('Z', 'Y'); v = []; r2 = r if r2 is None else r2
    for z, rr in ((0, r), (d.length, r2)):
        v += [(rr*math.cos(2*math.pi*i/n), rr*math.sin(2*math.pi*i/n), z) for i in range(n)]
    f = [(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)]+[tuple(range(n))[::-1], tuple(range(n, 2*n))]
    o = mesh(name, v, f, m); o.location = a; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = q
    return bevel(o, bv, 2) if bv else o

def ellipsoid(name, loc, s, m, p=2., rot=(0, 0, 0), n=48):
    """khối bầu; p>2 thì vuông hơn"""
    sg = lambda c: np.sign(c)*abs(c)**(2/p); v = []; f = []; k = n//2
    for i in range(k+1):
        a = -math.pi/2+math.pi*i/k
        for j in range(n):
            b = 2*math.pi*j/n
            v.append((s[0]*sg(math.cos(a))*sg(math.cos(b)), s[1]*sg(math.cos(a))*sg(math.sin(b)), s[2]*sg(math.sin(a))))
    for i in range(k):
        for j in range(n): f.append((i*n+j, i*n+(j+1) % n, (i+1)*n+(j+1) % n, (i+1)*n+j))
    o = mesh(name, v, f, m); fix_normals(o); o.location = loc; o.rotation_euler = rot; return o

def loft(name, secs, m, closed=True, caps=True):
    k = len(secs[0]); v = [p for s in secs for p in s]; f = []
    for i in range(len(secs)-1):
        for j in range(k if closed else k-1): f.append((i*k+j, i*k+(j+1) % k, (i+1)*k+(j+1) % k, (i+1)*k+j))
    if caps and closed: f += [tuple(range(k))[::-1], tuple(range(len(v)-k, len(v)))]
    o = mesh(name, v, f, m); fix_normals(o); return o

def cut(o, *tools):
    for t in tools:
        b = o.modifiers.new('c', 'BOOLEAN'); b.object = t; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'
    bpy.context.view_layer.update(); apply(o)
    for t in tools: bpy.data.objects.remove(t)

def plate(loc, rot, text, w=.33, h=.11):
    white = mat('bien_so', (.8, .8, .78), rough=.35); blk = mat('chu_bien', (.01, .01, .01))
    e = bpy.data.objects.new('bien', None); bpy.context.collection.objects.link(e)
    b = box('bien_so', (0, 0, 0), (w, h, .006), white, .002); b.parent = e
    lines = text.split('\n'); c = bpy.data.curves.new('chu', 'FONT'); c.body = text; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.size = h*.72/len(lines); c.extrude = .0008
    t = bpy.data.objects.new('chu', c); bpy.context.collection.objects.link(t); c.materials.append(blk); t.location = (0, 0, .004); t.parent = e
    e.location = loc; e.rotation_euler = rot; return e

def studio(shots, out, focus, res=(1600, 900), samples=160, k=1.):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'
    pf = bpy.context.preferences.addons['cycles'].preferences; pf.compute_device_type = 'CUDA'; pf.get_devices()
    for d in pf.devices: d.use = d.type == 'CUDA'
    sc.cycles.device = 'GPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    try: sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception as e: print(e)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.05, .06, .075, 1); bg.inputs[1].default_value = .6
    fl = mat('san', (.05, .052, .058), rough=.28, noise=(60, .12))
    # phông nền cong liền sàn, không lộ đường chân trời
    pr = [(0, 0)]+[(q*k, 0) for q in range(1, 14)]+[(13*k+5*k*math.sin(t), 5*k-5*k*math.cos(t)) for t in np.linspace(.1, math.pi/2, 16)]+[(18*k, 14*k)]
    v = [(r*math.cos(q), r*math.sin(q), z) for q in np.linspace(0, 2*math.pi, 96, False) for r, z in pr[1:]]+[(0, 0, 0)]; n = len(pr)-1
    f = [(i*n+j, i*n+j+1, ((i+1) % 96)*n+j+1, ((i+1) % 96)*n+j) for i in range(96) for j in range(n-1)]+[(len(v)-1, i*n, ((i+1) % 96)*n) for i in range(96)]
    mesh('san', v, f, fl)
    def area(loc, sx, sy, e, col=(1, 1, 1)):
        l = bpy.data.lights.new('l', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx*k; l.size_y = sy*k; l.energy = e*k*k; l.color = col
        o = bpy.data.objects.new('l', l); bpy.context.collection.objects.link(o); o.location = Vector(loc)*k
        o.rotation_euler = (Vector(focus)-o.location).to_track_quat('-Z', 'Y').to_euler(); return o
    area((0, 0, 5), 6.5, 1.6, 420); area((1, 6, 2.6), 6, 1.0, 330, (1, .93, .85)); area((1, -6, 2.6), 6, 1.0, 330, (.85, .92, 1))
    area((7, 1.5, 2.2), 1.2, 3.5, 260); area((-7, -1.5, 2.4), 1.2, 3.5, 260)
    for n, loc, lens in shots:
        c = bpy.data.cameras.new(n); c.lens = lens; o = bpy.data.objects.new(n, c); bpy.context.collection.objects.link(o); o.location = loc
        o.rotation_euler = (Vector(focus)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.camera = o
        sc.render.filepath = f'{out}/{n}.png'; bpy.ops.render.render(write_still=True)

def net(name, ctrl, m, nu=70, nv=44, mirror=True, thick=0):
    """mặt cong từ lưới điểm điều khiển [lát][điểm]=(x,y,z); mirror: đối xứng qua y=0"""
    C = np.array(ctrl, float); A = np.array([bspline(C[:, j], nu) for j in range(C.shape[1])]).transpose(1, 0, 2)
    S = np.array([bspline(r, nv) for r in A]); v = S.reshape(-1, 3).tolist(); f = [(i*nv+j, (i+1)*nv+j, (i+1)*nv+j+1, i*nv+j+1) for i in range(nu-1) for j in range(nv-1)]
    if mirror:
        n = len(v); v += [(p[0], -p[1], p[2]) for p in v]; f += [tuple(n+q for q in g[::-1]) for g in f]
    o = mesh(name, v, f, m); fix_normals(o)
    if thick:
        a = o.modifiers.new('s', 'SOLIDIFY'); a.thickness = thick; a.offset = -1; bevel(o, thick*.3, 2, 50)
    return o

def ring_tube(name, c, r0, r, m, a0=0, a1=2*math.pi, y=0, n=60):
    full = abs(a1-a0-2*math.pi) < 1e-6
    return tube(name, [(c[0]+r0*math.cos(a), y, c[1]+r0*math.sin(a)) for a in np.linspace(a0, a1, n, not full)], r, m, full)
