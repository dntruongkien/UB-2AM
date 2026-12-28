"""Dựng bề mặt và lá cây của map THPT Uông Bí bằng Blender, chụp thẳng từ trên xuống thành ảnh lặp liền mạch.

    python be-mat-truong.py <thư_mục_ra> [tên ...]     # cần: pip install bpy openexr numpy pillow

Tên: nhua gach ton vo vua la bui tue tung. Không ghi tên thì làm hết (khoảng 3 phút, máy 4 nhân, không cần card đồ họa).
Mỗi bề mặt ra 2 ảnh .webp: màu (đã nhân bóng kẽ) và *-noi (hướng mặt, để đá, mạch gạch, sóng tôn bắt nắng).
Lá cây ra 1 ảnh có nền trong suốt.
"""
import math
import os
import random
import sys

import bpy
import numpy as np
import OpenEXR
from PIL import Image

OUT = os.path.abspath(sys.argv[1])
NAMES = sys.argv[2:] or ["nhua", "gach", "ton", "vo", "vua", "la", "bui", "tue", "tung"]
os.makedirs(OUT, exist_ok=True)


def lin(h):
    return [(((h >> s) & 255) / 255) ** 2.2 for s in (16, 8, 0)]


class Mesh:
    """Gom nhiều mảnh thành một lưới có màu từng mặt."""

    def __init__(self):
        self.v, self.f, self.c, self.n = [], [], [], 0

    def add(self, v, f, c):
        v = np.asarray(v, float)
        self.v.append(v)
        self.f += [[i + self.n for i in q] for q in f]
        self.c += [c] * len(f)
        self.n += len(v)

    def build(self, name, smooth=True):
        me = bpy.data.meshes.new(name)
        me.from_pydata(np.concatenate(self.v).tolist(), [], self.f)
        at = me.color_attributes.new("mau", "FLOAT_COLOR", "CORNER")
        cols = np.repeat(np.array([list(c) + [1] for c in self.c], np.float32), [len(q) for q in self.f], 0)
        at.data.foreach_set("color", cols.ravel())
        me.polygons.foreach_set("use_smooth", [smooth] * len(me.polygons))
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        t = m.node_tree
        a = t.nodes.new("ShaderNodeVertexColor")
        a.layer_name = "mau"
        t.links.new(a.outputs[0], t.nodes["Principled BSDF"].inputs["Base Color"])
        me.materials.append(m)
        return o


def start(w, h, px, py, spp, ao):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = spp
    s.cycles.use_denoising = False
    s.cycles.use_adaptive_sampling = False
    s.cycles.max_bounces = 2
    s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y = px, py
    s.render.resolution_percentage = 100
    s.world = bpy.data.worlds.new("w")
    s.world.light_settings.distance = ao
    vl = s.view_layers[0]
    vl.use_pass_diffuse_color = vl.use_pass_normal = vl.use_pass_ambient_occlusion = True
    c = bpy.data.cameras.new("c")
    c.type = "ORTHO"
    c.ortho_scale = max(w, h)
    o = bpy.data.objects.new("c", c)
    o.location = (w / 2, h / 2, 5)
    s.collection.objects.link(o)
    s.camera = o
    return s


def shoot(s):
    """Chụp, trả về màu, hướng mặt, bóng kẽ, độ đục. Hàng đầu = mép trên ảnh."""
    f = f"/tmp/be-mat-{os.getpid()}.exr"
    im = s.render.image_settings
    if hasattr(im, "media_type"):
        im.media_type = "MULTI_LAYER_IMAGE"
    im.file_format = "OPEN_EXR_MULTILAYER"
    im.color_depth = "16"
    s.render.filepath = f
    bpy.ops.render.render(write_still=True)
    parts = {p.name().split(".")[-1]: p.channels for p in OpenEXR.File(f, separate_channels=True).parts}

    def get(name, letters):
        return np.stack([parts[name][f"ViewLayer.{name}.{x}"].pixels for x in letters], -1).astype(np.float32)

    col, nor = get("Diffuse Color", "RGB"), get("Normal", "XYZ")
    ao, a = get("Ambient Occlusion", "R")[..., 0], get("Combined", "A")[..., 0]
    os.remove(f)
    return col, nor, ao, a


