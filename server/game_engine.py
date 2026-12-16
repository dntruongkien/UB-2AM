import json
import math
from pathlib import Path
from typing import Dict, List, Optional

CONFIG_PATH = Path(__file__).resolve().parent.parent / "shared" / "game_config.json"


def load_config() -> dict:
    with open(CONFIG_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def dist(x1: float, y1: float, x2: float, y2: float) -> float:
    return math.hypot(x2 - x1, y2 - y1)


class GameEngine:
    def __init__(self, player_specs: List[dict], config: Optional[dict] = None):
        self.config = config or load_config()
        self.map_cfg = self.config["map"]
        self.tick_rate = self.map_cfg.get("tickRate", 60)
        self.time = 0.0
        self.winner: Optional[str] = None
        self._next_id = 1
        self._next_wave_time = 1.5

        self.structures: Dict[str, dict] = {}
        for s in self.config["structures"]:
            st = dict(s)
            st["maxHp"] = st["hp"]
            st["cdTimer"] = 0.0
            st["aggroTarget"] = None
            st["aggroUntil"] = 0.0
            self.structures[st["id"]] = st

        self.heroes: Dict[str, dict] = {}
        self.inputs: Dict[str, dict] = {}
        blue_idx = 0
        red_idx = 0
        for p in player_specs:
            hero_tpl = self.config["heroes"].get(p.get("hero_id", "kai"), self.config["heroes"]["kai"])
            team = p["team"]
            if team == "blue":
                sx = 120.0
                sy = 390.0 + (blue_idx % 5) * 30.0
                blue_idx += 1
            else:
                sx = float(self.map_cfg["width"] - 120)
                sy = 390.0 + (red_idx % 5) * 30.0
                red_idx += 1

            self.heroes[p["id"]] = {
                "id": p["id"],
                "name": p["name"],
                "team": team,
                "heroId": hero_tpl["id"],
                "x": sx,
                "y": sy,
                "vx": 0.0,
                "vy": 0.0,
                "aimAngle": 0.0 if team == "blue" else math.pi,
                "radius": hero_tpl["radius"],
                "level": 1,
                "exp": 0,
                "hp": float(hero_tpl["baseHp"]),
                "maxHp": float(hero_tpl["baseHp"]),
                "mana": float(hero_tpl["baseMana"]),
                "maxMana": float(hero_tpl["baseMana"]),
                "damage": float(hero_tpl["baseDamage"]),
                "speed": float(hero_tpl["speed"]),
                "attackRange": float(hero_tpl["attackRange"]),
                "attackCooldown": float(hero_tpl["attackCooldown"]),
                "projectileSpeed": float(hero_tpl["projectileSpeed"]),
                "atkTimer": 0.0,
                "cdQ": 0.0,
                "cdE": 0.0,
                "cdR": 0.0,
                "cdFlash": 0.0,
                "shield": 0.0,
                "shieldUntil": 0.0,
                "slowFactor": 0.0,
                "slowUntil": 0.0,
                "alive": True,
                "respawnTimer": 0.0,
                "kills": 0,
                "deaths": 0,
                "assists": 0,
                "lastAttackTime": -10.0,
                "lastHitBy": None,
                "lastHitTime": -10.0,
                "animState": "idle",
                "animActionUntil": 0.0,
            }
            self.inputs[p["id"]] = {}

        self.minions: Dict[str, dict] = {}
        self.projectiles: List[dict] = []
        self.effects: List[dict] = []

    def _gen_id(self, prefix: str) -> str:
        eid = f"{prefix}_{self._next_id}"
        self._next_id += 1
        return eid

    def set_input(self, player_id: str, inp: dict):
        if player_id in self.inputs:
            self.inputs[player_id] = inp

    def _is_structure_vulnerable(self, st: dict) -> bool:
        if st["hp"] <= 0:
            return False
        req = st.get("requires")
        if req and self.structures[req]["hp"] > 0:
            return False
        return True

    def damage_structure(self, st_id: str, amount: float, attacker_team: Optional[str] = None):
        st = self.structures.get(st_id)
        if not st or not self._is_structure_vulnerable(st):
            return
        if attacker_team and st["team"] == attacker_team:
            return
        st["hp"] = max(0.0, st["hp"] - amount)
        if st["hp"] <= 0:
            self.effects.append({
                "type": "explosion",
                "x": st["x"],
                "y": st["y"],
                "radius": st["radius"] * 2.2,
                "color": "#fbbf24",
                "ttl": 0.6,
            })
            if st["type"] == "nexus":
                self.winner = "red" if st["team"] == "blue" else "blue"

    def grant_exp(self, hero_id: str, amount: int):
        h = self.heroes.get(hero_id)
        if not h or h["level"] >= 15:
            return
        h["exp"] += amount
        exp_table = self.config["expTable"]
        tpl = self.config["heroes"][h["heroId"]]
        while h["level"] < 15 and h["exp"] >= exp_table[h["level"]]:
            h["level"] += 1
            old_max_hp = h["maxHp"]
            h["maxHp"] = float(tpl["baseHp"] + tpl["hpPerLevel"] * (h["level"] - 1))
            h["hp"] = min(h["maxHp"], h["hp"] + (h["maxHp"] - old_max_hp) + 40)
            h["maxMana"] = float(tpl["baseMana"] + tpl["manaPerLevel"] * (h["level"] - 1))
            h["mana"] = min(h["maxMana"], h["mana"] + tpl["manaPerLevel"])
            h["damage"] = float(tpl["baseDamage"] + tpl["damagePerLevel"] * (h["level"] - 1))
            self.effects.append({
                "type": "levelup",
                "x": h["x"],
                "y": h["y"],
                "radius": 42,
                "color": "#fde047",
                "ttl": 0.7,
            })

    def _apply_damage_to_hero(self, target: dict, amount: float, attacker_id: Optional[str] = None):
        if not target["alive"] or amount <= 0:
            return
        if target["shield"] > 0 and self.time < target["shieldUntil"]:
            absorbed = min(target["shield"], amount)
            target["shield"] -= absorbed
            amount -= absorbed
        else:
            target["shield"] = 0.0

        target["hp"] = max(0.0, target["hp"] - amount)
        if attacker_id and attacker_id in self.heroes:
            target["lastHitBy"] = attacker_id
            target["lastHitTime"] = self.time
            attacker = self.heroes[attacker_id]
            # Kích hoạt aggro trụ nếu đánh tướng đồng minh trong tầm trụ
            for st in self.structures.values():
                if st["hp"] > 0 and st["team"] == target["team"] and st["type"] == "turret":
                    if dist(attacker["x"], attacker["y"], st["x"], st["y"]) <= st["range"]:
                        st["aggroTarget"] = attacker_id
                        st["aggroUntil"] = self.time + 2.5

        if target["hp"] <= 0:
            target["alive"] = False
            target["deaths"] += 1
            target["respawnTimer"] = 4.0 + target["level"] * 1.0
            self.effects.append({
                "type": "explosion",
                "x": target["x"],
                "y": target["y"],
                "radius": 48,
                "color": "#ef4444",
                "ttl": 0.5,
            })
            killer_id = attacker_id if attacker_id in self.heroes else (
                target["lastHitBy"] if (self.time - target["lastHitTime"] <= 6.0) else None
            )
            if killer_id and killer_id in self.heroes:
                self.heroes[killer_id]["kills"] += 1
                self.grant_exp(killer_id, 140 + target["level"] * 25)
                # Hỗ trợ EXP cho đồng đội gần đó
                for other in self.heroes.values():
                    if other["id"] != killer_id and other["team"] == self.heroes[killer_id]["team"]:
                        if other["alive"] and dist(other["x"], other["y"], target["x"], target["y"]) <= 600:
                            other["assists"] += 1
                            self.grant_exp(other["id"], 75)

    def _bush_for_pos(self, x: float, y: float) -> Optional[str]:
        for b in self.config["bushes"]:
            if b["x"] <= x <= b["x"] + b["w"] and b["y"] <= y <= b["y"] + b["h"]:
                return b["id"]
        return None

    def _spawn_minion_wave(self):
        for team in ("blue", "red"):
            sx = 410.0 if team == "blue" else float(self.map_cfg["width"] - 410)
            offsets = [-55, 0, 55, 0]
            for i in range(4):
                is_ranged = i == 3
                mid = self._gen_id("m")
                self.minions[mid] = {
                    "id": mid,
                    "team": team,
                    "kind": "ranged" if is_ranged else "melee",
                    "x": sx + (-35 if (is_ranged and team == "blue") else (35 if is_ranged else 0)),
                    "y": self.map_cfg["laneY"] + offsets[i],
                    "radius": 13 if is_ranged else 15,
                    "hp": 220.0 if is_ranged else 340.0,
                    "maxHp": 220.0 if is_ranged else 340.0,
                    "damage": 24.0 if is_ranged else 18.0,
                    "range": 210.0 if is_ranged else 42.0,
                    "speed": 135.0,
                    "atkTimer": 0.0,
                    "cooldown": 1.0,
                }

    def _clamp_to_map(self, ent: dict):
        r = ent["radius"]
        top = self.map_cfg["laneY"] - self.map_cfg["laneHalfHeight"] + r
        bot = self.map_cfg["laneY"] + self.map_cfg["laneHalfHeight"] - r
        ent["x"] = max(r, min(self.map_cfg["width"] - r, ent["x"]))
        ent["y"] = max(top, min(bot, ent["y"]))

        # Va chạm cứng với công trình còn sống
        for st in self.structures.values():
            if st["hp"] <= 0:
                continue
            dx = ent["x"] - st["x"]
            dy = ent["y"] - st["y"]
            d = math.hypot(dx, dy)
            min_d = r + st["radius"]
            if 0 < d < min_d:
                push = min_d - d
                ent["x"] += (dx / d) * push
                ent["y"] += (dy / d) * push

    def _cast_skill(self, h: dict, key: str, inp: dict):
        tpl = self.config["heroes"][h["heroId"]]
        if key == "flash":
            if h["cdFlash"] > 0:
                return
            h["cdFlash"] = self.map_cfg["flashCooldown"]
            ang = float(inp.get("aimAngle", h["aimAngle"]))
            self.effects.append({"type": "flash", "x": h["x"], "y": h["y"], "radius": 28, "color": "#fef08a", "ttl": 0.25})
            h["x"] += math.cos(ang) * 210
            h["y"] += math.sin(ang) * 210
            self._clamp_to_map(h)
            self.effects.append({"type": "flash", "x": h["x"], "y": h["y"], "radius": 28, "color": "#fef08a", "ttl": 0.25})
            return

        cd_field = f"cd{key}"
        skill = tpl["skills"].get(key)
        if not skill or h[cd_field] > 0 or h["mana"] < skill["mana"]:
            return

        h["mana"] -= skill["mana"]
        h[cd_field] = float(skill["cooldown"])
        h["lastAttackTime"] = self.time
        h["animState"] = "skill"
        h["animActionUntil"] = self.time + 0.28

        ang = float(inp.get("aimAngle", h["aimAngle"]))
        dmg = skill.get("damage", 0) + h["level"] * 12
        stype = skill["type"]

        if stype == "shield":
            h["shield"] = float(skill["shield"] + h["level"] * 20)
            h["shieldUntil"] = self.time + skill["duration"]
            self.effects.append({"type": "shield", "x": h["x"], "y": h["y"], "radius": h["radius"] + 16, "color": "#38bdf8", "ttl": 0.4})
        elif stype == "dash_damage":
            h["x"] += math.cos(ang) * skill["range"]
            h["y"] += math.sin(ang) * skill["range"]
            self._clamp_to_map(h)
            self.effects.append({"type": "slash", "x": h["x"], "y": h["y"], "angle": ang, "radius": 85, "color": "#60a5fa", "ttl": 0.25})
            for other in self.heroes.values():
                if other["team"] != h["team"] and other["alive"] and dist(h["x"], h["y"], other["x"], other["y"]) <= 95:
                    self._apply_damage_to_hero(other, dmg, h["id"])
            for m in list(self.minions.values()):
                if m["team"] != h["team"] and dist(h["x"], h["y"], m["x"], m["y"]) <= 95:
                    m["hp"] -= dmg
        elif stype == "projectile":
            self.projectiles.append({
                "ownerId": h["id"],
                "team": h["team"],
                "x": h["x"] + math.cos(ang) * (h["radius"] + 8),
                "y": h["y"] + math.sin(ang) * (h["radius"] + 8),
                "vx": math.cos(ang) * skill["speed"],
                "vy": math.sin(ang) * skill["speed"],
                "radius": skill.get("radius", 12),
                "damage": dmg,
                "rangeLeft": float(skill["range"]),
                "color": self.config["heroes"][h["heroId"]]["visualRig"]["accentColor"],
                "isSkill": True,
            })
        elif stype in ("aoe_self", "aoe_target"):
            if stype == "aoe_self":
                tx, ty = h["x"], h["y"]
            else:
                aim_x = float(inp.get("aimX", h["x"] + math.cos(ang) * 200))
                aim_y = float(inp.get("aimY", h["y"] + math.sin(ang) * 200))
                d = dist(h["x"], h["y"], aim_x, aim_y)
                max_r = skill["range"]
                if d > max_r and d > 0:
                    tx = h["x"] + ((aim_x - h["x"]) / d) * max_r
                    ty = h["y"] + ((aim_y - h["y"]) / d) * max_r
                else:
                    tx, ty = aim_x, aim_y

            rad = float(skill["radius"])
            self.effects.append({"type": "explosion", "x": tx, "y": ty, "radius": rad, "color": "#c084fc" if h["heroId"] == "zeph" else "#fb923c", "ttl": 0.45})
            for other in self.heroes.values():
                if other["team"] != h["team"] and other["alive"] and dist(tx, ty, other["x"], other["y"]) <= rad + other["radius"]:
                    self._apply_damage_to_hero(other, dmg, h["id"])
                    if skill.get("slow"):
                        other["slowFactor"] = skill["slow"]
                        other["slowUntil"] = self.time + skill.get("duration", 1.5)
            for m in list(self.minions.values()):
                if m["team"] != h["team"] and dist(tx, ty, m["x"], m["y"]) <= rad + m["radius"]:
                    m["hp"] -= dmg
            for st_id, st in self.structures.items():
                if st["team"] != h["team"] and dist(tx, ty, st["x"], st["y"]) <= rad + st["radius"]:
                    self.damage_structure(st_id, dmg * 0.45, h["team"])

    def step(self, dt: float):
        if self.winner:
            return
        self.time += dt

        # Cập nhật hiệu ứng hình ảnh
        self.effects = [e for e in self.effects if e["ttl"] > dt]
        for e in self.effects:
            e["ttl"] -= dt

        # Sinh lính theo đợt
        if self.time >= self._next_wave_time:
            self._spawn_minion_wave()
            self._next_wave_time = self.time + self.map_cfg["minionWaveInterval"]

        # Cập nhật Tướng
        for hid, h in self.heroes.items():
            if not h["alive"]:
                h["respawnTimer"] -= dt
                if h["respawnTimer"] <= 0:
                    h["alive"] = True
                    h["hp"] = h["maxHp"]
                    h["mana"] = h["maxMana"]
                    h["x"] = 120.0 if h["team"] == "blue" else float(self.map_cfg["width"] - 120)
                    h["y"] = float(self.map_cfg["laneY"])
                continue

            h["mana"] = min(h["maxMana"], h["mana"] + 8.0 * dt)
            h["atkTimer"] = max(0.0, h["atkTimer"] - dt)
            h["cdQ"] = max(0.0, h["cdQ"] - dt)
            h["cdE"] = max(0.0, h["cdE"] - dt)
            h["cdR"] = max(0.0, h["cdR"] - dt)
            h["cdFlash"] = max(0.0, h["cdFlash"] - dt)

            # Tế đàn hồi máu & bảo vệ
            own_f = self.config["fountains"][h["team"]]
            if dist(h["x"], h["y"], own_f["x"], own_f["y"]) <= own_f["radius"]:
                h["hp"] = min(h["maxHp"], h["hp"] + own_f["healPerSec"] * dt)
                h["mana"] = min(h["maxMana"], h["mana"] + 120.0 * dt)
            enemy_team = "red" if h["team"] == "blue" else "blue"
            enemy_f = self.config["fountains"][enemy_team]
            if dist(h["x"], h["y"], enemy_f["x"], enemy_f["y"]) <= enemy_f["radius"]:
                self._apply_damage_to_hero(h, 500.0 * dt)
                if not h["alive"]:
                    continue

            inp = self.inputs.get(hid, {})
            h["aimAngle"] = float(inp.get("aimAngle", h["aimAngle"]))

            # Di chuyển WASD chuẩn hóa
            dx = (1.0 if inp.get("right") else 0.0) - (1.0 if inp.get("left") else 0.0)
            dy = (1.0 if inp.get("down") else 0.0) - (1.0 if inp.get("up") else 0.0)
            if dx != 0.0 or dy != 0.0:
                mag = math.hypot(dx, dy)
                dx /= mag
                dy /= mag
                slow = h["slowFactor"] if self.time < h["slowUntil"] else 0.0
                spd = h["speed"] * (1.0 - slow)
                h["vx"] = dx * spd
                h["vy"] = dy * spd
                h["x"] += h["vx"] * dt
                h["y"] += h["vy"] * dt
                self._clamp_to_map(h)
                if self.time >= h["animActionUntil"]:
                    h["animState"] = "walk"
            else:
                h["vx"] = 0.0
                h["vy"] = 0.0
                if self.time >= h["animActionUntil"]:
                    h["animState"] = "idle"

            # Kỹ năng
            if inp.get("flash"):
                self._cast_skill(h, "flash", inp)
            if inp.get("skillQ"):
                self._cast_skill(h, "Q", inp)
            if inp.get("skillE"):
                self._cast_skill(h, "E", inp)
            if inp.get("skillR"):
                self._cast_skill(h, "R", inp)

            # Đánh thường
            if inp.get("attack") and h["atkTimer"] <= 0.0:
                h["atkTimer"] = h["attackCooldown"]
                h["lastAttackTime"] = self.time
                h["animState"] = "attack"
                h["animActionUntil"] = self.time + 0.22
                ang = h["aimAngle"]
                self.projectiles.append({
                    "ownerId": h["id"],
                    "team": h["team"],
                    "x": h["x"] + math.cos(ang) * (h["radius"] + 6),
                    "y": h["y"] + math.sin(ang) * (h["radius"] + 6),
                    "vx": math.cos(ang) * h["projectileSpeed"],
                    "vy": math.sin(ang) * h["projectileSpeed"],
                    "radius": 7,
                    "damage": h["damage"],
                    "rangeLeft": h["attackRange"] + 25,
                    "color": "#f8fafc",
                    "isSkill": False,
                })

        # Lực tách mềm giữa các tướng tránh chồng đè
        hero_list = [h for h in self.heroes.values() if h["alive"]]
        for i in range(len(hero_list)):
            for j in range(i + 1, len(hero_list)):
                a, b = hero_list[i], hero_list[j]
                dx, dy = b["x"] - a["x"], b["y"] - a["y"]
                d = math.hypot(dx, dy)
                min_d = a["radius"] + b["radius"]
                if 0 < d < min_d:
                    push = (min_d - d) * 0.5
                    nx, ny = dx / d, dy / d
                    a["x"] -= nx * push
                    a["y"] -= ny * push
                    b["x"] += nx * push
                    b["y"] += ny * push

        # Cập nhật Lính
        for mid in list(self.minions.keys()):
            m = self.minions[mid]
            if m["hp"] <= 0:
                self._on_minion_death(m)
                del self.minions[mid]
                continue

            m["atkTimer"] = max(0.0, m["atkTimer"] - dt)
            target_pos = None
            target_kind = None
            target_id = None
            best_d = 260.0

            # Tìm lính địch -> tướng địch -> công trình địch
            for om in self.minions.values():
                if om["team"] != m["team"] and om["hp"] > 0:
                    d = dist(m["x"], m["y"], om["x"], om["y"])
                    if d < best_d:
                        best_d = d
                        target_pos = (om["x"], om["y"])
                        target_kind = "minion"
                        target_id = om["id"]
            if not target_id:
                for oh in self.heroes.values():
                    if oh["team"] != m["team"] and oh["alive"]:
                        d = dist(m["x"], m["y"], oh["x"], oh["y"])
                        if d < best_d:
                            best_d = d
                            target_pos = (oh["x"], oh["y"])
                            target_kind = "hero"
                            target_id = oh["id"]
            if not target_id:
                for st in self.structures.values():
                    if st["team"] != m["team"] and self._is_structure_vulnerable(st):
                        d = dist(m["x"], m["y"], st["x"], st["y"]) - st["radius"]
                        if d < 280:
                            best_d = d
                            target_pos = (st["x"], st["y"])
                            target_kind = "structure"
                            target_id = st["id"]
                            break

            if target_pos and best_d <= m["range"] + 18:
                if m["atkTimer"] <= 0.0:
                    m["atkTimer"] = m["cooldown"]
                    if target_kind == "minion" and target_id in self.minions:
                        self.minions[target_id]["hp"] -= m["damage"]
                    elif target_kind == "hero" and target_id in self.heroes:
                        self._apply_damage_to_hero(self.heroes[target_id], m["damage"])
                    elif target_kind == "structure":
                        self.damage_structure(target_id, m["damage"], m["team"])
            else:
                if target_pos:
                    ang = math.atan2(target_pos[1] - m["y"], target_pos[0] - m["x"])
                else:
                    ang = 0.0 if m["team"] == "blue" else math.pi
                m["x"] += math.cos(ang) * m["speed"] * dt
                m["y"] += math.sin(ang) * m["speed"] * dt

        # Cập nhật Trụ (ưu tiên bắn lính trước, hoặc tướng gây aggro)
        for st in self.structures.values():
            if st["hp"] <= 0 or st["type"] != "turret":
                continue
            st["cdTimer"] = max(0.0, st["cdTimer"] - dt)
            if st["cdTimer"] > 0:
                continue

            target_ent = None
            target_kind = None
            # Kiểm tra aggro tướng địch
            if st["aggroTarget"] and self.time < st["aggroUntil"]:
                ah = self.heroes.get(st["aggroTarget"])
                if ah and ah["alive"] and dist(st["x"], st["y"], ah["x"], ah["y"]) <= st["range"]:
                    target_ent = ah
                    target_kind = "hero"

            # Ưu tiên lính địch gần nhất trong tầm
            if not target_ent:
                best_md = st["range"]
                for m in self.minions.values():
                    if m["team"] != st["team"] and m["hp"] > 0:
                        d = dist(st["x"], st["y"], m["x"], m["y"])
                        if d <= best_md:
                            best_md = d
                            target_ent = m
                            target_kind = "minion"

            # Nếu không có lính mới bắn tướng địch
            if not target_ent:
                best_hd = st["range"]
                for h in self.heroes.values():
                    if h["team"] != st["team"] and h["alive"]:
                        d = dist(st["x"], st["y"], h["x"], h["y"])
                        if d <= best_hd:
                            best_hd = d
                            target_ent = h
                            target_kind = "hero"

            if target_ent:
                st["cdTimer"] = st["cooldown"]
                ang = math.atan2(target_ent["y"] - st["y"], target_ent["x"] - st["x"])
                self.projectiles.append({
                    "ownerId": st["id"],
                    "team": st["team"],
                    "x": st["x"],
                    "y": st["y"],
                    "vx": math.cos(ang) * 680.0,
                    "vy": math.sin(ang) * 680.0,
                    "radius": 10,
                    "damage": st["damage"],
                    "rangeLeft": st["range"] + 40,
                    "color": "#f43f5e" if st["team"] == "red" else "#38bdf8",
                    "isTurret": True,
                })

        # Cập nhật Đạn
        alive_proj = []
        for p in self.projectiles:
            step_x = p["vx"] * dt
            step_y = p["vy"] * dt
            p["x"] += step_x
            p["y"] += step_y
            p["rangeLeft"] -= math.hypot(step_x, step_y)
            if p["rangeLeft"] <= 0:
                continue

            hit = False
            # Trúng tướng địch
            for h in self.heroes.values():
                if h["team"] != p["team"] and h["alive"]:
                    if dist(p["x"], p["y"], h["x"], h["y"]) <= p["radius"] + h["radius"]:
                        self._apply_damage_to_hero(h, p["damage"], p["ownerId"] if not p.get("isTurret") else None)
                        hit = True
                        break
            if hit:
                continue

            # Trúng lính địch
            for m in self.minions.values():
                if m["team"] != p["team"] and m["hp"] > 0:
                    if dist(p["x"], p["y"], m["x"], m["y"]) <= p["radius"] + m["radius"]:
                        m["hp"] -= p["damage"]
                        hit = True
                        break
            if hit:
                continue

            # Trúng công trình địch
            if not p.get("isTurret"):
                for st_id, st in self.structures.items():
                    if st["team"] != p["team"] and self._is_structure_vulnerable(st):
                        if dist(p["x"], p["y"], st["x"], st["y"]) <= p["radius"] + st["radius"]:
                            self.damage_structure(st_id, p["damage"], p["team"])
                            hit = True
                            break

            if not hit:
                alive_proj.append(p)
        self.projectiles = alive_proj

    def _on_minion_death(self, m: dict):
        # Chia EXP cho tướng phe đối địch đứng gần
        enemy_team = "red" if m["team"] == "blue" else "blue"
        exp_val = 55 if m["kind"] == "ranged" else 42
        for h in self.heroes.values():
            if h["team"] == enemy_team and h["alive"] and dist(h["x"], h["y"], m["x"], m["y"]) <= 500:
                self.grant_exp(h["id"], exp_val)

    def get_snapshot_for_team(self, viewer_team: str) -> dict:
        # Xác định bụi cỏ nào đang có đồng minh đứng trong
        allied_bushes = set()
        for h in self.heroes.values():
            if h["team"] == viewer_team and h["alive"]:
                b = self._bush_for_pos(h["x"], h["y"])
                if b:
                    allied_bushes.add(b)
        for m in self.minions.values():
            if m["team"] == viewer_team and m["hp"] > 0:
                b = self._bush_for_pos(m["x"], m["y"])
                if b:
                    allied_bushes.add(b)

        visible_heroes = []
        reveal_dur = self.map_cfg.get("bushRevealDuration", 1.5)
        for h in self.heroes.values():
            if h["team"] != viewer_team and h["alive"]:
                b = self._bush_for_pos(h["x"], h["y"])
                if b and b not in allied_bushes and (self.time - h["lastAttackTime"] > reveal_dur):
                    continue
            visible_heroes.append({
                "id": h["id"],
                "name": h["name"],
                "team": h["team"],
                "heroId": h["heroId"],
                "x": round(h["x"], 1),
                "y": round(h["y"], 1),
                "aimAngle": round(h["aimAngle"], 3),
                "level": h["level"],
                "exp": h["exp"],
                "hp": round(h["hp"], 1),
                "maxHp": round(h["maxHp"], 1),
                "mana": round(h["mana"], 1),
                "maxMana": round(h["maxMana"], 1),
                "shield": round(h["shield"], 1) if self.time < h["shieldUntil"] else 0,
                "alive": h["alive"],
                "respawn": round(max(0.0, h["respawnTimer"]), 1),
                "cdQ": round(h["cdQ"], 1),
                "cdE": round(h["cdE"], 1),
                "cdR": round(h["cdR"], 1),
                "cdFlash": round(h["cdFlash"], 1),
                "kills": h["kills"],
                "deaths": h["deaths"],
                "assists": h["assists"],
                "anim": h["animState"],
                "inBush": bool(self._bush_for_pos(h["x"], h["y"])),
            })

        return {
            "t": round(self.time, 2),
            "winner": self.winner,
            "heroes": visible_heroes,
            "minions": [
                {
                    "id": m["id"],
                    "team": m["team"],
                    "kind": m["kind"],
                    "x": round(m["x"], 1),
                    "y": round(m["y"], 1),
                    "hp": round(m["hp"], 1),
                    "maxHp": m["maxHp"],
                }
                for m in self.minions.values()
            ],
            "structures": [
                {"id": s["id"], "hp": round(s["hp"], 1), "maxHp": s["maxHp"]}
                for s in self.structures.values()
            ],
            "projectiles": [
                {
                    "x": round(p["x"], 1),
                    "y": round(p["y"], 1),
                    "r": p["radius"],
                    "color": p["color"],
                }
                for p in self.projectiles
            ],
            "effects": [
                {
                    "type": e["type"],
                    "x": round(e["x"], 1),
                    "y": round(e["y"], 1),
                    "radius": e.get("radius", 30),
                    "angle": e.get("angle", 0),
                    "color": e.get("color", "#fff"),
                    "ttl": round(e["ttl"], 2),
                }
                for e in self.effects
            ],
        }
