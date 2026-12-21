"""UB Tactical — trận Đặt bom / Gỡ bom (2 phe Công / Thủ).

Server giữ luật trận: hiệp, tiền, máu, bom, lựu đạn. Client gửi vị trí của mình
và kết quả bắn trúng (máy bắn tự dò trúng), server kiểm tra lại rồi mới trừ máu.
Không phụ thuộc aiohttp để test được bằng unittest.
"""
import math
import random

ARENA_HX, ARENA_HZ = 18.0, 26.0
# Điểm xuất phát (x, z, yaw). yaw = 0 là nhìn về phía -z.
SPAWNS = {"atk": (0.0, 23.0, 0.0), "def": (0.0, -23.0, math.pi)}
SITES = {"A": (-10.0, -12.0, 3.5), "B": (10.0, -12.0, 3.5)}

# Bản đồ: hộp rỗng (server tự mô phỏng lựu đạn) và Trường THPT Uông Bí
# (nhiều nhà/tầng: máy người ném mô phỏng lựu đạn rồi báo vị trí nổ).
MAPS = {
    "box": {
        "bounds": (-ARENA_HX, ARENA_HX, -ARENA_HZ, ARENA_HZ, 3.0),
        "spawns": SPAWNS, "sites": SITES, "server_physics": True,
    },
    # Phải khớp public/js/mapUongBi.js (CAMPUS_BOUNDS, CAMPUS_SPAWNS, Site A trước Tòa 2, Site B cầu Tòa 3-4)
    "campus": {
        "bounds": (-68.0, 74.0, -54.0, 54.0, 30.0),
        "spawns": {"atk": (65.0, -4.0, math.pi / 2), "def": (-53.0, 5.0, -math.pi / 2)},
        "sites": {"A": (-7.0, -22.2, 5.5), "B": (-6.0, 29.0, 4.8)},
        "server_physics": False,
    },
}

WARMUP_RESPAWN = 3.0
BUY_TIME = 15.0
ROUND_TIME = 100.0
BOMB_TIME = 40.0
END_TIME = 5.0
GAMEOVER_TIME = 10.0
PLANT_TIME = 4.0
DEFUSE_TIME = 7.0
DEFUSE_RANGE = 1.8
PICKUP_RANGE = 1.4
WIN_ROUNDS = 7
HALF_ROUNDS = 6
MAX_TEAM = 5

START_CREDITS = 800
MAX_CREDITS = 9000
WIN_REWARD = 3000
LOSS_REWARD = 1900
LOSS_STEP = 500
LOSS_MAX = 2900
KILL_REWARD = 200
PLANT_REWARD = 300
DEFAULT_PISTOL = "ranger"

# dmg: [[đến_mét, đầu, thân, chân], ...] — phải khớp với public/js/tactical.js
WEAPONS = {
    "ranger": {"slot": "secondary", "price": 0, "rate": 6.5, "pellets": 1, "dmg": [[30, 78, 26, 22], [999, 66, 22, 18]]},
    "magnum": {"slot": "secondary", "price": 800, "rate": 2.4, "pellets": 1, "dmg": [[30, 159, 55, 46], [999, 145, 50, 43]]},
    "hornet": {"slot": "primary", "price": 1600, "rate": 13.3, "pellets": 1, "dmg": [[20, 78, 26, 22], [999, 66, 22, 18]]},
    "breaker": {"slot": "primary", "price": 1800, "rate": 3.5, "pellets": 12, "dmg": [[10, 34, 17, 14], [15, 24, 12, 10], [999, 12, 6, 5]]},
    "thunder": {"slot": "primary", "price": 2900, "rate": 9.75, "pellets": 1, "dmg": [[999, 160, 40, 34]]},
    "ghost": {"slot": "primary", "price": 2900, "rate": 11.0, "pellets": 1, "dmg": [[15, 156, 39, 33], [30, 140, 35, 29], [999, 124, 31, 26]]},
    "longbow": {"slot": "primary", "price": 4700, "rate": 0.75, "pellets": 1, "dmg": [[999, 255, 150, 127]]},
    "knife": {"slot": "melee", "price": 0, "rate": 2.0, "pellets": 1, "range": 3.0, "light": 50, "heavy": 75},
}
UTILS = {
    "frag": {"price": 300, "max": 1, "fuse": 2.0},
    "smoke": {"price": 200, "max": 2, "fuse": 2.6},
    "flash": {"price": 250, "max": 2, "fuse": 0.9},
}
SMOKE_DURATION = 15.0
EYE = 1.62
EYE_CROUCH = 1.15


