"""Đồ nghề dựng súng dùng chung cho các script trong thư mục này (vandal.py, classic.py, skin.py...).

Chạy một khẩu (một trong hai cách):
    blender -b -P vandal.py -- <thư_mục_ra> [cỡ_ảnh] [--khong-nuong]
    python vandal.py <thư_mục_ra> [cỡ_ảnh] [--khong-nuong]     # cần: pip install bpy

Số đo ghi bằng cm theo (u, y): u = về phía nòng, y = lên trên, x = sang phải.
--khong-nuong: dừng sau khi dựng khối, để xem nhanh file .blend.
"""
import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
OUT = os.path.abspath(ARGS[0] if ARGS else ".")
TEX = int(ARGS[1]) if len(ARGS) > 1 and ARGS[1].isdigit() else 1024
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
objs = []  # [(object, phần)]; phần = body | mag | slide | bolt | cyl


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
    "wood": (0x5A3A26, 0.58, 0.00, 0xA87B55, 0.45, 0.25),
    "olive": (0x4C5542, 0.60, 0.05, 0x8E987C, 0.55, 0.12),
    "brass": (0xB08A45, 0.30, 0.90, 0xE8CF90, 0.40, 0.03),
    "lens": (0x16324E, 0.06, 0.85, 0x16324E, 0.00, 0.00),
}
# màu tự sáng (chấm ngắm, đèn): không nướng, game vẽ bằng vật liệu không cần đèn
# (vai trong ROLES có thể thêm phần tử thứ 7 là dict: van = kiểu vân, dinh = nhân màu đỉnh "sac", phat = độ tự sáng, soi = mức phản chiếu trong game, xa = màu khi nhìn từ xa)
GLOW = {"g_red": 0xFF4655, "g_cyan": 0x43E8FF, "g_green": 0x5DFF9B, "g_orange": 0xFF8A2B}


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    if name in GLOW:
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = b.inputs["Emission Color"].default_value = srgb(GLOW[name])
        b.inputs["Emission Strength"].default_value = 1.0
        m["sang"] = m["xa"] = "#%06x" % GLOW[name]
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


def octa(cx, cu, cy, w, d, ang, c=0.32):
    """Mặt cắt tám cạnh, rộng w (x), sâu d (dọc súng), nghiêng ang quanh trục x."""
    P = [(-w / 2, -d * (0.5 - c)), (-w / 2, d * (0.5 - c)), (-w * (0.5 - c * 0.8), d / 2), (w * (0.5 - c * 0.8), d / 2),
         (w / 2, d * (0.5 - c)), (w / 2, -d * (0.5 - c)), (w * (0.5 - c * 0.8), -d / 2), (-w * (0.5 - c * 0.8), -d / 2)]
    return [(cx + x, cu + v * math.cos(ang), cy + v * math.sin(ang)) for x, v in P]


def ringu(u, y, r, n=14, x=0.0, lean=0.0):
    """Vòng tròn quanh trục nòng tại u; lean = độ xiên của mặt đầu."""
    return [(x + math.cos(a) * r, u + lean * math.sin(a), y + math.sin(a) * r) for a in (math.tau * (i + 0.5) / n for i in range(n))]


def lathe(prof_, y, role, x=0.0, n=16, **k):
    """Khối tròn xoay quanh trục nòng: prof_ = [(u, bán kính)]."""
    return loft([ringu(u, y, r, n, x) for u, r in prof_], role, **k)


def screw(u, y, w, r=0.42, role="steel"):
    pin(u, y, -w, w, r, role)
    pin(u, y, -w - 0.08, w + 0.08, r * 0.48, "dark", n=6, bevel=0)


def pic_rail(u0, u1, y, skip=(0, 0), w=1.7, step=2.05):
    """Ray Picatinny: y = mặt trên thân súng; skip = khoảng chừa cho đế kính."""
    prof([(u0, y), (u1, y), (u1 - 0.3, y + 0.45), (u0 + 0.3, y + 0.45)], w, "dark", bevel=0.05)
    n = int((u1 - u0 - 1.4) / step) + 1
    q = w / 1.7
    for i in range(n):
        u = u0 + 0.7 + i * step
        if skip[0] < u < skip[1]:
            continue
        h = [(-1.15 * q, y + 0.35), (-0.85 * q, y + 0.8), (0.85 * q, y + 0.8), (1.15 * q, y + 0.35), (0.8 * q, y + 0.1), (-0.8 * q, y + 0.1)]
        loft([[(x, u, yy) for x, yy in h], [(x, u + 1.15, yy) for x, yy in h]], "dark", bevel=0.05)


