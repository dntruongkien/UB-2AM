"""Khẩu Vandal gốc -> vandal.glb. Cách chạy: xem gunlib.py.

Tay cầm, băng đạn, cần lên đạn, kính ngắm và đầu nòng nằm đúng chỗ của mẫu cũ trong tactical.js
để hoạt ảnh trong viewAnim.js dùng lại được. Đừng dời các chỗ đó nếu không sửa cả hai bên.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gunlib import *  # noqa: E402,F403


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
finish("vandal")
