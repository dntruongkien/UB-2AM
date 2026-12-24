"""Khẩu Classic -> classic.glb. Cách chạy: xem gunlib.py. Chỗ tay cầm, băng đạn, ngắm và đầu nòng giữ đúng mẫu cũ trong tactical.js."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gunlib import *  # noqa: E402,F403



def slide():
    k = {"part": "slide"}
    port = cutter(prof([(5.0, 4.15), (9.8, 4.15), (9.8, 7), (5.0, 7)], 3.0, "dark", x=1.25, bevel=0))
    serr = [cutter(prof(rect(-2.3 + i * 0.75, -1.95 + i * 0.75, 2.7, 5.2, 0.45), 0.6, "dark", x=s * 1.85, bevel=0)) for i in range(5) for s in (-1, 1)]
    serr += [cutter(prof(rect(12.6 + i * 0.85, 12.98 + i * 0.85, 2.7, 5.0, 0.45), 0.6, "dark", x=s * 1.85, bevel=0)) for i in range(4) for s in (-1, 1)]
    flat = [cutter(prof([(1.9, 5.45), (4.6, 5.45), (4.6, 7), (1.9, 7)], 0.9, "dark", bevel=0)), cutter(prof([(10.6, 5.4), (16.2, 5.4), (16.2, 7), (10.6, 7)], 0.9, "dark", bevel=0))]
    roof([(-3.0, 2.35, 4.3, 5.3, 1.7, 1.15), (-2.6, 2.2, 4.75, 5.75, 1.82, 1.2), (16.6, 2.2, 4.75, 5.75, 1.82, 1.2), (18.0, 2.5, 4.6, 5.55, 1.72, 1.1), (18.6, 2.9, 4.4, 5.25, 1.55, 1.0)],
         "upper", bevel=0.09, cuts=[port, *serr, *flat], **k)
    # tấm vát sáng dọc hai má, vạch xanh
    pair([(4.2, 2.45), (11.6, 2.45), (12.1, 3.2), (11.5, 3.85), (3.4, 3.85)], 0.2, "steel", 1.84, bevel=0.07, **k)
    pair(rect(5.2, 10.6, 2.95, 3.15, 0.1), 0.08, "g_cyan", 1.96, bevel=0, **k)
    prof([(5.6, 3.6), (9.4, 3.6), (9.4, 4.5), (5.6, 4.5)], 0.35, "steel", x=1.62, bevel=0.06, **k)  # móc vỏ đạn
    # điểm ruồi ba chấm
    prof([(-2.8, 5.5), (-1.4, 5.5), (-1.6, 6.15), (-2.7, 6.15)], 2.9, "dark", bevel=0.06, **k)
    pair([(-2.7, 6.0), (-1.7, 6.0), (-1.9, 6.95), (-2.6, 6.95)], 0.75, "dark", 1.05, bevel=0.06, **k)
    prof([(16.3, 5.5), (18.2, 5.3), (17.7, 6.95), (17.1, 6.95)], 0.55, "dark", bevel=0.06, **k)
    for x in (-1.05, 1.05):
        tube(-2.78, -2.6, 6.5, 0.2, "g_green", x=x, n=8, bevel=0, **k)
    prof(rect(16.75, 17.1, 6.35, 6.75), 0.36, "g_cyan", bevel=0, **k)


def body():
    k = 3.8
    bore = cutter(tube(15, 22, k, 0.52, "dark", bevel=0))
    lathe([(4.9, 0.98), (19.3, 0.98), (19.8, 0.86)], k, "steel", cuts=[bore], bevel=0.05)
    lathe([(4.6, 0.8), (10.2, 0.8)], 1.75, "steel", n=10, bevel=0.05)  # lò xo đẩy về
    # khung: có đuôi hải ly, ray phụ kiện trước
    prof([(-3.9, 2.1), (-4.4, 1.2), (-3.4, 0.7), (-2.6, -0.4), (0.4, -1.2), (3.6, -1.2), (4.2, 0.0), (8.9, 0.0), (9.6, -0.75), (17.2, -0.75), (18.0, 0.2), (18.0, 1.6), (17.4, 2.25), (-2.9, 2.25)], 3.25, "body", ch=0.35, bevel=0.1)
    for i in range(4):  # khấc ray
        prof(rect(10.6 + i * 1.7, 11.5 + i * 1.7, -1.05, -0.4), 2.7, "dark", bevel=0.05)
    pair([(4.6, 0.55), (16.2, 0.55), (16.9, 1.2), (16.2, 1.8), (4.0, 1.8)], 0.2, "hand", 1.65, bevel=0.07)
    for u in (1.4, 12.8):
        screw(u, 1.15, 1.78, 0.32)
    for s in (-1, 1):  # chốt trượt, khoá an toàn
        prof([(0.4, 1.4), (3.6, 1.55), (3.9, 2.05), (0.2, 2.05)], 0.3, "steel", x=s * 1.78, bevel=0.06)
        prof([(-2.8, 1.3), (-1.2, 1.25), (-0.9, 1.9), (-2.6, 2.1)], 0.3, "steel", x=s * 1.78, bevel=0.06)
    prof([(-3.0, 2.3), (-4.1, 3.0), (-4.3, 4.1), (-3.5, 4.4), (-2.8, 3.4)], 0.9, "steel", bevel=0.1)  # búa


def trigger():
    hole = cutter(prof([(3.7, 0.4), (3.5, -1.5), (4.1, -2.15), (7.4, -2.15), (8.1, -1.3), (8.1, 0.4)], 6, "dark", bevel=0))
    prof([(2.6, 0.3), (2.4, -2.1), (3.2, -2.75), (8.0, -2.75), (9.0, -2.2), (9.0, 0.3)], 1.35, "body", bevel=0.1, cuts=[hole])
    trigger_blade(4.9, 0.2, 2.2, 0.65)


def grip():
    hand_grip((1.25, 1.0), 0.26, [(0, 2.9, 5.2, 0), (1.6, 3.0, 4.75, 0.1), (3.2, 3.2, 4.75, 0), (5.2, 3.35, 4.65, -0.05), (7.6, 3.35, 4.75, 0), (9.6, 3.45, 5.1, 0.08), (10.3, 3.4, 5.1, 0.08)], cap=None)
    at = hand_grip((1.25, 1.0), 0.26, [(3.0, 3.42, 2.9, -0.1), (3.4, 3.62, 3.2, -0.1), (8.4, 3.66, 3.2, -0.1), (8.9, 3.5, 2.9, -0.1)], role="hand", cap=None, bevel=0.08)
    for i in range(5):
        a = [at(3.9 + i * 0.95, f) for f in (-0.75, 0.55)]
        prof([a[0], a[1], (a[1][0] - 0.12, a[1][1] - 0.4), (a[0][0] - 0.12, a[0][1] - 0.4)], 3.84, "grip", bevel=0.05)
    pin(*at(2.0, 1.9), -1.85, 1.85, 0.36, "steel")


def magazine():
    k = {"part": "mag"}
    t = 0.26
    ax = (-math.sin(t), -math.cos(t))
    p = lambda s: (1.45 + ax[0] * s, 1.0 + ax[1] * s)
    loft([octa(0, *p(s), 2.4, 3.6, t, 0.2) for s in (0.6, 10.6)], "steel", bevel=0.08, **k)
    loft([octa(0, *p(s), w, d, t) for s, w, d in ((10.45, 3.6, 5.4), (11.3, 3.75, 5.7), (11.8, 3.5, 5.3))], "hand", bevel=0.1, **k)
    tube(1.4, 3.2, 1.35, 0.42, "brass", n=8, **k)  # viên đạn trên cùng


for f in (slide, body, trigger, grip, magazine):
    f()
finish("classic")
