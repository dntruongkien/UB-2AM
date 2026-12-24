"""Bốn skin xịn -> kuronami.glb, gaia.glb, oni.glb, blastx.glb.

Hình khối lấy từ mẫu JS đã duyệt (public/js/kuronamiVandal.js...) qua xuat-skin.mjs, ở đây bo cạnh,
bỏ mặt khuất, thêm chất liệu (vải quấn, sơn mài, vỏ rễ, pha lê, nhựa) rồi nướng ảnh.
    python skin.py <thư_mục_ra> [cỡ_ảnh] --skin=oni --json=<thư_mục_json> [--khong-nuong]
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gunlib import *  # noqa: E402,F403

opt = lambda k: next(a.split("=", 1)[1] for a in ARGS if a.startswith("--" + k + "="))
SKIN = opt("skin")
# màu trong mẫu JS -> (nhám, kim loại, màu mòn cạnh, độ mòn, độ sần, kiểu vân, góc làm mượt)
XUOC, VAI, DAY, GO, PHALE = "xuoc", "vai", "day", "go", "phale"
LOOK = {
    "kuronami": {
        "#d6d3d6": (0.24, 0.80, 0xFFFFFF, 0.55, 0.02, XUOC, 30), "#acb4cd": (0.34, 0.65, 0xE3E9F6, 0.60, 0.03, XUOC, 30), "#bcc5da": (0.30, 0.65, 0xF0F4FC, 0.60, 0.03, XUOC, 30),
        "#6a6f86": (0.42, 0.55, 0xA9B1C9, 0.60, 0.05, None, 30), "#202128": (0.55, 0.30, 0x555A6B, 0.45, 0.08, None, 30), "#e8e8ee": (0.88, 0.00, 0xFFFFFF, 0.20, 0.30, VAI, 40),
        "#a9c2ff": (0.10, 0.20, 0xEAF1FF, 0.30, 0.00, PHALE, 10)},
    "gaia": {"#ffffff": (0.78, 0.00, 0xFFFFFF, 0.15, 0.40, GO, 75), "#d8202f": (0.14, 0.10, 0xFF5040, 0.12, 0.00, PHALE, 8)},
    "oni": {
        "#9b3032": (0.30, 0.10, 0xD98A6A, 0.35, 0.00, None, 30), "#47474c": (0.36, 0.20, 0x8E8E96, 0.45, 0.01, None, 30), "#17171a": (0.50, 0.15, 0x46464E, 0.40, 0.06, None, 30),
        "#74747a": (0.34, 0.60, 0xB9B9C2, 0.50, 0.03, None, 35), "#64646a": (0.34, 0.45, 0xA6A6AE, 0.45, 0.03, None, 35), "#bdb9bd": (0.22, 0.90, 0xF4F1F4, 0.45, 0.02, XUOC, 32),
        "#f0b545": (0.24, 0.95, 0xFFE3A0, 0.50, 0.02, None, 32), "#7a2626": (0.82, 0.00, 0xB45A4C, 0.30, 0.20, DAY, 60), "#4a1719": (0.86, 0.00, 0x7A3030, 0.30, 0.20, DAY, 60),
        "#c9c2bd": (0.30, 0.55, 0xF6F0E8, 0.45, 0.04, XUOC, 60), "#e4e0da": (0.32, 0.00, 0xFFFFFF, 0.20, 0.02, None, 50)},
    "blastx": {c: (r, 0.0, w, 0.30, 0.02, None, 32) for c, r, w in (
        ("#6cc53c", 0.24, 0xB5EE8E), ("#3a9422", 0.28, 0x7CC862), ("#a552c4", 0.24, 0xDB9CF0), ("#62248c", 0.30, 0x9A5CC2), ("#dedfe3", 0.38, 0xFFFFFF), ("#9a9ca3", 0.34, 0xD0D2D8),
        ("#17121c", 0.60, 0x3C3344))} | {"#dd7a30": (0.72, 0.0, 0xF7AC70, 0.25, 0.60, None, 40), "#9a4a18": (0.76, 0.0, 0xC97A45, 0.25, 0.60, None, 40)},
}[SKIN]
# sơn bóng phản chiếu trời nên nhìn nhạt hơn vật liệu cũ: hạ màu gốc xuống một chút cho đúng sắc đã duyệt
DARKER = {"#47474c": 0x36363B, "#17171a": 0x121215, "#9b3032": 0x90262A, "#dedfe3": 0xCFD0D5}
BEVEL = {"kuronami": 0.07, "blastx": 0.06, "oni": 0.0, "gaia": 0.0}[SKIN]  # cm; hai skin kia đã nhiều mặt, cạnh bo bằng ảnh pháp tuyến
ROLES.clear()
GLOW.clear()
sharp = {}

for d in json.load(open(os.path.join(opt("json"), SKIN + ".json"))):
    hexa, name = d["color"], d["color"].strip("#")
    if d["glow"]:
        GLOW[name] = int(name, 16)
    else:
        rough, metal, worn, amt, grain, van, ang = LOOK[hexa]
        ROLES[name] = (DARKER.get(hexa, int(name, 16)), rough, metal, worn, amt, grain, {"van": van, "dinh": True, "soi": 0.8 if metal >= 0.5 else 0.35, **({"phat": d["emissive"][1]} if d["emissive"] else {})})
        if van == GO:  # màu nằm ở đỉnh lưới, vật liệu gốc là trắng
            ROLES[name][6]["xa"] = 0x98A2BB
        sharp[name] = ang
    raw = van in (GO, PHALE) if not d["glow"] else False  # rễ và pha lê: giữ nguyên lưới và màu từng mặt
    P, C = d["pos"], d["col"]
    bm = bmesh.new()
    sac = bm.loops.layers.float_color.new("sac")
    seen = {}
    for t in range(0, len(P), 9):
        vs = []
        for i in range(t, t + 9, 3):
            q = (P[i], -P[i + 2], P[i + 1])  # three (x, y, z) -> Blender (x, u, y)
            k = tuple(round(e * 400) for e in q)
            vs.append(seen.get(k) or seen.setdefault(k, bm.verts.new(q)))
        if len(set(vs)) < 3 or bm.faces.get(vs):
            continue
        f = bm.faces.new(vs)
        for lp, i in zip(f.loops, range(t, t + 9, 3)):
            lp[sac] = (*C[i:i + 3], 1)
    if not raw:
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.2), verts=bm.verts, edges=bm.edges)
        bm.normal_update()
        for f in bm.faces:  # mép vát sáng hơn mặt phẳng, như mẫu JS
            k = 1 + (d["edge"] - 1) * 0.6 if 0.12 < abs(f.normal.x) < 0.93 else 1
            for lp in f.loops:
                lp[sac] = (k, k, k, 1)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    me.materials.append(material(name))
    if BEVEL and not raw and not d["glow"] and hexa not in ("#17121c", "#dd7a30", "#9a4a18", "#9a9ca3"):
        mod = o.modifiers.new("vat", "BEVEL")
        mod.width, mod.segments, mod.limit_method, mod.angle_limit, mod.use_clamp_overlap = BEVEL, 1, "ANGLE", math.radians(40), True
    objs.append((o, d["part"]))

finish(SKIN, cull=True, sharp=sharp, jpeg=82)