def holo(c, u, y, accent="red", s=1.0):
    """Kính ngắm hở: tâm kính cao c (trùng số ads trong viewAnim.js), từ u tới u + 5.1, đế đặt trên ray cao y."""
    out = [(-2.05, -1.75), (2.05, -1.75), (2.2, -1.2), (2.2, 1.15), (1.5, 1.95), (-1.5, 1.95), (-2.2, 1.15), (-2.2, -1.2)]
    inn = [(-1.5, -1.3), (1.5, -1.3), (1.66, -1.05), (1.66, 0.95), (1.2, 1.45), (-1.2, 1.45), (-1.66, 0.95), (-1.66, -1.05)]
    ring = lambda P, uu, f=1.0: [(x * s * f, uu, c + yy * s * f) for x, yy in P]
    hole = cutter(loft([ring(inn, u - 4), ring(inn, u + 10)], "dark", bevel=0))
    loft([ring(out, u, 0.95), ring(out, u + 0.7), ring(out, u + 4.3), ring(out, u + 5.1, 0.95)], "dark", bevel=0.1, cuts=[hole])
    t = c - 1.4 * s
    prof([(u - 1.0, y), (u - 1.0, y + (t - y) * 0.6), (u - 0.2, t), (u + 5.4, t), (u + 6.2, y + (t - y) * 0.6), (u + 6.2, y)], 3.2 * s, "body", ch=0.35, bevel=0.08)
    for a in (u + 0.7, u + 4.5):
        pin(a, y + 0.45, -2.0 * s, 2.0 * s, 0.42, "steel", n=8)
    pin(u + 2.6, c - 0.8 * s, 1.8 * s, 2.75 * s, 0.55, "steel", n=12)
    pair(rect(u + 1.3, u + 4.0, c - 0.35, c - 0.1, 0.1), 0.1, accent, 2.22 * s, bevel=0)


def hand_grip(top, tilt, rows, role="grip", cap="hand", bevel=0.12):
    """Tay cầm: top = điểm trên cùng của trục; rows = [(s dọc trục, rộng, sâu, lệch)]."""
    ax = Vector((-math.sin(tilt), -math.cos(tilt)))
    c = Vector(top)
    loft([octa(0, c.x + ax.x * s + o, c.y + ax.y * s, w, d, tilt) for s, w, d, o in rows], role, bevel=bevel)
    s, w, d, o = rows[-1]
    if cap:
        loft([octa(0, c.x + ax.x * q + o, c.y + ax.y * q, w * f + 0.2, d * f + 0.3, tilt) for q, f in ((s, 1.0), (s + 0.6, 0.94))], cap, bevel=0.1)
    return lambda s, f=0.0: (c.x + ax.x * s + f * math.cos(tilt), c.y + ax.y * s + f * math.sin(tilt))


def trigger_blade(u, y, h=2.9, w=0.7):
    q = h / 2.9
    prof([(u, y), (u + 0.3, y - 1.2 * q), (u, y - 2.3 * q), (u + 0.6, y - 2.9 * q), (u + 1.3, y - 2.2 * q), (u + 1.4, y - q), (u + 1.2, y)], w, "steel", bevel=0.1)


