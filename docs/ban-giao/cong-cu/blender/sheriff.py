"""Khẩu Sheriff -> sheriff.glb; ổ quay là phần "cyl", tâm quay (0, 2.4). Cách chạy: xem gunlib.py. Chỗ tay cầm, băng đạn, ngắm và đầu nòng giữ đúng mẫu cũ trong tactical.js."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gunlib import *  # noqa: E402,F403



C = 2.4  # cao tâm ổ quay
ROLES["upper"] = (0x59616C, 0.32, 0.85, 0xC2CBD6, 0.80, 0.04)


def frame():
    hole = cutter(prof(rect(3.05, 10.15, -0.42, 5.2), 9, "dark", bevel=0))
    prof([(-1.2, 5.2), (-2.4, 3.4), (-2.6, 1.6), (-1.6, -0.2), (0.2, -1.5), (10.6, -1.5), (11.2, -0.6), (11.2, 6.1), (10.4, 6.55), (0.6, 6.55), (-0.2, 6.2)], 3.7, "body", ch=0.5, bevel=0.1, cuts=[hole])
    prof([(0.2, 6.5), (0.6, 7.0), (10.2, 7.0), (10.9, 6.5)], 2.2, "upper", ch=0.25, bevel=0.08)
    pair([(-1.4, 0.7), (0.4, -0.6), (2.5, -0.6), (2.5, 4.9), (-0.4, 4.9), (-1.7, 3.0)], 0.24, "upper", 1.92, bevel=0.08)
    pair(rect(4.0, 9.4, 5.62, 5.86, 0.1), 0.1, "red", 1.88, bevel=0)
    for u, y in ((1.2, 3.9), (0.6, 0.6), (10.6, 0.1)):
        screw(u, y, 2.02, 0.36)
    # nút mở ổ bên trái
    prof([(0.8, 1.7), (2.3, 1.5), (2.4, 2.7), (1.0, 2.9)], 0.45, "steel", x=-2.16, bevel=0.08)
    lathe([(2.6, 0.5), (3.15, 0.5)], C, "steel", n=10, bevel=0.04)
    # khe ngắm sau
    pair([(0.9, 6.9), (2.3, 6.9), (2.1, 7.75), (1.1, 7.75)], 0.7, "dark", 0.85, bevel=0.06)
    # búa
    prof([(-0.4, 4.6), (-1.7, 5.4), (-3.4, 7.1), (-3.0, 7.6), (-1.7, 7.0), (-0.6, 6.9), (0.4, 6.0), (0.3, 4.8)], 1.2, "steel", bevel=0.1)
    for i in range(3):
        prof(rect(-3.1 + i * 0.42, -2.95 + i * 0.42, 6.95 - i * 0.1, 7.55 - i * 0.14, 0.2), 1.35, "dark", bevel=0)


def barrel():
    y = 4.4
    bore = cutter(tube(24, 34, y, 0.62, "dark", bevel=0))
    slots = [cutter(prof([(13.0 + i * 3.3, 5.0), (15.0 + i * 3.3, 5.0), (15.6 + i * 3.3, 5.75), (13.6 + i * 3.3, 5.75)], 9, "dark", bevel=0)) for i in range(4)]
    # vỏ nòng góc cạnh, bụng nòng nặng vát lên phía trước
    prof([(10.9, 6.1), (10.9, 1.9), (12.0, 1.3), (24.4, 1.3), (27.0, 2.4), (29.4, 3.1), (29.6, 5.6), (29.0, 6.1)], 3.1, "upper", ch=0.55, bevel=0.1, cuts=[bore, *slots])
    prof(rect(12.4, 27.4, 4.9, 5.85), 2.0, "dark", bevel=0)
    prof([(10.7, 5.9), (28.8, 5.9), (29.2, 6.3), (28.8, 6.72), (10.7, 6.72)], 1.9, "body", bevel=0.09)
    for i in range(11):  # gờ chống chói
        prof(rect(11.2 + i * 1.45, 12.2 + i * 1.45, 6.6, 7.0, -0.12), 1.4, "dark", bevel=0.06)
    pair([(12.2, 1.9), (23.6, 1.9), (25.6, 2.8), (24.8, 3.5), (12.2, 3.5)], 0.26, "body", 1.6, bevel=0.08)
    pair([(13.2, 2.5), (20.6, 2.5), (20.9, 2.8), (13.4, 2.8)], 0.08, "red", 1.76, bevel=0)
    lathe([(29.2, 1.18), (30.6, 1.18), (31.0, 1.0)], y, "dark", bevel=0.05, cuts=[bore])
    lathe([(10.4, 0.42), (25.4, 0.42)], 2.0, "steel", n=10, bevel=0.04)
    prof([(25.8, 6.8), (29.2, 6.8), (29.0, 7.7), (28.4, 8.0), (27.8, 8.0)], 0.62, "dark", bevel=0.06)
    prof([(27.5, 7.1), (27.75, 7.8), (27.95, 7.8), (27.75, 7.1)], 0.45, "g_orange", bevel=0)
    screw(12.0, 4.2, 1.62, 0.3)


def cylinder():
    k = {"part": "cyl"}
    fl, ch = [], []
    for i in range(6):
        a = math.tau * i / 6
        cx, cy = math.cos(a), math.sin(a)
        ch.append(cutter(tube(6.5, 12, C + cy * 1.72, 0.56, "dark", x=cx * 1.72, n=12, bevel=0)))
        b = a + math.tau / 12
        fl.append(cutter(lathe([(4.9, 0.1), (5.6, 0.62), (12, 0.62)], C + math.sin(b) * 2.95, "dark", x=math.cos(b) * 2.95, n=10, bevel=0)))
    lathe([(3.35, 2.45), (3.6, 2.68), (9.4, 2.68), (9.85, 2.35)], C, "upper", n=36, bevel=0.06, cuts=fl + ch, **k)
    lathe([(9.7, 0.62), (10.1, 0.62)], C, "steel", n=10, bevel=0.04, **k)
    for i in range(6):  # đít vỏ đạn
        a = math.tau * i / 6
        x, y = math.cos(a) * 1.72, C + math.sin(a) * 1.72
        tube(3.16, 3.5, y, 0.72, "brass", x=x, n=12, bevel=0.04, **k)
        tube(3.1, 3.3, y, 0.24, "steel", x=x, n=8, bevel=0, **k)


def grip():
    hole = cutter(prof([(3.4, -1.0), (3.1, -2.0), (3.9, -2.65), (6.9, -2.65), (7.8, -1.7), (7.8, -1.0)], 6, "dark", bevel=0))
    prof([(1.8, -1.2), (1.9, -2.6), (3.0, -3.3), (7.6, -3.3), (8.8, -2.3), (8.9, -1.2)], 1.5, "body", bevel=0.1, cuts=[hole])
    trigger_blade(4.7, -1.2, 2.1, 0.7)
    t = 0.34
    top = (0.7, 0.4)
    hand_grip(top, t, [(0, 2.6, 4.2, -0.2), (2.0, 2.6, 3.9, -0.2), (6.0, 2.6, 4.0, 0), (10.0, 2.7, 4.9, 0.1), (10.9, 2.7, 5.0, 0.1)], role="body", cap="steel")
    at = hand_grip(top, t, [(1.2, 3.0, 3.6, 0), (2.4, 3.5, 4.0, -0.05), (4.8, 3.85, 3.9, 0), (7.4, 3.8, 4.1, 0.05), (9.6, 3.7, 4.7, 0.1), (10.2, 3.3, 4.4, 0.1)], role="wood", cap=None, bevel=0.14)
    pin(*at(6.0), -1.98, 1.98, 0.62, "steel", n=14)
    pin(*at(6.0), -2.04, 2.04, 0.34, "red", n=6, bevel=0)
    for i in range(5):  # vân khắc dưới tay cầm
        a, b = at(7.3 + i * 0.5, -0.75), at(7.3 + i * 0.5, 0.8)
        prof([a, b, (b[0] - 0.06, b[1] - 0.18), (a[0] - 0.06, a[1] - 0.18)], 3.86 - i * 0.03, "dark", bevel=0)


for f in (frame, barrel, cylinder, grip):
    f()
finish("sheriff")