def srgb(x):
    return (np.clip(x, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)


def save(name, rgb, nor=None, q=86):
    Image.fromarray(srgb(rgb)).save(f"{OUT}/{name}.webp", quality=q, method=6)
    if nor is not None:
        n = nor / (np.linalg.norm(nor, axis=2, keepdims=True) + 1e-6)
        Image.fromarray(((n * 0.5 + 0.5) * 255 + 0.5).clip(0, 255).astype(np.uint8)).save(f"{OUT}/{name}-noi.webp", quality=88, method=6)
    print("xong", name, flush=True)


def fnoise(n, beta, seed):
    """Nhiễu mây lặp liền mạch, 0..1."""
    r = np.random.default_rng(seed)
    f = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n))
    f[0, 0] = 1e9
    x = np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) / f ** (beta / 2)).real
    lo, hi = np.percentile(x, [1, 99])
    return np.clip((x - lo) / (hi - lo), 0, 1)


ICO_V = None


def ico():
    global ICO_V
    if ICO_V is None:
        p = (1 + 5 ** 0.5) / 2
        v = np.array([[-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1]]) / math.hypot(1, p)
        f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
        ICO_V = v, f
    return ICO_V


# ------------------------------------------------------------------ nhựa đường: đá dăm lộ trên nền nhựa
def nhua():
    W = 2.4
    s = start(W, W, 1024, 1024, 24, 0.02)
    m = Mesh()
    m.add([[-1, -1, 0], [W + 1, -1, 0], [W + 1, W + 1, 0], [-1, W + 1, 0]], [[0, 1, 2, 3]], lin(0x46474B))
    r = random.Random(5)
    iv, jf = ico()
    tones = [0x626368, 0x6D6E72, 0x595A5F, 0x77777A, 0x525358, 0x84827C]
    for _ in range(30000):
        x, y = r.random() * W, r.random() * W
        k = 0.004 + 0.0065 * r.random() ** 2
        a = r.random() * 6.28
        ca, sa = math.cos(a), math.sin(a)
        v = iv * [k * (1 + r.random() * 0.5), k, k * 0.55]
        v = np.stack([v[:, 0] * ca - v[:, 1] * sa, v[:, 0] * sa + v[:, 1] * ca, v[:, 2] - k * 0.12 * r.random()], 1)
        c = lin(r.choice(tones))
        for ox in ([0, W] if x < 0.02 else [0, -W] if x > W - 0.02 else [0]):
            for oy in ([0, W] if y < 0.02 else [0, -W] if y > W - 0.02 else [0]):
                m.add(v + [x + ox, y + oy, 0], jf, c)
    m.build("nhua", False)
    col, nor, ao, _ = shoot(s)
    big = fnoise(1024, 3.2, 3)[..., None]
    nor[..., :2] *= 0.75
    save("nhua", col * (0.6 + 0.4 * ao[..., None]) * (0.88 + 0.24 * big), nor, 80)


