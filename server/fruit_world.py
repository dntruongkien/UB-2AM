"""Chế độ Trái Lạ: một thế giới chung trên map THPT Uông Bí.

Server giữ máu, sát thương, quái, cấp, trái và xu. Client tự tính bước đi của mình, server chỉ chặn
những bước không thể có (giống fps_match.py). Số liệu nằm trong shared/fruit_config.json, khối va chạm
trong shared/campus_colliders.json. File này không biết gì về WebSocket hay SQLite: app.py đọc `events`
để gửi đi và `dirty` để biết tài khoản nào cần lưu.

Hướng: yaw = 0 nhìn về -z, chiều tới là (-sin yaw, -cos yaw), giống camera của Three.js.
"""

import json
import math
import random
from pathlib import Path

SHARED = Path(__file__).resolve().parent.parent / "shared"
CFG = json.loads((SHARED / "fruit_config.json").read_text(encoding="utf-8"))
FRUITS, MOBS, SKILL_KEYS = CFG["fruits"], CFG["mobs"], ("Z", "X", "C", "V")
MOB_IDS = list(MOBS)
QUESTS = {q["id"]: q for q in CFG["quests"]}
SPAWN, MAX_LEVEL = CFG["spawn"], CFG["maxLevel"]
STATS = tuple(CFG["stats"])

POINTS_PER_LEVEL = 3
RESPAWN = 5.0
COMBAT_TIME = 5.0  # giây không đánh, không bị đánh thì mới hồi máu nhanh và được đổi trái
PVP_MUL = 0.55  # người đánh người đau bằng ngần này so với đánh quái
FARM_GAP = 180.0  # hạ lại cùng một người trong khoảng này thì không được cộng truy nã
BODY_R, BODY_H = 0.4, 1.8
SPEED = CFG["move"]["speed"] * 1.15  # cộng 15% sai số
SPARE = 9.0  # m: phần dư tối đa cho tin tới không đều hoặc mạng khựng khoảng một giây
RISE, RISE_SPARE = 9.0, 5.0
PULL_AFTER = 1.0
REJOIN_KEEP = 60.0  # rớt mạng vào lại trong khoảng này thì đứng đúng chỗ cũ
# Chỗ trái lạ tự mọc, rải khắp map, đều ở mặt đất
FRUIT_SPOTS = [
    (44, -47), (52, -15), (38, 3), (49, 45), (30, 29), (-14, 29), (5, 48.5), (-29, 22),
    (-29, 47), (0, -20), (-33, -4), (-55, -20), (-62, 12), (-50, -44), (-10, -48), (14, 0),
]


def _num(v, default=0.0):
    try:
        v = float(v)
    except (TypeError, ValueError, OverflowError):
        return default
    return v if math.isfinite(v) else default


def exp_need(level: int) -> int:
    """EXP để lên cấp kế tiếp."""
    return int(40 + 16 * level ** 1.55)


def roll_price(level: int) -> int:
    return CFG["roll"]["base"] + CFG["roll"]["perLevel"] * level


# ---------------------------------------------------------------- tiến trình lưu theo tài khoản
def new_progress() -> dict:
    return {"lv": 1, "exp": 0, "xu": 0, "fruit": None, "bag": [], "pts": 0, "st": {k: 0 for k in STATS},
            "quest": None, "hero": "kien", "pvp": True, "bounty": 0, "kills": 0, "freeRoll": True}


def clean_progress(raw) -> dict:
    """Đọc bản lưu, thiếu hoặc hỏng chỗ nào thì về mặc định chỗ đó."""
    p = new_progress()
    if not isinstance(raw, dict):
        return p
    whole = lambda v, lo, hi: max(lo, min(hi, int(_num(v, lo))))
    p["lv"] = whole(raw.get("lv"), 1, MAX_LEVEL)
    for k in ("exp", "xu", "bounty", "kills"):
        p[k] = whole(raw.get(k), 0, 10 ** 12)
    if isinstance(raw.get("fruit"), str) and raw["fruit"] in FRUITS:
        p["fruit"] = raw["fruit"]
    if isinstance(raw.get("bag"), list):
        p["bag"] = [f for f in FRUITS if f in raw["bag"]]
    st = raw.get("st") if isinstance(raw.get("st"), dict) else {}
    total, left = (p["lv"] - 1) * POINTS_PER_LEVEL, (p["lv"] - 1) * POINTS_PER_LEVEL
    for k in STATS:
        p["st"][k] = whole(st.get(k), 0, left)
        left -= p["st"][k]
    p["pts"] = total - sum(p["st"].values())
    q = raw.get("quest")
    if isinstance(q, dict) and isinstance(q.get("id"), str) and q["id"] in QUESTS:
        p["quest"] = {"id": q["id"], "n": whole(q.get("n"), 0, QUESTS[q["id"]]["n"] - 1)}
    if isinstance(raw.get("hero"), str):
        p["hero"] = raw["hero"][:20]
    p["pvp"] = raw.get("pvp") is not False
    p["freeRoll"] = raw.get("freeRoll") is not False
    return p


def max_hp(g: dict) -> int:
    return 100 + 8 * (g["lv"] - 1) + 10 * g["st"]["hp"]


def punch_power(g: dict) -> float:
    return 5 + 0.25 * g["lv"] + 0.5 * g["st"]["me"]


def fruit_power(g: dict) -> float:
    return 10 + 0.5 * g["lv"] + 1.4 * g["st"]["fr"]