def _dist2d(ax, az, bx, bz):
    return math.hypot(ax - bx, az - bz)


class FpsMatch:
    def __init__(self, now: float, map_id: str = "box", win_rounds: int = WIN_ROUNDS,
                 half_rounds: int = HALF_ROUNDS, warmup: bool = True):
        self.map_id = map_id if map_id in MAPS else "box"
        cfg = MAPS[self.map_id]
        self.bounds = cfg["bounds"]
        self.spawns = cfg["spawns"]
        self.sites = cfg["sites"]
        self.server_physics = cfg["server_physics"]
        self.win_rounds = win_rounds
        self.half_rounds = half_rounds
        self.use_warmup = warmup
        self.result = None  # kết quả khi hết trận (phòng đấu)
        self.players = {}
        self.phase = "warmup"
        self.phase_end = 0.0
        self.round = 0
        self.score = {1: 0, 2: 0}  # điểm theo đội (đội 1 / đội 2), đổi phe sau hiệp 6
        self.swapped = False
        self.loss_streak = {1: 0, 2: 0}
        self.bomb = None
        self.throwables = []
        self.smokes = []
        self.next_tid = 1
        self.last_winner = None
        self.now = now

    # ------------------------------------------------------------------ phe
    def side_of(self, squad: int) -> str:
        atk_squad = 2 if self.swapped else 1
        return "atk" if squad == atk_squad else "def"

    def squad_of_side(self, side: str) -> int:
        atk_squad = 2 if self.swapped else 1
        return atk_squad if side == "atk" else 3 - atk_squad

    def _side_players(self, side: str):
        return [p for p in self.players.values() if self.side_of(p["squad"]) == side]

    def _alive(self, side: str):
        return [p for p in self._side_players(side) if p["alive"]]

    # ------------------------------------------------------------------ vào / ra
    def join(self, pid: str, name: str, now: float, squad: int = None, hero: str = None):
        events = []
        if pid in self.players:
            self.players[pid]["name"] = name
            return events
        n1 = sum(1 for p in self.players.values() if p["squad"] == 1)
        n2 = sum(1 for p in self.players.values() if p["squad"] == 2)
        if squad not in (1, 2):
            if min(n1, n2) >= MAX_TEAM:
                raise ValueError("Trận đã đủ 10 người.")
            squad = 1 if n1 <= n2 else 2
        p = {
            "id": pid, "name": name, "squad": squad, "hero": hero,
            "x": 0.0, "y": 0.0, "z": 0.0, "yaw": 0.0, "pitch": 0.0, "crouch": 0.0,
            "hp": 100, "alive": False, "respawnAt": now,
            "weapon": DEFAULT_PISTOL, "primary": None, "secondary": DEFAULT_PISTOL,
            "utils": {"frag": 0, "smoke": 0, "flash": 0},
            "credits": START_CREDITS, "kills": 0, "deaths": 0,
            "lastShot": -10.0, "act": None, "actStart": 0.0, "lastMove": 0.0, "spawnSeq": 0,
        }
        self.players[pid] = p
        if self.phase == "warmup":
            self._spawn(p, now)
            events += self._maybe_start(now)
        elif self.phase == "buy":
            self._spawn(p, now)
        events.append({"type": "feed", "text": f"{name} đã vào trận ({'Công' if self.side_of(squad) == 'atk' else 'Thủ'})"})
        return events

    def leave(self, pid: str, now: float):
        p = self.players.pop(pid, None)
        if not p:
            return []
        events = [{"type": "feed", "text": f"{p['name']} đã rời trận"}]
        if self.bomb and self.bomb.get("carrier") == pid:
            self._drop_bomb(p)
        if self.phase not in ("warmup", "gameover") and (not self._side_players("atk") or not self._side_players("def")):
            if not self.use_warmup:
                # Phòng đấu: một đội bỏ trận thì đội còn lại thắng luôn
                left_squad = 1 if any(x["squad"] == 1 for x in self.players.values()) else 2
                events += self._finish(left_squad, now, "Đội bạn đã rời trận")
                return events
            self._reset_to_warmup(now)
            events.append({"type": "feed", "text": "Một phe không còn ai — quay về khởi động"})
        elif self.phase in ("live", "planted"):
            events += self._check_round_end(now)
        return events

    # ------------------------------------------------------------------ hồi sinh / hiệp
    def _spawn(self, p, now: float):
        side = self.side_of(p["squad"])
        sx, sz, yaw = self.spawns[side]
        idx = sorted(x["id"] for x in self._side_players(side)).index(p["id"]) if p["id"] in self.players else 0
        offset = (idx - 2) * 1.6
        # Xếp hàng ngang theo hướng vuông góc với hướng nhìn
        p.update({
            "x": sx + math.cos(yaw) * offset, "y": 0.0, "z": sz - math.sin(yaw) * offset, "yaw": yaw, "pitch": 0.0, "crouch": 0.0,
            "hp": 100, "alive": True, "act": None, "spawnSeq": p["spawnSeq"] + 1,
        })
        if not p["secondary"]:
            p["secondary"] = DEFAULT_PISTOL
        p["weapon"] = p["primary"] or p["secondary"]

    def start(self, now: float):
        """Phòng đấu: bắt đầu ngay hiệp 1 (không khởi động)."""
        self.phase = "warmup"
        return self._maybe_start(now)

    def _finish(self, squad: int, now: float, why: str = ""):
        self.phase = "gameover"
        self.phase_end = now + GAMEOVER_TIME
        self.result = {"squad": squad, "score": dict(self.score), "why": why}
        text = f"ĐỘI {squad} THẮNG CHUNG CUỘC {self.score[squad]} - {self.score[3 - squad]}"
        if why:
            text += f" ({why})"
        return [{"type": "game_over", "squad": squad, "text": text}]

    def _maybe_start(self, now: float):
        if self.phase == "warmup" and self._side_players("atk") and self._side_players("def"):
            self.round = 0
            self.score = {1: 0, 2: 0}
            self.loss_streak = {1: 0, 2: 0}
            for p in self.players.values():
                p.update({"credits": START_CREDITS, "kills": 0, "deaths": 0, "primary": None,
                          "secondary": DEFAULT_PISTOL, "utils": {"frag": 0, "smoke": 0, "flash": 0}})
            return self._start_round(now)
        return []

    def _reset_to_warmup(self, now: float):
        self.phase = "warmup"
        self.round = 0
        self.swapped = False
        self.score = {1: 0, 2: 0}
        self.bomb = None
        self.throwables = []
        self.smokes = []
        for p in self.players.values():
            p["credits"] = START_CREDITS
            self._spawn(p, now)

    def _start_round(self, now: float):
        self.round += 1
        self.phase = "buy"
        self.phase_end = now + BUY_TIME
        self.throwables = []
        self.smokes = []
        for p in self.players.values():
            self._spawn(p, now)
        attackers = self._side_players("atk")
        carrier = random.choice(attackers)["id"] if attackers else None
        self.bomb = {"state": "carried", "carrier": carrier, "x": 0.0, "y": 0.0, "z": 0.0, "site": None,
                     "explodeAt": 0.0, "plantedAt": 0.0}
        return [{"type": "round_start", "round": self.round}]

    def _end_round(self, winner_side: str, reason: str, now: float):
        win_squad = self.squad_of_side(winner_side)
        lose_squad = 3 - win_squad
        self.score[win_squad] += 1
        self.loss_streak[win_squad] = 0
        loss_bonus = min(LOSS_MAX, LOSS_REWARD + LOSS_STEP * self.loss_streak[lose_squad])
        self.loss_streak[lose_squad] += 1
        for p in self.players.values():
            gain = WIN_REWARD if p["squad"] == win_squad else loss_bonus
            p["credits"] = min(MAX_CREDITS, p["credits"] + gain)
            p["act"] = None
        self.phase = "end"
        self.phase_end = now + END_TIME
        self.last_winner = {"side": winner_side, "squad": win_squad, "reason": reason}
        texts = {
            "elim": "tiêu diệt toàn bộ đối thủ", "time": "hết giờ, bom chưa được đặt",
            "bomb": "bom đã nổ", "defuse": "bom đã được gỡ",
        }
        return [{"type": "round_end", "winner": winner_side, "squad": win_squad, "reason": reason,
                 "text": f"{'PHE CÔNG' if winner_side == 'atk' else 'PHE THỦ'} THẮNG — {texts.get(reason, reason)}"}]

    def _after_end(self, now: float):
        if max(self.score.values()) >= self.win_rounds:
            winner = 1 if self.score[1] > self.score[2] else 2
            return self._finish(winner, now)
        events = []
        if self.round == self.half_rounds and not self.swapped:
            self.swapped = True
            self.loss_streak = {1: 0, 2: 0}
            for p in self.players.values():
                p.update({"credits": START_CREDITS, "primary": None, "secondary": DEFAULT_PISTOL,
                          "utils": {"frag": 0, "smoke": 0, "flash": 0}})
            events.append({"type": "feed", "text": "Hết hiệp 1 — hai đội đổi phe"})
        return events + self._start_round(now)

    # ------------------------------------------------------------------ input người chơi
    def input(self, pid: str, d: dict, now: float):
        p = self.players.get(pid)
        if not p or not p["alive"]:
            return
        try:
            yaw = float(d.get("yaw", p["yaw"]))
            pitch = float(d.get("pitch", p["pitch"]))
            crouch = float(d.get("crouch", 0))
        except (TypeError, ValueError):
            return
        p["yaw"] = yaw if math.isfinite(yaw) else p["yaw"]
        p["pitch"] = max(-1.6, min(1.6, pitch)) if math.isfinite(pitch) else p["pitch"]
        p["crouch"] = max(0.0, min(1.0, crouch)) if math.isfinite(crouch) else 0.0
        w = d.get("weapon")
        if w in (p["primary"], p["secondary"], "knife") or w in UTILS:
            p["weapon"] = w
        if self.phase == "buy":
            return  # đứng yên ở điểm xuất phát trong lúc mua đồ
        try:
            x, y, z = float(d["x"]), float(d.get("y", 0)), float(d["z"])
        except (KeyError, TypeError, ValueError):
            return
        if not (math.isfinite(x) and math.isfinite(y) and math.isfinite(z)):
            return
        minx, maxx, minz, maxz, maxy = self.bounds
        x = max(minx, min(maxx, x))
        z = max(minz, min(maxz, z))
        y = max(-1.0, min(maxy, y))
        if math.hypot(x - p["x"], z - p["z"]) > 0.03 or abs(y - p["y"]) > 0.05:
            p["lastMove"] = now
        p["x"], p["y"], p["z"] = x, y, z

    def buy(self, pid: str, item: str):
        p = self.players.get(pid)
        if not p:
            return "Bạn chưa vào trận."
        if self.phase not in ("warmup", "buy"):
            return "Chỉ được mua đồ trong thời gian mua đầu hiệp."
        free = self.phase == "warmup"
        if item in WEAPONS and item != "knife":
            w = WEAPONS[item]
            if p[w["slot"]] == item:
                return None
            if not free and p["credits"] < w["price"]:
                return "Không đủ tiền."
            if not free:
                p["credits"] -= w["price"]
            p[w["slot"]] = item
            p["weapon"] = item
            return None
        if item in UTILS:
            u = UTILS[item]
            if p["utils"][item] >= u["max"]:
                return "Đã mang tối đa."
            if not free and p["credits"] < u["price"]:
                return "Không đủ tiền."
            if not free:
                p["credits"] -= u["price"]
            p["utils"][item] += 1
            return None
        return "Món đồ không hợp lệ."

    # ------------------------------------------------------------------ bắn
    def _eye(self, p):
        return (p["x"], p["y"] + EYE - (EYE - EYE_CROUCH) * p["crouch"], p["z"])

    def _can_fight(self):
        return self.phase in ("warmup", "live", "planted")

    def shot(self, pid: str, d: dict, now: float):
        p = self.players.get(pid)
        if not p or not p["alive"] or not self._can_fight():
            return []
        wid = d.get("weapon")
        if wid not in (p["primary"], p["secondary"], "knife"):
            return []
        w = WEAPONS[wid]
        heavy = bool(d.get("heavy")) and wid == "knife"
        min_gap = 0.75 / (1.0 if heavy else w["rate"])
        if now - p["lastShot"] < min_gap:
            return []
        p["lastShot"] = now
        events = []
        ends = d.get("ends") if isinstance(d.get("ends"), list) else []
        clean_ends = []
        for e in ends[:3]:
            try:
                clean_ends.append([round(float(e[0]), 2), round(float(e[1]), 2), round(float(e[2]), 2)])
            except (TypeError, ValueError, IndexError):
                pass
        if wid != "knife":
            events.append({"type": "shot", "pid": pid, "weapon": wid, "ends": clean_ends})
        hits = d.get("hits") if isinstance(d.get("hits"), list) else []
        per_target = {}
        ex, ey, ez = self._eye(p)
        for h in hits[: w["pellets"]]:
            if not isinstance(h, dict):
                continue
            t = self.players.get(h.get("target"))
            zone = h.get("zone") if h.get("zone") in ("head", "body", "leg") else "body"
            if not t or not t["alive"] or t is p:
                continue
            if self.phase != "warmup" and t["squad"] == p["squad"]:
                continue  # không bắn đồng đội
            if self.phase == "warmup" and t["squad"] == p["squad"]:
                continue
            real = math.dist((ex, ey, ez), (t["x"], t["y"] + 1.1, t["z"]))
            if wid == "knife":
                if real > w["range"]:
                    continue
                dmg = w["heavy"] if heavy else w["light"]
            else:
                try:
                    claimed = float(h.get("dist", real))
                except (TypeError, ValueError):
                    claimed = real
                if abs(claimed - real) > 4.0:
                    continue  # lệch quá xa vị trí trên server: bỏ qua
                row = next((r for r in w["dmg"] if real <= r[0]), w["dmg"][-1])
                dmg = row[1] if zone == "head" else row[3] if zone == "leg" else row[2]
            agg = per_target.setdefault(t["id"], {"dmg": 0, "head": False})
            agg["dmg"] += dmg
            agg["head"] = agg["head"] or zone == "head"
        for tid, agg in per_target.items():
            events += self._damage(self.players[tid], agg["dmg"], p, wid, agg["head"], now)
        return events

    def _damage(self, t, amount, attacker, weapon, head, now):
        if not t["alive"]:
            return []
        t["hp"] -= amount
        events = [{"type": "hit", "target": t["id"], "by": attacker["id"] if attacker else None,
                   "dmg": amount, "head": head, "hp": max(0, t["hp"])}]
        if t["hp"] > 0:
            return events
        t["hp"] = 0
        t["alive"] = False
        t["act"] = None
        t["deaths"] += 1
        t["respawnAt"] = now + WARMUP_RESPAWN
        if self.phase != "warmup":
            t["primary"] = None
            t["secondary"] = DEFAULT_PISTOL
            t["utils"] = {"frag": 0, "smoke": 0, "flash": 0}
        if self.bomb and self.bomb.get("carrier") == t["id"]:
            self._drop_bomb(t)
            events.append({"type": "feed", "text": f"{t['name']} đã đánh rơi bom"})
        killer = attacker["name"] if attacker else "?"
        if attacker and attacker is not t:
            attacker["kills"] += 1
            if self.phase != "warmup":
                attacker["credits"] = min(MAX_CREDITS, attacker["credits"] + KILL_REWARD)
        events.append({"type": "kill", "killer": attacker["id"] if attacker else None, "victim": t["id"],
                       "killerName": killer, "victimName": t["name"], "weapon": weapon, "head": head})
        if self.phase in ("live", "planted"):
            events += self._check_round_end(now)
        return events

    # ------------------------------------------------------------------ bom
    def _drop_bomb(self, p):
        self.bomb.update({"state": "dropped", "carrier": None, "x": p["x"], "y": p["y"], "z": p["z"]})

    def _site_at(self, x, z):
        for name, (sx, sz, r) in self.sites.items():
            if _dist2d(x, z, sx, sz) <= r:
                return name
        return None

    def action(self, pid: str, act: str, on: bool, now: float):
        p = self.players.get(pid)
        if not p:
            return None
        if not on:
            p["act"] = None
            return None
        if not p["alive"]:
            return "Bạn đã bị hạ."
        side = self.side_of(p["squad"])
        if act == "plant":
            if self.phase != "live" or side != "atk":
                return None
            if not self.bomb or self.bomb.get("carrier") != pid:
                return "Bạn không cầm bom."
            if not self._site_at(p["x"], p["z"]):
                return "Phải đứng trong điểm A hoặc B để đặt bom."
        elif act == "defuse":
            if self.phase != "planted" or side != "def":
                return None
            if _dist2d(p["x"], p["z"], self.bomb["x"], self.bomb["z"]) > DEFUSE_RANGE or abs(p["y"] - self.bomb.get("y", 0)) > 2.0:
                return "Lại gần quả bom để gỡ."
        else:
            return None
        p["act"] = act
        p["actStart"] = now
        return None

    def _update_actions(self, now: float):
        events = []
        for p in list(self.players.values()):
            act = p["act"]
            if not act:
                continue
            if not p["alive"] or p["lastMove"] > p["actStart"] + 0.05:
                p["act"] = None
                continue
            if act == "plant":
                site = self._site_at(p["x"], p["z"])
                if self.phase != "live" or self.bomb.get("carrier") != p["id"] or not site:
                    p["act"] = None
                    continue
                if now - p["actStart"] >= PLANT_TIME:
                    p["act"] = None
                    self.bomb.update({"state": "planted", "carrier": None, "x": p["x"], "y": p["y"], "z": p["z"], "site": site,
                                      "plantedAt": now, "explodeAt": now + BOMB_TIME})
                    self.phase = "planted"
                    self.phase_end = now + BOMB_TIME
                    p["credits"] = min(MAX_CREDITS, p["credits"] + PLANT_REWARD)
                    events.append({"type": "planted", "site": site, "by": p["id"],
                                   "text": f"Bom đã được đặt ở điểm {site}!"})
            elif act == "defuse":
                if self.phase != "planted" or _dist2d(p["x"], p["z"], self.bomb["x"], self.bomb["z"]) > DEFUSE_RANGE:
                    p["act"] = None
                    continue
                if now - p["actStart"] >= DEFUSE_TIME:
                    p["act"] = None
                    self.bomb["state"] = "defused"
                    events.append({"type": "defused", "by": p["id"], "text": f"{p['name']} đã gỡ bom!"})
                    events += self._end_round("def", "defuse", now)
                    return events
        return events

    def _check_round_end(self, now: float):
        if self.phase == "live":
            if not self._alive("atk"):
                return self._end_round("def", "elim", now)
            if not self._alive("def"):
                return self._end_round("atk", "elim", now)
        elif self.phase == "planted":
            if not self._alive("def"):
                return self._end_round("atk", "elim", now)
        return []

    # ------------------------------------------------------------------ lựu đạn
    def throw(self, pid: str, d: dict, now: float):
        p = self.players.get(pid)
        kind = d.get("kind")
        if not p or not p["alive"] or kind not in UTILS or not self._can_fight():
            return []
        if self.phase != "warmup":
            if p["utils"][kind] <= 0:
                return []
            p["utils"][kind] -= 1
        try:
            pos = [float(v) for v in d["pos"]][:3]
            vel = [float(v) for v in d["vel"]][:3]
        except (KeyError, TypeError, ValueError):
            return []
        if len(pos) < 3 or len(vel) < 3 or not all(map(math.isfinite, pos + vel)):
            return []
        ex, ey, ez = self._eye(p)
        if math.dist(pos, (ex, ey, ez)) > 1.5:
            pos = [ex, ey, ez]
        speed = math.sqrt(sum(v * v for v in vel))
        if speed > 26:
            vel = [v * 26 / speed for v in vel]
        tid = self.next_tid
        self.next_tid += 1
        self.throwables.append({"id": tid, "kind": kind, "owner": pid, "pos": pos, "vel": vel, "born": now,
                                "start": list(pos)})
        return [{"type": "throw", "id": tid, "kind": kind, "owner": pid,
                 "pos": [round(v, 3) for v in pos], "vel": [round(v, 3) for v in vel]}]

    def detonate(self, pid: str, d: dict, now: float):
        """Bản đồ nhiều nhà: máy người ném báo vị trí nổ (và ai nhìn thấy / không bị tường che)."""
        if self.server_physics:
            return []
        t = next((x for x in self.throwables if x["id"] == d.get("id") and x["owner"] == pid), None)
        if not t:
            return []
        if now - t["born"] < UTILS[t["kind"]]["fuse"] - 0.35:
            return []
        try:
            pos = [float(v) for v in d["pos"]][:3]
        except (KeyError, TypeError, ValueError):
            return []
        if len(pos) < 3 or not all(map(math.isfinite, pos)):
            return []
        # Không thể bay xa hơn vận tốc tối đa × thời gian
        if math.dist(pos, t["start"]) > 26 * (now - t["born"]) + 2:
            return []
        visible = set(d.get("los") or []) if isinstance(d.get("los"), list) else set()
        return self._detonate(t, pos, now, visible)

    def _detonate(self, t, pos, now, visible=None):
        if t in self.throwables:
            self.throwables.remove(t)
        p_pos = [round(v, 3) for v in pos]
        events = [{"type": "detonate", "id": t["id"], "kind": t["kind"], "pos": p_pos, "owner": t["owner"]}]
        if t["kind"] == "smoke":
            self.smokes.append({"pos": p_pos, "until": now + SMOKE_DURATION, "born": now})
        elif t["kind"] == "frag":
            events += self._explode(pos, self.players.get(t["owner"]), now, visible)
        return events

    def _update_throwables(self, dt: float, now: float):
        events = []
        if not self.server_physics:
            for t in list(self.throwables):
                if now - t["born"] > UTILS[t["kind"]]["fuse"] + 2.0:
                    # Người ném mất kết nối: nổ tại chỗ ném, lựu đạn không gây sát thương
                    events += self._detonate(t, t["start"], now, visible=set())
            self.smokes = [s for s in self.smokes if s["until"] > now]
            return events
        R = 0.07
        steps = max(1, int(dt / 0.01))
        h = dt / steps
        for t in list(self.throwables):
            pos, vel = t["pos"], t["vel"]
            for _ in range(steps):
                vel[1] -= 14 * h
                for i in range(3):
                    pos[i] += vel[i] * h
                if pos[1] < R:
                    pos[1] = R
                    vel[1] = -vel[1] * 0.38
                    vel[0] *= 0.72
                    vel[2] *= 0.72
                    if abs(vel[1]) < 0.6:
                        vel[1] = 0.0
                if abs(pos[0]) > ARENA_HX - R:
                    pos[0] = math.copysign(ARENA_HX - R, pos[0])
                    vel[0] *= -0.5
                if abs(pos[2]) > ARENA_HZ - R:
                    pos[2] = math.copysign(ARENA_HZ - R, pos[2])
                    vel[2] *= -0.5
            age = now - t["born"]
            slow = pos[1] <= R + 0.01 and math.sqrt(sum(v * v for v in vel)) < 0.8
            fuse = UTILS[t["kind"]]["fuse"]
            if not (age >= fuse or (t["kind"] == "smoke" and slow)):
                continue
            events += self._detonate(t, pos, now)
        self.smokes = [s for s in self.smokes if s["until"] > now]
        return events

    def _explode(self, pos, owner, now, visible=None):
        events = []
        radius = 6.0
        for p in list(self.players.values()):
            if not p["alive"]:
                continue
            if visible is not None and p is not owner and p["id"] not in visible:
                continue  # bị tường che (theo máy người ném)
            if owner and p is not owner and p["squad"] == owner["squad"]:
                continue
            d = math.dist(pos, (p["x"], p["y"] + 1.1, p["z"]))
            if d > radius:
                continue
            dmg = round(150 * (1 - max(0.0, d - 1) / (radius - 1)))
            if p is owner:
                dmg = round(dmg * 0.75)
            if dmg > 0:
                events += self._damage(p, dmg, owner, "frag", False, now)
        return events

    # ------------------------------------------------------------------ vòng lặp
    def tick(self, now: float, dt: float):
        self.now = now
        events = []
        if self.phase == "warmup" and self.use_warmup:
            for p in self.players.values():
                if not p["alive"] and now >= p["respawnAt"]:
                    self._spawn(p, now)
                    events.append({"type": "respawn", "pid": p["id"]})
            events += self._maybe_start(now)
        elif self.phase == "buy" and now >= self.phase_end:
            self.phase = "live"
            self.phase_end = now + ROUND_TIME
            events.append({"type": "live", "text": "BẮT ĐẦU!"})
        elif self.phase == "live":
            if self.bomb and self.bomb["state"] == "dropped":
                for p in self._alive("atk"):
                    if _dist2d(p["x"], p["z"], self.bomb["x"], self.bomb["z"]) <= PICKUP_RANGE and abs(p["y"] - self.bomb.get("y", 0)) < 2.0:
                        self.bomb.update({"state": "carried", "carrier": p["id"]})
                        events.append({"type": "feed", "text": f"{p['name']} đã nhặt bom"})
                        break
            if now >= self.phase_end:
                events += self._end_round("def", "time", now)
        elif self.phase == "planted" and now >= self.bomb["explodeAt"]:
            self.bomb["state"] = "exploded"
            bx, bz = self.bomb["x"], self.bomb["z"]
            for p in list(self.players.values()):
                if p["alive"] and _dist2d(p["x"], p["z"], bx, bz) < 14:
                    dmg = round(500 * (1 - _dist2d(p["x"], p["z"], bx, bz) / 14))
                    p["hp"] -= dmg
                    if p["hp"] <= 0:
                        p["hp"] = 0
                        p["alive"] = False
                        p["deaths"] += 1
            events.append({"type": "exploded", "pos": [bx, 0.2, bz]})
            events += self._end_round("atk", "bomb", now)
        elif self.phase == "end" and now >= self.phase_end:
            events += self._after_end(now)
        elif self.phase == "gameover" and now >= self.phase_end and self.use_warmup:
            self._reset_to_warmup(now)
            events += self._maybe_start(now)
        if self.phase in ("live", "planted"):
            events += self._update_actions(now)
        events += self._update_throwables(dt, now)
        return events

    # ------------------------------------------------------------------ trạng thái gửi client
    def public_state(self, now: float):
        players = []
        for p in self.players.values():
            players.append({
                "id": p["id"], "name": p["name"], "squad": p["squad"], "side": self.side_of(p["squad"]),
                "x": round(p["x"], 3), "y": round(p["y"], 3), "z": round(p["z"], 3),
                "yaw": round(p["yaw"], 4), "pitch": round(p["pitch"], 4), "crouch": round(p["crouch"], 2),
                "hp": p["hp"], "alive": p["alive"], "weapon": p["weapon"], "hero": p.get("hero"),
                "kills": p["kills"], "deaths": p["deaths"],
                "bomb": bool(self.bomb and self.bomb.get("carrier") == p["id"]),
                "act": p["act"], "actT": round(now - p["actStart"], 2) if p["act"] else 0,
            })
        bomb = None
        if self.bomb:
            bomb = {"state": self.bomb["state"], "carrier": self.bomb.get("carrier"),
                    "x": round(self.bomb["x"], 2), "y": round(self.bomb.get("y", 0), 2), "z": round(self.bomb["z"], 2),
                    "site": self.bomb.get("site"),
                    "left": round(max(0.0, self.bomb["explodeAt"] - now), 2) if self.bomb["state"] == "planted" else 0}
        return {
            "phase": self.phase, "left": round(max(0.0, self.phase_end - now), 2), "round": self.round,
            "score": {"1": self.score[1], "2": self.score[2]}, "atkSquad": self.squad_of_side("atk"),
            "players": players, "bomb": bomb,
            "smokes": [{"pos": s["pos"], "left": round(s["until"] - now, 2)} for s in self.smokes],
            "sites": {k: list(v) for k, v in self.sites.items()},
            "map": self.map_id, "winRounds": self.win_rounds, "halfRounds": self.half_rounds,
            "plantTime": PLANT_TIME, "defuseTime": DEFUSE_TIME,
            "winner": self.last_winner if self.phase in ("end", "gameover") else None,
        }

    def private_state(self, pid: str):
        p = self.players.get(pid)
        if not p:
            return None
        return {"id": pid, "squad": p["squad"], "side": self.side_of(p["squad"]), "credits": p["credits"],
                "primary": p["primary"], "secondary": p["secondary"], "utils": dict(p["utils"]),
                "spawnSeq": p["spawnSeq"], "alive": p["alive"], "hp": p["hp"],
                "x": p["x"], "z": p["z"], "yaw": p["yaw"],
                "respawnIn": round(max(0.0, p["respawnAt"] - self.now), 1) if not p["alive"] else 0}
