"""Khẩu Spectre -> spectre.glb. Cách chạy: xem gunlib.py. Chỗ tay cầm, băng đạn, ngắm và đầu nòng giữ đúng mẫu cũ trong tactical.js."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gunlib import *  # noqa: E402,F403




def receiver():
    port = cutter(prof(rect(7.0, 12.6, 3.7, 4.75), 2.4, "dark", x=2.3, bevel=0))
    prof([(-5.0, 4.6), (-5.0, 1.4), (-3.8, -0.2), (-2.6, -0.9), (11.0, -0.9), (12.4, -2.4), (18.8, -2.4), (19.6, -1.0), (22.0, -0.6), (22.0, 4.6)], 4.4, "body", ch=0.55, bevel=0.1, cuts=[port])
    vents = [cutter(prof(rect(14.0 + i * 1.7, 14.9 + i * 1.7, 4.8, 5.5, 0.5), 9, "dark", bevel=0)) for i in range(4)]
    roof([(-4.9, 4.2, 4.7, 5.6, 2.1, 1.3), (-4.2, 4.2, 5.1, 6.1, 2.3, 1.35), (21.0, 4.2, 5.1, 6.1, 2.3, 1.35), (22.0, 4.2, 4.8, 5.7, 2.1, 1.3)], "upper", bevel=0.1, cuts=[port, *vents])
    prof(rect(6.8, 21.0, 3.6, 5.6), 3.0, "dark", bevel=0)
    tube(7.4, 12.4, 4.35, 0.7, "steel", x=1.1, n=12, bevel=0.05)
    pair([(-3.6, 0.2), (6.0, 0.2), (7.2, 1.2), (19.8, 1.2), (20.6, 2.0), (20.0, 3.0), (-3.2, 3.0), (-4.2, 1.8)], 0.32, "hand", 2.28, bevel=0.1)
    pair(rect(9.0, 17.6, 1.75, 1.98, 0.15), 0.1, "g_cyan", 2.44, bevel=0)
    for u, y in ((-2.9, 1.6), (6.2, 2.2), (20.9, 3.6)):
        screw(u, y, 2.56 if u < 20 else 2.36, 0.4)
    for s in (-1, 1):
        prof([(0.2, 1.9), (3.0, 1.55), (3.3, 2.0), (0.4, 2.45)], 0.28, "steel", x=s * 2.56, bevel=0.06)
    # cần kéo khoá nòng bên trái (tay trái với ra vỗ)
    slot = rect(8.4, 14.6, 3.85, 4.2)
    prof(slot, 0.16, "dark", x=-2.36, bevel=0)
    pin(10.0, 4.0, -3.7, -2.3, 0.44, "steel", n=12)
    pin(10.0, 4.0, -4.0, -3.2, 0.62, "dark", n=12)


def front():
    slots = [cutter(prof([(22.6 + i * 2.9, 1.5), (24.4 + i * 2.9, 1.5), (25.2 + i * 2.9, 3.4), (23.4 + i * 2.9, 3.4)], 9, "dark", bevel=0)) for i in range(3)]
    prof([(21.6, -0.5), (30.0, -0.3), (31.6, 1.0), (31.6, 4.4), (30.6, 5.3), (21.6, 5.3)], 4.4, "hand", ch=0.9, bevel=0.1, cuts=slots)
    prof(rect(22.2, 30.4, 1.0, 4.0), 2.4, "dark", bevel=0)
    roof([(21.4, 5.0, 5.5, 6.05, 1.6, 1.0), (27.8, 5.0, 5.5, 6.05, 1.6, 1.0), (29.6, 5.0, 5.2, 5.5, 1.4, 0.9)], "upper", bevel=0.08)  # gờ đỡ ray
    # giảm thanh tích hợp: có rãnh dọc và vòng nhám
    y = 3.0
    bore = cutter(tube(44, 52, y, 0.6, "dark", bevel=0))
    lathe([(30.6, 1.7), (31.0, 2.0), (32.0, 2.0), (32.3, 1.8)], y, "steel", n=20, bevel=0.05)
    lathe([(32.2, 1.8), (32.8, 2.12), (46.6, 2.12), (47.2, 1.95)], y, "dark", n=20, bevel=0.07)
    for i in range(6):
        u = 34.4 + i * 2.0
        lathe([(u, 2.1), (u + 0.15, 2.24), (u + 0.95, 2.24), (u + 1.1, 2.1)], y, "body", n=20, bevel=0)
    lathe([(47.0, 2.0), (47.3, 2.2), (48.8, 2.2), (49.4, 1.9), (49.6, 1.2)], y, "hand", n=20, bevel=0.06, cuts=[bore])
    # tay nắm trước
    t = -0.25
    d = lambda s: (26.2 - math.sin(t) * s, -0.2 - math.cos(t) * s)
    loft([octa(0, *d(s), w, q, t) for s, w, q in ((0, 2.9, 4.6), (0.9, 2.8, 3.4), (2.2, 2.7, 2.9), (4.2, 2.8, 3.1), (5.0, 2.7, 3.2), (5.3, 2.3, 2.7))], "grip", bevel=0.1)


def magazine():
    k = {"part": "mag"}
    t = 0.14
    d = lambda s: (15.3 + math.sin(t) * s, 0.4 - math.cos(t) * s)
    loft([octa(0, *d(s), 2.8, 4.2, t, 0.2) for s in (0, 16.6)], "dark", bevel=0.09, **k)
    q = lambda s, f: (d(s)[0] + f * math.cos(t), d(s)[1] + f * math.sin(t))
    pair([q(4.0, -1.2), q(4.0, 1.2), q(15.6, 1.2), q(15.6, -1.2)], 0.24, "hand", 1.42, bevel=0.07, **k)
    for i in range(4):  # lỗ xem đạn
        pin(*q(6.4 + i * 2.4, 0), -1.6, 1.6, 0.4, "brass", n=10, bevel=0, **k)
    loft([octa(0, *d(s), w, z, t) for s, w, z in ((16.0, 3.1, 4.6), (17.5, 3.2, 4.8), (17.9, 2.9, 4.4))], "hand", bevel=0.1, **k)
    prof([q(15.75, -1.6), q(15.75, 1.6), q(16.0, 1.6), q(16.0, -1.6)], 3.0, "g_cyan", bevel=0, **k)


def stock():
    # hai thanh thép và đế vai
    prof([(-4.6, 5.2), (-4.6, 2.2), (-6.4, 2.8), (-6.4, 4.9)], 4.0, "dark", ch=0.4, bevel=0.1)
    pair([(-5.0, 3.4), (-17.6, 3.4), (-17.6, 4.6), (-5.0, 4.6)], 0.9, "steel", 1.6, bevel=0.14)
    prof([(-9.0, 3.6), (-9.0, 4.4), (-10.2, 4.4), (-10.2, 3.6)], 2.6, "dark", bevel=0.08)
    prof([(-16.8, 5.1), (-18.6, 5.3), (-19.8, 4.6), (-19.5, -2.0), (-18.8, -2.7), (-17.6, -2.6), (-17.4, -0.6), (-16.6, 2.4)], 4.0, "hand", ch=0.5, bevel=0.12)
    for i in range(5):
        prof(rect(-19.95 + i * 0.04, -19.3, 3.0 - i * 1.15, 3.7 - i * 1.15), 3.1, "grip", bevel=0.1)


def grip():
    hole = cutter(prof([(3.4, -0.6), (3.6, -3.4), (4.3, -4.0), (8.6, -4.0), (9.9, -3.0), (10.2, -0.6)], 6, "dark", bevel=0))
    prof([(2.4, -0.7), (2.8, -4.0), (3.8, -4.6), (9.0, -4.6), (10.8, -3.4), (11.4, -0.7)], 1.3, "body", bevel=0.1, cuts=[hole])
    trigger_blade(5.9, -0.7, 2.8)
    hand_grip((1.25, -0.4), 0.28, [(-0.6, 3.0, 5.2, 0), (1.0, 3.0, 4.6, 0.1), (3.0, 3.2, 4.3, -0.05), (5.4, 3.35, 4.3, 0), (7.6, 3.3, 4.3, 0.03), (9.0, 3.45, 4.8, 0.1), (9.5, 3.3, 4.7, 0.1)])


receiver()
front()
magazine()
stock()
grip()
pic_rail(-2.4, 28.6, 5.95, (3.2, 9.8), w=1.6)
holo(8.9, 4.2, 6.0, "red", 0.86)
finish("spectre")