# ---------------------------------------------------------------- khối va chạm của map
class Campus:
    CELL = 4.0

    def __init__(self, data=None):
        data = data or json.loads((SHARED / "campus_colliders.json").read_text(encoding="utf-8"))
        b = data["bounds"]
        self.bounds = (b["minX"], b["maxX"], b["minZ"], b["maxZ"])
        self.boxes = [tuple(q) for q in data["boxes"]]
        self.ramps = [tuple(r) for r in data["ramps"]]
        self.cells = {}
        for q in self.boxes:
            for i in range(self._c(q[0] - 2), self._c(q[3] + 2) + 1):
                for j in range(self._c(q[2] - 2), self._c(q[5] + 2) + 1):
                    self.cells.setdefault((i, j), []).append(q)

    def _c(self, v):
        return int(v // self.CELL)

    def near(self, x, z):
        return self.cells.get((self._c(x), self._c(z)), ())

    def push_out(self, x, z, r, y=0.0):
        """Đẩy một người đứng ở độ cao y ra khỏi tường. r tối đa 2 m."""
        for _ in range(2):
            for x0, y0, z0, x1, y1, z1 in self.near(x, z):
                if y1 <= y + 0.72 or y0 >= y + 1.65:
                    continue
                cx, cz = max(x0, min(x, x1)), max(z0, min(z, z1))
                dx, dz = x - cx, z - cz
                d2 = dx * dx + dz * dz
                if d2 >= r * r:
                    continue
                if d2 > 1e-9:
                    d = math.sqrt(d2)
                    x, z = cx + dx / d * r, cz + dz / d * r
                else:
                    side = min((x - x0, 0), (x1 - x, 1), (z - z0, 2), (z1 - z, 3))[1]
                    if side == 0:
                        x = x0 - r
                    elif side == 1:
                        x = x1 + r
                    elif side == 2:
                        z = z0 - r
                    else:
                        z = z1 + r
        a, b, c, d = self.bounds
        return max(a + r, min(b - r, x)), max(c + r, min(d - r, z))

    def is_free(self, x, z, r, y=0.0):
        nx, nz = self.push_out(x, z, r, y)
        return abs(nx - x) < 1e-6 and abs(nz - z) < 1e-6

    def sweep(self, x, z, dx, dz, dist, r, y=0.0):
        """Đi thẳng theo hướng (dx, dz), chạm tường thì trượt dọc tường; kẹt hẳn thì dừng."""
        left = dist
        while left > 1e-6:
            step = min(0.3, left)
            nx, nz = self.push_out(x + dx * step, z + dz * step, r, y)
            if math.hypot(nx - x, nz - z) < step * 0.15:
                break
            x, z = nx, nz
            left -= step
        return x, z

    def ray(self, a, b) -> float:
        """Đoạn a -> b chạm khối đầu tiên ở đâu (0..1); 1 là không vướng gì."""
        ax, ay, az = a
        dx, dy, dz = b[0] - ax, b[1] - ay, b[2] - az
        n = max(1, int(math.hypot(dx, dz) / 2) + 1)
        best, seen = 1.0, set()
        for i in range(n + 1):
            key = (self._c(ax + dx * i / n), self._c(az + dz * i / n))
            if key in seen:
                continue
            seen.add(key)
            for x0, y0, z0, x1, y1, z1 in self.cells.get(key, ()):
                t0, t1 = 0.0, best
                for o, d, lo, hi in ((ax, dx, x0, x1), (ay, dy, y0, y1), (az, dz, z0, z1)):
                    if abs(d) < 1e-9:
                        if o < lo or o > hi:
                            t0 = 2.0
                            break
                        continue
                    p, q = (lo - o) / d, (hi - o) / d
                    if p > q:
                        p, q = q, p
                    t0, t1 = max(t0, p), min(t1, q)
                    if t0 > t1:
                        break
                if t0 <= t1 and t0 < best:
                    best = t0
        if dy < 0 and ay + dy < 0:  # mặt sân
            best = min(best, max(0.0, ay / -dy))
        return best

    def floor(self, x, z, y=0.0):
        """Mặt sàn cao nhất ngay dưới độ cao y."""
        top = 0.0
        for x0, _, z0, x1, y1, z1 in self.near(x, z):
            if x0 <= x <= x1 and z0 <= z <= z1 and top < y1 <= y + 0.8:
                top = y1
        for x0, x1, z0, z1, axis, c0, c1, y0, y1 in self.ramps:
            if x0 <= x <= x1 and z0 <= z <= z1:
                t = max(0.0, min(1.0, ((x if axis == "x" else z) - c0) / (c1 - c0)))
                h = y0 + t * (y1 - y0)
                if top < h <= y + 0.8:
                    top = h
        return top


def _seg_dist(px, pz, ax, az, bx, bz):
    dx, dz = bx - ax, bz - az
    l2 = dx * dx + dz * dz
    t = 0.0 if l2 < 1e-9 else max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / l2))
    return math.hypot(px - ax - dx * t, pz - az - dz * t)


def _turn(a, b):
    return (b - a + math.pi) % (2 * math.pi) - math.pi


def _fwd(yaw):
    return -math.sin(yaw), -math.cos(yaw)


def _yaw_to(dx, dz):
    return math.atan2(-dx, -dz)


