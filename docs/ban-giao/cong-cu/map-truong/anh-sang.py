"""Nướng ánh sáng cho map THPT Uông Bí: trời, nắng hắt từ sân lên trần hành lang, bóng tối trong lớp, gầm cầu.

    node xuat-khoi.js <cổng>                 # ghi /tmp/t/khoi.json (khối khuôn của map)
    python anh-sang.py <file_ra.bin>         # cần: pip install embreex trimesh numpy; khoảng 1 phút, 4 nhân

Chạy lại mỗi khi đổi khuôn map (tường, sàn, tòa nhà). Đổi hình trang trí thì không cần.
File ra (gzip): 1 dòng JSON tiêu đề, rồi 2 khối byte RGBA, thứ tự x nhanh nhất, rồi y, rồi z:
  khối 1: RGB = căn bậc hai của (ánh sáng trung bình / scale), A = độ nắng rọi tới (0 khuất, 255 nắng)
  khối 2: RGB = hướng sáng chính (-1..1 thành 0..255), A = 255
Đơn vị: 1 = mặt ngửa giữa sân trống chỉ có ánh trời.
"""
import gzip
import json
import sys
from multiprocessing import Pool

import numpy as np

OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/t/anh-sang.bin"
RAYS = 128
STEP = np.array([0.75, 0.72, 0.75])
LO = np.array([-71.0, 0.12, -57.0])
HI = np.array([77.0, 19.6, 57.0])
SCALE = 2.0
SUN_E = 1.55  # nắng chiếu thẳng so với ánh trời
SKY_TOP = np.array([0.72, 0.95, 1.36])
SKY_LOW = np.array([1.02, 1.06, 1.10])

data = json.load(open("/tmp/t/khoi.json"))
SUN = np.array(data["sun"])

# ------------------------------------------------------------------ hình: tam giác + màu phản chiếu
verts, faces, albedo, kind = [], [], [], []
n = 0
for it in data["items"]:
    t = it["type"]
    leafy = t == "DodecahedronGeometry"
    if (t == "BoxGeometry" and not it["solid"]) or t == "PlaneGeometry":
        continue  # xe đỗ (có lúc cất đi) và mặt đất (dựng riêng bên dưới)
    P = np.array(it["pos"]).reshape(-1, 3)
    F = np.array(it["idx"]).reshape(-1, 3)
    N = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    up = np.abs(N[:, 1]) > np.linalg.norm(N, axis=1) * 0.7
    side = it["side"] or [0.45, 0.42, 0.38]
    top = it["top"] or side
    if leafy:
        side = top = [0.10, 0.17, 0.06]
    a = np.where(up[:, None] & (N[:, 1:2] > 0), np.array(top) * 0.82, np.array(side) * 0.88)
    verts.append(P)
    faces.append(F + n)
    albedo.append(a)
    kind.append(np.full(len(F), int(leafy)))
    n += len(P)
C = lambda h: np.array([((h >> s & 255) / 255) ** 2.2 for s in (16, 8, 0)])
# mặt đất theo vùng: sân gạch sáng, nhựa đường tối, bê tông, cỏ
for x0, x1, z0, z1, c in [
    (-68, 57, -54, -31.3, 0xB9B4AA), (-68, -35, -31.3, 54, 0xB9B4AA), (-35, 40, -31.3, 11.8, 0xC2B8B1),
    (40, 57, -31.3, 11.8, 0x5D5F63), (-35, 57, 11.8, 54, 0x5D5F63), (57, 84, -160, 160, 0x5D5F63),
    (-260, -68, -160, 160, 0x6F8F4A), (-68, 57, -160, -54, 0x6F8F4A), (-68, 57, 54, 160, 0x6F8F4A), (84, 260, -160, 160, 0xA8A498)]:
    verts.append(np.array([[x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]], float))
    faces.append(np.array([[0, 1, 2], [0, 2, 3]]) + n)
    albedo.append(np.tile(C(c), (2, 1)))
    kind.append(np.zeros(2, int))
    n += 4
V = np.concatenate(verts)
Fc = np.concatenate(faces)
ALB = np.concatenate(albedo)
LEAF = np.concatenate(kind)
NOR = np.cross(V[Fc[:, 1]] - V[Fc[:, 0]], V[Fc[:, 2]] - V[Fc[:, 0]])
NOR /= np.linalg.norm(NOR, axis=1)[:, None] + 1e-9

