"""Dựng khẩu Vandal gốc bằng Blender và xuất ra .glb cho game.

Chạy (một trong hai cách):
    blender -b -P vandal.py -- <thu_muc_ra> [cỡ_ảnh]
    python vandal.py <thu_muc_ra> [cỡ_ảnh]          # cần: pip install bpy

Ra: vandal.glb (đưa vào public/models/) và vandal.blend (mở bằng Blender để sửa tay).

Số đo ghi bằng cm theo (u, y): u = về phía nòng, y = lên trên, x = sang phải.
Tay cầm, băng đạn, cần lên đạn, kính ngắm và đầu nòng nằm đúng chỗ của mẫu cũ trong tactical.js
để hoạt ảnh trong viewAnim.js dùng lại được. Đừng dời các chỗ đó nếu không sửa cả hai bên.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
OUT = os.path.abspath(ARGS[0] if ARGS else ".")
TEX = int(ARGS[1]) if len(ARGS) > 1 else 1024
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
objs = []  # [(object, phần)]; phần = body | mag | slide


# ------------------------------------------------------------------ vật liệu
def srgb(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c] + [1]


# tên: (màu, nhám, kim loại, màu chỗ mòn cạnh, độ mòn, độ sần)
ROLES = {
    "body": (0x20242A, 0.56, 0.10, 0x66707C, 0.55, 0.10),
    "upper": (0x5C6673, 0.38, 0.75, 0xB8C2CE, 0.75, 0.04),
    "hand": (0x363D47, 0.50, 0.35, 0x818C9A, 0.60, 0.08),
    "steel": (0x8D98A5, 0.27, 0.95, 0xD5DCE4, 0.50, 0.03),
    "dark": (0x14171B, 0.62, 0.40, 0x4A525D, 0.40, 0.05),
    "grip": (0x1B1E23, 0.86, 0.00, 0x353B43, 0.35, 1.00),
    "red": (0xD8363F, 0.45, 0.10, 0xF08A8A, 0.30, 0.02),
}


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    if name in ROLES:
        col, rough, metal = ROLES[name][:3]
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = srgb(col)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
    return m


# ------------------------------------------------------------------ khối cơ bản
def add(bm, role, part="body", bevel=0.12, cuts=(), seg=1):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(role)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(role, me)
    scene.collection.objects.link(o)
    me.materials.append(material(role))
    for c in cuts:
        mod = o.modifiers.new("cat", "BOOLEAN")
        mod.operation, mod.solver, mod.object = "DIFFERENCE", "EXACT", c
    if bevel:
        mod = o.modifiers.new("vat", "BEVEL")
        mod.width, mod.segments, mod.limit_method, mod.angle_limit = bevel, seg, "ANGLE", math.radians(28)
        mod.harden_normals = False
    objs.append((o, part))
    return o


def cutter(o):
    """Lấy khối vừa dựng ra khỏi súng, chỉ dùng để khoét."""
    objs.remove(next(e for e in objs if e[0] is o))
    o.hide_render = True
    return o


def inset(P, d):
    a = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(P, P[1:] + P[:1]))
    if a < 0:
        P = P[::-1]
    out = []
    for i, b in enumerate(P):
        p, n = Vector(P[i - 1]), Vector(P[(i + 1) % len(P)])
        b = Vector(b)
        e1, e2 = (b - p).normalized(), (n - b).normalized()
        n1, n2 = Vector((-e1.y, e1.x)), Vector((-e2.y, e2.x))
        m = (n1 + n2).normalized()
        out.append(tuple(b + m * min(d / max(0.3, m.dot(n1)), d * 2)))
    return out


def loft(rings, role, **k):
    """Nối các vòng điểm (cùng số đỉnh), bịt hai đầu."""
    bm = bmesh.new()
    R = [[bm.verts.new(v) for v in r] for r in rings]
    n = len(R[0])
    for a, b in zip(R, R[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(R[0][::-1])
    bm.faces.new(R[-1])
    return add(bm, role, **k)


def prof(P, w, role, x=0.0, ch=0.0, **k):
    """Mặt cắt cạnh bên (u, y) kéo dày w theo x; ch = vát lớn ở hai mép bên."""
    P = [tuple(p) for p in P]
    if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(P, P[1:] + P[:1])) < 0:
        P = P[::-1]
    h = w / 2
    rows = [(-h, ch), (-h + ch, 0), (h - ch, 0), (h, ch)] if ch else [(-h, 0), (h, 0)]
    return loft([[(x + xx, u, y) for u, y in (inset(P, d) if d else P)] for xx, d in rows], role, **k)


def pair(P, w, role, x, **k):
    for s in (-1, 1):
        prof(P, w, role, x=s * x, **k)


def tube(u0, u1, y, r, role, x=0.0, r2=None, n=14, **k):
    r2 = r if r2 is None else r2
    ring = lambda u, q: [(x + math.cos(a) * q, u, y + math.sin(a) * q) for a in (math.tau * (i + 0.5) / n for i in range(n))]
    return loft([ring(u0, r), ring(u1, r2)], role, **k)


def pin(u, y, x0, x1, r, role="steel", n=10, **k):
    ring = lambda x: [(x, u + math.cos(a) * r, y + math.sin(a) * r) for a in (math.tau * i / n for i in range(n))]
    k.setdefault("bevel", 0.05)
    return loft([ring(x0), ring(x1)], role, **k)


def roof(rows, role, **k):
    """Nắp mặt trên hẹp, hai má vát: rows = [(u, đáy, y vai, y đỉnh, nửa rộng đáy, nửa rộng đỉnh)]."""
    return loft([[(-w, u, y0), (-w, u, y1), (-t, u, y2), (t, u, y2), (w, u, y1), (w, u, y0)] for u, y0, y1, y2, w, t in rows], role, **k)


def rect(u0, u1, y0, y1, sl=0.0):
    return [(u0, y0), (u1, y0), (u1 + sl, y1), (u0 + sl, y1)]


# ------------------------------------------------------------------ thân súng
def receiver():
    port = cutter(prof(rect(5.2, 13.6, 3.95, 5.35), 2.4, "dark", x=2.2, bevel=0))
    grooves = [cutter(prof(rect(-1.8 + i * 1.5, -1.2 + i * 1.5, 4.9, 6.35, 0.55), 1.0, "dark", x=s * 2.25, bevel=0)) for i in range(4) for s in (-1, 1)]
    prof([(-5.6, 4.5), (-6.0, 2.2), (-4.9, -0.5), (-3.0, -1.5), (2.6, -1.5), (3.4, -1.1), (14.0, -1.1), (15.0, -2.0), (22.6, -2.0), (23.4, -0.8), (24.4, 0.4), (24.4, 4.5)],
         4.4, "body", ch=0.55, bevel=0.1, cuts=[port])
    # nắp hộp khoá nòng: mặt trên hẹp, hai má vát lớn
    roof([(-5.5, 4.4, 4.8, 5.4, 1.9, 1.2), (-3.7, 4.4, 5.6, 6.9, 2.1, 1.25), (19.2, 4.4, 5.6, 6.9, 2.1, 1.25), (20.4, 4.4, 5.3, 6.4, 2.1, 1.35), (24.3, 4.4, 5.3, 6.4, 2.1, 1.35)],
         "upper", bevel=0.1, cuts=[port, *grooves])
    prof(rect(5.0, 13.8, 3.8, 5.5), 2.6, "dark", bevel=0)  # lòng cửa thoát vỏ
    tube(5.6, 13.4, 4.65, 0.78, "steel", x=0.95, n=12, bevel=0.06)  # khoá nòng nhìn thấy qua cửa
    # loe miệng băng đạn
    prof([(14.4, 1.4), (14.9, -2.9), (15.6, -3.3), (22.3, -3.3), (23.0, -2.6), (23.0, 0.2), (21.6, 1.4)], 5.0, "body", ch=0.4, bevel=0.1)
    # tấm ốp hai bên, viền đỏ mảnh
    pair([(-3.8, 0.6), (-2.6, -0.5), (4.0, -0.5), (4.8, 0.2), (12.6, 0.2), (13.6, 1.4), (13.6, 3.2), (3.4, 3.2), (2.0, 3.7), (-4.4, 3.7)], 0.36, "hand", 2.28, bevel=0.1)
    pair(rect(5.6, 11.4, 0.75, 1.0, 0.18), 0.14, "red", 2.46, bevel=0)
    for u, y in ((-3.1, 2.7), (12.7, 2.4), (22.0, 3.3)):
        pin(u, y, -2.62, 2.62, 0.42)
        pin(u, y, -2.70, 2.70, 0.2, "dark", n=6, bevel=0)
    # chốt chọn chế độ bắn, nút tháo băng đạn
    for s in (-1, 1):
        pin(0.4, 1.9, s * 2.4, s * 2.78, 0.62, "steel", n=12)
        prof([(0.2, 2.2), (0.0, 1.6), (3.3, 1.25), (3.6, 1.7)], 0.26, "steel", x=s * 2.82, bevel=0.06)
    prof([(13.4, -1.0), (13.0, -2.7), (13.6, -3.1), (14.6, -2.3), (14.6, -1.0)], 1.5, "steel", bevel=0.1)
    # khối nối báng
    prof([(-8.4, 4.6), (-8.6, 1.5), (-5.0, 0.6), (-4.8, 5.4), (-7.6, 5.4)], 3.2, "dark", ch=0.4, bevel=0.1)


def rail():
    prof([(-2.4, 6.7), (36.4, 6.7), (36.0, 7.15), (-2.0, 7.15)], 1.7, "dark", bevel=0.05)
    for i in range(19):
        u = -1.7 + i * 2.05
        if 5.2 < u < 11.4:
            continue  # chỗ đế kính ngắm
        h = [(-1.15, 7.05), (-0.85, 7.5), (0.85, 7.5), (1.15, 7.05), (0.8, 6.8), (-0.8, 6.8)]
        loft([[(x, u, y) for x, y in h], [(x, u + 1.15, y) for x, y in h]], "dark", bevel=0.05)


def sight():
    """Kính ngắm hở: tâm kính ở y = 9.7 cm, trùng số ads trong viewAnim.js."""
    c = 9.7
    out = [(-2.05, -1.75), (2.05, -1.75), (2.2, -1.2), (2.2, 1.15), (1.5, 1.95), (-1.5, 1.95), (-2.2, 1.15), (-2.2, -1.2)]
    inn = [(-1.5, -1.3), (1.5, -1.3), (1.66, -1.05), (1.66, 0.95), (1.2, 1.45), (-1.2, 1.45), (-1.66, 0.95), (-1.66, -1.05)]
    ring = lambda P, u: [(x, u, c + y) for x, y in P]
    hole = cutter(loft([ring(inn, 0), ring(inn, 20)], "dark", bevel=0))
    back = [(x * 0.94, y * 0.96) for x, y in out]
    loft([ring(back, 5.9), ring(out, 6.6), ring(out, 10.2), ring(back, 11.0)], "dark", bevel=0.1, cuts=[hole])
    prof([(4.9, 7.0), (4.9, 7.8), (5.7, 8.3), (11.3, 8.3), (12.1, 7.8), (12.1, 7.0)], 3.2, "body", ch=0.35, bevel=0.08)
    for u in (6.6, 10.4):  # ốc kẹp ray
        pin(u, 7.5, -2.0, 2.0, 0.42, "steel", n=8)
    pin(8.5, 8.9, 2.0, 2.75, 0.62, "steel", n=12)  # núm chỉnh sáng
    pair(rect(7.2, 9.9, 9.35, 9.6, 0.1), 0.1, "red", 2.22, bevel=0)


def handguard():
    slots = [cutter(prof([(26.2 + i * 3.7, 1.7), (28.3 + i * 3.7, 1.7), (29.3 + i * 3.7, 3.5), (27.2 + i * 3.7, 3.5)], 9, "dark", bevel=0)) for i in range(4)]
    prof([(23.9, -0.9), (26.0, -1.5), (37.4, -1.0), (41.4, 0.3), (42.8, 1.9), (42.8, 4.2), (41.8, 4.9), (23.9, 4.9)], 4.8, "hand", ch=1.0, bevel=0.1, cuts=slots)
    prof(rect(25.0, 41.0, 1.2, 4.2), 2.7, "dark", bevel=0)  # lõi tối sau khe tản nhiệt
    vents = [cutter(prof(rect(27.0 + i * 3.0, 28.7 + i * 3.0, 5.5, 6.15, 0.35), 9, "dark", bevel=0)) for i in range(3)]
    roof([(24.3, 4.7, 5.5, 6.85, 1.95, 1.15), (35.8, 4.7, 5.5, 6.85, 1.95, 1.15), (38.6, 4.7, 5.1, 6.1, 1.6, 0.9), (39.8, 4.7, 4.9, 5.2, 1.4, 0.8)], "upper", bevel=0.1, cuts=vents)
    prof(rect(26.0, 36.5, 5.0, 6.4), 1.7, "dark", bevel=0)
    # gờ tay cầm dưới ốp
    for i in range(5):
        u = 26.6 + i * 2.3
        prof([(u, -1.0), (u + 0.25, -1.85), (u + 1.15, -1.85), (u + 1.4, -1.0)], 2.6, "grip", ch=0.3, bevel=0.06)
    prof([(41.6, 0.7), (43.4, 1.9), (43.4, 4.3), (41.6, 4.7)], 3.6, "dark", ch=0.6, bevel=0.1)


def barrel():
    y = 3.1
    tube(42.0, 61.5, y, 1.02, "steel", bevel=0.05, n=16)
    tube(43.2, 45.0, y, 1.4, "dark", bevel=0.1)
    tube(38.8, 47.5, 5.35, 0.85, "upper", bevel=0.05)  # ống dẫn khí
    for u in (40.6, 42.2, 43.8):
        tube(u, u + 0.5, 5.35, 1.02, "dark", bevel=0.05)
    prof([(45.8, 1.6), (45.4, 5.4), (46.4, 6.5), (48.6, 6.3), (50.2, 4.4), (50.2, 2.0), (49.6, 1.6)], 2.5, "hand", ch=0.45, bevel=0.1)
    # đầu ruồi: hai má che và cọc giữa
    prof([(52.4, 1.7), (52.4, 4.6), (56.6, 4.6), (56.9, 3.4), (56.4, 1.7)], 2.5, "dark", ch=0.45, bevel=0.1)
    pair([(52.7, 4.4), (53.5, 7.1), (54.9, 7.2), (56.3, 4.4)], 0.42, "dark", 0.82, bevel=0.08)
    prof([(53.7, 4.4), (54.0, 6.6), (54.6, 6.6), (55.0, 4.4)], 0.32, "steel", bevel=0.04)
    # bù giật vát chéo
    gaps = [cutter(prof(rect(61.9 + i * 1.45, 62.6 + i * 1.45, 3.0, 6.0, 0.25), 1.5, "dark", bevel=0)) for i in range(3)]
    gaps += [cutter(prof(rect(61.9 + i * 1.45, 62.6 + i * 1.45, 2.6, 3.6, 0.1), 9, "dark", bevel=0)) for i in range(3)]
    bore = cutter(tube(65.0, 69.0, y, 0.62, "dark", bevel=0))
    n = 12
    ring = lambda u, r, s=0: [(math.cos(a) * r, u + s * math.sin(a), y + math.sin(a) * r) for a in (math.tau * (i + 0.5) / n for i in range(n))]
    loft([ring(60.4, 1.25), ring(61.0, 1.6), ring(65.4, 1.6), ring(66.3, 1.42, -0.35)], "dark", bevel=0.08, cuts=[*gaps, bore])
    tube(59.6, 60.5, y, 1.32, "steel", bevel=0.06, n=12)


def trigger():
    outer = [(2.6, -1.3), (3.2, -4.6), (4.2, -5.3), (10.6, -5.3), (12.6, -4.2), (13.8, -1.3)]
    hole = cutter(prof([(3.5, -1.0), (3.9, -4.2), (4.6, -4.75), (10.3, -4.75), (11.9, -3.9), (12.9, -1.0)], 6, "dark", bevel=0))
    prof(outer, 1.3, "body", bevel=0.1, cuts=[hole])
    prof([(6.6, -1.2), (6.9, -2.4), (6.6, -3.5), (7.2, -4.1), (7.9, -3.4), (8.0, -2.2), (7.8, -1.2)], 0.7, "steel", bevel=0.1)


def octa(cx, cu, cy, w, d, ang, c=0.32):
    """Mặt cắt tám cạnh, rộng w (x), sâu d (dọc súng), nghiêng ang quanh trục x."""
    P = [(-w / 2, -d * (0.5 - c)), (-w / 2, d * (0.5 - c)), (-w * (0.5 - c * 0.8), d / 2), (w * (0.5 - c * 0.8), d / 2),
         (w / 2, d * (0.5 - c)), (w / 2, -d * (0.5 - c)), (w * (0.5 - c * 0.8), -d / 2), (-w * (0.5 - c * 0.8), -d / 2)]
    return [(cx + x, cu + v * math.cos(ang), cy + v * math.sin(ang)) for x, v in P]


def grip():
    t = 0.30  # nghiêng của tay cầm, bằng tilt trong viewAnim.js
    ax = Vector((-math.sin(t), -math.cos(t)))  # hướng đi xuống
    rows = [(-0.8, 3.0, 5.6, 0.0), (0.8, 3.0, 5.0, 0.1), (2.2, 3.15, 4.4, 0.0), (4.2, 3.35, 4.5, -0.05), (6.4, 3.35, 4.25, 0.05), (8.4, 3.45, 4.5, 0.0), (9.9, 3.6, 5.1, 0.12), (10.5, 3.4, 4.9, 0.12)]
    c = Vector((1.35, -0.6))
    loft([octa(0, c.x + ax.x * s + o, c.y + ax.y * s, w, d, t) for s, w, d, o in rows], "grip", bevel=0.12)
    e = c + ax * 10.5
    loft([octa(0, e.x + 0.12, e.y, 3.7, 5.3, t), octa(0, e.x + ax.x * 0.6 + 0.12, e.y + ax.y * 0.6, 3.5, 5.0, t)], "hand", bevel=0.1)


def magazine():
    k = {"part": "mag"}
    # tim băng đạn cong dần về phía trước
    pts, u, y, a = [], 18.2, 0.8, 0.06
    for i in range(10):
        pts.append((u, y, a))
        L = 2.25
        a2 = a + (0.03 if i < 2 else 0.055)
        u += L * math.sin((a + a2) / 2)
        y -= L * math.cos((a + a2) / 2)
        a = a2
    loft([octa(0, u, y, 3.1, 5.5, a, 0.2) for u, y, a in pts], "dark", bevel=0.1, **k)
    at = lambda i, f: (pts[i][0] + f * math.cos(pts[i][2]), pts[i][1] + f * math.sin(pts[i][2]))
    # gân dọc theo đường cong ở hai má
    for f0, f1 in ((-1.55, -1.0), (0.95, 1.5)):
        for s in (-1, 1):
            bm = bmesh.new()
            R = []
            for i in range(2, 9):
                p, q = at(i, f0), at(i, f1)
                R.append([bm.verts.new((s * x, *e)) for x, e in ((1.45, p), (1.78, p), (1.78, q), (1.45, q))])
            for A, B in zip(R, R[1:]):
                for j in range(4):
                    bm.faces.new((A[j], A[(j + 1) % 4], B[(j + 1) % 4], B[j]))
            bm.faces.new(R[0])
            bm.faces.new(R[-1][::-1])
            add(bm, "hand", bevel=0.08, **k)
    for i in (4, 5, 6, 7):  # gờ ngang sau lưng băng
        u, y, a = pts[i]
        loft([octa(0, u, y, 2.3, 5.9, a, 0.12), octa(0, u + 0.6 * math.sin(a), y - 0.6 * math.cos(a), 2.3, 5.9, a, 0.12)], "dark", bevel=0.06, **k)
    u, y, a = pts[-1]
    d = lambda s: (u + s * math.sin(a), y - s * math.cos(a), a)
    loft([octa(0, *d(-0.3)[:2], 3.6, 6.1, a, 0.18), octa(0, *d(0.9)[:2], 3.6, 6.1, a, 0.18), octa(0, *d(1.3)[:2], 3.2, 5.6, a, 0.18)], "hand", bevel=0.1, **k)
    prof([at(9, -1.6), at(9, 1.6), (at(9, 1.6)[0] + 0.1, at(9, 1.6)[1] - 0.3), (at(9, -1.6)[0] + 0.1, at(9, -1.6)[1] - 0.3)], 3.75, "red", bevel=0, **k)


def slide():
    """Cần lên đạn bên phải; lùi 4,5 cm khi bắn và khi nạp."""
    k = {"part": "slide"}
    prof([(9.7, 4.2), (9.5, 5.0), (11.3, 5.0), (11.7, 4.6), (11.3, 4.2)], 2.0, "steel", x=2.5, bevel=0.1, **k)
    ring = lambda x, r: [(x, 10.5 + math.cos(a) * r, 4.6 + math.sin(a) * r) for a in (math.tau * i / 10 for i in range(10))]
    loft([ring(3.2, 0.42), ring(3.5, 0.62), ring(4.3, 0.72), ring(4.6, 0.55)], "dark", bevel=0.05, **k)


def stock():
    hole = cutter(prof([(-10.6, 1.9), (-11.4, 2.9), (-19.6, 2.8), (-20.2, 2.2), (-20.2, -2.9), (-19.4, -3.2), (-13.4, -0.4)], 9, "dark", bevel=0))
    prof([(-7.6, 5.0), (-9.0, 5.2), (-22.4, 4.9), (-22.8, 4.4), (-22.8, -5.2), (-22.0, -5.9), (-20.6, -5.7), (-12.4, -1.7), (-7.8, 0.3)], 3.3, "body", ch=0.6, bevel=0.12, cuts=[hole])
    # tấm tì má
    roof([(-9.2, 4.4, 4.8, 5.2, 1.5, 0.9), (-10.8, 4.4, 5.4, 6.4, 1.6, 0.95), (-19.6, 4.4, 5.3, 6.2, 1.6, 0.95), (-21.6, 4.4, 4.7, 5.1, 1.5, 0.9)], "hand", bevel=0.12)
    pair([(-10.0, 4.6), (-10.4, 3.6), (-21.4, 3.5), (-21.4, 4.6)], 0.3, "hand", 1.68, bevel=0.08)
    pair(rect(-13.4, -11.0, 3.95, 4.2, 0.1), 0.12, "red", 1.84, bevel=0)
    for u, y in ((-9.2, 2.6), (-21.4, 0.6)):
        pin(u, y, -1.78, 1.78, 0.4)
        pin(u, y, -1.86, 1.86, 0.2, "dark", n=6, bevel=0)
    # đệm vai cao su có rãnh
    prof([(-22.6, 5.3), (-24.2, 5.1), (-24.7, 4.2), (-24.3, -5.4), (-23.6, -6.2), (-22.4, -6.1)], 3.9, "grip", ch=0.5, bevel=0.12)
    for i in range(6):
        y = 3.7 - i * 1.6
        prof(rect(-24.95 + i * 0.05, -24.2, y - 0.4, y + 0.4), 3.0, "dark", bevel=0.1)


for f in (receiver, rail, sight, handguard, barrel, trigger, grip, magazine, slide, stock):
    f()

# ------------------------------------------------------------------ gộp lưới
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
final = []
for part in ("body", "mag", "slide"):
    bm = bmesh.new()
    mats = []
    for o, p in objs:
        if p != part:
            continue
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        role = o.data.materials[0].name
        if role not in mats:
            mats.append(role)
        n = len(bm.faces)
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        for fc in bm.faces[n:]:
            fc.material_index = mats.index(role)
        bpy.data.meshes.remove(me)
    bmesh.ops.dissolve_degenerate(bm, dist=0.004, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.scale(bm, vec=(0.01,) * 3, verts=bm.verts)
    me = bpy.data.meshes.new(part)
    bm.to_mesh(me)
    bm.free()
    for r in mats:
        me.materials.append(material(r))
    o = bpy.data.objects.new(part, me)
    scene.collection.objects.link(o)
    for pl in me.polygons:
        pl.use_smooth = True
    final.append(o)
for o in list(scene.objects):
    if o not in final:
        bpy.data.objects.remove(o)
for o, part in zip(final, ("body", "mag", "slide")):
    o.name = part  # gunModels.js tìm ba phần theo tên này
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    me = o.data
    me.set_sharp_from_angle(angle=math.radians(50))
    mod = o.modifiers.new("phap tuyen", "WEIGHTED_NORMAL")
    mod.keep_sharp, mod.weight = True, 60
    bpy.ops.object.modifier_apply(modifier=mod.name)
tris = sum(len(p.vertices) - 2 for o in final for p in o.data.polygons)
print("TAM GIAC", tris, {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in final})

# ------------------------------------------------------------------ trải UV chung một tấm
bpy.context.view_layer.objects.active = final[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0)
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=2.5 / TEX)
bpy.ops.object.mode_set(mode="OBJECT")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "vandal.blend"), compress=True)

if "--khong-nuong" in ARGS:
    sys.exit()

# ------------------------------------------------------------------ nướng ảnh: màu, nhám/kim loại, pháp tuyến
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 16
scene.cycles.use_denoising = False
scene.render.bake.margin = 4
imgs = {}
for n, cs in (("mau", "sRGB"), ("orm", "Non-Color"), ("nrm", "Non-Color")):
    imgs[n] = bpy.data.images.new(n, TEX, TEX, alpha=False)
    imgs[n].colorspace_settings.name = cs


def bake_nodes(m, role, what):
    col, rough, metal, worn, amt, grain = ROLES[role]
    t = m.node_tree
    t.nodes.clear()
    N, L = t.nodes.new, t.links.new

    def math_(op, a, b=None, clamp=False):
        n = N("ShaderNodeMath")
        n.operation, n.use_clamp = op, clamp
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                L(v, n.inputs[i])
        return n.outputs[0]

    def mix(f, a, b):
        n = N("ShaderNodeMix")
        n.data_type = "RGBA"
        for i, v in ((0, f), (6, a), (7, b)):
            if hasattr(v, "node"):
                L(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v
        return n.outputs[2]

    geo, co = N("ShaderNodeNewGeometry"), N("ShaderNodeTexCoord")

    def noise(scale, detail=4):
        n = N("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, detail
        L(co.outputs["Object"], n.inputs["Vector"])
        return n.outputs["Fac"]

    # mòn cạnh: chỗ pháp tuyến bo tròn khác pháp tuyến thật
    bev = N("ShaderNodeBevel")
    bev.samples, bev.inputs["Radius"].default_value = 4, 0.0016
    dot = N("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    L(bev.outputs[0], dot.inputs[0])
    L(geo.outputs["True Normal"], dot.inputs[1])
    edge = math_("MULTIPLY", math_("SUBTRACT", 1.0, dot.outputs["Value"]), 7.0, True)
    edge = math_("MULTIPLY", edge, math_("MULTIPLY", math_("SUBTRACT", noise(140), 0.32), 3.4, True), True)
    edge = math_("MULTIPLY", edge, amt)
    ao = N("ShaderNodeAmbientOcclusion")
    ao.samples, ao.inputs["Distance"].default_value = 6, 0.022
    occ = ao.outputs["AO"]
    big = noise(38, 6)
    out = N("ShaderNodeOutputMaterial")
    if what in ("mau", "orm"):
        em = N("ShaderNodeEmission")
        L(em.outputs[0], out.inputs[0])
        if what == "mau":
            c = srgb(col)
            v = mix(math_("MULTIPLY", big, 0.6), [q * 0.86 for q in c[:3]] + [1], [min(1, q * 1.18) for q in c[:3]] + [1])
            v = mix(edge, v, srgb(worn))
            v = mix(math_("ADD", math_("MULTIPLY", occ, 0.72), 0.28, True), [q * 0.12 for q in c[:3]] + [1], v)
            L(v, em.inputs[0])
        else:
            r = math_("ADD", math_("SUBTRACT", math_("ADD", rough - 0.09, math_("MULTIPLY", big, 0.18)), math_("MULTIPLY", edge, 0.16)), 0.0, True)
            k = math_("ADD", metal, math_("MULTIPLY", edge, 0.5 if metal > 0 else 0.0), True)
            cmb = N("ShaderNodeCombineColor")
            L(occ, cmb.inputs[0]); L(r, cmb.inputs[1]); L(k, cmb.inputs[2])
            L(cmb.outputs[0], em.inputs[0])
    else:
        bs = N("ShaderNodeBsdfDiffuse")
        bump = N("ShaderNodeBump")
        if role == "grip":  # vân chống trượt dạng hạt
            vo = N("ShaderNodeTexVoronoi")
            vo.inputs["Scale"].default_value = 520
            L(co.outputs["Object"], vo.inputs["Vector"])
            h, st = vo.outputs["Distance"], 0.55
        else:
            h, st = noise(900, 2), 0.05 + grain * 0.4
        L(h, bump.inputs["Height"])
        bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = st, 0.0006
        L(bev.outputs[0], bump.inputs["Normal"])
        L(bump.outputs[0], bs.inputs["Normal"])
        L(bs.outputs[0], out.inputs[0])
    im = N("ShaderNodeTexImage")
    im.image = imgs[what]
    t.nodes.active = im


bpy.context.view_layer.objects.active = final[0]
for what in ("mau", "orm", "nrm"):
    for role in ROLES:
        bake_nodes(material(role), role, what)
    bpy.ops.object.bake(type="NORMAL" if what == "nrm" else "EMIT", use_clear=True)
    imgs[what].pack()
    print("da nuong", what, flush=True)

# ------------------------------------------------------------------ vật liệu xuất ra: mỗi vai một vật liệu, chung ảnh
for role in ROLES:
    m = material(role)
    t = m.node_tree
    t.nodes.clear()
    N, L = t.nodes.new, t.links.new
    out, b = N("ShaderNodeOutputMaterial"), N("ShaderNodeBsdfPrincipled")
    L(b.outputs[0], out.inputs[0])
    tex = {}
    for n in imgs:
        tex[n] = N("ShaderNodeTexImage")
        tex[n].image = imgs[n]
    sep, nm = N("ShaderNodeSeparateColor"), N("ShaderNodeNormalMap")
    L(tex["mau"].outputs[0], b.inputs["Base Color"])
    L(tex["orm"].outputs[0], sep.inputs[0])
    L(sep.outputs[1], b.inputs["Roughness"])
    L(sep.outputs[2], b.inputs["Metallic"])
    L(tex["nrm"].outputs[0], nm.inputs["Color"])
    L(nm.outputs[0], b.inputs["Normal"])
    m["xa"] = "#%06x" % ROLES[role][0]  # màu dùng khi súng nằm trên tay người chơi khác

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "vandal.blend"), compress=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "vandal.glb"), export_format="GLB", export_image_format="JPEG", export_image_quality=88,
                          export_extras=True, export_yup=True, export_animations=False, export_tangents=False)
print("XONG", os.path.getsize(os.path.join(OUT, "vandal.glb")) // 1024, "KB")