def bake_nodes(m, role, what, imgs):
    col, rough, metal, worn, amt, grain = ROLES[role][:6]
    opt = ROLES[role][6] if len(ROLES[role]) > 6 else {}
    van = opt.get("van")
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

    def stretched(scale, vec, detail=4, dist=0.0):  # vân kéo dài theo một hướng
        mp, n = N("ShaderNodeMapping"), N("ShaderNodeTexNoise")
        mp.inputs["Scale"].default_value = vec
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Distortion"].default_value = scale, detail, dist
        L(co.outputs["Object"], mp.inputs["Vector"])
        L(mp.outputs[0], n.inputs["Vector"])
        return n.outputs["Fac"]

    def wave(scale, rot, dist=0.6):
        mp, n = N("ShaderNodeMapping"), N("ShaderNodeTexWave")
        mp.inputs["Rotation"].default_value = rot
        n.inputs["Scale"].default_value, n.inputs["Distortion"].default_value, n.inputs["Detail"].default_value = scale, dist, 1
        L(co.outputs["Object"], mp.inputs["Vector"])
        L(mp.outputs[0], n.inputs["Vector"])
        return n.outputs["Fac"]

    def relief():
        """(độ cao 0..1, độ sâu m) của vân bề mặt; dùng cho cả pháp tuyến lẫn màu ở kẽ."""
        if van == "vai":  # sợi dệt chéo
            return math_("MAXIMUM", wave(420, (0.6, 0.0, 0.0)), wave(420, (-0.75, 0.0, 0.0))), 0.0005
        if van == "day":  # dây bện
            return math_("MULTIPLY", wave(300, (0.8, 0.3, 0.0), 0.3), math_("ADD", 0.7, math_("MULTIPLY", noise(700, 2), 0.3))), 0.0008
        if van == "go":  # vỏ rễ: thớ dài uốn theo thân súng
            return math_("ADD", math_("MULTIPLY", stretched(430, (1.0, 0.10, 0.8), 6, 0.8), 0.75), math_("MULTIPLY", noise(520, 4), 0.25)), 0.0016
        if van == "xuoc":  # kim loại chải dọc
            return stretched(900, (1.0, 0.03, 1.0), 3), 0.00012
        return None, 0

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
            h, depth = relief()
            if depth > 0.0003:  # kẽ vân tối hơn mặt
                lo, k, dark = (0.38, 5.0, 0.42) if van == "go" else (0.18, 1.7, 0.34)
                v = mix(math_("MULTIPLY", math_("SUBTRACT", h, lo), k, True), [q * dark for q in c[:3]] + [1], v)
            if van == "phale":  # gân sáng trong pha lê
                n = math_("ABSOLUTE", math_("SUBTRACT", stretched(95, (1.0, 0.7, 0.7), 3, 1.5), 0.5))
                v = mix(math_("MULTIPLY", math_("SUBTRACT", noise(30, 2), 0.35), 3.0, True), [q * 0.35 for q in c[:3]] + [1], v)  # chỗ sâu tối hơn
                v = mix(math_("MULTIPLY", math_("SUBTRACT", 1.0, math_("MULTIPLY", n, 34.0), True), 0.55), v, srgb(worn))
            if opt.get("dinh"):
                at, mu = N("ShaderNodeVertexColor"), N("ShaderNodeMix")
                at.layer_name = "sac"
                mu.data_type, mu.blend_type, mu.inputs[0].default_value = "RGBA", "MULTIPLY", 1.0
                L(v, mu.inputs[6])
                L(at.outputs[0], mu.inputs[7])
                v = mu.outputs[2]
            v = mix(edge, v, srgb(worn))
            v = mix(math_("ADD", math_("MULTIPLY", occ, 0.72), 0.28, True), [q * 0.12 for q in c[:3]] + [1], v)
            L(v, em.inputs[0])
        else:
            var = 0.18 if rough > 0.25 else 0.08
            r = math_("ADD", math_("SUBTRACT", math_("ADD", rough - var / 2, math_("MULTIPLY", big, var)), math_("MULTIPLY", edge, 0.16)), 0.0, True)
            k = math_("ADD", metal, math_("MULTIPLY", edge, 0.5 if metal > 0 else 0.0), True)
            cmb = N("ShaderNodeCombineColor")
            L(occ, cmb.inputs[0]); L(r, cmb.inputs[1]); L(k, cmb.inputs[2])
            L(cmb.outputs[0], em.inputs[0])
    else:
        bs = N("ShaderNodeBsdfDiffuse")
        bump = N("ShaderNodeBump")
        bump.inputs["Distance"].default_value = 0.0006
        if role == "grip":  # vân chống trượt dạng hạt
            vo = N("ShaderNodeTexVoronoi")
            vo.inputs["Scale"].default_value = 520
            L(co.outputs["Object"], vo.inputs["Vector"])
            h, st = vo.outputs["Distance"], 0.55
        elif relief()[1]:
            h, st = relief()[0], 1.0
            bump.inputs["Distance"].default_value = relief()[1]
        else:
            h, st = noise(900, 2), 0.05 + grain * 0.4
        L(h, bump.inputs["Height"])
        bump.inputs["Strength"].default_value = st
        L(bev.outputs[0], bump.inputs["Normal"])
        L(bump.outputs[0], bs.inputs["Normal"])
        L(bs.outputs[0], out.inputs[0])
    im = N("ShaderNodeTexImage")
    im.image = imgs[what]
    t.nodes.active = im