DIMS = np.ceil((HI - LO) / STEP).astype(int) + 1
i = np.arange(RAYS) + 0.5
phi = np.pi * (1 + 5 ** 0.5) * i
cz = 1 - 2 * i / RAYS
DIR = np.stack([np.cos(phi) * np.sqrt(1 - cz * cz), cz, np.sin(phi) * np.sqrt(1 - cz * cz)], 1)


def sky(d):
    h = np.clip(d[:, 1:2], 0, 1) ** 0.6
    return SKY_LOW * (1 - h) + SKY_TOP * h


_s = sky(DIR) * np.clip(DIR[:, 1:2], 0, 1)
SKY_N = 1 / (_s.mean(0).mean() * 4)  # mặt ngửa ngoài trời trống = 1
scene = None


def init():
    global scene
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    scene = rtcore_scene.EmbreeScene()
    TriangleMesh(scene, V[Fc].astype(np.float32))


def sunlit(p):
    """1 = có nắng, 0 = khuất. Tán lá cho lọt một phần nắng."""
    o = p.astype(np.float32)
    d = np.broadcast_to(SUN.astype(np.float32), o.shape).copy()
    hit = scene.run(o, d)
    out = np.ones(len(p))
    m = hit >= 0
    out[m] = np.where(LEAF[hit[m]] == 1, 0.25, 0.0)
    return out


def trace(args):
    """Bắn tia từ các điểm: trả về mặt trúng, khoảng cách, nắng tại chỗ trúng."""
    pts, = args
    m = len(pts)
    o = np.repeat(pts, RAYS, 0).astype(np.float32)
    d = np.tile(DIR, (m, 1)).astype(np.float32)
    r = scene.run(o, d, output=True)
    prim = np.full(m * RAYS, -1, np.int32)
    dist = np.full(m * RAYS, 1e9, np.float32)
    prim[r["mapping"] if "mapping" in r else slice(None)] = r["primID"]
    dist[:] = r["tfar"]
    h = prim >= 0
    nn = NOR[prim[h]]
    back = (nn * d[h]).sum(1) > 0
    inside = np.zeros(m * RAYS, bool)
    inside[np.flatnonzero(h)[back]] = LEAF[prim[h]][back] == 0
    q = o[h] + d[h] * dist[h][:, None] - d[h] * 0.02
    cosS = np.clip(np.where(back[:, None], -nn, nn) @ SUN, 0, 1)
    s = np.zeros(m * RAYS, np.float32)
    lit = np.zeros(len(q))
    k = cosS > 0
    lit[k] = sunlit(q[k]) * cosS[k]
    s[h] = lit
    own = np.stack([sunlit(pts + e) for e in np.array([[0, 0, 0], [.25, 0, .2], [-.25, .1, .2], [.2, -.05, -.25], [-.2, 0, -.25]])], 1).mean(1)
    return prim.reshape(m, RAYS), dist.reshape(m, RAYS).astype(np.float32), s.reshape(m, RAYS), inside.reshape(m, RAYS).mean(1).astype(np.float32), own.astype(np.float32)


def sample(vol, p):
    """Lấy mẫu nội suy 3 chiều."""
    g = np.clip((p - LO) / STEP, 0, DIMS - 1.001)
    b = g.astype(int)
    f = g - b
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + vol[b[:, 2] + dz, b[:, 1] + dy, b[:, 0] + dx] * w[:, None]
    return out


G = {}