# ---------------------------------------------------------------- thế giới
class FruitWorld:
    def __init__(self, now: float, hero_ids=(), campus: Campus = None, rng=None):
        self.campus = campus or Campus()
        self.rng = rng or random.Random()
        self.heroes = set(hero_ids)
        self.now = now
        self.players = {}  # pid -> người chơi
        self.saves = {}  # user_id -> tiến trình mới nhất, giữ suốt đời server
        self.recent = {}  # user_id -> (x, y, z, yaw, máu, lúc rời)
        self.dirty = set()  # user_id cần ghi vào DB
        self.events = []  # (danh sách pid hoặc None = tất cả, gói tin)
        self.mobs = {}
        self.shots = []  # đạn của người và quái
        self.fields = []  # vùng sát thương hẹn giờ
        self.fruits = {}  # trái đang nằm trên đất
        self.boss_at = {k: now + 20 for k, m in MOBS.items() if m.get("boss")}
        self.next_fruit = now + 90
        self.uid = 0
        for zone in CFG["zones"]:
            for _ in range(zone["count"]):
                self._spawn_mob(zone["mob"], zone)

    def _id(self):
        self.uid += 1
        return self.uid

    def emit(self, payload, to=None):
        self.events.append((to, payload))

    def say(self, pid, text):
        self.emit({"e": "msg", "text": text}, [pid])

    # ------------------------------------------------------------ vào, ra
    def join(self, pid: str, user_id: int, name: str, raw=None):
        """raw: bản lưu trong DB, chỉ dùng lần đầu kể từ khi server mở."""
        g = self.saves.get(user_id)
        if g is None:
            g = self.saves[user_id] = clean_progress(raw)
        if g["hero"] not in self.heroes and self.heroes:
            g["hero"] = "kien" if "kien" in self.heroes else sorted(self.heroes)[0]
        old = self.recent.pop(user_id, None)
        p = {
            "id": pid, "uid": user_id, "name": name, "g": g,
            "x": SPAWN["x"], "y": 0.0, "z": SPAWN["z"], "yaw": SPAWN["yaw"], "hp": max_hp(g),
            "dead": 0.0, "fix": 1, "run": SPARE, "rise": RISE_SPARE, "at": self.now, "bad": None,
            "cd": {}, "combo": 0, "punch": -9.0, "combat": -99.0, "slide": None,
            "stun": 0.0, "slow": 0.0, "slowT": 0.0, "burn": None, "killed": {}, "air": 0,
        }
        if old and self.now - old[5] < REJOIN_KEEP and old[4] > 0:
            p["x"], p["y"], p["z"], p["yaw"] = old[:4]
            p["hp"] = min(p["hp"], old[4])
        self.players[pid] = p
        self.roster()
        return p

    def leave(self, pid: str):
        p = self.players.pop(pid, None)
        if not p:
            return
        self.recent[p["uid"]] = (p["x"], p["y"], p["z"], p["yaw"], p["hp"], self.now)
        self.dirty.add(p["uid"])
        for m in self.mobs.values():
            if m["target"] == pid:
                m["target"] = None
            m["by"].pop(pid, None)
        self.roster()

    def pid_of(self, user_id: int):
        return next((k for k, p in self.players.items() if p["uid"] == user_id), None)

    def roster(self):
        """Phần ít đổi của mọi người chơi: tên, cấp, trái, truy nã."""
        self.emit({"e": "roster", "list": [self.card(p) for p in self.players.values()]})

    def card(self, p):
        g = p["g"]
        return {"id": p["id"], "name": p["name"], "hero": g["hero"], "lv": g["lv"], "fruit": g["fruit"],
                "bounty": g["bounty"], "pvp": self._pvp_on(p)}

    def me(self, pid):
        """Tiến trình của chính mình, gửi khi có thay đổi."""
        g = self.players[pid]["g"]
        return {**g, "need": exp_need(g["lv"]), "mhp": max_hp(g), "roll": 0 if g["freeRoll"] else roll_price(g["lv"]),
                "punch": round(punch_power(g)), "power": round(fruit_power(g))}

    def changed(self, p):
        self.dirty.add(p["uid"])
        self.emit({"e": "me", "me": self.me(p["id"])}, [p["id"]])

    # ------------------------------------------------------------ tin từ client
    def handle(self, pid: str, kind: str, d: dict, now: float):
        p = self.players.get(pid)
        if not p:
            return
        self.now = max(self.now, now)
        fn = getattr(self, "on_" + kind, None)
        if fn:
            fn(p, d)

    def on_in(self, p, d):
        now = self.now
        gap = min(5.0, now - p["at"])
        p["at"] = now
        p["run"] = min(SPARE, p["run"] + gap * SPEED)
        p["rise"] = min(RISE_SPARE, p["rise"] + gap * RISE)
        if p["dead"] or d.get("fix") != p["fix"]:
            return
        p["yaw"] = _num(d.get("yaw"), p["yaw"]) % (2 * math.pi)
        p["air"] = 1 if d.get("air") else 0
        if p["slide"]:
            return
        x, y, z = _num(d.get("x"), None), _num(d.get("y"), None), _num(d.get("z"), None)
        if x is None or y is None or z is None:
            return
        a, b, c, e = self.campus.bounds
        x, z, y = max(a, min(b, x)), max(c, min(e, z)), max(0.0, min(30.0, y))
        far, up = math.hypot(x - p["x"], z - p["z"]), y - p["y"]
        if far > p["run"] or up > p["rise"]:
            if p["bad"] is None:
                p["bad"] = now
            elif now - p["bad"] > PULL_AFTER:
                self._teleport(p, p["x"], p["y"], p["z"])
            return
        p["bad"] = None
        p["run"] -= far
        p["rise"] -= max(0.0, up)
        p["x"], p["y"], p["z"] = x, y, z

    def _teleport(self, p, x, y, z, yaw=None):
        p["x"], p["y"], p["z"], p["slide"], p["bad"] = x, y, z, None, None
        p["run"], p["rise"] = SPARE, RISE_SPARE
        if yaw is not None:
            p["yaw"] = yaw
        p["fix"] += 1
        self.emit({"e": "tp", "x": x, "y": y, "z": z, "yaw": yaw, "fix": p["fix"]}, [p["id"]])

    def on_dash(self, p, d):
        if p["dead"] or p["stun"] > self.now or not self._ready(p, "Q", CFG["move"]["dashCd"]):
            return
        p["run"] = min(SPARE + CFG["move"]["dash"], p["run"] + CFG["move"]["dash"] * 1.1)
        self.emit({"e": "dash", "p": p["id"]})

    def _ready(self, p, key, cd):
        # Tin có thể tới sớm hơn nhịp thật một chút
        if self.now < p["cd"].get(key, 0.0) - 0.06:
            return False
        p["cd"][key] = self.now + cd
        return True

    def _can_fight(self, p):
        if p["dead"] or p["stun"] > self.now or p["slide"]:
            return False
        if self.in_safe(p):
            self.say(p["id"], "Đang ở khu an toàn, ra khỏi cổng trường mới đánh được.")
            return False
        return True

    def in_safe(self, p):
        return p["x"] >= CFG["safe"]["minX"]

    def on_hit(self, p, d):
        c = CFG["punch"]
        if not self._can_fight(p) or not self._ready(p, "M", c["cd"]):
            return
        p["yaw"] = _num(d.get("yaw"), p["yaw"]) % (2 * math.pi)
        p["combo"] = (p["combo"] + 1) % len(c["combo"]) if self.now - p["punch"] < 1.1 else 0
        p["punch"] = self.now
        mul = c["combo"][p["combo"]]
        self.emit({"e": "punch", "p": p["id"], "i": p["combo"]})
        sk = {"knock": 2.5} if p["combo"] == len(c["combo"]) - 1 else {}
        hits = self._in_cone(p, p["yaw"], c["range"], c["angle"])
        self._hurt_all(p, hits, punch_power(p["g"]) * mul, sk, "M")

    def on_skill(self, p, d):
        k, fruit = d.get("k"), p["g"]["fruit"]
        if k not in SKILL_KEYS or not fruit:
            return
        sk = FRUITS[fruit]["skills"][k]
        if p["g"]["lv"] < sk["lv"]:
            return self.say(p["id"], f"Chiêu {sk['name']} mở ở cấp {sk['lv']}.")
        if not self._can_fight(p) or not self._ready(p, k, sk["cd"]):
            return
        ax, ay, az = (_num(d.get(q), p[q]) for q in "xyz")
        if math.hypot(ax - p["x"], az - p["z"]) > 0.2:
            p["yaw"] = _yaw_to(ax - p["x"], az - p["z"]) % (2 * math.pi)
        p["combat"] = self.now
        ev = {"e": "skill", "p": p["id"], "f": fruit, "k": k, "yaw": round(p["yaw"], 3),
              "x": round(p["x"], 2), "y": round(p["y"], 2), "z": round(p["z"], 2)}
        getattr(self, "_cast_" + sk["type"])(p, sk, fruit_power(p["g"]) * sk["mul"], (ax, ay, az), ev)

    # ------------------------------------------------------------ các kiểu chiêu
    def _cast_proj(self, p, sk, dmg, aim, ev):
        dx, dz = _fwd(p["yaw"])
        o = (p["x"] + dx * 0.5, p["y"] + 1.25, p["z"] + dz * 0.5)
        v = [aim[i] - o[i] for i in range(3)]
        ln = math.sqrt(sum(q * q for q in v))
        if ln < 0.6:
            v, ln = [dx, 0.0, dz], 1.0
        yaw0, flat = _yaw_to(v[0], v[2]), math.hypot(v[0], v[2]) / ln
        n = sk.get("n", 1)
        ev["shots"] = []
        for i in range(n):
            fx, fz = _fwd(yaw0 + math.radians(sk.get("spread", 0)) * (i - (n - 1) / 2))
            vel = [q * sk["speed"] for q in (fx * flat, v[1] / ln, fz * flat)]
            s = {"id": self._id(), "src": p["id"], "pos": list(o), "v": vel, "left": sk["range"] / sk["speed"],
                 "r": sk["r"], "dmg": dmg, "sk": sk, "hit": set(), "key": ev["k"]}
            self.shots.append(s)
            ev["shots"].append([s["id"], *(round(q, 2) for q in vel)])
        self.emit(ev)

    def _aim_ground(self, p, aim, reach):
        """Chỗ ngắm trên mặt sàn: trong tầm và không bị tường che."""
        eye = (p["x"], p["y"] + 1.5, p["z"])
        x, y, z = aim[0], max(0.0, min(30.0, aim[1])), aim[2]
        far = math.hypot(x - eye[0], z - eye[2])
        if far > reach:
            k = reach / far
            x, y, z = eye[0] + (x - eye[0]) * k, eye[1] + (y - eye[1]) * k, eye[2] + (z - eye[2]) * k
        t = self.campus.ray(eye, (x, y + 0.3, z))
        if t < 1:
            t = max(0.0, t - 0.4 / max(0.4, math.hypot(x - eye[0], z - eye[2])))
            x, y, z = eye[0] + (x - eye[0]) * t, eye[1] + (y - eye[1]) * t, eye[2] + (z - eye[2]) * t
        return x, self.campus.floor(x, z, max(y, 0.0) + 0.5), z

    def _cast_area(self, p, sk, dmg, aim, ev):
        if sk["range"]:
            x, y, z = self._aim_ground(p, aim, sk["range"])
        else:
            x, y, z = p["x"], self.campus.floor(p["x"], p["z"], p["y"]), p["z"]
        ev.update(tx=round(x, 2), ty=round(y, 2), tz=round(z, 2))
        self.emit(ev)
        self._field(p["id"], x, y, z, sk["r"], sk["delay"], dmg, sk, ev["k"], sk.get("ticks", 1), sk.get("every", 0))

    def _field(self, src, x, y, z, r, delay, dmg, sk, key, ticks=1, every=0.0):
        self.fields.append({"src": src, "x": x, "y": y, "z": z, "r": r, "at": self.now + delay, "dmg": dmg,
                            "sk": sk, "key": key, "ticks": ticks, "every": every})

    def _cast_line(self, p, sk, dmg, aim, ev):
        dx, dz = _fwd(p["yaw"])
        a = (p["x"], p["y"] + 0.9, p["z"])
        ln = sk["len"] * self.campus.ray(a, (a[0] + dx * sk["len"], a[1], a[2] + dz * sk["len"]))
        ev.update(len=round(ln, 2))
        self.emit(ev)
        self.fields.append({"src": p["id"], "line": (p["x"], p["z"], p["x"] + dx * ln, p["z"] + dz * ln), "y": p["y"],
                            "r": sk["w"] / 2, "at": self.now + sk["delay"], "dmg": dmg, "sk": sk, "key": ev["k"],
                            "ticks": 1, "every": 0})

    def _cast_cone(self, p, sk, dmg, aim, ev):
        self.emit(ev)
        self._hurt_all(p, self._in_cone(p, p["yaw"], sk["len"], sk["angle"]), dmg, sk, ev["k"])

    def _cast_beam(self, p, sk, dmg, aim, ev):
        dx, dz = _fwd(p["yaw"])
        o = (p["x"], p["y"] + 1.25, p["z"])
        v = [aim[i] - o[i] for i in range(3)]
        ln = math.sqrt(sum(q * q for q in v))
        v = [q / ln for q in v] if ln > 0.6 else [dx, 0.0, dz]
        end = tuple(o[i] + v[i] * sk["len"] for i in range(3))
        t = self.campus.ray(o, end)
        end = tuple(o[i] + v[i] * sk["len"] * t for i in range(3))
        ev.update(tx=round(end[0], 2), ty=round(end[1], 2), tz=round(end[2], 2))
        self.emit(ev)
        hits = [q for q in self._foes(p) if self._touch(q, o, end, sk["w"] / 2)]
        self._hurt_all(p, hits, dmg, sk, ev["k"])

    def _cast_dash(self, p, sk, dmg, aim, ev):
        dx, dz = _fwd(p["yaw"])
        x0, z0 = p["x"], p["z"]
        x, z = self.campus.sweep(x0, z0, dx, dz, sk["dist"], BODY_R, p["y"])
        ev.update(tx=round(x, 2), ty=round(p["y"], 2), tz=round(z, 2), dur=sk["dur"])
        self._slide(p, x, z, sk["dur"], ev)
        if sk["r"]:
            hits = [q for q in self._foes(p) if abs(q["y"] - p["y"]) < 2.5
                    and _seg_dist(q["x"], q["z"], x0, z0, x, z) < sk["r"] + self._rad(q)]
            self._hurt_all(p, hits, dmg, sk, ev["k"])
        if sk.get("boom"):
            self._field(p["id"], x, self.campus.floor(x, z, p["y"]), z, sk["boom"], sk["dur"], dmg, sk, ev["k"])

    def _cast_blink(self, p, sk, dmg, aim, ev):
        dx, dz = _fwd(p["yaw"])
        x, z = self.campus.sweep(p["x"], p["z"], dx, dz, sk["dist"], BODY_R, p["y"])
        ev.update(tx=round(x, 2), ty=round(p["y"], 2), tz=round(z, 2), dur=0.08)
        self._slide(p, x, z, 0.08, ev)
        self._field(p["id"], x, self.campus.floor(x, z, p["y"]), z, sk["r"], 0.1, dmg, sk, ev["k"])

    def _slide(self, p, x, z, dur, ev):
        """Server dời người đi; client chạy theo rồi báo lại đúng số fix mới."""
        p["fix"] += 1
        p["slide"] = (p["x"], p["z"], x, z, self.now, dur)
        p["bad"] = None
        ev["fix"] = p["fix"]
        self.emit(ev)

    # ------------------------------------------------------------ ai trúng đòn
    def _rad(self, q):
        return q["cfg"]["r"] if "cfg" in q else BODY_R

    def _hgt(self, q):
        return q["cfg"]["h"] if "cfg" in q else BODY_H

    def _pvp_on(self, p):
        return p["g"]["pvp"] and p["g"]["lv"] >= CFG["newbieLevel"]

    def _foes(self, p):
        """Mục tiêu người p đánh được: quái, và người chơi khác khi cả hai cùng bật săn người."""
        out = [m for m in self.mobs.values() if m["mode"] != "back"]
        if self._pvp_on(p):
            out += [q for q in self.players.values()
                    if q is not p and not q["dead"] and self._pvp_on(q) and not self.in_safe(q)]
        return out

    def _in_cone(self, p, yaw, reach, angle):
        out = []
        for q in self._foes(p):
            dx, dz = q["x"] - p["x"], q["z"] - p["z"]
            d = math.hypot(dx, dz)
            r = self._rad(q)
            if d > reach + r or not -self._hgt(q) < p["y"] - q["y"] < 2.4:
                continue
            # Đứng sát người to thì góc nào cũng chạm
            slack = math.asin(min(1.0, r / d)) if d > r else math.pi
            if abs(_turn(yaw, _yaw_to(dx, dz))) <= math.radians(angle / 2) + slack and self._sees(p, q):
                out.append(q)
        return out

    def _sees(self, a, b):
        return self.campus.ray((a["x"], a["y"] + 1.2, a["z"]), (b["x"], b["y"] + min(1.2, self._hgt(b) / 2), b["z"])) >= 1

    def _touch(self, q, a, b, r):
        """Đoạn a -> b quét bán kính r có chạm người q không."""
        if _seg_dist(q["x"], q["z"], a[0], a[2], b[0], b[2]) > r + self._rad(q):
            return False
        # Độ cao của đoạn ở chỗ gần q nhất
        dx, dz = b[0] - a[0], b[2] - a[2]
        l2 = dx * dx + dz * dz
        t = 0.0 if l2 < 1e-9 else max(0.0, min(1.0, ((q["x"] - a[0]) * dx + (q["z"] - a[2]) * dz) / l2))
        y = a[1] + (b[1] - a[1]) * t
        return q["y"] - r - 0.2 <= y <= q["y"] + self._hgt(q) + r

    def _in_field(self, f, q):
        if abs(q["y"] - f["y"]) > 2.6:
            return False
        if "line" in f:
            return _seg_dist(q["x"], q["z"], *f["line"]) <= f["r"] + self._rad(q)
        if math.hypot(q["x"] - f["x"], q["z"] - f["z"]) > f["r"] + self._rad(q):
            return False
        return self.campus.ray((f["x"], f["y"] + 1.2, f["z"]), (q["x"], q["y"] + 1.2, q["z"])) >= 1

    # ------------------------------------------------------------ sát thương
    def _hurt_all(self, p, hits, dmg, sk, key, center=None):
        """p đánh trúng danh sách hits. Mỗi mục tiêu lệch ±6%."""
        if not hits:
            return
        p["combat"] = self.now
        shown, total = [], 0
        for q in hits:
            amount = max(1, round(dmg * self.rng.uniform(0.94, 1.06) * (1 if "cfg" in q else PVP_MUL)))
            if sk.get("burn"):
                q["burn"] = {"src": p["id"], "dps": dmg * sk["burn"] / 3 * (1 if "cfg" in q else PVP_MUL),
                             "end": self.now + 3, "at": self.now + 0.5}
            self._shove(q, p, sk, center)
            shown.append([q["id"], round(q["x"], 1), round(q["y"] + self._hgt(q), 1), round(q["z"], 1), amount])
            total += min(amount, q["hp"])
            self._damage(q, amount, p)
        if sk.get("heal"):
            self._heal(p, total * sk["heal"])
        self.emit({"e": "dmg", "k": key, "l": shown}, [p["id"]])

    def _heal(self, p, amount):
        if not p["dead"]:
            p["hp"] = min(max_hp(p["g"]), p["hp"] + amount)

    def _shove(self, q, p, sk, center):
        """Choáng, chậm, đẩy và hút. Boss gần như không bị xê dịch."""
        boss = "cfg" in q and q["cfg"].get("boss")
        now = self.now
        if sk.get("stun"):
            q["stun"] = max(q["stun"], now + sk["stun"] * (0.25 if boss else 1))
        if sk.get("slow"):
            q["slow"] = sk["slow"] * (0.4 if boss else 1)
            q["slowT"] = now + sk["slowT"]
        if boss:
            return
        dx = dz = force = 0.0
        if sk.get("knock"):
            dx, dz, force = q["x"] - p["x"], q["z"] - p["z"], sk["knock"]
        elif sk.get("pull") and center:
            dx, dz = center[0] - q["x"], center[1] - q["z"]
            force = min(sk["pull"], math.hypot(dx, dz) * 3)
        d = math.hypot(dx, dz)
        if not force or d < 0.05:
            return
        vx, vz = dx / d * force, dz / d * force
        if "cfg" in q:
            q["vx"], q["vz"] = vx, vz
        else:
            q["run"] = min(SPARE * 2, q["run"] + force)
            self.emit({"e": "push", "vx": round(vx * 1.6, 2), "vz": round(vz * 1.6, 2)}, [q["id"]])

    def _damage(self, q, amount, p=None, mob=None):
        """Trừ máu q. p: người đánh, mob: loại quái đánh."""
        if q["hp"] <= 0:
            return
        q["hp"] -= amount
        if "cfg" in q:
            if p:
                q["by"][p["id"]] = q["by"].get(p["id"], 0) + min(amount, amount + q["hp"])
                if not q["target"] and q["mode"] != "back":
                    q["target"], q["lost"] = p["id"], self.now
            if q["hp"] <= 0:
                self._mob_dead(q)
            return
        q["combat"] = self.now
        self.emit({"e": "ouch", "n": round(amount)}, [q["id"]])
        if q["hp"] <= 0:
            self._player_dead(q, p, mob)

    def _player_dead(self, q, p, mob):
        q["hp"], q["dead"], q["burn"], q["slide"] = 0, self.now + RESPAWN, None, None
        q["stun"] = q["slowT"] = 0.0
        by = p["name"] if p else MOBS[mob]["name"] if mob else ""
        gain = 0
        if p and p is not q and self.now - p["killed"].get(q["uid"], -FARM_GAP) >= FARM_GAP:
            p["killed"][q["uid"]] = self.now
            lost = q["g"]["bounty"] // 4
            gain = 50 + 10 * q["g"]["lv"] + lost
            q["g"]["bounty"] -= lost
            p["g"]["bounty"] += gain
            p["g"]["kills"] += 1
            self.changed(p)
            self.changed(q)
            self.roster()
        self.emit({"e": "died", "p": q["id"], "by": by, "src": p["id"] if p else None, "bounty": gain, "t": RESPAWN})

    # ------------------------------------------------------------ thưởng, lên cấp
    def _reward(self, p, exp, xu, why=None):
        g = p["g"]
        g["xu"] += xu
        up = 0
        if g["lv"] < MAX_LEVEL:
            g["exp"] += exp
            while g["lv"] < MAX_LEVEL and g["exp"] >= exp_need(g["lv"]):
                g["exp"] -= exp_need(g["lv"])
                g["lv"] += 1
                g["pts"] += POINTS_PER_LEVEL
                up += 1
            if g["lv"] >= MAX_LEVEL:
                g["exp"] = 0
        self.emit({"e": "gain", "exp": exp, "xu": xu, "why": why}, [p["id"]])
        if up:
            if not p["dead"]:
                p["hp"] = max_hp(g)
            self.emit({"e": "level", "p": p["id"], "lv": g["lv"]})
            self.roster()
        self.changed(p)

    def _mob_dead(self, m):
        cfg = m["cfg"]
        self.mobs.pop(m["id"], None)
        total = sum(m["by"].values()) or 1
        self.emit({"e": "mobdie", "id": m["id"], "x": round(m["x"], 2), "z": round(m["z"], 2)})
        if cfg.get("boss"):
            self.boss_at[m["type"]] = self.now + cfg["respawn"]
            top = max(m["by"], key=m["by"].get, default=None)
            name = self.players[top]["name"] if top in self.players else "Không ai"
            self.emit({"e": "news", "text": f"{name} đã hạ {cfg['name']}!"})
        else:
            m["zone_free"] = self.now + 7
            self.fields.append({"respawn": m["type"], "zone": m["zone"], "at": self.now + 7})
        for pid, dealt in m["by"].items():
            p, share = self.players.get(pid), dealt / total
            if not p or share < 0.1:
                continue
            k = min(1.0, share / 0.3)  # góp từ 30% máu là nhận đủ, để đi nhóm không bị thiệt
            self._reward(p, max(1, round(cfg["exp"] * k)), round(cfg["xu"] * k))
            if cfg.get("boss") and self.rng.random() < cfg["drop"]:
                self._give_fruit(p, self._random_fruit(rare=True), f"{cfg['name']} rơi ra")
            self._quest_kill(p, m["type"])

    def _quest_kill(self, p, mob):
        q = p["g"]["quest"]
        if not q or QUESTS[q["id"]]["mob"] != mob:
            return
        cfg = QUESTS[q["id"]]
        q["n"] += 1
        if q["n"] >= cfg["n"]:
            q["n"] = 0  # tự nhận lại, khỏi phải chạy về cổng
            self._reward(p, cfg["exp"], cfg["xu"], "quest")
        else:
            self.changed(p)

    # ------------------------------------------------------------ NPC, trái, chỉ số
    def _near_npc(self, p, npc_id):
        n = next(q for q in CFG["npcs"] if q["id"] == npc_id)
        if math.hypot(p["x"] - n["x"], p["z"] - n["z"]) <= 5:
            return True
        self.say(p["id"], f"Lại gần {n['name']} ở cổng trường đã.")
        return False

    def on_quest(self, p, d):
        qid = d.get("id")
        if qid is None:
            p["g"]["quest"] = None
            return self.changed(p)
        q = QUESTS.get(qid) if isinstance(qid, str) else None
        if not q or not self._near_npc(p, "quest"):
            return
        if p["g"]["lv"] < q["lv"]:
            return self.say(p["id"], f"Nhiệm vụ này cần cấp {q['lv']}.")
        p["g"]["quest"] = {"id": qid, "n": 0}
        self.changed(p)

    def _random_fruit(self, rare=False):
        ids = [f for f in FRUITS if not rare or FRUITS[f]["rarity"] != "Thường"]
        return self.rng.choices(ids, [FRUITS[f]["weight"] for f in ids])[0]

    def _give_fruit(self, p, fruit, why):
        g = p["g"]
        if fruit in g["bag"]:
            back = roll_price(g["lv"]) // 2
            g["xu"] += back
            self.emit({"e": "fruit", "f": fruit, "why": why, "dup": back}, [p["id"]])
        else:
            g["bag"].append(fruit)
            self.emit({"e": "fruit", "f": fruit, "why": why}, [p["id"]])
        self.changed(p)

    def on_roll(self, p, d):
        g = p["g"]
        if not self._near_npc(p, "fruit"):
            return
        price = 0 if g["freeRoll"] else roll_price(g["lv"])
        if g["xu"] < price:
            return self.say(p["id"], f"Cần {price} xu để quay.")
        g["xu"] -= price
        g["freeRoll"] = False
        self._give_fruit(p, self._random_fruit(), "Quay được")

    def on_eat(self, p, d):
        f, g = d.get("f"), p["g"]
        if f not in g["bag"] or p["dead"]:
            return
        if f == g["fruit"]:
            return self.say(p["id"], "Bạn đang dùng trái này rồi.")
        if self.now - p["combat"] < COMBAT_TIME:
            return self.say(p["id"], "Đang đánh nhau, chờ vài giây rồi ăn.")
        g["bag"].remove(f)
        g["fruit"] = f
        for k in SKILL_KEYS:  # đổi trái không phải cách hồi chiêu
            p["cd"][k] = max(p["cd"].get(k, 0), self.now + 3)
        self.emit({"e": "ate", "p": p["id"], "f": f})
        self.changed(p)
        self.roster()

    def on_drop(self, p, d):
        f, g = d.get("f"), p["g"]
        if f not in g["bag"] or p["dead"]:
            return
        g["bag"].remove(f)
        dx, dz = _fwd(p["yaw"])
        x, z = self.campus.sweep(p["x"], p["z"], dx, dz, 1.6, 0.4, p["y"])
        self._put_fruit(f, x, self.campus.floor(x, z, p["y"]), z, 60)
        self.changed(p)

    def _put_fruit(self, f, x, y, z, life):
        i = self._id()
        self.fruits[i] = {"id": i, "f": f, "x": round(x, 2), "y": round(y, 2), "z": round(z, 2), "end": self.now + life}
        self._send_fruits()

    def _send_fruits(self, to=None):
        self.emit({"e": "fruits", "l": [{k: v for k, v in q.items() if k != "end"} for q in self.fruits.values()]}, to)

    def on_pick(self, p, d):
        if p["dead"]:
            return
        near = [q for q in self.fruits.values()
                if math.hypot(q["x"] - p["x"], q["z"] - p["z"]) < 2.6 and abs(q["y"] - p["y"]) < 2.5]
        for q in sorted(near, key=lambda q: math.hypot(q["x"] - p["x"], q["z"] - p["z"])):
            if q["f"] in p["g"]["bag"]:
                self.say(p["id"], f"Trong túi đã có {FRUITS[q['f']]['name']} rồi.")
                continue
            del self.fruits[q["id"]]
            self._give_fruit(p, q["f"], "Nhặt được")
            return self._send_fruits()

    def on_stat(self, p, d):
        k, g = d.get("k"), p["g"]
        n = max(0, min(g["pts"], int(_num(d.get("n"), 1))))
        if k not in STATS or not n:
            return
        g["st"][k] += n
        g["pts"] -= n
        if k == "hp" and not p["dead"]:
            p["hp"] = min(max_hp(g), p["hp"] + 10 * n)
        self.changed(p)

    def on_reset(self, p, d):
        g = p["g"]
        price = 40 * g["lv"]
        if g["xu"] < price:
            return self.say(p["id"], f"Cần {price} xu để tẩy điểm.")
        if not sum(g["st"].values()):
            return
        g["xu"] -= price
        g["pts"], g["st"] = (g["lv"] - 1) * POINTS_PER_LEVEL, {k: 0 for k in STATS}
        p["hp"] = min(p["hp"], max_hp(g))
        self.changed(p)

    def on_pvp(self, p, d):
        if self.now - p["combat"] < COMBAT_TIME:
            return self.say(p["id"], "Đang đánh nhau, chờ vài giây rồi đổi.")
        p["g"]["pvp"] = bool(d.get("on"))
        self.changed(p)
        self.roster()

    def on_look(self, p, d):
        h = d.get("hero")
        if isinstance(h, str) and h in self.heroes:
            p["g"]["hero"] = h
            self.changed(p)
            self.roster()

    # ------------------------------------------------------------ nhịp mô phỏng
    def step(self, now: float, dt: float):
        self.now = now
        for p in list(self.players.values()):
            self._step_player(p, dt)
        for m in list(self.mobs.values()):
            if m["id"] in self.mobs:
                self._step_mob(m, dt)
        self._step_shots(dt)
        self._step_fields()
        for kind, at in self.boss_at.items():
            if at is not None and now >= at:
                self.boss_at[kind] = None
                self._spawn_mob(kind)
                self.emit({"e": "news", "text": f"{MOBS[kind]['name']} đã xuất hiện!"})
        gone = [i for i, q in self.fruits.items() if now >= q["end"]]
        for i in gone:
            del self.fruits[i]
        if gone:
            self._send_fruits()
        if now >= self.next_fruit:
            self.next_fruit = now + CFG["groundFruit"]["every"]
            x, z = self.rng.choice(FRUIT_SPOTS)
            self._put_fruit(self._random_fruit(), x, 0.0, z, CFG["groundFruit"]["life"])
            self.emit({"e": "news", "text": "Một trái lạ vừa mọc đâu đó trong trường!"})

    def _step_player(self, p, dt):
        now = self.now
        if p["dead"]:
            if now >= p["dead"]:
                p["dead"], p["hp"] = 0.0, max_hp(p["g"])
                self._teleport(p, SPAWN["x"], 0.0, SPAWN["z"] + self.rng.uniform(-3, 3), SPAWN["yaw"])
            return
        if p["slide"]:
            x0, z0, x1, z1, t0, dur = p["slide"]
            k = min(1.0, (now - t0) / dur)
            p["x"], p["z"] = x0 + (x1 - x0) * k, z0 + (z1 - z0) * k
            if k >= 1:
                p["slide"], p["run"], p["rise"] = None, SPARE, RISE_SPARE
        self._burn(p)
        if p["dead"]:
            return
        rate = 0.10 if self.in_safe(p) else 0.04 if now - p["combat"] > COMBAT_TIME else 0.004
        self._heal(p, max_hp(p["g"]) * rate * dt)

    def _burn(self, q):
        b = q["burn"]
        if not b:
            return
        if self.now >= b["end"] + 0.01:
            q["burn"] = None
        elif self.now >= b["at"]:
            b["at"] += 0.5
            src = self.players.get(b["src"])
            n = max(1, round(b["dps"] * 0.5))
            if src:
                self.emit({"e": "dmg", "k": "burn", "l": [[q["id"], round(q["x"], 1), round(q["y"] + self._hgt(q), 1),
                                                           round(q["z"], 1), n]]}, [src["id"]])
            self._damage(q, n, src)

    def _step_shots(self, dt):
        keep = []
        for s in self.shots:
            a = tuple(s["pos"])
            k = min(dt, s["left"])
            b = tuple(a[i] + s["v"][i] * k for i in range(3))
            s["left"] -= dt
            t = self.campus.ray(a, b)
            end = tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
            s["pos"] = list(end)
            stop = t < 1 or s["left"] <= 0
            if "mob" in s:
                stop = self._mob_shot(s, a, end) or stop
            else:
                stop = self._player_shot(s, a, end, stop) or stop
            if stop:
                self.emit({"e": "boom", "id": s["id"], "x": round(s["pos"][0], 2), "y": round(s["pos"][1], 2),
                           "z": round(s["pos"][2], 2)})
            else:
                keep.append(s)
        self.shots = keep

    def _player_shot(self, s, a, end, stop):
        p, sk = self.players.get(s["src"]), s["sk"]
        if not p:
            return True
        hits = [q for q in self._foes(p) if q["id"] not in s["hit"] and self._touch(q, a, end, s["r"])]
        if sk.get("pierce"):
            s["hit"].update(q["id"] for q in hits)
            self._hurt_all(p, hits, s["dmg"], sk, s["key"])
            return False
        if hits:
            q = min(hits, key=lambda q: math.hypot(q["x"] - a[0], q["z"] - a[2]))
            s["pos"] = [q["x"], max(q["y"] + 0.4, min(end[1], q["y"] + self._hgt(q))), q["z"]]
            if not sk.get("boom"):
                self._hurt_all(p, [q], s["dmg"], sk, s["key"])
                return True
        if (hits or stop) and sk.get("boom"):
            x, y, z = s["pos"]
            hit = [q for q in self._foes(p) if math.hypot(q["x"] - x, q["z"] - z) <= sk["boom"] + self._rad(q)
                   and q["y"] - sk["boom"] <= y <= q["y"] + self._hgt(q) + sk["boom"]
                   and (q in hits or self.campus.ray((x, y, z), (q["x"], q["y"] + 1.0, q["z"])) >= 0.93)]
            self._hurt_all(p, hit, s["dmg"], sk, s["key"], (x, z))
        return bool(hits)

    def _mob_shot(self, s, a, end):
        for p in self.players.values():
            if not p["dead"] and not self.in_safe(p) and self._touch(p, a, end, s["r"]):
                s["pos"] = [p["x"], p["y"] + 1.0, p["z"]]
                self._damage(p, s["dmg"], mob=s["mob"])
                return True
        return False

    def _step_fields(self):
        keep, self.fields = self.fields, []
        for f in keep:
            if self.now < f["at"]:
                self.fields.append(f)
                continue
            if "respawn" in f:
                self._spawn_mob(f["respawn"], f["zone"])
                continue
            if "mob" in f:
                for p in list(self.players.values()):
                    if not p["dead"] and not self.in_safe(p) and self._in_field(f, p):
                        self._damage(p, f["dmg"], mob=f["mob"])
                continue
            p = self.players.get(f["src"])
            if not p:
                continue
            hits = [q for q in self._foes(p) if self._in_field(f, q)]
            self._hurt_all(p, hits, f["dmg"], f["sk"], f["key"], None if "line" in f else (f["x"], f["z"]))
            f["ticks"] -= 1
            if f["ticks"] > 0:
                f["at"] += f["every"]
                self.fields.append(f)

    # ------------------------------------------------------------ quái
    def _spot(self, rect, r):
        for _ in range(60):
            x, z = self.rng.uniform(rect[0], rect[2]), self.rng.uniform(rect[1], rect[3])
            if self.campus.is_free(x, z, r + 0.2):
                return x, z
        return self.campus.push_out((rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2, r)

    def _spawn_mob(self, kind, zone=None):
        cfg = MOBS[kind]
        x, z = self._spot(zone["rect"], cfg["r"]) if zone else cfg["at"]
        i = self._id()
        self.mobs[i] = {
            "id": i, "type": kind, "cfg": cfg, "zone": zone, "x": x, "y": 0.0, "z": z, "home": (x, z),
            "yaw": self.rng.uniform(0, 6.28), "hp": cfg["hp"], "mode": "idle", "until": self.now + self.rng.uniform(1, 5),
            "goal": None, "target": None, "lost": 0.0, "next": 0.0, "rock": self.now + 6, "by": {},
            "vx": 0.0, "vz": 0.0, "stun": 0.0, "slow": 0.0, "slowT": 0.0, "burn": None, "walk": False, "act": None, "side": 1,
        }
        return self.mobs[i]

    def _out_of_area(self, m):
        cfg = m["cfg"]
        if cfg.get("boss"):
            return math.hypot(m["x"] - cfg["at"][0], m["z"] - cfg["at"][1]) > cfg["leash"]
        a, b, c, d = m["zone"]["rect"]
        return not (a - 11 <= m["x"] <= c + 11 and b - 11 <= m["z"] <= d + 11)

    def _walk(self, m, x, z, dt, mul=1.0):
        """Đi về phía (x, z); vướng tường thì thử lệch sang hai bên. Trả về khoảng cách còn lại."""
        dx, dz = x - m["x"], z - m["z"]
        d = math.hypot(dx, dz)
        if d < 0.05:
            return 0.0
        slow = 1 - m["slow"] if self.now < m["slowT"] else 1.0
        step = min(d, m["cfg"]["speed"] * mul * slow * dt)
        base, r = _yaw_to(dx, dz), min(1.2, m["cfg"]["r"])
        for off in (0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9):
            fx, fz = _fwd(base + off * m["side"])
            if self.campus.is_free(m["x"] + fx * (step + 0.5), m["z"] + fz * (step + 0.5), r):
                m["x"] += fx * step
                m["z"] += fz * step
                if off and abs(off) > 1.5:
                    m["side"] = -m["side"] if self.rng.random() < 0.05 else m["side"]
                m["yaw"] += _turn(m["yaw"], base + off * m["side"]) * min(1.0, dt * 10)
                break
        else:
            m["x"], m["z"] = self.campus.push_out(m["x"] + dx / d * step, m["z"] + dz / d * step, r)
        m["walk"] = True
        return d

    def _find_target(self, m):
        cfg, best, dist = m["cfg"], None, m["cfg"]["aggro"]
        for p in self.players.values():
            if p["dead"] or self.in_safe(p) or abs(p["y"]) > 2:
                continue
            d = math.hypot(p["x"] - m["x"], p["z"] - m["z"])
            if d < dist and self._sees(m, p):
                best, dist = p["id"], d
        return best if cfg["aggro"] else None

    def _step_mob(self, m, dt):
        now, cfg = self.now, m["cfg"]
        m["walk"] = False
        self._burn(m)
        if m["hp"] <= 0:
            return
        if m["vx"] or m["vz"]:
            m["x"], m["z"] = self.campus.push_out(m["x"] + m["vx"] * dt * 3, m["z"] + m["vz"] * dt * 3, min(1.2, cfg["r"]))
            k = max(0.0, 1 - dt * 6)
            m["vx"], m["vz"] = m["vx"] * k, m["vz"] * k
            if abs(m["vx"]) + abs(m["vz"]) < 0.2:
                m["vx"] = m["vz"] = 0.0
        if now < m["stun"]:
            m["act"] = None
            return
        if m["mode"] == "back":
            m["hp"] = min(cfg["hp"], m["hp"] + cfg["hp"] * 0.25 * dt)
            if self._walk(m, *m["home"], dt, 1.7) < 0.6 or now > m["until"]:
                if now > m["until"]:
                    m["x"], m["z"] = m["home"]
                m["mode"], m["until"], m["hp"], m["by"] = "idle", now + 2, cfg["hp"], {}
            return
        if m["act"]:
            return self._mob_strike(m) if now >= m["act"]["at"] else None
        p = self.players.get(m["target"]) if m["target"] else None
        if p and (p["dead"] or self.in_safe(p)):
            p = None
        if not p:
            m["target"] = self._find_target(m)
            m["lost"] = now
            if m["target"]:
                return
            if m["hp"] < cfg["hp"]:
                return self._go_home(m)
            return self._idle(m, dt)
        d = math.hypot(p["x"] - m["x"], p["z"] - m["z"])
        level = abs(p["y"] - m["y"]) < 2.6
        if d < cfg["reach"] + 1 and level:
            m["lost"] = now
        shoot = cfg.get("shoot")
        if shoot and level and d < shoot["range"] and self._sees(m, p):
            m["lost"] = now
        if self._out_of_area(m) or now - m["lost"] > 7:
            return self._go_home(m)
        face = _yaw_to(p["x"] - m["x"], p["z"] - m["z"])
        if now >= m["next"]:
            wild = cfg.get("boss") and m["hp"] < cfg["hp"] * 0.35  # boss gần chết thì đánh nhanh hơn
            pace = cfg["atk"] * (0.65 if wild else 1)
            if cfg.get("rock") and now >= m["rock"] and level:
                m["rock"] = now + (5 if wild else 8)
                m["next"] = now + pace
                return self._rocks(m, p)
            if d <= cfg["reach"] and level:
                m["next"] = now + pace
                kind = "slam" if cfg.get("slam") and self.rng.random() < 0.45 else "hit"
                return self._windup(m, kind, face)
            if shoot and 4 < d < shoot["range"] and level and self._sees(m, p):
                m["next"] = now + pace * 1.2
                return self._windup(m, "shoot", face)
        if d > cfg["reach"] * 0.8:
            self._walk(m, p["x"], p["z"], dt)
        else:
            m["yaw"] += _turn(m["yaw"], face) * min(1.0, dt * 8)
        self._separate(m, dt)

    def _separate(self, m, dt):
        for o in self.mobs.values():
            if o is m or o["type"] != m["type"]:
                continue
            dx, dz = m["x"] - o["x"], m["z"] - o["z"]
            d, gap = math.hypot(dx, dz), m["cfg"]["r"] * 2.2
            if 1e-3 < d < gap:
                m["x"], m["z"] = self.campus.push_out(m["x"] + dx / d * dt * 1.5, m["z"] + dz / d * dt * 1.5, m["cfg"]["r"])

    def _go_home(self, m):
        m["mode"], m["target"], m["act"], m["burn"], m["until"] = "back", None, None, None, self.now + 12

    def _idle(self, m, dt):
        if m["cfg"].get("boss"):
            return
        if m["goal"]:
            if self._walk(m, *m["goal"], dt, 0.4) < 0.4 or self.now > m["until"]:
                m["goal"], m["until"] = None, self.now + self.rng.uniform(2, 6)
        elif self.now > m["until"]:
            hx, hz = m["home"]
            m["goal"] = self.campus.push_out(hx + self.rng.uniform(-4, 4), hz + self.rng.uniform(-4, 4), 0.6)
            m["until"] = self.now + 5

    def _windup(self, m, kind, face):
        cfg = m["cfg"]
        m["yaw"] = face
        m["act"] = {"kind": kind, "at": self.now + cfg["wind"]}
        if kind == "slam":
            self.emit({"e": "warn", "x": round(m["x"], 2), "y": 0, "z": round(m["z"], 2), "r": cfg["slam"], "t": cfg["wind"]})

    def _mob_strike(self, m):
        cfg, kind = m["cfg"], m["act"]["kind"]
        m["act"] = None
        if kind == "slam":
            self.fields.append({"mob": m["type"], "x": m["x"], "y": 0.0, "z": m["z"], "r": cfg["slam"], "at": self.now,
                                "dmg": cfg["dmg"]})
            self.emit({"e": "slam", "x": round(m["x"], 2), "z": round(m["z"], 2), "r": cfg["slam"]})
        elif kind == "shoot":
            p = self.players.get(m["target"])
            if not p:
                return
            s = cfg["shoot"]
            o = (m["x"], cfg["h"] * 0.7, m["z"])
            v = (p["x"] - o[0], p["y"] + 1.0 - o[1], p["z"] - o[2])
            ln = math.sqrt(sum(q * q for q in v)) or 1
            vel = [q / ln * s["speed"] for q in v]
            i = self._id()
            self.shots.append({"id": i, "mob": m["type"], "pos": list(o), "v": vel, "left": s["range"] * 1.5 / s["speed"],
                               "r": s["r"], "dmg": cfg["dmg"] * 0.8})
            self.emit({"e": "coal", "id": i, "o": [round(q, 2) for q in o], "v": [round(q, 2) for q in vel]})
        else:
            fx, fz = _fwd(m["yaw"])
            for p in list(self.players.values()):
                dx, dz = p["x"] - m["x"], p["z"] - m["z"]
                d = math.hypot(dx, dz)
                if p["dead"] or self.in_safe(p) or d > cfg["reach"] + 0.4 or abs(p["y"] - m["y"]) > 2.4:
                    continue
                if d < cfg["r"] + 0.4 or (dx * fx + dz * fz) / max(d, 1e-6) > 0.4:
                    self._damage(p, cfg["dmg"], mob=m["type"])

    def _rocks(self, m, p):
        rk = m["cfg"]["rock"]
        m["act"] = {"kind": "rocks", "at": self.now + 0.6}
        near = [q for q in self.players.values() if not q["dead"] and not self.in_safe(q)
                and math.hypot(q["x"] - m["x"], q["z"] - m["z"]) < rk["range"]] or [p]
        spots = []
        for i in range(rk["n"]):
            q = near[i % len(near)]
            far = 0 if i < len(near) else rk["r"] * 1.7
            a = self.rng.uniform(0, 2 * math.pi)
            x, z = self.campus.push_out(q["x"] + math.cos(a) * far, q["z"] + math.sin(a) * far, 0.4)
            y = self.campus.floor(x, z, q["y"])
            spots.append([round(x, 2), round(y, 2), round(z, 2)])
            self.fields.append({"mob": m["type"], "x": x, "y": y, "z": z, "r": rk["r"], "at": self.now + rk["delay"],
                                "dmg": m["cfg"]["dmg"] * 0.8})
        self.emit({"e": "rocks", "o": [round(m["x"], 2), m["cfg"]["h"], round(m["z"], 2)], "l": spots, "r": rk["r"], "t": rk["delay"]})

    # ------------------------------------------------------------ ảnh chụp gửi client
    def state(self) -> dict:
        """Phần giống nhau cho mọi người, 20 lần mỗi giây nên viết gọn thành mảng."""
        now = self.now
        ps = []
        for p in self.players.values():
            fl = ((1 if p["dead"] else 0) | (2 if now < p["stun"] else 0) | (4 if now < p["slowT"] else 0)
                  | (8 if p["burn"] else 0) | (16 if p["air"] else 0))
            ps.append([p["id"], round(p["x"], 2), round(p["y"], 2), round(p["z"], 2), round(p["yaw"], 2),
                       math.ceil(p["hp"]), max_hp(p["g"]), fl])
        ms = []
        for m in self.mobs.values():
            st = (3 if now < m["stun"] else {"hit": 2, "slam": 4, "shoot": 5, "rocks": 5}[m["act"]["kind"]] if m["act"]
                  else 1 if m["walk"] else 0)
            fl = (4 if now < m["slowT"] else 0) | (8 if m["burn"] else 0) | (32 if m["mode"] == "back" else 0)
            ms.append([m["id"], MOB_IDS.index(m["type"]), round(m["x"], 2), round(m["z"], 2), round(m["yaw"], 2),
                       max(1, math.ceil(m["hp"] * 100 / m["cfg"]["hp"])), st, fl])
        boss = [[MOB_IDS.index(k), 0 if at is None else max(1, math.ceil(at - now))] for k, at in self.boss_at.items()]
        return {"t": round(now, 3), "p": ps, "m": ms, "b": boss}

    def private(self, pid) -> dict:
        p, now = self.players[pid], self.now
        return {"hp": math.ceil(p["hp"]), "cd": {k: round(v - now, 2) for k, v in p["cd"].items() if v > now},
                "slow": p["slow"] if now < p["slowT"] else 0, "stun": max(0, round(p["stun"] - now, 2)),
                "dead": max(0, round(p["dead"] - now, 1)) if p["dead"] else 0, "fix": p["fix"]}