# ------------------------------------------------------------------ gạch sân: viên 30 cm có rãnh chữ thập, hàng gạch đỏ kẻ ô 6 m
def gach():
    W = 6.0
    N = 20
    c = W / N
    s = start(W, W, 2048, 2048, 20, 0.05)
    m = Mesh()
    m.add([[-1, -1, -0.012], [W + 1, -1, -0.012], [W + 1, W + 1, -0.012], [-1, W + 1, -0.012]], [[0, 1, 2, 3]], lin(0x9A8F85))
    r = random.Random(8)

    def slab(x0, y0, x1, y1, col, tilt):
        b = 0.006
        z = [tilt[0] * (x - (x0 + x1) / 2) + tilt[1] * (y - (y0 + y1) / 2) for x, y in [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]]
        v = [[x0, y0, -0.012], [x1, y0, -0.012], [x1, y1, -0.012], [x0, y1, -0.012],
             [x0 + b, y0 + b, z[0]], [x1 - b, y0 + b, z[1]], [x1 - b, y1 - b, z[2]], [x0 + b, y1 - b, z[3]]]
        m.add(v, [[4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], col)

    g = 0.0035
    red = 0.075  # nửa bề rộng hàng gạch đỏ
    for j in range(N):
        for i in range(N):
            t = r.random()
            base = np.array(lin(0xCCC0B7 if t < 0.8 else 0xBDB0A6 if t < 0.93 else 0xD8CFC7)) * (0.9 + 0.2 * r.random())
            tilt = (r.gauss(0, 0.006), r.gauss(0, 0.006))
            for q in range(2):
                for p in range(2):
                    x0, x1 = i * c + p * c / 2 + g, i * c + (p + 1) * c / 2 - g
                    y0, y1 = j * c + q * c / 2 + g, j * c + (q + 1) * c / 2 - g
                    x0, x1 = max(x0, red + g), min(x1, W - red - g)
                    y0, y1 = max(y0, red + g), min(y1, W - red - g)
                    if x1 - x0 > 0.02 and y1 - y0 > 0.02:
                        slab(x0, y0, x1, y1, base * (0.96 + 0.08 * r.random()), tilt)
    for k in range(N):
        for half in (0, 1):
            a0, a1 = k * c + half * c / 2 + g, k * c + (half + 1) * c / 2 - g
            col = np.array(lin(0xA2584C)) * (0.85 + 0.3 * r.random())
            for off in (0, W):
                slab(a0, off - red + g, a1, off + red - g, col, (0, 0))
                if a0 > red and a1 < W - red:
                    slab(off - red + g, a0, off + red - g, a1, col, (0, 0))
    m.build("gach", False)
    col, nor, ao, _ = shoot(s)
    d = fnoise(2048, 2.6, 11)[..., None]
    e = fnoise(2048, 1.0, 12)[..., None]
    col = col * (0.62 + 0.38 * ao[..., None]) * (0.84 + 0.24 * d) * (0.93 + 0.14 * e)
    # Vết ẩm, rêu nhẹ trong rãnh ở các mảng tối
    damp = np.clip((0.34 - d) * 3, 0, 1) * (1 - ao[..., None])
    col = col * (1 - damp) + np.array(lin(0x5B5C48)) * damp
    save("gach", col, nor, 82)


# ------------------------------------------------------------------ tôn sóng ngói (xám, game nhân với màu mái)
def ton():
    W = 1.2
    s = start(W, W, 1024, 1024, 24, 0.05)
    m = Mesh()
    nx, ny = 192, 3
    step = W / ny
    for j in range(-1, ny + 1):
        ys = [j * step - 0.012, j * step, j * step + step * 0.12, j * step + step + 0.01]
        hs = [-0.012, 0.012, 0.014, -0.004]
        xs = np.linspace(-0.1, W + 0.1, nx * 7 // 6)
        wave = 0.021 * np.abs(np.sin(xs / 0.2 * math.pi)) ** 0.75
        v = np.concatenate([np.stack([xs, np.full_like(xs, y), wave + h], 1) for y, h in zip(ys, hs)])
        n = len(xs)
        f = [[k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i] for k in range(3) for i in range(n - 1)]
        m.add(v, f, lin(0xF0F0F0))
    m.build("ton")
    col, nor, ao, _ = shoot(s)
    d = fnoise(1024, 2.4, 21)[..., None]
    streak = np.repeat(fnoise(1024, 1.4, 22)[:1], 1024, 0)[..., None]
    save("ton", col * (0.35 + 0.65 * ao[..., None]) * (0.86 + 0.2 * d) * (0.92 + 0.12 * streak), nor, 82)


def relief(h, size, depth):
    """Hướng mặt tính từ độ cao h (0..1), cạnh ảnh dài size mét, chỗ cao nhất nhô depth mét."""
    k = depth * h.shape[0] / size
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k / 2
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * k / 2
    return np.stack([-dx, -dy, np.ones_like(h)], -1).astype(np.float32)


# ------------------------------------------------------------------ vỏ cây và vữa tường (tính từ độ cao, không cần chụp)
def vo():
    n = 512
    r = np.random.default_rng(31)
    fx, fy = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n)
    f = np.hypot(fx, fy * 5)  # kéo dài theo thân cây
    f[0, 0] = 1e9
    x = np.fft.ifft2(np.fft.fft2(r.standard_normal((n, n))) / f ** 1.6 * (f > 2)).real
    x /= np.abs(x).max()
    ridge = np.clip(1 - np.abs(x) * 7, 0, 1)  # đường nứt
    h = np.clip(0.75 - ridge * 0.7 + x * 0.6 + 0.12 * fnoise(n, 0.8, 32), 0, 1)
    lichen = np.clip((fnoise(n, 2.2, 33) - 0.66) * 4, 0, 1)[..., None]
    col = np.array(lin(0x4A3B2E)) * (1 - h[..., None]) + np.array(lin(0x9C8B77)) * h[..., None]
    col = col * (1 - lichen * 0.55) + np.array(lin(0xA9AE98)) * lichen * 0.55
    save("vo", col, relief(h, 1.6, 0.03), 82)


def vua():
    h = 0.6 * fnoise(512, 0.9, 41) + 0.4 * fnoise(512, 2.4, 42)
    n = relief(h, 1.6, 0.006)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(((n * 0.5 + 0.5) * 255 + 0.5).astype(np.uint8)).save(f"{OUT}/vua-noi.webp", quality=80, method=6)


# ------------------------------------------------------------------ lá cây
def leaf(m, base, ang, L, w, tilt, curl, col, seg=5, fold=0.25, point=0.75):
    """Một chiếc lá cong gập theo gân giữa, gốc ở base, mọc theo hướng ang."""
    ca, sa = math.cos(ang), math.sin(ang)
    v = []
    for k in range(seg + 1):
        t = k / seg
        half = w * math.sin(math.pi * min(1, t ** point * 0.97 + 0.015)) * (1 if t < 1 else 0)
        x = L * t
        z = math.sin(tilt) * x - curl * L * t * t
        for sd in (-1, 0, 1):
            y = sd * half
            v.append([base[0] + x * ca * math.cos(tilt) - y * sa, base[1] + x * sa * math.cos(tilt) + y * ca, base[2] + z + abs(y) * fold])
    f = []
    for k in range(seg):
        a = k * 3
        f += [[a, a + 3, a + 4, a + 1], [a + 1, a + 4, a + 5, a + 2]]
    m.add(v, f, col)
    # gân giữa sáng hơn
    g = [[p[0], p[1], p[2] + 0.002] for p in v[1::3]]
    rib = w * 0.05
    vv = []
    for p in g:
        vv += [[p[0] + sa * rib, p[1] - ca * rib, p[2]], [p[0] - sa * rib, p[1] + ca * rib, p[2]]]
    m.add(vv, [[k * 2, k * 2 + 2, k * 2 + 3, k * 2 + 1] for k in range(seg)], [min(1, c * 1.5 + 0.03) for c in col])


def stick(m, a, b, r, col):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    n = np.array([-d[1], d[0], 0]) / (np.hypot(d[0], d[1]) + 1e-9) * r
    up = np.array([0, 0, r])
    m.add([a - n, a + up, a + n, b - n, b + up, b + n], [[0, 3, 4, 1], [1, 4, 5, 2]], col)


def cutout(name, s, light=0.5):
    """Màu lá có chút nắng xiên, viền trong suốt được kéo màu ra để không có quầng đen."""
    col, nor, ao, a = shoot(s)
    sun = np.clip(nor @ (np.array([-0.4, 0.5, 0.77])), 0, 1)
    a1 = np.clip(a, 1e-3, 1)[..., None]
    rgb = col / a1 * (0.35 + 0.65 * (ao / a1[..., 0])[..., None]) * (1 - light + light * 1.35 * sun[..., None])
    solid = a > 0.6
    out = np.where(solid[..., None], rgb, 0)
    w = solid.astype(np.float32)
    for sh in [1, 2, 4, 8, 16, 32]:  # loang màu ra vùng trong suốt
        acc, ww = out * w[..., None], w.copy()
        for dx, dy in [(sh, 0), (-sh, 0), (0, sh), (0, -sh)]:
            acc += np.roll(out * w[..., None], (dy, dx), (0, 1))
            ww += np.roll(w, (dy, dx), (0, 1))
        fill = (w == 0) & (ww > 0)
        out[fill] = acc[fill] / ww[fill][:, None]
        w[fill] = 1
    out[w == 0] = rgb[solid].mean(0)
    im = np.dstack([srgb(out), (np.clip(a, 0, 1) * 255).astype(np.uint8)])
    Image.fromarray(im).save(f"{OUT}/{name}.webp", quality=84, method=6, exact=True)
    print("xong", name, "độ phủ %.2f" % a.mean(), flush=True)


def greens(r, base, spread=0.25):
    c = np.array(lin(r.choice(base)))
    return (c * (1 - spread / 2 + spread * r.random())).tolist()


# Chùm lá cây bóng mát (bàng, xà cừ): cành toả ra, lá bầu dục xếp lớp
def la():
    s = start(1, 1, 512, 512, 48, 0.12)
    m = Mesh()
    r = random.Random(3)
    c = (0.5, 0.5)
    pal = [0x4F7A2C, 0x5F8B35, 0x40691F, 0x74A040, 0x35591E, 0x86AC4C]
    for b in range(19):
        a = b / 19 * 6.283 + r.gauss(0, 0.12)
        R = (0.38 if b % 2 else 0.27) + 0.05 * r.random()
        tip = [c[0] + math.cos(a) * R, c[1] + math.sin(a) * R, 0.05 * r.random()]
        stick(m, [*c, 0], tip, 0.004, lin(0x5A4630))
        for k in range(13):
            t = 0.16 + 0.84 * k / 12
            p = [c[0] + (tip[0] - c[0]) * t, c[1] + (tip[1] - c[1]) * t, 0.02 + 0.10 * r.random()]
            la_ = a + (1 if k % 2 else -1) * (0.5 + 0.7 * r.random()) * (1.1 - 0.5 * t)
            leaf(m, p, la_, 0.075 + 0.045 * r.random(), 0.017 + 0.009 * r.random(), r.gauss(0.1, 0.35), 0.2 + 0.3 * r.random(), greens(r, pal))
    m.build("la")
    cutout("la", s)


# Bụi lá dài (chuỗi ngọc, dạ yến thảo quanh bồn): nhìn ngang, gốc ở mép dưới
def bui():
    s = start(1, 1, 512, 512, 48, 0.12)
    m = Mesh()
    r = random.Random(14)
    pal = [0x3E5F26, 0x4B7030, 0x31501F, 0x5E8439, 0x6B8E45]
    for _ in range(44):
        x = 0.12 + 0.76 * r.random()
        h = 0.45 + 0.48 * r.random()
        top = [x + r.gauss(0, 0.07), h, 0.3 * r.random()]
        stick(m, [x, 0, top[2]], top, 0.004, lin(0x4C5A2E))
        for k in range(13):
            t = 0.1 + 0.9 * k / 12
            p = [x + (top[0] - x) * t, h * t, top[2]]
            a = math.pi / 2 + (1 if k % 2 else -1) * (0.45 + 0.75 * r.random())
            leaf(m, p, a, 0.075 + 0.06 * r.random(), 0.0085 + 0.004 * r.random(), r.gauss(0, 0.4), 0.3, greens(r, pal), 4, 0.3, 0.9)
        if r.random() < 0.4:  # hoa tím chuỗi ngọc
            for q in range(5):
                leaf(m, [top[0], min(0.965, top[1]), 0.5], q * 1.2566, 0.02, 0.009, 0.2, 0.1, lin(0x8C6BC0), 3)
    m.build("bui")
    cutout("bui", s)


# Tàu lá vạn tuế / cau: gân giữa cong, hai hàng lá kim; gốc ở mép dưới
def tue():
    s = start(0.5, 1, 256, 512, 48, 0.08)
    m = Mesh()
    r = random.Random(4)
    pal = [0x35561F, 0x46692A, 0x557A33, 0x2B4A1A]
    stick(m, [0.25, 0, 0.05], [0.25, 0.97, 0.05], 0.007, lin(0x7C8A45))
    for k in range(78):
        t = 0.08 + 0.9 * k / 77
        L = 0.23 * math.sin(math.pi * min(1, 0.16 + 0.80 * t)) ** 0.6
        for sd in (-1, 1):
            leaf(m, [0.25, t, 0.05], math.pi / 2 + sd * (1.05 - 0.45 * t + r.gauss(0, 0.04)), L, 0.0052, 0.25 + r.gauss(0, 0.08), 0.35, greens(r, pal), 4, 0.5, 0.6)
    m.build("tue")
    cutout("tue", s)


# Nhánh tùng, trắc bách diệp: vảy nhỏ dày
def tung():
    s = start(1, 1, 512, 512, 48, 0.08)
    m = Mesh()
    r = random.Random(6)
    pal = [0x33542B, 0x41673A, 0x537A45, 0x294723]

    def branch(x, y, a, L, lv):
        n = int(L / 0.016)
        px, py = x, y
        for k in range(n):
            a += r.gauss(0, 0.05)
            px += math.cos(a) * 0.016
            py += math.sin(a) * 0.016
            z = 0.02 + 0.05 * r.random()
            for sd in (-1, 1):
                leaf(m, [px, py, z], a + sd * 0.55, 0.034, 0.0055, 0.2, 0.1, greens(r, pal), 3)
            if lv and k % 3 == 1:
                branch(px, py, a + (0.75 if (k // 3) % 2 else -0.75) + r.gauss(0, 0.12), L * (0.55 - 0.3 * k / n), lv - 1)
    for q in range(5):
        branch(0.5, 0.42, math.pi / 2 + (q - 2) * 0.62, 0.42 - abs(q - 2) * 0.05, 2)
    for q in range(4):
        branch(0.5, 0.45, -math.pi / 2 + (q - 1.5) * 0.8, 0.3, 1)
    m.build("tung")
    cutout("tung", s)


for n in NAMES:
    globals()[n]()