def gather(args):
    """Cộng ánh sáng từ mọi tia; vol = ánh sáng lần nảy trước (None ở lần đầu)."""
    a, b = args
    pts = G["pts"][a:b]
    prim, dist, s = G["prim"][a:b], G["dist"][a:b], G["sun"][a:b]
    m = len(pts)
    L = np.tile(sky(DIR) * SKY_N, (m, 1, 1)).reshape(-1, 3)
    pr = prim.reshape(-1)
    h = np.flatnonzero(pr >= 0)
    al = ALB[pr[h]]
    E = (s.reshape(-1)[h, None] * SUN_E) * np.array([1.0, 0.90, 0.72])
    if G["vol"] is not None:
        d = DIR[h % RAYS]
        q = pts[h // RAYS] + d * dist.reshape(-1)[h, None]
        nn = NOR[pr[h]]
        nn = np.where(((nn * d).sum(1) > 0)[:, None], -nn, nn)
        q = q + nn * 0.55
        v = sample(G["vol"], q)
        k = 1 + (v[:, 3:6] * nn).sum(1, keepdims=True)
        E = E + v[:, :3] * np.clip(k, 0.1, 3)
    leaf = LEAF[pr[h]] == 1
    out = al * E
    out[leaf] += L[h[leaf]] * 0.35  # trời lọt qua kẽ lá
    L[h] = out
    L = L.reshape(m, RAYS, 3)
    L0 = L.mean(1)              # ánh sáng tới trung bình mọi hướng
    lum = L.mean(2)
    L1 = (lum[:, :, None] * DIR[None]).mean(1) * 2 / (lum.mean(1)[:, None] + 1e-6)
    return np.concatenate([L0, L1], 1).astype(np.float32)


def main():
    gx, gy, gz = [LO[k] + np.arange(DIMS[k]) * STEP[k] for k in range(3)]
    Z, Y, X = np.meshgrid(gz, gy, gx, indexing="ij")
    pts = np.stack([X, Y, Z], -1).reshape(-1, 3)
    pts[:, 1] = np.maximum(pts[:, 1], 0.12)
    N = len(pts)
    print("điểm", N, "lưới", DIMS)
    cuts = list(range(0, N, 6000)) + [N]
    with Pool(4, init) as pool:
        r = pool.map(trace, [(pts[a:b],) for a, b in zip(cuts, cuts[1:])], chunksize=4)
    G["prim"], G["dist"], G["sun"] = [np.concatenate([x[k] for x in r]) for k in range(3)]
    inside = np.concatenate([x[3] for x in r]) > 0.25
    own = np.concatenate([x[4] for x in r])
    del r
    G["pts"] = pts
    G["vol"] = None
    print("trong khối đặc", inside.mean())
    shape = (DIMS[2], DIMS[1], DIMS[0])
    for bounce in range(4):
        with Pool(4) as pool:  # tạo lại để tiến trình con thấy vol mới
            v = np.concatenate(pool.map(gather, [(a, b) for a, b in zip(cuts, cuts[1:])], chunksize=4))
        v = np.concatenate([v, own[:, None]], 1).reshape(*shape, 7)
        bad = inside.reshape(shape).copy()
        # Điểm nằm trong tường lấy trung bình các điểm thoáng cạnh nó
        for _ in range(4):
            w = np.zeros(shape)
            acc = np.zeros_like(v)
            for ax in range(3):
                for sg in (1, -1):
                    ok = np.roll(~bad, sg, ax)
                    vv = np.roll(v, sg, ax)
                    edge = [slice(None)] * 3
                    edge[ax] = 0 if sg == 1 else -1
                    ok[tuple(edge)] = False
                    acc += vv * ok[..., None]
                    w += ok
            fix = bad & (w > 0)
            v[fix] = acc[fix] / w[fix][:, None]
            bad &= ~fix
        v[bad] = 0
        G["vol"] = v
        print("lần nảy", bounce, "sáng trung bình", v[..., :3].mean())
    a = np.zeros((*shape, 4), np.uint8)
    b = np.full((*shape, 4), 255, np.uint8)
    a[..., :3] = np.round(np.sqrt(np.clip(v[..., :3] / SCALE, 0, 1)) * 255)
    a[..., 3] = np.round(np.clip(v[..., 6], 0, 1) * 255)
    b[..., :3] = np.round((np.clip(v[..., 3:6], -1, 1) * 0.5 + 0.5) * 255)
    head = json.dumps({"n": DIMS.tolist(), "min": LO.tolist(), "step": STEP.tolist(), "scale": SCALE}).encode() + b"\n"
    raw = gzip.compress(head + a.tobytes() + b[..., :3].tobytes(), 9, mtime=0)
    open(OUT, "wb").write(raw)
    print("ghi", OUT, len(raw) // 1024, "KB")
    np.save("/tmp/t/vol.npy", v.astype(np.float16))


if __name__ == "__main__":
    main()