def drop_hidden(bm):
    """Bỏ các mặt nằm lọt trong khối khác, nhìn từ đâu cũng không thấy."""
    bvh = BVHTree.FromBMesh(bm)
    dirs = []
    for i in range(40):
        z = 1 - (i + 0.5) / 40
        r, a = math.sqrt(1 - z * z), i * 2.39996
        dirs.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
    dead = []
    for f in bm.faces:
        n, c = f.normal, f.calc_center_median()
        if n.length < 0.5:
            dead.append(f)
            continue
        rot = Vector((0, 0, 1)).rotation_difference(n)
        V = [v.co for v in f.verts]
        pts = [c] + [v.lerp(c, 0.08) for v in V] + [(a + b).lerp(c * 2, 0.08) / 2 for a, b in zip(V, V[1:] + V[:1])]
        if not any(bvh.ray_cast(p + n * 2e-5, rot @ d)[0] is None for p in pts for d in dirs):
            dead.append(f)
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    return len(dead)


def finish(name, cull=False, sharp=None, jpeg=88):
    """Gộp lưới, trải UV, nướng ảnh rồi xuất <name>.glb và <name>.blend."""
    # ------------------------------------------------------------------ gộp lưới
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    final = []
    parts = [p for p in ("body", "mag", "slide", "bolt", "cyl") if any(q == p for _, q in objs)]
    for part in parts:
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
        if cull:
            bm.normal_update()
            print("bo mat khuat", part, drop_hidden(bm), "con", len(bm.faces))
        if sharp:  # sharp: vai -> góc tối đa (độ) còn được làm mượt
            bm.normal_update()
            for e in bm.edges:
                lim = min((sharp.get(mats[f.material_index], 50) for f in e.link_faces), default=50)
                e.smooth = len(e.link_faces) == 2 and math.degrees(e.calc_face_angle(0)) < lim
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
    for o, part in zip(final, parts):
        o.name = part  # gunModels.js tìm từng phần theo tên này
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        me = o.data
        if not sharp:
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
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, name + ".blend"), compress=True)

    if "--khong-nuong" in ARGS:
        sys.exit()

    # ------------------------------------------------------------------ nướng ảnh: màu, nhám/kim loại, pháp tuyến
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 4
    imgs = {}
    used = [r for r in ROLES if any(r == m.name for o in final for m in o.data.materials)]
    for n, cs in (("mau", "sRGB"), ("orm", "Non-Color"), ("nrm", "Non-Color")):
        imgs[n] = bpy.data.images.new(n, TEX, TEX, alpha=False)
        imgs[n].colorspace_settings.name = cs


    bpy.context.view_layer.objects.active = final[0]
    for what in ("mau", "orm", "nrm"):
        for role in used:
            bake_nodes(material(role), role, what, imgs)
        for g in GLOW:  # Blender đòi vật liệu nào cũng có ảnh để ghi vào
            if g in bpy.data.materials:
                t = material(g).node_tree
                t.nodes.active = t.nodes.get("nuong") or t.nodes.new("ShaderNodeTexImage")
                t.nodes.active.name, t.nodes.active.image = "nuong", imgs[what]
        bpy.ops.object.bake(type="NORMAL" if what == "nrm" else "EMIT", use_clear=True)
        imgs[what].pack()
        print("da nuong", what, flush=True)

    for o in final:  # màu đỉnh đã nằm trong ảnh, để lại thì three.js nhân thêm lần nữa
        while o.data.color_attributes:
            o.data.color_attributes.remove(o.data.color_attributes[0])

    # ------------------------------------------------------------------ vật liệu xuất ra: mỗi vai một vật liệu, chung ảnh
    for role in used:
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
        if len(ROLES[role]) > 6 and "phat" in ROLES[role][6]:
            m["phat"] = ROLES[role][6]["phat"]
        if len(ROLES[role]) > 6 and "soi" in ROLES[role][6]:
            m["soi"] = ROLES[role][6]["soi"]
        m["xa"] = "#%06x" % (ROLES[role][6] if len(ROLES[role]) > 6 else {}).get("xa", ROLES[role][0])  # màu dùng khi súng nằm trên tay người chơi khác

    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, name + ".blend"), compress=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", export_image_format="JPEG", export_image_quality=jpeg,
                              export_extras=True, export_yup=True, export_animations=False, export_tangents=False)
    print("XONG", os.path.getsize(os.path.join(OUT, name + ".glb")) // 1024, "KB")
