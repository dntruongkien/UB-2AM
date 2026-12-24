import json
import math
import random
from pathlib import Path
from typing import Dict, List, Optional

CONFIG_PATH = Path(__file__).resolve().parent.parent / "shared" / "game_config.json"
TURRET_SHOT_SPEED = 680.0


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
        self.end_reason: Optional[str] = None
        self.surrendered_team: Optional[str] = None
        self._next_id = 1
        self._next_wave_time = 1.5
        self._next_passive_exp = float(self.config.get("passiveExp", {}).get("interval", 0))

        self.structures: Dict[str, dict] = {}
        for s in self.config["structures"]:
            st = dict(s)
            st["maxHp"] = st["hp"]
            st["cdTimer"] = 0.0
            st["aggroTarget"] = None
            st["aggroUntil"] = 0.0
            self.structures[st["id"]] = st

        bs = self.map_cfg["bridgeStart"]
        be = self.map_cfg["bridgeEnd"]
        self.bridge_start = bs
        self.bridge_len = math.hypot(be["x"] - bs["x"], be["y"] - bs["y"])
        self.ux = (be["x"] - bs["x"]) / self.bridge_len
        self.uy = (be["y"] - bs["y"]) / self.bridge_len
        self.nx = -self.uy
        self.ny = self.ux
        self.bridge_angle_blue = math.atan2(self.uy, self.ux)
        self.bridge_half_w = float(self.map_cfg.get("bridgeHalfWidth", 225))

        self.relics = [
            {"id": r["id"], "x": float(r["x"]), "y": float(r["y"]), "radius": float(r["radius"]), "cooldown": float(r["cooldown"]), "active": True, "timer": 0.0}
            for r in self.config.get("relics", [])
        ]

        self.heroes: Dict[str, dict] = {}
        self.inputs: Dict[str, dict] = {}
        self.input_acks: Dict[str, int] = {}
        default_hero = next(iter(self.config["heroes"].values()))
        blue_idx = 0
        red_idx = 0
        for p in player_specs:
            hero_tpl = self.config["heroes"].get(p.get("hero_id")) or default_hero
            team = p["team"]
            f = self.config["fountains"][team]
            if team == "blue":
                offset = (blue_idx - 2) * 26.0
                sx = float(f["x"]) + self.nx * offset
                sy = float(f["y"]) + self.ny * offset
                blue_idx += 1
            else:
                offset = (red_idx - 2) * 26.0
                sx = float(f["x"]) + self.nx * offset
                sy = float(f["y"]) + self.ny * offset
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
                "aimAngle": self.bridge_angle_blue if team == "blue" else (self.bridge_angle_blue + math.pi),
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
                "skillPoints": 1,
                "skillLevels": {"Q": 0, "E": 0, "R": 0},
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
                "stunUntil": 0.0,
                "speedBoostUntil": 0.0,
                "speedBoostFactor": 0.0,
                "stealthUntil": 0.0,
                "stealthActionSafeUntil": 0.0,
                "dodgeUntil": 0.0,
                "qPendingCd": False,
                "counterTarget": None,
                "counterUntil": 0.0,
                "chidoriChargeUntil": 0.0,
                "chidoriDashUntil": 0.0,
                "chidoriDamage": 0.0,
                "chidoriHeal": 0.0,
                "chidoriRange": 0.0,
                "chidoriAngle": 0.0,
                "shRideUntil": 0.0,
                "shSpinUntil": 0.0,
                "shDamage": 0.0,
                "shStun": 0.3,
                "shRadius": 105.0,
                "rChargeUntil": 0.0,
                "rChargeDamage": 0.0,
                "rChargeRadius": 135.0,
                "rChargeThrowDist": 540.0,
                "rChargeStun": 0.6,
                "benchChargeUntil": 0.0,
                "benchBuffUntil": 0.0,
                "benchNextPulse": 0.0,
                "benchShield": 220.0,
                "benchDuration": 4.0,
                "benchPulseInterval": 0.5,
                "benchPulseRadius": 135.0,
                "benchPulseDamage": 22.0,
                "benchSlow": 0.3,
                "benchSlowDuration": 0.75,
                "knockbackStartX": 0.0,
                "knockbackStartY": 0.0,
                "knockbackEndX": 0.0,
                "knockbackEndY": 0.0,
                "knockbackStartTime": 0.0,
                "knockbackUntil": 0.0,
                "knockbackDuration": 0.7,
                "knockbackDamage": 0.0,
                "knockbackStun": 0.0,
                "knockbackAttacker": None,
                # Đạt Trịnh: Q vung gậy, E bi số 8, R tam thức
                "cueSpinUntil": 0.0,
                "cueGiantUntil": 0.0,
                "cueThrustUntil": 0.0,
                "eightBallUntil": 0.0,
                "eightBallMax": 1.5,
                "eightBallDamage": 0.0,
                "eightBallRadius": 130.0,
                "eightBallCd": 0.0,
                "cueFormNext": 0,
                "cueFormUntil": 0.0,
                "cueFormLock": 0.0,
                "cueFormCd": 0.0,
                "cueFormWindow": 4.0,
                "datDashUntil": 0.0,
                "datDashStartTime": 0.0,
                "datDashDuration": 0.2,
                "datDashStartX": 0.0,
                "datDashStartY": 0.0,
                "datDashEndX": 0.0,
                "datDashEndY": 0.0,
                "cueQuadLaunchAt": 0.0,
                "cueQuadX": 0.0,
                "cueQuadY": 0.0,
                "cueQuadAngle": 0.0,
                "cueQuadDamage": 0.0,
                "cueQuadLength": 330.0,
                "cueQuadFarWidth": 180.0,
                "cueQuadSpeed": 520.0,
                "cueQuadBallRadius": 14.0,
                # Minh Anh
                "rootUntil": 0.0,
                "maRacketUntil": 0.0,
                "maZoneUntil": 0.0,
                "maZoneMax": 4.0,
                "maCancelAt": 0.0,
                "maZoneX": 0.0,
                "maZoneY": 0.0,
                "maZoneR": 220.0,
                "maZoneNext": 0.0,
                "maZoneInterval": 0.12,
                "maTickNext": 0.0,
                "maTickInterval": 0.5,
                "maTickDamage": 0.0,
                "maCupRadius": 55.0,
                "maCupFall": 0.5,
                "maRootMult": 2.5,
                "maSlow": 0.4,
                "maSlowDur": 1.0,
                # Bách
                "blindUntil": 0.0,
                "windPrepUntil": 0.0,
                "windUntil": 0.0,
                "windMax": 4.0,
                "windCd": 0.0,
                "windDash": 280.0,
                "windDashTime": 0.2,
                "kunaiCharges": 0,
                "kunaiUntil": 0.0,
                "kunaiBonus": 0.0,
                "kunaiRatio": 1.0,
                "kunaiRange": 620.0,
                "kunaiSpeed": 900.0,
                "kunaiRadius": 22.0,
                # Đăng: nội tại Máu Nóng, khiêu khích, lướt đấm, chuỗi 5 cú đấm
                "rage": 0.0,
                "rageAt": 0.0,
                "rageHitAt": -10.0,
                "bloodUntil": 0.0,
                "tauntUntil": 0.0,
                "tauntBy": None,
                "dangDashUntil": 0.0,
                "dangDashStartTime": 0.0,
                "dangDashDuration": 0.22,
                "dangDashStartX": 0.0,
                "dangDashStartY": 0.0,
                "dangDashEndX": 0.0,
                "dangDashEndY": 0.0,
                "dangDashAngle": 0.0,
                "dangDashDamage": 0.0,
                "dangDashHits": [],
                "dangStaggerUntil": 0.0,
                "dangRStage": 0,
                "dangRNext": 0.0,
                "dangRLimit": 0.0,
                "dangRTarget": None,
                "dangRDamage": 0.0,
                "dangPunch": 0,
                "dangPunchUntil": 0.0,
                "dangPrison": None,
                # Vanh: Q cào ba nhát, E để mèo ở lại rồi quay về, R lên cơn
                "clawLeft": 0,
                "clawNext": 0.0,
                "clawDamage": 0.0,
                "catUntil": 0.0,
                "catMax": 4.0,
                "catCd": 0.0,
                "catX": 0.0,
                "catY": 0.0,
                "catPrison": None,
                "frenzyUntil": 0.0,
                "frenzyLifesteal": 0.0,
                # Kai: E ném ba xu, R tất tay
                "tripleUntil": 0.0,
                "betTarget": None,
                "betUntil": 0.0,
                "betBonus": 0.0,
                "betWeaken": 0.0,
                "betWinUntil": 0.0,
                "susanooUntil": 0.0,
                "susanooShootUntil": 0.0,
                "indraReady": False,
                "susanooMarkUntil": 0.0,
                "amaterasuUntil": 0.0,
                "amaterasuSource": None,
                "amaterasuSpreadUntil": 0.0,
                "amaterasuTickTimer": 0.0,
                "batonUntil": 0.0,
                "batonRange": 135.0,
                "batonLifesteal": 0.22,
                "batonSlow": 0.35,
                "batonSlowDuration": 1.2,
                "minhAuraUntil": 0.0,
                "minhAuraNextHeal": 0.0,
                "minhAuraRadius": 0.0,
                "minhAuraHeal": 0.0,
                "minhAuraFirstShield": 36.0,
                "minhAuraShieldedIds": [],
                "minhJumpUntil": 0.0,
                "minhJumpStartX": 0.0,
                "minhJumpStartY": 0.0,
                "minhJumpEndX": 0.0,
                "minhJumpEndY": 0.0,
                "minhJumpStartTime": 0.0,
                "minhJumpDuration": 0.5,
                "minhJumpLandingRadius": 105.0,
                "minhJumpLandingHeal": 96.0,
                "minhJumpStealthDuration": 2.5,
                "chainChargeUntil": 0.0,
                "chainThrowUntil": 0.0,
                "chainAngle": 0.0,
                "chainRange": 360.0,
                "chainRadius": 44.0,
                "chainDamage": 120.0,
                "chainStun": 0.5,
                "chainFlyTime": 0.3,
                "chainDashTime": 0.5,
                "chainDashUntil": 0.0,
                "chainDashStartX": 0.0,
                "chainDashStartY": 0.0,
                "chainDashEndX": 0.0,
                "chainDashEndY": 0.0,
                "chainDashStartTime": 0.0,
                "chainDashDuration": 0.5,
                "prisonId": None,
                "attackCombo": 0,
            }
            self.inputs[p["id"]] = {}

        self.minions: Dict[str, dict] = {}
        self.projectiles: List[dict] = []
        self.effects: List[dict] = []
        self.delayed_strikes: List[dict] = []
        self.prisons: Dict[str, dict] = {}

    def upgrade_skill(self, hero_id: str, key: str) -> bool:
        h = self.heroes.get(hero_id)
        if not h or key not in ("Q", "E", "R") or h["skillPoints"] <= 0:
            return False
        hero_tpl = self.config["heroes"].get(h["heroId"], {})
        if key not in hero_tpl.get("skills", {}):
            return False
        cur_lv = h["skillLevels"].get(key, 0)
        if key in ("Q", "E"):
            if cur_lv >= 6:
                return False
        else:
            if cur_lv >= 3 or h["level"] < (cur_lv + 1) * 4:
                return False
        h["skillLevels"][key] = cur_lv + 1
        h["skillPoints"] -= 1
        return True

    def _gen_id(self, prefix: str) -> str:
        eid = f"{prefix}_{self._next_id}"
        self._next_id += 1
        return eid

    # Phím bấm một lần (Q/E/R/Flash): nếu nhiều gói input đến trong cùng 1 tick
    # thì gộp lại, không để gói sau (False) ghi đè gói trước (True).
    ONE_SHOT_KEYS = ("skillQ", "skillE", "skillR", "flash")

    def set_input(self, player_id: str, inp: dict):
        if player_id not in self.inputs:
            return
        if not isinstance(inp, dict):
            return
        old = self.inputs[player_id]
        new = dict(inp)
        for k in self.ONE_SHOT_KEYS:
            if old.get(k):
                new[k] = True
        self.inputs[player_id] = new

    def clear_input(self, player_id: str):
        """Người chơi mất kết nối: dừng di chuyển / đánh."""
        if player_id in self.inputs:
            self.inputs[player_id] = {}

    def _is_structure_vulnerable(self, st: dict) -> bool:
        if st["hp"] <= 0:
            return False
        req = st.get("requires")
        if isinstance(req, list):
            if any(self.structures[r]["hp"] > 0 for r in req):
                return False
        elif req and self.structures[req]["hp"] > 0:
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
                self.end_reason = "nexus_destroyed"

    def grant_exp(self, hero_id: str, amount: int):
        h = self.heroes.get(hero_id)
        if not h or h["level"] >= 15:
            return
        h["exp"] += amount
        exp_table = self.config["expTable"]
        tpl = self.config["heroes"][h["heroId"]]
        while h["level"] < 15 and h["exp"] >= exp_table[h["level"]]:
            h["level"] += 1
            h["skillPoints"] += 1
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

    def _apply_amaterasu(self, target: dict, source_id: Optional[str], can_spread: bool = True):
        if not target["alive"]:
            return
        target["amaterasuUntil"] = self.time + 4.0
        target["amaterasuSource"] = source_id
        if can_spread and self.time >= target["amaterasuSpreadUntil"]:
            target["amaterasuSpreadUntil"] = self.time + 12.0
        self.effects.append({
            "type": "amaterasu",
            "x": target["x"],
            "y": target["y"],
            "radius": target["radius"] + 14,
            "color": "#18181b",
            "ttl": 0.35,
        })

    def _break_stealth_on_action(self, hero: dict):
        # Minh's rescue E grants concealment that persists through attacks and skills.
        if self.time >= hero.get("stealthActionSafeUntil", 0.0):
            hero["stealthUntil"] = 0.0

    @staticmethod
    def _cc_immune(h: dict) -> bool:
        """Thế Anh đang tụ lực R (Ôm Ném): vẫn nhận sát thương nhưng miễn mọi khống chế."""
        return h["rChargeUntil"] > 0.0

    def _prison_power(self, h: dict) -> float:
        """Phần sát thương cộng thêm của Dũng khi đang trong Nhà Tù do chính mình tạo ra."""
        pr = self.prisons.get(h.get("prisonId") or "")
        return pr["power"] if pr and pr["casterId"] == h["id"] else 0.0

    def _apply_damage_to_hero(self, target: dict, amount: float, attacker_id: Optional[str] = None, is_basic: bool = False):
        if not target["alive"] or amount <= 0:
            return

        if is_basic and self.time < target["dodgeUntil"] and attacker_id and attacker_id in self.heroes:
            target["dodgeUntil"] = 0.0
            target["stealthUntil"] = self.time + 2.5
            target["cdE"] = target["cdE"] * 0.25
            target["counterTarget"] = attacker_id
            target["counterUntil"] = self.time + 3.5
            target["cdQ"] = 0.0
            self.effects.append({
                "type": "clone",
                "x": target["x"],
                "y": target["y"],
                "radius": 38,
                "color": "#c084fc",
                "ttl": 0.55,
            })
            return

        if attacker_id in self.heroes:
            amount *= 1.0 + self._prison_power(self.heroes[attacker_id])
            if self.heroes[attacker_id]["betTarget"] == target["id"]:  # Tất Tay của Kai
                amount *= 1.0 + self.heroes[attacker_id]["betBonus"]
            amount *= 1.0 - self._bet_weakness(self.heroes[attacker_id])

        if self.time < target["susanooUntil"]:
            r_skill = self.config["heroes"].get(target["heroId"], {}).get("skills", {}).get("R", {})
            damage_reduction = max(0.0, min(1.0, float(r_skill.get("damageReduction", 0.25))))
            amount *= 1.0 - damage_reduction
        if self.time < target["shRideUntil"]:
            e_skill = self.config["heroes"].get(target["heroId"], {}).get("skills", {}).get("E", {})
            amount *= 1.0 - max(0.0, min(1.0, float(e_skill.get("damageReduction", 0.30))))

        if self.time < target["bloodUntil"]:  # Sung Máu: thủ kém đi
            amount *= 1.0 + float((self._hot_blood(target) or {}).get("vulnerability", 0.1))
        rage_amount = amount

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
            if attacker["team"] != target["team"]:
                self._rage_on_hit(target, rage_amount, attacker_id)
            if is_basic and attacker["alive"] and self.time < attacker["frenzyUntil"]:
                attacker["hp"] = min(attacker["maxHp"], attacker["hp"] + amount * attacker["frenzyLifesteal"])
            if is_basic and self.time < attacker["susanooUntil"]:
                self._apply_amaterasu(target, attacker_id, can_spread=True)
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
            self._kai_settle_bets(target)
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
            along = 560.0 if team == "blue" else (self.bridge_len - 560.0)
            offsets = [-55.0, 0.0, 55.0, 0.0]
            for i in range(4):
                is_ranged = i == 3
                a = along + (-32.0 if (is_ranged and team == "blue") else (32.0 if is_ranged else 0.0))
                mx = self.bridge_start["x"] + self.ux * a + self.nx * offsets[i]
                my = self.bridge_start["y"] + self.uy * a + self.ny * offsets[i]
                mid = self._gen_id("m")
                self.minions[mid] = {
                    "id": mid,
                    "team": team,
                    "kind": "ranged" if is_ranged else "melee",
                    "x": mx,
                    "y": my,
                    "radius": 13 if is_ranged else 15,
                    "hp": 220.0 if is_ranged else 340.0,
                    "maxHp": 220.0 if is_ranged else 340.0,
                    "damage": 24.0 if is_ranged else 18.0,
                    "range": 210.0 if is_ranged else 42.0,
                    "speed": 100.0,
                    "atkTimer": 0.0,
                    "cooldown": 1.0,
                }

    def _release_prison(self, prison_id: str):
        p = self.prisons.pop(prison_id, None)
        if not p:
            return
        for role_id, ox_key, oy_key in (
            (p["casterId"], "casterOrigX", "casterOrigY"),
            (p["targetId"], "targetOrigX", "targetOrigY"),
        ):
            h = self.heroes.get(role_id)
            if h:
                h["prisonId"] = None
                h["chainThrowUntil"] = 0.0
                h["chainDashUntil"] = 0.0
                if h["alive"]:
                    h["x"] = p[ox_key]
                    h["y"] = p[oy_key]
                    self._clamp_to_map(h)
                    self.effects.append({"type": "flash", "x": h["x"], "y": h["y"], "radius": 44, "color": "#64748b", "ttl": 0.4})

    def _clamp_to_map(self, ent: dict):
        r = ent["radius"]
        pid = ent.get("prisonId")
        if pid and pid in self.prisons:
            p = self.prisons[pid]
            hs = p["halfSize"] - r
            ent["x"] = max(p["cx"] - hs, min(p["cx"] + hs, ent["x"]))
            ent["y"] = max(p["cy"] - hs, min(p["cy"] + hs, ent["y"]))
            return
        dx_b = ent["x"] - self.bridge_start["x"]
        dy_b = ent["y"] - self.bridge_start["y"]
        along = dx_b * self.ux + dy_b * self.uy
        across = dx_b * self.nx + dy_b * self.ny
        along = max(r, min(self.bridge_len - r, along))
        across = max(-self.bridge_half_w + r, min(self.bridge_half_w - r, across))
        ent["x"] = self.bridge_start["x"] + self.ux * along + self.nx * across
        ent["y"] = self.bridge_start["y"] + self.uy * along + self.ny * across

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
            if h["cdFlash"] > 0 or self.time < h["rootUntil"] or self.time < h["maZoneUntil"]:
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
        rank = h["skillLevels"].get(key, 0)
        if not skill or rank <= 0:
            return

        stype = skill["type"]
        ang = float(inp.get("aimAngle", h["aimAngle"]))
        dmg_scale = 1.0 + (0.22 if key == "R" else 0.14) * (rank - 1)
        dmg = skill.get("damage", 0) * dmg_scale + h["level"] * float(skill.get("damagePerLevel", 12.0))
        base_cd = float(skill["cooldown"])
        skill_cd = max(base_cd * 0.65, base_cd - (2.0 if key == "R" else 0.4) * (rank - 1))

        if stype == "shunshin_counter" and h["counterTarget"] and self.time < h["counterUntil"]:
            self._break_stealth_on_action(h)
            target = self.heroes.get(h["counterTarget"])
            h["counterTarget"] = None
            h["counterUntil"] = 0.0
            h["qPendingCd"] = False
            h[cd_field] = skill_cd
            h["lastAttackTime"] = self.time
            h["animState"] = "skill"
            h["animActionUntil"] = self.time + 0.32
            h["attackCombo"] = (h["attackCombo"] + 1) % 2

            if target and target["alive"]:
                ang_t = math.atan2(target["y"] - h["y"], target["x"] - h["x"])
                h["x"] = target["x"] + math.cos(ang_t) * (target["radius"] + h["radius"] + 12)
                h["y"] = target["y"] + math.sin(ang_t) * (target["radius"] + h["radius"] + 12)
                self._clamp_to_map(h)
                h["aimAngle"] = math.atan2(target["y"] - h["y"], target["x"] - h["x"])
                self._apply_damage_to_hero(target, dmg, h["id"])
                self._apply_amaterasu(target, h["id"])
                if not self._cc_immune(target):
                    target["stunUntil"] = max(target["stunUntil"], self.time + float(skill.get("stun", 1.0)))
                self.effects.append({"type": "slash", "x": target["x"], "y": target["y"], "angle": h["aimAngle"], "radius": 85, "color": "#a855f7", "ttl": 0.28})

            h["shield"] = max(h["shield"], float(skill.get("shield", 120.0)) * dmg_scale + h["level"] * float(skill.get("shieldPerLevel", 15.0)))
            h["shieldUntil"] = max(h["shieldUntil"], self.time + 3.0)
            h["speedBoostFactor"] = 0.45
            h["speedBoostUntil"] = self.time + 3.0
            h["mana"] = min(h["maxMana"], h["mana"] + 30.0)
            return

        if stype == "shunshin_counter" and h["qPendingCd"]:
            return

        if stype == "susanoo_form" and h["indraReady"] and self.time < h["susanooUntil"]:
            h["indraReady"] = False
            h[cd_field] = skill_cd
            self._break_stealth_on_action(h)
            h["susanooShootUntil"] = self.time + 0.55
            h["lastAttackTime"] = self.time
            h["animState"] = "skill"
            h["animActionUntil"] = self.time + 0.32
            h["attackCombo"] = (h["attackCombo"] + 1) % 2

            aim_x = float(inp.get("aimX", h["x"] + math.cos(ang) * 260))
            aim_y = float(inp.get("aimY", h["y"] + math.sin(ang) * 260))
            d = dist(h["x"], h["y"], aim_x, aim_y)
            max_r = float(skill.get("range", 480))
            if d > max_r and d > 0:
                tx = h["x"] + ((aim_x - h["x"]) / d) * max_r
                ty = h["y"] + ((aim_y - h["y"]) / d) * max_r
            else:
                tx, ty = aim_x, aim_y

            rad = 165.0
            indra_delay = float(skill.get("indraDelay", 1.2))
            indra_dmg = float(skill.get("indraDamage", 240)) * dmg_scale + h["level"] * float(skill.get("indraDamagePerLevel", 15.0))
            self.effects.append({"type": "indra_warn", "x": tx, "y": ty, "radius": rad, "color": "#a855f7", "ttl": indra_delay, "maxTtl": indra_delay})
            self.delayed_strikes.append({
                "triggerAt": self.time + indra_delay,
                "ownerId": h["id"],
                "team": h["team"],
                "x": tx,
                "y": ty,
                "radius": rad,
                "damage": indra_dmg,
            })
            return

        # Bách E (lần 2): sau 1s tụ gió mới được lướt; bấm sớm thì bỏ qua
        if stype == "wind_dash" and self.time < h["windUntil"]:
            if self.time >= h["windPrepUntil"]:
                self._bach_dash(h, ang)
            return

        # Vanh E (lần 2): quay về chỗ mèo đang đợi
        if stype == "vanh_cat_dash" and self.time < h["catUntil"]:
            self._vanh_return(h)
            return

        # Đạt Trịnh E (lần 2): dịch chuyển tới viên bi số 8 và nổ sát thương quanh mình
        if stype == "eight_ball_teleport" and self.time < h["eightBallUntil"]:
            self._dat_eight_ball_recast(h)
            return

        # Đạt Trịnh R thức 2 / thức 3 trong thời gian chờ nối chiêu
        if stype == "cue_three_forms" and h["cueFormNext"] >= 2 and self.time < h["cueFormUntil"]:
            if self.time < h["cueFormLock"]:
                return
            form = h["cueFormNext"]
            self._dat_cue_form(h, skill, form, ang, dmg, dmg_scale)
            if form >= 3:
                h["cueFormNext"] = 0
                h["cueFormUntil"] = 0.0
                h[cd_field] = h["cueFormCd"]
            else:
                h["cueFormNext"] = form + 1
                h["cueFormUntil"] = self.time + h["cueFormWindow"]
            return

        # Minh Anh R (lần 2): hủy mưa cúp, xuống dê và được di chuyển ngay
        if stype == "messi_rain" and self.time < h["maZoneUntil"]:
            if self.time >= h["maCancelAt"]:
                self._ma_cancel_rain(h)
            return

        if h[cd_field] > 0 or h["mana"] < skill["mana"]:
            return

        # Chiêu lao tới của Đăng, Vanh, Kai: bị khoá chân thì không dùng được; R của Đăng, Kai cần có mục tiêu trong tầm
        flurry_target = None
        bet_target = None
        if stype in ("dang_dash_punch", "dang_flurry", "vanh_cat_dash", "kai_cash_out") and self.time < h["rootUntil"]:
            return
        if stype == "dang_flurry":
            flurry_target = self._dang_pick_target(h, float(skill.get("range", 280.0)), ang)
            if flurry_target is None:
                return
        if stype == "kai_all_in":
            bet_target = self._dang_pick_target(h, float(skill.get("range", 520.0)), ang)
            if bet_target is None:
                return

        self._break_stealth_on_action(h)
        h["mana"] -= skill["mana"]
        if stype not in ("shunshin_counter", "susanoo_form", "cue_three_forms", "wind_dash", "vanh_cat_dash"):
            h[cd_field] = skill_cd
        h["lastAttackTime"] = self.time
        h["animState"] = "skill"
        h["animActionUntil"] = self.time + 0.28
        h["attackCombo"] = (h["attackCombo"] + 1) % 2

        if stype == "shunshin_counter":
            h["dodgeUntil"] = self.time + 4.0
            h["qPendingCd"] = True
            self.effects.append({"type": "clone", "x": h["x"], "y": h["y"], "radius": 34, "color": "#818cf8", "ttl": 0.4})
        elif stype == "chidori_dash":
            h["chidoriChargeUntil"] = self.time + 0.5
            h["chidoriDamage"] = dmg
            h["chidoriHeal"] = float(skill.get("heal", 75)) * dmg_scale + h["level"] * float(skill.get("healPerLevel", 8.0))
            h["chidoriRange"] = float(skill.get("range", 250))
            h["chidoriAngle"] = ang
            h["animState"] = "skill"
            h["animActionUntil"] = self.time + 0.74
        elif stype == "sh_ride":
            dur = float(skill.get("duration", 3.0))
            h["shRideUntil"] = self.time + dur
            h["shSpinUntil"] = 0.0
            h["shDamage"] = dmg
            h["shStun"] = float(skill.get("stun", 0.3))
            h["shRadius"] = float(skill.get("radius", 105.0))
            h["speedBoostFactor"] = float(skill.get("speedBoost", 0.32))
            h["speedBoostUntil"] = self.time + dur
            h["animState"] = "walk"
            self.effects.append({"type": "shield", "x": h["x"], "y": h["y"], "radius": 52, "color": "#be123c", "ttl": 0.35})
        elif stype == "bearhug_throw":
            charge_t = float(skill.get("chargeTime", 1.0))
            h["rChargeUntil"] = self.time + charge_t
            h["rChargeDamage"] = dmg
            h["rChargeRadius"] = float(skill.get("radius", 135.0))
            h["rChargeThrowDist"] = float(skill.get("throwDistance", 540.0))
            h["rChargeStun"] = float(skill.get("stun", 0.6))
            h["animState"] = "skill"
            h["animActionUntil"] = self.time + charge_t + 0.25
        elif stype == "bench_press_buff":
            charge_t = float(skill.get("chargeTime", 1.5))
            h["benchChargeUntil"] = self.time + charge_t
            h["benchBuffUntil"] = 0.0
            h["benchShield"] = float(skill.get("shield", 220.0) * dmg_scale + h["level"] * 18.0)
            h["benchDuration"] = float(skill.get("duration", 4.0))
            h["benchPulseInterval"] = float(skill.get("pulseInterval", 0.5))
            h["benchPulseRadius"] = float(skill.get("pulseRadius", 135.0))
            h["benchPulseDamage"] = float(skill.get("pulseDamage", 22.0)) * dmg_scale + h["level"] * float(skill.get("pulseDamagePerLevel", 0.0))
            h["benchSlow"] = float(skill.get("slow", 0.3))
            h["benchSlowDuration"] = float(skill.get("slowDuration", 0.75))
            h["animState"] = "skill"
            h["animActionUntil"] = self.time + charge_t + 0.1
        elif stype == "vanh_triple_claw":
            h["clawLeft"] = int(skill.get("hits", 3))
            h["clawNext"] = self.time + float(skill.get("windup", 0.08))
            h["clawDamage"] = dmg
            h["animActionUntil"] = h["clawNext"] + float(skill.get("interval", 0.15)) * (h["clawLeft"] - 1) + 0.12
        elif stype == "vanh_cat_dash":
            self._vanh_cat_dash(h, skill, ang, dmg, skill_cd)
        elif stype == "vanh_frenzy":
            dur = float(skill.get("duration", 6.0))
            h["frenzyUntil"] = self.time + dur
            h["frenzyLifesteal"] = float(skill.get("lifesteal", 0.18)) + float(skill.get("lifestealPerRank", 0.0)) * (rank - 1)
            h["speedBoostFactor"] = float(skill.get("speedBoost", 0.2))
            h["speedBoostUntil"] = h["frenzyUntil"]
            h["animActionUntil"] = self.time + 0.35
            self.effects.append({"type": "vanh_frenzy", "x": h["x"], "y": h["y"], "radius": 70, "color": "#c2410c", "ttl": 0.5, "maxTtl": 0.5})
        elif stype == "kai_dice":
            self._kai_throw_dice(h, skill, inp, ang, dmg)
        elif stype == "kai_cash_out":
            self._start_dash(h, ang, float(skill.get("dash", 220.0)), float(skill.get("dashTime", 0.18)))
            h["tripleUntil"] = self.time + float(skill.get("window", 4.0))
            self.effects.append({"type": "kai_dash", "x": h["x"], "y": h["y"], "angle": ang, "radius": 40, "color": "#b45309", "ttl": 0.35, "maxTtl": 0.35})
        elif stype == "kai_all_in":
            h["betTarget"] = bet_target["id"]
            h["betUntil"] = self.time + float(skill.get("duration", 6.0))
            h["betBonus"] = float(skill.get("damageBonus", 0.15)) + float(skill.get("damageBonusPerRank", 0.0)) * (rank - 1)
            h["betWeaken"] = max(0.0, min(1.0, float(skill.get("weaken", 0.15))))
            h["animActionUntil"] = self.time + 0.35
            self.effects.append({"type": "kai_bet", "x": bet_target["x"], "y": bet_target["y"], "radius": 46, "color": "#b45309", "ttl": 0.5, "maxTtl": 0.5})
        elif stype == "root_splash":
            # Minh Anh Q: vòng tròn tại con trỏ, 0.7s sau nổ dung dịch trắng khóa chặt địch
            rng = float(skill.get("range", 650.0))
            tx, ty = self._ma_aim_point(h, inp, ang, rng)
            delay = float(skill.get("delay", 0.7))
            rad = float(skill.get("radius", 110.0))
            self.effects.append({"type": "ma_warn", "x": tx, "y": ty, "radius": rad, "color": "#f8fafc", "ttl": delay, "maxTtl": delay})
            self.delayed_strikes.append({
                "triggerAt": self.time + delay, "ownerId": h["id"], "team": h["team"], "prisonId": h.get("prisonId"),
                "x": tx, "y": ty, "radius": rad, "damage": dmg, "kind": "ma_root",
                "root": float(skill.get("root", 1.2)),
            })
            h["animActionUntil"] = self.time + 0.3
        elif stype == "racket_smash":
            # Minh Anh E: vợt khổng lồ vụt về trước, vùng tứ giác, đẩy lùi
            length = float(skill.get("length", 240.0))
            w0 = float(skill.get("nearWidth", 45.0))
            w1 = float(skill.get("farWidth", 120.0))
            push = float(skill.get("push", 170.0))
            push_t = float(skill.get("pushTime", 0.25))
            ca, sa = math.cos(ang), math.sin(ang)
            hx, hy = h["x"], h["y"]
            h["maRacketUntil"] = self.time + 0.4
            h["animActionUntil"] = self.time + 0.4
            h["aimAngle"] = ang
            self.effects.append({"type": "ma_racket", "x": hx, "y": hy, "angle": ang, "radius": length, "color": "#e0f2fe", "ttl": 0.4})

            def in_quad(x, y, r):
                u = (x - hx) * ca + (y - hy) * sa
                v = -(x - hx) * sa + (y - hy) * ca
                if u < -r or u > length + r:
                    return False
                return abs(v) <= w0 + (w1 - w0) * max(0.0, min(1.0, u / length)) + r

            for other in self.heroes.values():
                if other["team"] == h["team"] or not other["alive"] or other.get("prisonId") != h.get("prisonId"):
                    continue
                if not in_quad(other["x"], other["y"], other["radius"]):
                    continue
                self._apply_damage_to_hero(other, dmg, h["id"])
                if not other["alive"] or self.time < other["rootUntil"] or self._cc_immune(other):
                    continue  # đang bị khóa chặt hoặc miễn khống chế thì không bị đẩy
                dest = {"x": other["x"] + ca * push, "y": other["y"] + sa * push, "radius": other["radius"], "prisonId": other.get("prisonId")}
                self._clamp_to_map(dest)
                other["datDashStartX"], other["datDashStartY"] = other["x"], other["y"]
                other["datDashEndX"], other["datDashEndY"] = dest["x"], dest["y"]
                other["datDashStartTime"] = self.time
                other["datDashDuration"] = push_t
                other["datDashUntil"] = self.time + push_t
                other["chidoriChargeUntil"] = 0.0
            if not h.get("prisonId"):
                for m in list(self.minions.values()):
                    if m["team"] != h["team"] and in_quad(m["x"], m["y"], m["radius"]):
                        self._hit_minion(m, dmg, h["id"])
        elif stype == "messi_rain":
            # Minh Anh R: tượng Messi + mưa cúp vàng trong vùng tại con trỏ
            rng = float(skill.get("range", 650.0))
            tx, ty = self._ma_aim_point(h, inp, ang, rng)
            dur = float(skill.get("duration", 4.0))
            h["maZoneUntil"] = self.time + dur
            h["maZoneMax"] = dur
            h["maCancelAt"] = self.time + float(skill.get("cancelDelay", 0.4))
            h["maZoneX"], h["maZoneY"] = tx, ty
            h["maZoneR"] = float(skill.get("radius", 220.0))
            h["maZoneInterval"] = float(skill.get("interval", 0.12))
            h["maZoneNext"] = self.time + 0.1
            h["maTickInterval"] = float(skill.get("tickInterval", 0.5))
            h["maTickNext"] = self.time + 0.25
            h["maTickDamage"] = float(skill.get("damage", 40)) * dmg_scale + h["level"] * float(skill.get("damagePerLevel", 4.0))
            h["maCupRadius"] = float(skill.get("cupRadius", 55.0))
            h["maCupFall"] = float(skill.get("fallTime", 0.5))
            h["maRootMult"] = float(skill.get("rootedMultiplier", 2.5))
            h["maSlow"] = float(skill.get("slow", 0.4))
            h["maSlowDur"] = float(skill.get("slowDuration", 1.0))
            h["maFreezeChance"] = max(0.0, min(1.0, float(skill.get("freezeChance", 0.3))))
            h["maFreezeDuration"] = max(0.0, float(skill.get("freezeDuration", 0.2)))
            # đứng im cưỡi dê suốt thời gian gọi mưa cúp
            h["vx"] = h["vy"] = 0.0
            self.effects.append({"type": "ma_zone", "ownerId": h["id"], "x": tx, "y": ty, "radius": h["maZoneR"], "color": "#75bde8", "ttl": dur, "maxTtl": dur})
            h["animActionUntil"] = self.time + 0.4
        elif stype == "void_eye":
            # Bách Q: ném con mắt hư không bay tới điểm con trỏ rồi nổ
            rng = float(skill.get("range", 560.0))
            aim_x = float(inp.get("aimX", h["x"] + math.cos(ang) * rng))
            aim_y = float(inp.get("aimY", h["y"] + math.sin(ang) * rng))
            travel = min(rng, max(60.0, dist(h["x"], h["y"], aim_x, aim_y)))
            speed = float(skill.get("speed", 620.0))
            off = h["radius"] + 6
            self.projectiles.append({
                "ownerId": h["id"], "team": h["team"], "prisonId": h.get("prisonId"),
                "x": h["x"] + math.cos(ang) * off, "y": h["y"] + math.sin(ang) * off,
                "vx": math.cos(ang) * speed, "vy": math.sin(ang) * speed,
                "radius": 14, "damage": dmg, "rangeLeft": max(10.0, travel - off),
                "color": "#a855f7", "shape": "void_eye", "angle": round(ang, 3),
                "isSkill": True, "kind": "void_eye",
                "blastRadius": float(skill.get("radius", 160.0)),
                "detonationDelay": float(skill.get("detonationDelay", 0.3)),
                "blind": float(skill.get("blind", 1.5)),
            })
            h["animActionUntil"] = self.time + 0.3
        elif stype == "wind_dash":
            # Bách E (lần 1): tụ gió quanh mình, 1s sau được lướt
            prep = float(skill.get("prepTime", 1.0))
            window = float(skill.get("window", 3.0))
            h["windPrepUntil"] = self.time + prep
            h["windUntil"] = self.time + prep + window
            h["windMax"] = prep + window
            h["windCd"] = skill_cd
            h["windDash"] = float(skill.get("dash", 280.0))
            h["windDashTime"] = float(skill.get("dashTime", 0.2))
            h["animActionUntil"] = self.time + 0.25
        elif stype == "kunai_storm":
            # Bách R: 5 đòn đánh thường kế tiếp thành kunai khổng lồ xuyên thấu
            h["kunaiCharges"] = int(skill.get("charges", 5))
            h["kunaiUntil"] = self.time + float(skill.get("duration", 12.0))
            h["kunaiBonus"] = float(skill.get("damage", 30)) * dmg_scale + h["level"] * float(skill.get("damagePerLevel", 4.0))
            h["kunaiRatio"] = float(skill.get("adRatio", 1.0))
            h["kunaiRange"] = float(skill.get("range", 620.0))
            h["kunaiSpeed"] = float(skill.get("speed", 900.0))
            h["kunaiRadius"] = float(skill.get("width", 22.0))
            h["atkTimer"] = 0.0
            self.effects.append({"type": "bach_kunai_ready", "x": h["x"], "y": h["y"], "radius": 40, "color": "#cbd5e1", "ttl": 0.4})
        elif stype == "dang_taunt":
            self._dang_taunt(h, skill)
        elif stype == "dang_dash_punch":
            self._dang_dash_start(h, skill, ang, dmg)
        elif stype == "dang_flurry":
            self._dang_flurry_start(h, skill, flurry_target, dmg)
        elif stype == "cue_spin_knockup":
            self._dat_cue_spin(h, skill, dmg)
        elif stype == "eight_ball_teleport":
            rng = float(skill.get("range", 520.0))
            dur = float(skill.get("duration", 1.5))
            aim_x = float(inp.get("aimX", h["x"] + math.cos(ang) * rng))
            aim_y = float(inp.get("aimY", h["y"] + math.sin(ang) * rng))
            travel = min(rng, max(40.0, dist(h["x"], h["y"], aim_x, aim_y)))
            speed = float(skill.get("speed", 760.0))
            h["eightBallUntil"] = self.time + dur
            h["eightBallMax"] = dur
            h["eightBallDamage"] = dmg
            h["eightBallRadius"] = float(skill.get("radius", 130.0))
            self.projectiles.append({
                "ownerId": h["id"],
                "team": h["team"],
                "prisonId": h.get("prisonId"),
                "x": h["x"] + math.cos(ang) * (h["radius"] + 8),
                "y": h["y"] + math.sin(ang) * (h["radius"] + 8),
                "vx": math.cos(ang) * speed,
                "vy": math.sin(ang) * speed,
                "radius": 9,
                "damage": 0.0,
                "rangeLeft": max(10.0, travel - (h["radius"] + 8)),
                "color": "#111827",
                "shape": "eight_ball",
                "angle": round(ang, 3),
                "isSkill": True,
                "kind": "eight_ball",
                "expireAt": self.time + dur,
            })
            self.effects.append({"type": "cue_thrust", "x": h["x"], "y": h["y"], "angle": ang, "radius": 70, "color": "#f8fafc", "ttl": 0.25})
        elif stype == "cue_three_forms":
            h["cueFormCd"] = skill_cd
            h["cueFormWindow"] = float(skill.get("window", 4.0))
            self._dat_cue_form(h, skill, 1, ang, dmg, dmg_scale)
            h["cueFormNext"] = 2
            h["cueFormUntil"] = self.time + h["cueFormWindow"]
        elif stype == "police_baton":
            dur = float(skill.get("duration", 5.0))
            h["batonUntil"] = self.time + dur
            h["batonRange"] = float(skill.get("range", 135.0))
            h["batonLifesteal"] = float(skill.get("lifesteal", 0.22))
            h["batonSlow"] = float(skill.get("slow", 0.35))
            h["batonSlowDuration"] = float(skill.get("slowDuration", 1.2))
            h["batonAttackSpeedBoost"] = float(skill.get("attackSpeedBoost", 0.25))
            self.effects.append({"type": "shield", "x": h["x"], "y": h["y"], "radius": 44, "color": "#facc15", "ttl": 0.32})
        elif stype == "chain_hook_dash":
            charge_t = float(skill.get("chargeTime", 0.3))
            h["chainChargeUntil"] = self.time + charge_t
            h["chainAngle"] = ang
            h["chainRange"] = float(skill.get("range", 360.0))
            h["chainRadius"] = float(skill.get("radius", 44.0))
            h["chainDamage"] = dmg
            h["chainStun"] = float(skill.get("stun", 0.5))
            h["chainFlyTime"] = float(skill.get("flyTime", 0.3))
            h["chainDashTime"] = float(skill.get("dashTime", 0.5))
            h["animState"] = "skill"
            h["animActionUntil"] = self.time + charge_t + h["chainFlyTime"]
        elif stype == "prison_duel":
            speed = float(skill.get("speed", 760.0))
            rng = float(skill.get("range", 420.0))
            self.projectiles.append({
                "ownerId": h["id"],
                "team": h["team"],
                "prisonId": h.get("prisonId"),
                "x": h["x"] + math.cos(ang) * (h["radius"] + 10),
                "y": h["y"] + math.sin(ang) * (h["radius"] + 10),
                "vx": math.cos(ang) * speed,
                "vy": math.sin(ang) * speed,
                "radius": 15,
                "damage": dmg,
                "rangeLeft": rng,
                "color": "#e2e8f0",
                "shape": "handcuffs",
                "angle": round(ang, 3),
                "isSkill": True,
                "kind": "handcuffs",
                "prisonDuration": float(skill.get("duration", 10.0)),
                "prisonHalfSize": float(skill.get("radius", 390.0)) - 30.0,
                "prisonHeal": float(skill.get("healPercent", 0.3)),
                "prisonPower": float(skill.get("damageBonus", 0.15)),
            })
        elif stype == "ally_heal_projectile":
            speed = float(skill.get("speed", 520.0))
            self.projectiles.append({
                "ownerId": h["id"],
                "team": h["team"],
                "prisonId": h.get("prisonId"),
                "x": h["x"] + math.cos(ang) * (h["radius"] + 12),
                "y": h["y"] + math.sin(ang) * (h["radius"] + 12),
                "vx": math.cos(ang) * speed,
                "vy": math.sin(ang) * speed,
                "radius": float(skill.get("radius", 13.0)),
                "damage": dmg,
                "heal": float(skill.get("heal", 135.0)) * dmg_scale + h["level"] * float(skill.get("healPerLevel", 8.0)),
                "rangeLeft": float(skill.get("range", speed)),
                "color": "#38bdf8",
                "shape": "giant_syringe",
                "angle": round(ang, 3),
                "isSkill": True,
                "kind": "healing_syringe",
                "slow": float(skill.get("slow", 0.35)),
                "slowDuration": float(skill.get("slowDuration", 1.5)),
                "hitHeroIds": [],
                "hitMinionIds": [],
            })
        elif stype == "heal_aura":
            duration = float(skill.get("duration", 6.0))
            h["minhAuraUntil"] = self.time + duration
            h["minhAuraNextHeal"] = self.time
            h["minhAuraRadius"] = float(skill.get("radius", 160.0))
            h["minhAuraHeal"] = float(skill.get("healPerSecond", 68.0)) + h["level"] * float(skill.get("healPerLevel", 4.0)) + (rank - 1) * float(skill.get("healPerRank", 16.0))
            h["minhAuraFirstShield"] = float(skill.get("firstHealShield", 36.0))
            h["minhAuraShieldedIds"] = []
            self.effects.append({
                "type": "healing_aura",
                "ownerId": h["id"],
                "x": h["x"],
                "y": h["y"],
                "radius": h["minhAuraRadius"],
                "color": "#4ade80",
                "ttl": duration,
            })
        elif stype == "minh_rescue_jump":
            duration = max(0.05, float(skill.get("duration", 0.5)))
            aim_x = float(inp.get("aimX", h["x"] + math.cos(ang) * 300.0))
            aim_y = float(inp.get("aimY", h["y"] + math.sin(ang) * 300.0))
            jump_range = float(skill.get("range", 400.0))
            aim_distance = dist(h["x"], h["y"], aim_x, aim_y)
            if aim_distance > jump_range and aim_distance > 0:
                aim_x = h["x"] + (aim_x - h["x"]) * jump_range / aim_distance
                aim_y = h["y"] + (aim_y - h["y"]) * jump_range / aim_distance
            destination = {"x": aim_x, "y": aim_y, "radius": h["radius"], "prisonId": h.get("prisonId")}
            self._clamp_to_map(destination)
            h["minhJumpStartX"], h["minhJumpStartY"] = h["x"], h["y"]
            h["minhJumpEndX"], h["minhJumpEndY"] = destination["x"], destination["y"]
            h["minhJumpStartTime"] = self.time
            h["minhJumpDuration"] = duration
            h["minhJumpUntil"] = self.time + duration
            h["minhJumpLandingRadius"] = float(skill.get("radius", 105.0))
            h["minhJumpLandingHeal"] = float(skill.get("heal", 96.0)) * dmg_scale + h["level"] * float(skill.get("healPerLevel", 8.0))
            h["minhJumpStealthDuration"] = float(skill.get("stealthDuration", 2.5))
            h["animState"] = "skill"
            h["animActionUntil"] = self.time + duration
            self.effects.append({"type": "flash", "x": h["x"], "y": h["y"], "radius": 38, "color": "#7dd3fc", "ttl": 0.3})
        elif stype == "susanoo_form":
            h["susanooUntil"] = self.time + float(skill.get("duration", 8.0))
            h["indraReady"] = True
            rad = float(skill.get("radius", 185))
            self.effects.append({"type": "indra", "x": h["x"], "y": h["y"], "radius": rad, "color": "#9333ea", "ttl": 0.5})
            for other in self.heroes.values():
                if other["team"] != h["team"] and other["alive"] and dist(h["x"], h["y"], other["x"], other["y"]) <= rad + other["radius"]:
                    self._apply_damage_to_hero(other, dmg, h["id"])
                    self._apply_amaterasu(other, h["id"])
                    if not self._cc_immune(other):
                        other["slowFactor"] = 0.45
                        other["slowUntil"] = self.time + 2.5
                    other["susanooMarkUntil"] = self.time + 3.0
            for m in list(self.minions.values()):
                if m["team"] != h["team"] and dist(h["x"], h["y"], m["x"], m["y"]) <= rad + m["radius"]:
                    self._hit_minion(m, dmg, h["id"])
        elif stype == "shield":
            h["shield"] = float(skill["shield"] * dmg_scale + h["level"] * 20)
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
                    self._hit_minion(m, dmg, h["id"])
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
            self.effects.append({"type": "explosion", "x": tx, "y": ty, "radius": rad, "color": "#fb923c", "ttl": 0.45})
            for other in self.heroes.values():
                if other["team"] != h["team"] and other["alive"] and dist(tx, ty, other["x"], other["y"]) <= rad + other["radius"]:
                    self._apply_damage_to_hero(other, dmg, h["id"])
                    if skill.get("slow") and not self._cc_immune(other):
                        other["slowFactor"] = skill["slow"]
                        other["slowUntil"] = self.time + skill.get("duration", 1.5)
            for m in list(self.minions.values()):
                if m["team"] != h["team"] and dist(tx, ty, m["x"], m["y"]) <= rad + m["radius"]:
                    self._hit_minion(m, dmg, h["id"])
            for st_id, st in self.structures.items():
                if st["team"] != h["team"] and dist(tx, ty, st["x"], st["y"]) <= rad + st["radius"]:
                    self.damage_structure(st_id, dmg * 0.45, h["team"])

    # ------------------------------------------------------------------
    # Đạt Trịnh - Cơ Thủ Bi A
    # ------------------------------------------------------------------
    def _dat_hit_enemies(self, h: dict, inside, dmg: float, slow: float = 0.0, slow_dur: float = 0.0, knockup: float = 0.0) -> int:
        """Gây sát thương lên mọi địch thỏa inside(x, y, r). Trả về số tướng trúng."""
        hits = 0
        for other in self.heroes.values():
            if other["team"] == h["team"] or not other["alive"] or other.get("prisonId") != h.get("prisonId"):
                continue
            if not inside(other["x"], other["y"], other["radius"]):
                continue
            hits += 1
            self._apply_damage_to_hero(other, dmg, h["id"])
            if self._cc_immune(other):
                continue
            if slow > 0:
                cur = other["slowFactor"] if self.time < other["slowUntil"] else 0.0
                other["slowFactor"] = max(cur, slow)
                other["slowUntil"] = max(other["slowUntil"], self.time + slow_dur)
            if knockup > 0 and other["alive"]:
                # Hất tung tại chỗ: bay lên rồi rơi xuống, không thể hành động trong lúc bay
                other["knockbackStartX"] = other["knockbackEndX"] = other["x"]
                other["knockbackStartY"] = other["knockbackEndY"] = other["y"]
                other["knockbackStartTime"] = self.time
                other["knockbackDuration"] = knockup
                other["knockbackUntil"] = self.time + knockup
                other["knockbackDamage"] = 0.0
                other["knockbackStun"] = 0.0
                other["knockbackAttacker"] = h["id"]
                other["stunUntil"] = max(other["stunUntil"], self.time + knockup)
                other["chidoriChargeUntil"] = 0.0
        if not h.get("prisonId"):
            for m in list(self.minions.values()):
                if m["team"] != h["team"] and inside(m["x"], m["y"], m["radius"]):
                    self._hit_minion(m, dmg, h["id"])
        return hits

    def _dat_cue_spin(self, h: dict, skill: dict, dmg: float):
        rad = float(skill.get("radius", 155.0))
        hx, hy = h["x"], h["y"]
        h["cueSpinUntil"] = self.time + 0.4
        h["animActionUntil"] = self.time + 0.4
        self.effects.append({"type": "cue_spin", "x": hx, "y": hy, "angle": h["aimAngle"], "radius": rad, "color": "#3b2414", "ttl": 0.4})
        self._dat_hit_enemies(
            h, lambda x, y, r: dist(hx, hy, x, y) <= rad + r, dmg,
            knockup=float(skill.get("knockup", 0.6)),
        )

    def _dat_eight_ball_recast(self, h: dict):
        ball = None
        for p in self.projectiles:
            if p.get("kind") == "eight_ball" and p.get("ownerId") == h["id"]:
                ball = p
                break
        h["eightBallUntil"] = 0.0
        if ball is None:
            return
        self.projectiles.remove(ball)
        self.effects.append({"type": "eight_tp", "x": h["x"], "y": h["y"], "radius": 40, "color": "#e2e8f0", "ttl": 0.3})
        h["x"], h["y"] = ball["x"], ball["y"]
        self._clamp_to_map(h)
        h["vx"] = h["vy"] = 0.0
        h["datDashUntil"] = 0.0
        h["lastAttackTime"] = self.time
        h["animState"] = "skill"
        h["animActionUntil"] = self.time + 0.3
        rad = h["eightBallRadius"]
        hx, hy = h["x"], h["y"]
        self.effects.append({"type": "eight_burst", "x": hx, "y": hy, "radius": rad, "color": "#a855f7", "ttl": 0.45})
        self._dat_hit_enemies(h, lambda x, y, r: dist(hx, hy, x, y) <= rad + r, h["eightBallDamage"])

    def _dat_cue_form(self, h: dict, skill: dict, form: int, ang: float, dmg: float, dmg_scale: float):
        h["stealthUntil"] = 0.0
        h["lastAttackTime"] = self.time
        h["animState"] = "skill"
        h["aimAngle"] = ang
        h["attackCombo"] = (h["attackCombo"] + 1) % 2
        h["cueFormLock"] = self.time + float(skill.get("formDelay", 0.5))
        ca, sa = math.cos(ang), math.sin(ang)
        hx, hy = h["x"], h["y"]
        if form == 1:
            f = skill.get("form1", {})
            rad = float(f.get("radius", 215.0))
            half = math.radians(float(f.get("angle", 125.0))) / 2.0
            h["cueGiantUntil"] = self.time + 0.45
            h["animActionUntil"] = self.time + 0.45

            def in_fan(x, y, r):
                d = dist(hx, hy, x, y)
                if d > rad + r:
                    return False
                if d <= r + 10:
                    return True
                diff = abs((math.atan2(y - hy, x - hx) - ang + math.pi) % (2 * math.pi) - math.pi)
                return diff <= half + math.asin(min(1.0, r / d))

            self.effects.append({"type": "cue_fan", "x": hx, "y": hy, "angle": ang, "radius": rad, "color": "#ef4444", "ttl": 0.4})
            self._dat_hit_enemies(h, in_fan, dmg * float(f.get("damageScale", 1.0)),
                                  slow=float(f.get("slow", 0.35)), slow_dur=float(f.get("slowDuration", 1.5)))
            heal = float(f.get("heal", 70.0)) * dmg_scale + h["level"] * 5.0
            h["hp"] = min(h["maxHp"], h["hp"] + heal)
            self.effects.append({"type": "heal_pulse", "x": hx, "y": hy, "radius": h["radius"] + 17.0, "color": "#86efac", "ttl": 0.5})
        elif form == 2:
            f = skill.get("form2", {})
            length = float(f.get("length", 260.0))
            width = float(f.get("width", 55.0))
            dash = float(f.get("dash", 170.0))
            dash_t = max(0.05, float(f.get("dashTime", 0.22)))
            h["cueThrustUntil"] = self.time + 0.35
            h["animActionUntil"] = self.time + 0.35
            ex, ey = hx + ca * length, hy + sa * length

            def in_line(x, y, r):
                t = max(0.0, min(1.0, ((x - hx) * ca + (y - hy) * sa) / length))
                px, py = hx + ca * length * t, hy + sa * length * t
                return dist(px, py, x, y) <= width + r

            self.effects.append({"type": "cue_thrust", "x": hx, "y": hy, "angle": ang, "radius": length, "color": "#38bdf8", "ttl": 0.35})
            self._dat_hit_enemies(h, in_line, dmg * float(f.get("damageScale", 0.9)),
                                  slow=float(f.get("slow", 0.45)), slow_dur=float(f.get("slowDuration", 1.2)))
            dest = {"x": hx + ca * dash, "y": hy + sa * dash, "radius": h["radius"], "prisonId": h.get("prisonId")}
            self._clamp_to_map(dest)
            h["datDashStartX"], h["datDashStartY"] = hx, hy
            h["datDashEndX"], h["datDashEndY"] = dest["x"], dest["y"]
            h["datDashStartTime"] = self.time
            h["datDashDuration"] = dash_t
            h["datDashUntil"] = self.time + dash_t
        else:
            f = skill.get("form3", {})
            length = float(f.get("length", 330.0))
            w0 = float(f.get("nearWidth", 60.0))
            w1 = float(f.get("farWidth", 180.0))
            h["cueThrustUntil"] = self.time + 0.35
            h["animActionUntil"] = self.time + 0.35

            # Trải 1 vùng "mặt bàn bi-a" xanh hình tứ giác, 0.3s sau chọc ra đúng 5 viên bi xòe đều góc
            delay = float(f.get("delay", 0.3))
            h["cueThrustUntil"] = 0.0
            h["animActionUntil"] = self.time + delay + 0.35
            self.effects.append({"type": "cue_felt", "x": hx, "y": hy, "angle": ang, "radius": length,
                                 "color": "#0f6b3a", "ttl": delay + 0.75, "maxTtl": delay + 0.75})
            h["cueQuadLaunchAt"] = self.time + delay
            h["cueQuadX"], h["cueQuadY"], h["cueQuadAngle"] = hx, hy, ang
            h["cueQuadDamage"] = dmg * float(f.get("damageScale", 1.2))
            h["cueQuadLength"] = length
            h["cueQuadFarWidth"] = w1
            h["cueQuadSpeed"] = float(f.get("ballSpeed", 520.0))
            h["cueQuadBallRadius"] = float(f.get("ballRadius", 14.0))
            heal = float(f.get("heal", 90.0)) * dmg_scale + h["level"] * 6.0
            h["hp"] = min(h["maxHp"], h["hp"] + heal)
            self.effects.append({"type": "heal_pulse", "x": hx, "y": hy, "radius": h["radius"] + 17.0, "color": "#86efac", "ttl": 0.5})

    # ------------------------------------------------------------------
    # Minh Anh - Sicon
    # ------------------------------------------------------------------
    def _ma_aim_point(self, h: dict, inp: dict, ang: float, rng: float):
        aim_x = float(inp.get("aimX", h["x"] + math.cos(ang) * rng))
        aim_y = float(inp.get("aimY", h["y"] + math.sin(ang) * rng))
        d = dist(h["x"], h["y"], aim_x, aim_y)
        if d > rng and d > 0:
            aim_x = h["x"] + (aim_x - h["x"]) / d * rng
            aim_y = h["y"] + (aim_y - h["y"]) / d * rng
        tmp = {"x": aim_x, "y": aim_y, "radius": 10, "prisonId": h.get("prisonId")}
        self._clamp_to_map(tmp)
        return tmp["x"], tmp["y"]

    def _ma_root_burst(self, s: dict):
        tx, ty, rad = s["x"], s["y"], s["radius"]
        self.effects.append({"type": "ma_splash", "x": tx, "y": ty, "radius": rad, "color": "#f8fafc", "ttl": 0.45, "maxTtl": 0.45})
        for other in self.heroes.values():
            if other["team"] == s["team"] or not other["alive"] or other.get("prisonId") != s.get("prisonId"):
                continue
            if dist(tx, ty, other["x"], other["y"]) > rad + other["radius"]:
                continue
            self._apply_damage_to_hero(other, s["damage"], s["ownerId"])
            if self._cc_immune(other):
                continue
            other["rootUntil"] = max(other["rootUntil"], self.time + s["root"])
            other["vx"] = other["vy"] = 0.0
            other["datDashUntil"] = 0.0
        if not s.get("prisonId"):
            for m in list(self.minions.values()):
                if m["team"] != s["team"] and dist(tx, ty, m["x"], m["y"]) <= rad + m["radius"]:
                    self._hit_minion(m, s["damage"], s["ownerId"])

    def _ma_cancel_rain(self, h: dict):
        """Minh Anh bấm R lần nữa: dừng mưa cúp sớm, hồi chiêu vẫn tính từ lúc dùng."""
        h["maZoneUntil"] = 0.0
        h["animActionUntil"] = self.time
        for e in self.effects:
            if e["type"] == "ma_zone" and e.get("ownerId") == h["id"]:
                e["ttl"] = min(e["ttl"], 0.3)  # tượng chìm xuống rồi biến mất

    def _ma_update_rain(self):
        # Minh Anh R: sát thương theo chu kỳ lên địch trong vùng; cúp rơi chỉ là hiệu ứng
        for h in self.heroes.values():
            if not h["maZoneUntil"]:
                continue
            if self.time >= h["maZoneUntil"] or not h["alive"]:
                h["maZoneUntil"] = 0.0
                continue
            zx, zy, zr = h["maZoneX"], h["maZoneY"], h["maZoneR"]
            targets = [o for o in self.heroes.values()
                       if o["team"] != h["team"] and o["alive"] and o.get("prisonId") == h.get("prisonId")
                       and dist(zx, zy, o["x"], o["y"]) <= zr + o["radius"]]
            while self.time >= h["maTickNext"]:
                h["maTickNext"] += h["maTickInterval"]
                for o in targets:
                    if not o["alive"]:
                        continue
                    dmg = h["maTickDamage"] * (h["maRootMult"] if self.time < o["rootUntil"] else 1.0)
                    self._apply_damage_to_hero(o, dmg, h["id"])
                    if self._cc_immune(o):
                        continue
                    if o["alive"] and random.random() < h.get("maFreezeChance", 0.3):
                        freeze_duration = h.get("maFreezeDuration", 0.2)
                        o["stunUntil"] = max(o["stunUntil"], self.time + freeze_duration)
                        self.effects.append({"type": "freeze", "x": o["x"], "y": o["y"], "radius": o["radius"] + 14, "color": "#7dd3fc", "ttl": 0.25})
                    cur = o["slowFactor"] if self.time < o["slowUntil"] else 0.0
                    o["slowFactor"] = max(cur, h["maSlow"])
                    o["slowUntil"] = max(o["slowUntil"], self.time + h["maSlowDur"])
                if not h.get("prisonId"):
                    for m in list(self.minions.values()):
                        if m["team"] != h["team"] and dist(zx, zy, m["x"], m["y"]) <= zr + m["radius"]:
                            self._hit_minion(m, h["maTickDamage"], h["id"])
            while self.time >= h["maZoneNext"]:
                h["maZoneNext"] += h["maZoneInterval"]
                if targets and random.random() < 0.4:
                    t = random.choice(targets)
                    a = random.random() * math.tau
                    rr = random.random() * 35.0
                    cx, cy = t["x"] + math.cos(a) * rr, t["y"] + math.sin(a) * rr
                else:
                    a = random.random() * math.tau
                    rr = math.sqrt(random.random()) * zr
                    cx, cy = zx + math.cos(a) * rr, zy + math.sin(a) * rr
                if dist(zx, zy, cx, cy) > zr:
                    k = zr / max(1e-6, dist(zx, zy, cx, cy))
                    cx, cy = zx + (cx - zx) * k, zy + (cy - zy) * k
                fall = h["maCupFall"]
                self.effects.append({"type": "ma_cup", "x": cx, "y": cy, "radius": h["maCupRadius"], "color": "#facc15", "ttl": fall, "maxTtl": fall})

    # ------------------------------------------------------------------
    # Bách - Valo Player
    # ------------------------------------------------------------------
    def _bach_eye_burst(self, p: dict):
        rad = p["blastRadius"]
        px, py = p["x"], p["y"]
        self.effects.append({"type": "bach_eye_burst", "x": px, "y": py, "radius": rad, "color": "#7e22ce", "ttl": 0.55, "maxTtl": 0.55})
        for other in self.heroes.values():
            if other["team"] == p["team"] or not other["alive"] or other.get("prisonId") != p.get("prisonId"):
                continue
            if dist(px, py, other["x"], other["y"]) > rad + other["radius"]:
                continue
            self._apply_damage_to_hero(other, p["damage"], p["ownerId"])
            if not self._cc_immune(other):
                other["blindUntil"] = max(other["blindUntil"], self.time + p["blind"])
        if not p.get("prisonId"):
            for m in list(self.minions.values()):
                if m["team"] != p["team"] and dist(px, py, m["x"], m["y"]) <= rad + m["radius"]:
                    self._hit_minion(m, p["damage"], p["ownerId"])

    def _bach_dash(self, h: dict, ang: float):
        dash = h["windDash"]
        hx, hy = h["x"], h["y"]
        dest = {"x": hx + math.cos(ang) * dash, "y": hy + math.sin(ang) * dash, "radius": h["radius"], "prisonId": h.get("prisonId")}
        self._clamp_to_map(dest)
        h["windUntil"] = 0.0
        h["windPrepUntil"] = 0.0
        h["cdE"] = max(h["cdE"], h["windCd"])
        h["aimAngle"] = ang
        h["datDashStartX"], h["datDashStartY"] = hx, hy
        h["datDashEndX"], h["datDashEndY"] = dest["x"], dest["y"]
        h["datDashStartTime"] = self.time
        h["datDashDuration"] = max(0.05, h["windDashTime"])
        h["datDashUntil"] = self.time + h["datDashDuration"]
        h["lastAttackTime"] = self.time
        h["animState"] = "skill"
        h["animActionUntil"] = self.time + h["datDashDuration"] + 0.1
        h["stealthUntil"] = 0.0
        self.effects.append({"type": "bach_dash", "x": hx, "y": hy, "angle": ang, "radius": dist(hx, hy, dest["x"], dest["y"]), "color": "#cbd5e1", "ttl": 0.35})

    def _bach_throw_kunai(self, h: dict, ang: float):
        h["kunaiCharges"] -= 1
        off = h["radius"] + 6
        self.projectiles.append({
            "ownerId": h["id"], "team": h["team"], "prisonId": h.get("prisonId"),
            "x": h["x"] + math.cos(ang) * off, "y": h["y"] + math.sin(ang) * off,
            "vx": math.cos(ang) * h["kunaiSpeed"], "vy": math.sin(ang) * h["kunaiSpeed"],
            "radius": h["kunaiRadius"],
            "damage": h["damage"] * h["kunaiRatio"] + h["kunaiBonus"],
            "rangeLeft": h["kunaiRange"],
            "color": "#e2e8f0", "shape": "kunai", "angle": round(ang, 3),
            "isSkill": True, "kind": "kunai", "hitIds": [], "hitFx": "bach_kunai_hit",
        })
        if h["kunaiCharges"] <= 0:
            h["kunaiUntil"] = 0.0

    # ------------------------------------------------------------------
    # Đăng - Máu Nóng (nội tại), Lên Sàn (Q), Cú Đấm Dằn Mặt (E), Không Phục (R)
    # ------------------------------------------------------------------
    def _hot_blood(self, h: dict) -> Optional[dict]:
        """Cấu hình nội tại Máu Nóng (None nếu tướng không có)."""
        p = self.config["heroes"][h["heroId"]].get("passive")
        return p if p and p.get("type") == "hot_blood" else None

    def _blood_mult(self, h: dict) -> float:
        """Hệ số sát thương gây ra khi đang Sung Máu."""
        if self.time >= h["bloodUntil"]:
            return 1.0
        return 1.0 + float((self._hot_blood(h) or {}).get("damageBonus", 0.15))

    def _rage_ratio(self, h: dict) -> float:
        """Lượng Nộ 0..1 đang có; đang Sung Máu tính là đầy."""
        if self.time < h["bloodUntil"]:
            return 1.0
        return max(0.0, min(1.0, h["rage"] / 100.0))

    def _gain_rage(self, h: dict, amount: float):
        p = self._hot_blood(h)
        if not p or not h["alive"] or self.time < h["bloodUntil"]:
            return
        h["rage"] = min(100.0, h["rage"] + amount)
        h["rageAt"] = self.time
        if h["rage"] >= 100.0:
            h["bloodUntil"] = self.time + float(p.get("duration", 6.0))
            self.effects.append({"type": "dang_blood", "x": h["x"], "y": h["y"], "radius": 60, "color": "#991b1b", "ttl": 0.5, "maxTtl": 0.5})

    def _rage_on_hit(self, h: dict, amount: float, attacker_id: str):
        """Bị tướng địch đánh trúng: cộng Nộ theo số đòn và theo phần trăm máu mất."""
        p = self._hot_blood(h)
        if not p:
            return
        gain = float(p.get("rageFromDamage", 90.0)) * amount / max(1.0, h["maxHp"])
        # Phần cộng cố định theo đòn có giãn cách để đòn đốt máu liên tục không làm đầy thanh Nộ ngay
        if self.time - h["rageHitAt"] >= 0.2:
            h["rageHitAt"] = self.time
            gain += float(p.get("rageOnHit", 6.0))
            attacker = self.heroes[attacker_id]
            if attacker["tauntBy"] == h["id"] and self.time < attacker["tauntUntil"]:
                gain += float(p.get("tauntedHitBonus", 10.0))
        self._gain_rage(h, gain)

    def _rage_snapshot(self, h: dict) -> Optional[float]:
        """Thanh Nộ 0..100 cho client; lúc Sung Máu thanh vơi dần theo thời gian còn lại. None = tướng không có Nộ."""
        p = self._hot_blood(h)
        if not p:
            return None
        if self.time < h["bloodUntil"]:
            return round(100.0 * (h["bloodUntil"] - self.time) / float(p.get("duration", 6.0)), 1)
        return round(h["rage"], 1)

    def _tick_rage(self, h: dict, dt: float):
        p = self._hot_blood(h)
        if not p:
            return
        if h["bloodUntil"]:
            if self.time >= h["bloodUntil"]:
                h["bloodUntil"] = 0.0
                h["rage"] = 0.0
        elif self.time - h["rageAt"] > float(p.get("decayDelay", 6.0)):
            h["rage"] = max(0.0, h["rage"] - float(p.get("decayPerSec", 8.0)) * dt)

    def _taunt_input(self, h: dict, inp: dict) -> dict:
        """Đang bị khiêu khích: quay mặt, bước tới và đánh thường kẻ khiêu khích, không dùng được chiêu."""
        if self.time >= h["tauntUntil"]:
            return inp
        src = self.heroes.get(h["tauntBy"])
        if not src or not src["alive"] or self.time < src["stealthUntil"] or src.get("prisonId") != h.get("prisonId"):
            h["tauntUntil"] = 0.0
            return inp
        dx, dy = src["x"] - h["x"], src["y"] - h["y"]
        d = math.hypot(dx, dy)
        in_range = d <= h["attackRange"] + src["radius"]
        walk = (0.0, 0.0) if in_range or d < 1e-6 else (dx / d, dy / d)
        return {"aimAngle": math.atan2(dy, dx), "aimX": src["x"], "aimY": src["y"], "attack": in_range, "forcedWalk": walk}

    def _dang_taunt(self, h: dict, skill: dict):
        rad = float(skill.get("radius", 185.0))
        dur = float(skill.get("taunt", 1.1))
        h["animActionUntil"] = self.time + 0.45
        self.effects.append({"type": "dang_taunt", "x": h["x"], "y": h["y"], "radius": rad, "color": "#991b1b", "ttl": 0.5, "maxTtl": 0.5})
        for other in self.heroes.values():
            if other["team"] == h["team"] or not other["alive"] or other.get("prisonId") != h.get("prisonId"):
                continue
            if dist(h["x"], h["y"], other["x"], other["y"]) > rad + other["radius"]:
                continue
            self._gain_rage(h, float(skill.get("rage", 10.0)))
            if self._hot_blood(other):  # Đăng địch bị khiêu khích cũng nóng máu
                self._gain_rage(other, float(skill.get("rage", 10.0)))
            if self._cc_immune(other):
                continue
            other["tauntUntil"] = self.time + dur
            other["tauntBy"] = h["id"]

    def _dang_dash_start(self, h: dict, skill: dict, ang: float, dmg: float):
        rng = float(skill.get("range", 230.0))
        dest = {"x": h["x"] + math.cos(ang) * rng, "y": h["y"] + math.sin(ang) * rng, "radius": h["radius"], "prisonId": h.get("prisonId")}
        self._clamp_to_map(dest)
        h["aimAngle"] = ang
        h["dangDashAngle"] = ang
        h["dangDashStartX"], h["dangDashStartY"] = h["x"], h["y"]
        h["dangDashEndX"], h["dangDashEndY"] = dest["x"], dest["y"]
        h["dangDashStartTime"] = self.time
        h["dangDashDuration"] = max(0.05, float(skill.get("dashTime", 0.22)))
        h["dangDashUntil"] = self.time + h["dangDashDuration"]
        h["dangDashDamage"] = dmg
        h["dangDashHits"] = []
        h["dangPrison"] = h.get("prisonId")
        h["animActionUntil"] = h["dangDashUntil"] + 0.2

    def _dang_dash_step(self, h: dict):
        t = min(1.0, (self.time - h["dangDashStartTime"]) / h["dangDashDuration"])
        h["x"] = h["dangDashStartX"] + (h["dangDashEndX"] - h["dangDashStartX"]) * t
        h["y"] = h["dangDashStartY"] + (h["dangDashEndY"] - h["dangDashStartY"]) * t
        self._clamp_to_map(h)
        skill = self.config["heroes"][h["heroId"]]["skills"]["E"]
        dmg = h["dangDashDamage"] * self._blood_mult(h)
        reach = h["radius"] + 16.0
        if not h.get("prisonId"):
            for mid, m in list(self.minions.items()):
                if m["team"] != h["team"] and mid not in h["dangDashHits"] and dist(h["x"], h["y"], m["x"], m["y"]) <= reach + m["radius"]:
                    h["dangDashHits"].append(mid)
                    self._hit_minion(m, dmg, h["id"])
        victim = min((o for o in self.heroes.values()
                      if o["team"] != h["team"] and o["alive"] and o.get("prisonId") == h.get("prisonId")
                      and dist(h["x"], h["y"], o["x"], o["y"]) <= reach + o["radius"]),
                     key=lambda o: dist(h["x"], h["y"], o["x"], o["y"]), default=None)
        if victim:
            h["dangDashUntil"] = 0.0
            h["animActionUntil"] = self.time + 0.25
            taunted = victim["tauntBy"] == h["id"] and self.time < victim["tauntUntil"]
            if taunted:
                dmg *= 1.0 + float(skill.get("tauntedBonus", 0.35))
            self.effects.append({"type": "dang_hit", "x": victim["x"], "y": victim["y"], "angle": h["dangDashAngle"],
                                 "radius": 70 if taunted else 45, "color": "#991b1b", "ttl": 0.3, "maxTtl": 0.3})
            self._apply_damage_to_hero(victim, dmg, h["id"])
            if taunted and not self._cc_immune(victim):
                victim["stunUntil"] = max(victim["stunUntil"], self.time + float(skill.get("stun", 0.6)))
        elif t >= 1.0:
            h["dangDashUntil"] = 0.0
            if not h["dangDashHits"]:  # đấm hụt: khựng lại
                h["dangStaggerUntil"] = self.time + float(skill.get("missStagger", 0.35))
                h["animActionUntil"] = h["dangStaggerUntil"]
                self.effects.append({"type": "dang_miss", "x": h["x"], "y": h["y"], "angle": h["dangDashAngle"], "radius": 30, "color": "#64748b", "ttl": 0.3, "maxTtl": 0.3})

    def _dang_pick_target(self, h: dict, rng: float, ang: float) -> Optional[dict]:
        """Địch gần hướng ngắm nhất trong tầm; không khoá được địch đang ẩn trong bụi hoặc tàng hình."""
        reveal = self.map_cfg.get("bushRevealDuration", 1.5)
        my_bush = self._bush_for_pos(h["x"], h["y"])
        best, best_score = None, 1e9
        for o in self.heroes.values():
            if o["team"] == h["team"] or not o["alive"] or o.get("prisonId") != h.get("prisonId") or self.time < o["stealthUntil"]:
                continue
            b = self._bush_for_pos(o["x"], o["y"])
            if b and b != my_bush and self.time - o["lastAttackTime"] > reveal:
                continue
            d = dist(h["x"], h["y"], o["x"], o["y"])
            if d > rng + o["radius"]:
                continue
            diff = abs((math.atan2(o["y"] - h["y"], o["x"] - h["x"]) - ang + math.pi) % (2 * math.pi) - math.pi)
            score = d + 160.0 * diff
            if score < best_score:
                best, best_score = o, score
        return best

    def _dang_flurry_start(self, h: dict, skill: dict, target: dict, dmg: float):
        windup = float(skill.get("windup", 0.25))
        h["dangRStage"] = 1
        h["dangRNext"] = self.time + windup
        h["dangRLimit"] = self.time + windup + 0.45  # hết giờ mà chưa áp sát được thì thôi
        h["dangRTarget"] = target["id"]
        h["dangRDamage"] = dmg
        h["dangPrison"] = h.get("prisonId")
        h["animActionUntil"] = self.time + windup
        self.effects.append({"type": "dang_clap", "x": h["x"], "y": h["y"], "angle": h["aimAngle"], "radius": 40, "color": "#991b1b", "ttl": 0.3, "maxTtl": 0.3})

    def _dang_flurry_step(self, h: dict, dt: float):
        skill = self.config["heroes"][h["heroId"]]["skills"]["R"]
        o = self.heroes.get(h["dangRTarget"])
        if (not o or not o["alive"] or o.get("prisonId") != h.get("prisonId") or self.time < o["stealthUntil"]
                or dist(h["x"], h["y"], o["x"], o["y"]) > float(skill.get("range", 280.0)) + 90.0):
            h["dangRStage"] = 0
            h["animActionUntil"] = self.time
            return
        dx, dy = o["x"] - h["x"], o["y"] - h["y"]
        d = max(1e-6, math.hypot(dx, dy))
        ang = h["aimAngle"] = math.atan2(dy, dx)
        contact = h["radius"] + o["radius"] + 14.0
        stage = h["dangRStage"]
        if stage == 1 and self.time < h["dangRNext"]:
            return  # đập hai nắm đấm vào nhau
        if d > contact:  # lao vào / bám theo mục tiêu
            step = min(d - contact, float(skill.get("dashSpeed", 950.0) if stage == 1 else skill.get("chaseSpeed", 420.0)) * dt)
            h["x"] += dx / d * step
            h["y"] += dy / d * step
            self._clamp_to_map(h)
            d = dist(h["x"], h["y"], o["x"], o["y"])
        h["animActionUntil"] = self.time + 0.3
        if stage == 1:
            if d > contact + 8.0:
                if self.time >= h["dangRLimit"]:
                    h["dangRStage"] = 0
                return
            h["dangRStage"] = stage = 2
            h["dangRNext"] = self.time
        if self.time < h["dangRNext"]:
            return
        # Đấm: stage 2..6 = cú thứ 1..5
        punches = int(skill.get("punches", 5))
        n = stage - 1
        last = n >= punches
        h["dangRStage"] = 0 if last else stage + 1
        h["dangRNext"] = self.time + float(skill.get("interval", 0.17)) * (1.5 if n == punches - 1 else 1.0)  # lấy đà cho cú móc
        h["dangPunch"] = n
        h["dangPunchUntil"] = self.time + (0.4 if last else 0.15)
        h["animActionUntil"] = self.time + (0.4 if last else 0.3)
        h["lastAttackTime"] = self.time
        if d > contact + 60.0:
            return  # địch vừa thoát ra: cú này trượt
        dmg = h["dangRDamage"] * (1.0 + float(skill.get("rageBonus", 0.5)) * self._rage_ratio(h)) * self._blood_mult(h)
        if last:
            dmg *= float(skill.get("lastMultiplier", 2.5))
        self.effects.append({"type": "dang_upper" if last else "dang_jab", "x": o["x"], "y": o["y"], "angle": ang,
                             "radius": 60 if last else 24, "color": "#991b1b", "ttl": 0.4 if last else 0.2 + 0.01 * n, "maxTtl": 0.4 if last else 0.2 + 0.01 * n})
        self._apply_damage_to_hero(o, dmg, h["id"])
        if not o["alive"] or self._cc_immune(o):
            return
        if last:
            push = float(skill.get("knockback", 170.0))
            o["chidoriChargeUntil"] = 0.0
            o["shRideUntil"] = 0.0
            o["knockbackStartX"], o["knockbackStartY"] = o["x"], o["y"]
            o["knockbackEndX"], o["knockbackEndY"] = o["x"] + math.cos(ang) * push, o["y"] + math.sin(ang) * push
            o["knockbackStartTime"] = self.time
            o["knockbackDuration"] = float(skill.get("airTime", 0.55))
            o["knockbackUntil"] = self.time + o["knockbackDuration"]
            o["knockbackDamage"] = 0.0
            o["knockbackStun"] = 0.0
            o["knockbackAttacker"] = h["id"]
        else:
            o["slowFactor"] = max(o["slowFactor"] if self.time < o["slowUntil"] else 0.0, float(skill.get("slow", 0.35)))
            o["slowUntil"] = max(o["slowUntil"], self.time + 0.35)

    def _dang_motion(self, h: dict, dt: float) -> bool:
        """Đang lướt (E), khựng (E hụt) hoặc ra chuỗi đòn (R): tự di chuyển, bỏ qua điều khiển. Trả về True nếu đang bận."""
        if not (h["dangDashUntil"] or h["dangRStage"] or self.time < h["dangStaggerUntil"]):
            return False
        # Bị khống chế hoặc bị đưa sang không gian khác thì chiêu dừng ngay
        if (self.time < h["stunUntil"] or self.time < h["rootUntil"] or h["knockbackUntil"] > 0.0 or h["datDashUntil"] > 0.0
                or ((h["dangDashUntil"] or h["dangRStage"]) and h["dangPrison"] != h.get("prisonId"))):
            self._dang_cancel(h)
            return False
        h["vx"] = h["vy"] = 0.0
        h["animState"] = "skill"
        if h["dangDashUntil"]:
            self._dang_dash_step(h)
        elif h["dangRStage"]:
            self._dang_flurry_step(h, dt)
        return True

    @staticmethod
    def _dang_cancel(h: dict):
        h["dangDashUntil"] = 0.0
        h["dangRStage"] = 0
        h["dangStaggerUntil"] = 0.0
        h["dangPunchUntil"] = 0.0

    # ------------------------------------------------------------------
    # Vanh - Cào Ba Nhát (Q), Ở Yên Đó Nhé (E), Lên Cơn (R)
    # ------------------------------------------------------------------
    def _start_dash(self, h: dict, ang: float, length: float, duration: float):
        dest = {"x": h["x"] + math.cos(ang) * length, "y": h["y"] + math.sin(ang) * length, "radius": h["radius"], "prisonId": h.get("prisonId")}
        self._clamp_to_map(dest)
        h["aimAngle"] = ang
        h["datDashStartX"], h["datDashStartY"] = h["x"], h["y"]
        h["datDashEndX"], h["datDashEndY"] = dest["x"], dest["y"]
        h["datDashStartTime"] = self.time
        h["datDashDuration"] = max(0.05, duration)
        h["datDashUntil"] = self.time + h["datDashDuration"]
        h["animActionUntil"] = h["datDashUntil"] + 0.1

    def _hit_enemies(self, h: dict, inside, dmg: float):
        """Gây sát thương lên mọi tướng và lính địch cùng không gian mà inside(x, y, bán kính) trả về True."""
        for o in self.heroes.values():
            if o["team"] != h["team"] and o["alive"] and o.get("prisonId") == h.get("prisonId") and inside(o["x"], o["y"], o["radius"]):
                self._apply_damage_to_hero(o, dmg, h["id"])
        if not h.get("prisonId"):
            for m in list(self.minions.values()):
                if m["team"] != h["team"] and inside(m["x"], m["y"], m["radius"]):
                    self._hit_minion(m, dmg, h["id"])

    def _vanh_cat_dash(self, h: dict, skill: dict, ang: float, dmg: float, skill_cd: float):
        sx, sy = h["x"], h["y"]
        h["catX"], h["catY"] = sx, sy
        h["catPrison"] = h.get("prisonId")
        h["catMax"] = float(skill.get("window", 4.0))
        h["catUntil"] = self.time + h["catMax"]
        h["catCd"] = skill_cd
        self._start_dash(h, ang, float(skill.get("dash", 280.0)), float(skill.get("dashTime", 0.18)))
        ex, ey = h["datDashEndX"], h["datDashEndY"]
        half = float(skill.get("width", 45.0))
        dx, dy = ex - sx, ey - sy
        len2 = dx * dx + dy * dy

        def on_path(x, y, r):
            t = 0.0 if len2 <= 0 else max(0.0, min(1.0, ((x - sx) * dx + (y - sy) * dy) / len2))
            return dist(sx + dx * t, sy + dy * t, x, y) <= half + r
        self.effects.append({"type": "vanh_dash", "x": sx, "y": sy, "angle": ang, "radius": math.sqrt(len2), "color": "#c2410c", "ttl": 0.35, "maxTtl": 0.35})
        self._hit_enemies(h, on_path, dmg)

    def _vanh_return(self, h: dict):
        if self.time < h["rootUntil"] or h["datDashUntil"] > 0.0 or h["catPrison"] != h.get("prisonId"):
            return
        d = dist(h["x"], h["y"], h["catX"], h["catY"])
        ang = math.atan2(h["catY"] - h["y"], h["catX"] - h["x"])
        self._break_stealth_on_action(h)
        self.effects.append({"type": "vanh_dash", "x": h["x"], "y": h["y"], "angle": ang, "radius": d, "color": "#c2410c", "ttl": 0.35, "maxTtl": 0.35})
        self._start_dash(h, ang, d, max(0.12, min(0.35, d / 1800.0)))
        h["catUntil"] = 0.0
        h["cdE"] = max(h["cdE"], h["catCd"])
        h["lastAttackTime"] = self.time
        h["animState"] = "skill"
        h["attackCombo"] = (h["attackCombo"] + 1) % 2

    def _vanh_tick(self, h: dict):
        """Từng nhát của Cào Ba Nhát; mèo đang đợi (E) cũng cào quanh chỗ nó."""
        if h["frenzyUntil"] and self.time >= h["frenzyUntil"]:
            h["frenzyUntil"] = 0.0  # hết Lên Cơn thì đuối sức
            skill = self.config["heroes"][h["heroId"]]["skills"]["R"]
            now_slow = h["slowFactor"] if self.time < h["slowUntil"] else 0.0
            h["slowFactor"] = max(now_slow, float(skill.get("tiredSlow", 0.2)))
            h["slowUntil"] = max(h["slowUntil"], self.time + float(skill.get("tiredDuration", 1.0)))
        if not h["clawLeft"]:
            return
        if self.time < h["stunUntil"] or h["knockbackUntil"] > 0.0:
            h["clawLeft"] = 0
            return
        if self.time < h["clawNext"]:
            return
        skill = self.config["heroes"][h["heroId"]]["skills"]["Q"]
        n = int(skill.get("hits", 3)) - h["clawLeft"]
        h["clawLeft"] -= 1
        h["clawNext"] += float(skill.get("interval", 0.15))
        rng, half = float(skill.get("range", 200.0)), math.radians(float(skill.get("angle", 100.0))) / 2.0
        hx, hy, ang = h["x"], h["y"], h["aimAngle"]

        def in_fan(x, y, r):
            d = dist(hx, hy, x, y)
            if d > rng + r:
                return False
            diff = abs((math.atan2(y - hy, x - hx) - ang + math.pi) % (2.0 * math.pi) - math.pi)
            return diff <= half + math.asin(min(1.0, r / max(d, r)))
        self.effects.append({"type": "vanh_claw", "x": hx, "y": hy, "angle": ang, "radius": rng, "color": "#c2410c", "ttl": 0.28, "maxTtl": 0.28, "n": n})
        self._hit_enemies(h, in_fan, h["clawDamage"])
        if self.time < h["catUntil"] and h["catPrison"] == h.get("prisonId"):
            cx, cy, cr = h["catX"], h["catY"], float(skill.get("catRadius", 110.0))
            self.effects.append({"type": "vanh_cat_claw", "x": cx, "y": cy, "radius": cr, "color": "#c2410c", "ttl": 0.28, "maxTtl": 0.28, "n": n})
            self._hit_enemies(h, lambda x, y, r: dist(cx, cy, x, y) <= cr + r, h["clawDamage"] * float(skill.get("catRatio", 0.5)))

    # ------------------------------------------------------------------
    # Kai - Đổ Xúc Xắc (Q), Rút Vốn (E), Tất Tay (R)
    # ------------------------------------------------------------------
    def _kai_throw_dice(self, h: dict, skill: dict, inp: dict, ang: float, dmg: float):
        tx, ty = self._ma_aim_point(h, inp, ang, float(skill.get("range", 450.0)))
        d = max(1.0, dist(h["x"], h["y"], tx, ty))
        speed = float(skill.get("speed", 760.0))
        self.projectiles.append({
            "ownerId": h["id"], "team": h["team"], "prisonId": h.get("prisonId"), "x": h["x"], "y": h["y"],
            "vx": (tx - h["x"]) / d * speed, "vy": (ty - h["y"]) / d * speed, "radius": 14, "damage": dmg, "rangeLeft": d,
            "color": "#b91c1c", "shape": "kai_dice", "angle": round(ang, 3), "isSkill": True, "kind": "kai_dice", "tx": tx, "ty": ty,
        })

    def _kai_dice_land(self, p: dict):
        """Xúc xắc dừng: lộ mặt một nhịp ngắn rồi mới nổ, để địch kịp né."""
        skill = self.config["heroes"][self.heroes[p["ownerId"]]["heroId"]]["skills"]["Q"]
        face = random.randint(1, 6)
        delay, rad = float(skill.get("delay", 0.3)), float(skill.get("radius", 100.0))
        self.effects.append({"type": "kai_dice_land", "x": p["tx"], "y": p["ty"], "radius": rad, "color": "#b45309", "ttl": delay, "maxTtl": delay, "n": face})
        self.delayed_strikes.append({"triggerAt": self.time + delay, "ownerId": p["ownerId"], "team": p["team"], "prisonId": p.get("prisonId"),
                                     "x": p["tx"], "y": p["ty"], "radius": rad, "damage": p["damage"], "kind": "kai_dice", "face": face})

    def _kai_dice_burst(self, s: dict):
        skill = self.config["heroes"][self.heroes[s["ownerId"]]["heroId"]]["skills"]["Q"]
        x, y, rad, face = s["x"], s["y"], s["radius"], s["face"]
        dmg = s["damage"] * (1.0 + (float(skill.get("jackpotBonus", 0.5)) if face == 6 else 0.0))
        self.effects.append({"type": "kai_dice_burst", "x": x, "y": y, "radius": rad, "color": "#b45309", "ttl": 0.45, "maxTtl": 0.45, "n": face})
        for o in self.heroes.values():
            if o["team"] == s["team"] or not o["alive"] or o.get("prisonId") != s.get("prisonId") or dist(x, y, o["x"], o["y"]) > rad + o["radius"]:
                continue
            self._apply_damage_to_hero(o, dmg, s["ownerId"])
            if self._cc_immune(o):
                continue
            if face == 6:
                o["stunUntil"] = max(o["stunUntil"], self.time + float(skill.get("stun", 0.8)))
            elif face >= 4:
                o["slowFactor"] = max(o["slowFactor"] if self.time < o["slowUntil"] else 0.0, float(skill.get("slow", 0.35)))
                o["slowUntil"] = max(o["slowUntil"], self.time + float(skill.get("slowDuration", 1.5)))
        if not s.get("prisonId"):
            for m in list(self.minions.values()):
                if m["team"] != s["team"] and dist(x, y, m["x"], m["y"]) <= rad + m["radius"]:
                    self._hit_minion(m, dmg, s["ownerId"])

    def _kai_settle_bets(self, dead: dict):
        """Mục tiêu Tất Tay vừa chết: thắng cược, bất kể ai hay thứ gì hạ."""
        for k in self.heroes.values():
            if k["betTarget"] != dead["id"]:
                continue
            skill = self.config["heroes"][k["heroId"]]["skills"]["R"]
            k["betTarget"] = None
            k["betUntil"] = 0.0
            k["cdQ"] = k["cdE"] = 0.0
            if k["alive"]:
                k["betWinUntil"] = self.time + float(skill.get("winDuration", 5.0))
                self.effects.append({"type": "kai_win", "x": k["x"], "y": k["y"], "radius": 60, "color": "#b45309", "ttl": 0.8, "maxTtl": 0.8})

    def _kai_lose_bet(self, k: dict):
        skill = self.config["heroes"][k["heroId"]]["skills"]["R"]
        k["betTarget"] = None
        k["betUntil"] = 0.0
        k["cdR"] += float(skill.get("losePenalty", 6.0))
        if k["alive"]:
            self.effects.append({"type": "kai_lose", "x": k["x"], "y": k["y"], "radius": 40, "color": "#64748b", "ttl": 0.8, "maxTtl": 0.8})

    def _bet_weakness(self, h: dict) -> float:
        """Phần sát thương tướng này bị giảm vì đang bị Tất Tay (nhiều ván thì lấy ván mạnh nhất)."""
        return max([k["betWeaken"] for k in self.heroes.values() if k["betTarget"] == h["id"]], default=0.0)

    def _bet_on(self, target: dict) -> float:
        """Số giây còn lại của ván Tất Tay đặt lên tướng này (0 = không có)."""
        return round(max([k["betUntil"] - self.time for k in self.heroes.values() if k["betTarget"] == target["id"]] + [0.0]), 2)

    def _dat_launch_balls(self, h: dict):
        """R thức 3: chọc ra 5 viên bi xòe đều góc phủ vùng tứ giác. Mỗi địch chỉ dính 1 lần/chiêu."""
        ang = h["cueQuadAngle"]
        length = h["cueQuadLength"]
        spread = math.atan2(h["cueQuadFarWidth"] * 0.8, length)  # góc lệch của 2 viên ngoài cùng
        speed = h["cueQuadSpeed"]
        ball_r = h["cueQuadBallRadius"]
        hit_ids = []
        for i in range(5):
            b = ang + (i - 2) / 2.0 * spread
            sx = h["cueQuadX"] + math.cos(b) * 20.0
            sy = h["cueQuadY"] + math.sin(b) * 20.0
            self.projectiles.append({
                "ownerId": h["id"], "team": h["team"], "prisonId": h.get("prisonId"),
                "x": sx, "y": sy, "vx": math.cos(b) * speed, "vy": math.sin(b) * speed,
                "radius": ball_r, "damage": h["cueQuadDamage"], "rangeLeft": length - 20.0,
                "color": "#f8fafc", "shape": "billiard_ball", "angle": round(b, 3),
                "isSkill": True, "kind": "cue_ball", "hitIds": hit_ids,
            })
        h["cueThrustUntil"] = self.time + 0.3
        self.effects.append({"type": "cue_shot", "x": h["cueQuadX"], "y": h["cueQuadY"], "angle": ang,
                             "radius": 95, "color": "#3b2414", "ttl": 0.3})

    def step(self, dt: float):
        # Ghi lại số thứ tự input mà tick này dùng (client cần để đối chiếu prediction)
        for pid, inp in self.inputs.items():
            seq = inp.get("seq")
            if isinstance(seq, int):
                self.input_acks[pid] = seq
        self._step(dt)
        # Phím một lần đã được xử lý trong tick này -> xoá để không bấm lặp
        for inp in self.inputs.values():
            for k in self.ONE_SHOT_KEYS:
                if inp.get(k):
                    inp[k] = False

    def _tick_cooldowns(self, h: dict, dt: float):
        """Giảm hồi chiêu, kể cả khi đang chết chờ hồi sinh."""
        for k in ("cdQ", "cdE", "cdR", "cdFlash"):
            h[k] = max(0.0, h[k] - dt)
        # Chiêu nhiều đoạn chỉ hồi khi hết thời gian nối chiêu; chết thì không nối được nữa nên hồi luôn
        if h["cueFormNext"] and (not h["alive"] or self.time >= h["cueFormUntil"]):
            # R của Đạt Trịnh
            h["cueFormNext"] = 0
            h["cdR"] = max(h["cdR"], h["cueFormCd"])
        if h["windUntil"] and (not h["alive"] or self.time >= h["windUntil"]):
            # E của Bách: giữ gió mà chưa lướt
            h["windUntil"] = 0.0
            h["windPrepUntil"] = 0.0
            h["cdE"] = max(h["cdE"], h["windCd"])
        if h["catUntil"] and (not h["alive"] or self.time >= h["catUntil"]):
            # E của Vanh: hết giờ (hoặc chết) thì mèo tự chạy về, không quay lại được nữa
            h["catUntil"] = 0.0
            h["cdE"] = max(h["cdE"], h["catCd"])
        if h["betTarget"] and self.time >= h["betUntil"]:
            self._kai_lose_bet(h)

    def _step(self, dt: float):
        if self.winner:
            return
        self.time += dt

        # Cập nhật hiệu ứng hình ảnh
        self.effects = [e for e in self.effects if e["ttl"] > dt]
        for e in self.effects:
            # Giữ thời gian sống gốc: thiếu maxTtl thì client tưởng mỗi snapshot là một hiệu ứng mới và vẽ chồng
            e.setdefault("maxTtl", e["ttl"])
            e["ttl"] -= dt
            if e.get("type") == "healing_aura":
                owner = self.heroes.get(e.get("ownerId"))
                if owner:
                    e["x"], e["y"] = owner["x"], owner["y"]

        for caster in self.heroes.values():
            if caster["heroId"] != "minh" or not caster["alive"] or self.time >= caster["minhAuraUntil"]:
                continue
            if self.time >= caster["minhAuraNextHeal"]:
                caster["minhAuraNextHeal"] += 1.0
                for ally in self.heroes.values():
                    if (ally["team"] == caster["team"] and ally["alive"] and
                            ally.get("prisonId") == caster.get("prisonId") and
                            dist(caster["x"], caster["y"], ally["x"], ally["y"]) <= caster["minhAuraRadius"] + ally["radius"]):
                        old_hp = ally["hp"]
                        ally["hp"] = min(ally["maxHp"], ally["hp"] + caster["minhAuraHeal"])
                        if ally["id"] not in caster["minhAuraShieldedIds"]:
                            if self.time >= ally["shieldUntil"]:
                                ally["shield"] = 0.0
                            ally["shield"] += caster["minhAuraFirstShield"]
                            ally["shieldUntil"] = max(ally["shieldUntil"], caster["minhAuraUntil"])
                            caster["minhAuraShieldedIds"].append(ally["id"])
                            self.effects.append({
                                "type": "shield",
                                "x": ally["x"],
                                "y": ally["y"],
                                "radius": ally["radius"] + 10.0,
                                "color": "#86efac",
                                "ttl": 0.35,
                            })
                        if ally["hp"] > old_hp:
                            self.effects.append({
                                "type": "heal_pulse",
                                "x": ally["x"],
                                "y": ally["y"],
                                "radius": ally["radius"] + 13.0,
                                "color": "#86efac",
                                "ttl": 0.55,
                            })

        # Kích hoạt đòn rơi trễ (Mũi Tên Indra sau 1.5s)
        pending_strikes = []
        self._ma_update_rain()
        for s in self.delayed_strikes:
            if self.time >= s["triggerAt"] and s.get("kind") == "ma_root":
                self._ma_root_burst(s)
                continue
            if self.time >= s["triggerAt"] and s.get("kind") == "kai_dice":
                self._kai_dice_burst(s)
                continue
            if self.time >= s["triggerAt"]:
                tx, ty, rad, indra_dmg = s["x"], s["y"], s["radius"], s["damage"]
                self.effects.append({"type": "indra", "x": tx, "y": ty, "radius": rad, "color": "#a855f7", "ttl": 0.55, "maxTtl": 0.55})
                for other in self.heroes.values():
                    if other["team"] != s["team"] and other["alive"] and dist(tx, ty, other["x"], other["y"]) <= rad + other["radius"]:
                        self._apply_damage_to_hero(other, indra_dmg, s["ownerId"])
                        self._apply_amaterasu(other, s["ownerId"])
                for m in list(self.minions.values()):
                    if m["team"] != s["team"] and dist(tx, ty, m["x"], m["y"]) <= rad + m["radius"]:
                        self._hit_minion(m, indra_dmg, s["ownerId"])
                for st_id, st in self.structures.items():
                    if st["team"] != s["team"] and dist(tx, ty, st["x"], st["y"]) <= rad + st["radius"]:
                        self.damage_structure(st_id, indra_dmg * 0.45, s["team"])
            else:
                pending_strikes.append(s)
        self.delayed_strikes = pending_strikes

        # EXP thụ động: mọi tướng tự nhận một ít EXP theo chu kỳ
        pcfg = self.config.get("passiveExp", {})
        p_int = float(pcfg.get("interval", 0))
        if p_int > 0 and self.time >= self._next_passive_exp:
            self._next_passive_exp += p_int
            for ph in self.heroes.values():
                self.grant_exp(ph["id"], int(pcfg.get("amount", 0)))

        # Sinh lính theo đợt
        if self.time >= self._next_wave_time:
            self._spawn_minion_wave()
            self._next_wave_time = self.time + self.map_cfg["minionWaveInterval"]

        # Kiểm tra các Nhà Tù Không Gian đang hoạt động (hết 10s hoặc 1 người bị hạ -> trả về map chính)
        for pid in list(self.prisons.keys()):
            pr = self.prisons[pid]
            c_hero = self.heroes.get(pr["casterId"])
            t_hero = self.heroes.get(pr["targetId"])
            if self.time >= pr["endAt"] or not c_hero or not t_hero or not c_hero["alive"] or not t_hero["alive"]:
                self._release_prison(pid)

        # Cập nhật Tướng
        for hid, h in self.heroes.items():
            h["freeMove"] = False
            self._tick_cooldowns(h, dt)
            if not h["alive"]:
                h["respawnTimer"] -= dt
                if h["respawnTimer"] <= 0:
                    h["alive"] = True
                    h["hp"] = h["maxHp"]
                    h["mana"] = h["maxMana"]
                    h["stunUntil"] = 0.0
                    h["stealthUntil"] = 0.0
                    h["stealthActionSafeUntil"] = 0.0
                    h["dodgeUntil"] = 0.0
                    h["qPendingCd"] = False
                    h["counterTarget"] = None
                    h["chidoriChargeUntil"] = 0.0
                    h["chidoriDashUntil"] = 0.0
                    h["shRideUntil"] = 0.0
                    h["shSpinUntil"] = 0.0
                    h["rChargeUntil"] = 0.0
                    h["benchChargeUntil"] = 0.0
                    h["benchBuffUntil"] = 0.0
                    h["knockbackUntil"] = 0.0
                    h["susanooUntil"] = 0.0
                    h["indraReady"] = False
                    h["amaterasuUntil"] = 0.0
                    h["batonUntil"] = 0.0
                    h["chainChargeUntil"] = 0.0
                    h["chainThrowUntil"] = 0.0
                    h["chainDashUntil"] = 0.0
                    h["minhJumpUntil"] = 0.0
                    h["prisonId"] = None
                    h["shield"] = 0.0
                    h["rage"] = 0.0
                    h["bloodUntil"] = 0.0
                    h["tauntUntil"] = 0.0
                    h["clawLeft"] = 0
                    h["frenzyUntil"] = 0.0
                    h["tripleUntil"] = 0.0
                    h["betWinUntil"] = 0.0
                    h["datDashUntil"] = 0.0
                    self._dang_cancel(h)
                    f = self.config["fountains"][h["team"]]
                    h["x"] = float(f["x"])
                    h["y"] = float(f["y"])
                continue

            h["mana"] = min(h["maxMana"], h["mana"] + 8.0 * dt)
            h["atkTimer"] = max(0.0, h["atkTimer"] - dt)

            self._tick_rage(h, dt)
            self._vanh_tick(h)

            if h["qPendingCd"]:
                q_sk = self.config["heroes"][h["heroId"]]["skills"]["Q"]
                q_cd = max(float(q_sk["cooldown"]) * 0.65, float(q_sk["cooldown"]) - 0.4 * max(0, h["skillLevels"]["Q"] - 1))
                if h["counterTarget"] is None and self.time >= h["dodgeUntil"]:
                    h["qPendingCd"] = False
                    h["cdQ"] = q_cd
                elif h["counterTarget"] is not None and self.time >= h["counterUntil"]:
                    h["qPendingCd"] = False
                    h["counterTarget"] = None
                    h["cdQ"] = q_cd

            if h["eightBallUntil"] and self.time >= h["eightBallUntil"]:
                h["eightBallUntil"] = 0.0
            if h["kunaiCharges"] and self.time >= h["kunaiUntil"]:
                h["kunaiCharges"] = 0
            if h["cueQuadLaunchAt"] and self.time >= h["cueQuadLaunchAt"]:
                h["cueQuadLaunchAt"] = 0.0
                if h["alive"]:
                    self._dat_launch_balls(h)

            if h["indraReady"] and self.time >= h["susanooUntil"]:
                r_sk = self.config["heroes"][h["heroId"]]["skills"]["R"]
                r_cd = max(float(r_sk["cooldown"]) * 0.65, float(r_sk["cooldown"]) - 2.0 * max(0, h["skillLevels"]["R"] - 1))
                h["indraReady"] = False
                h["cdR"] = r_cd

            if self.time < h["amaterasuUntil"]:
                h["amaterasuTickTimer"] += dt
                if h["amaterasuTickTimer"] >= 0.5:
                    h["amaterasuTickTimer"] -= 0.5
                    src = self.heroes.get(h["amaterasuSource"])
                    src_lv = src["level"] if src else 1
                    r_sk = self.config["heroes"].get(src["heroId"] if src else "kien", {}).get("skills", {}).get("R", {})
                    dot_dmg = (float(r_sk.get("amaterasuDps", 24.0)) + src_lv * float(r_sk.get("amaterasuDpsPerLevel", 3.0))) * 0.5
                    self._apply_damage_to_hero(h, dot_dmg, h["amaterasuSource"])
                    self.effects.append({"type": "amaterasu", "x": h["x"], "y": h["y"], "radius": h["radius"] + 10, "color": "#09090b", "ttl": 0.25})
                    if not h["alive"]:
                        continue
                if self.time < h["amaterasuSpreadUntil"]:
                    for other in self.heroes.values():
                        if other["id"] != h["id"] and other["team"] == h["team"] and other["alive"] and dist(h["x"], h["y"], other["x"], other["y"]) <= 115.0:
                            if self.time >= other["amaterasuUntil"]:
                                other["amaterasuUntil"] = self.time + 4.0
                                other["amaterasuSource"] = h["amaterasuSource"]
                                other["amaterasuSpreadUntil"] = h["amaterasuSpreadUntil"]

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

            inp = self._taunt_input(h, self.inputs.get(hid, {}))
            if h["minhJumpUntil"] > 0.0:
                duration = max(0.05, h["minhJumpDuration"])
                progress = min(1.0, max(0.0, (self.time - h["minhJumpStartTime"]) / duration))
                h["x"] = h["minhJumpStartX"] + (h["minhJumpEndX"] - h["minhJumpStartX"]) * progress
                h["y"] = h["minhJumpStartY"] + (h["minhJumpEndY"] - h["minhJumpStartY"]) * progress
                self._clamp_to_map(h)
                h["vx"] = 0.0
                h["vy"] = 0.0
                h["animState"] = "skill"
                if progress >= 1.0:
                    h["minhJumpUntil"] = 0.0
                    h["animState"] = "idle"
                    h["animActionUntil"] = self.time
                    radius = h["minhJumpLandingRadius"]
                    self.effects.append({
                        "type": "minh_landing",
                        "x": h["x"],
                        "y": h["y"],
                        "radius": radius,
                        "color": "#4ade80",
                        "ttl": 0.75,
                        "maxTtl": 0.75,
                    })
                    for ally in self.heroes.values():
                        if (ally["team"] == h["team"] and ally["alive"] and
                                ally.get("prisonId") == h.get("prisonId") and
                                dist(h["x"], h["y"], ally["x"], ally["y"]) <= radius + ally["radius"]):
                            ally["hp"] = min(ally["maxHp"], ally["hp"] + h["minhJumpLandingHeal"])
                            stealth_end = self.time + h["minhJumpStealthDuration"]
                            ally["stealthUntil"] = max(ally["stealthUntil"], stealth_end)
                            ally["stealthActionSafeUntil"] = max(ally.get("stealthActionSafeUntil", 0.0), stealth_end)
                            self.effects.append({
                                "type": "heal_pulse",
                                "x": ally["x"],
                                "y": ally["y"],
                                "radius": ally["radius"] + 18.0,
                                "color": "#86efac",
                                "ttl": 0.7,
                            })
                continue
            if self._dang_motion(h, dt):
                continue
            # Dũng chiêu E: hết 0.3s tụ lực -> đứng yên 0.3s ném xích theo hướng lúc thi triển
            if h["chainChargeUntil"] > 0.0 and self.time >= h["chainChargeUntil"]:
                h["chainChargeUntil"] = 0.0
                ang = h["chainAngle"]
                fly_t = max(0.1, h["chainFlyTime"])
                h["chainThrowUntil"] = self.time + fly_t
                h["animState"] = "skill"
                h["animActionUntil"] = max(h["animActionUntil"], self.time + fly_t)
                speed = h["chainRange"] / fly_t
                sx = h["x"] + math.cos(ang) * (h["radius"] + 6)
                sy = h["y"] + math.sin(ang) * (h["radius"] + 6)
                self.projectiles.append({
                    "ownerId": h["id"],
                    "team": h["team"],
                    "prisonId": h.get("prisonId"),
                    "ox": h["x"],
                    "oy": h["y"],
                    "x": sx,
                    "y": sy,
                    "vx": math.cos(ang) * speed,
                    "vy": math.sin(ang) * speed,
                    "radius": h["chainRadius"],
                    "damage": h["chainDamage"],
                    "rangeLeft": h["chainRange"],
                    "color": "#94a3b8",
                    "shape": "chain",
                    "angle": round(ang, 3),
                    "isSkill": True,
                    "kind": "chain",
                    "stun": h["chainStun"],
                    "dashTime": h["chainDashTime"],
                })

            # Đạt Trịnh R thức 2: lướt theo cú chọc gậy
            if h["datDashUntil"] > 0.0:
                dur = max(0.05, h["datDashDuration"])
                t_dd = min(1.0, max(0.0, (self.time - h["datDashStartTime"]) / dur))
                h["x"] = h["datDashStartX"] + (h["datDashEndX"] - h["datDashStartX"]) * t_dd
                h["y"] = h["datDashStartY"] + (h["datDashEndY"] - h["datDashStartY"]) * t_dd
                self._clamp_to_map(h)
                h["vx"] = 0.0
                h["vy"] = 0.0
                if t_dd >= 1.0:
                    h["datDashUntil"] = 0.0
                continue

            # Đang lao tới địch sau khi xích trúng (0.5s)
            if h["chainDashUntil"] > 0.0:
                dur = max(0.05, h["chainDashDuration"])
                t_cd = min(1.0, max(0.0, (self.time - h["chainDashStartTime"]) / dur))
                h["x"] = h["chainDashStartX"] + (h["chainDashEndX"] - h["chainDashStartX"]) * t_cd
                h["y"] = h["chainDashStartY"] + (h["chainDashEndY"] - h["chainDashStartY"]) * t_cd
                self._clamp_to_map(h)
                h["vx"] = 0.0
                h["vy"] = 0.0
                if t_cd >= 1.0:
                    h["chainDashUntil"] = 0.0
                continue

            if h["chidoriChargeUntil"] > 0.0 and self.time >= h["chidoriChargeUntil"]:
                h["chidoriChargeUntil"] = 0.0
                h["chidoriDashUntil"] = self.time + 0.24
                ang = float(inp.get("aimAngle", h["chidoriAngle"]))
                h["aimAngle"] = ang
                sx, sy = h["x"], h["y"]
                h["x"] += math.cos(ang) * h["chidoriRange"]
                h["y"] += math.sin(ang) * h["chidoriRange"]
                self._clamp_to_map(h)
                ex, ey = h["x"], h["y"]
                seg_dx, seg_dy = ex - sx, ey - sy
                seg_len2 = seg_dx * seg_dx + seg_dy * seg_dy
                c_dmg = h["chidoriDamage"]
                for other in self.heroes.values():
                    if other["team"] != h["team"] and other["alive"]:
                        t_proj = 0.0 if seg_len2 <= 0 else max(0.0, min(1.0, ((other["x"] - sx) * seg_dx + (other["y"] - sy) * seg_dy) / seg_len2))
                        cx, cy = sx + seg_dx * t_proj, sy + seg_dy * t_proj
                        if dist(cx, cy, other["x"], other["y"]) <= 68 + other["radius"]:
                            self._apply_damage_to_hero(other, c_dmg, h["id"])
                            self._apply_amaterasu(other, h["id"])
                            if self.time < other["susanooMarkUntil"] and not self._cc_immune(other):
                                other["stunUntil"] = max(other["stunUntil"], self.time + 1.0)
                for m in list(self.minions.values()):
                    if m["team"] != h["team"]:
                        t_proj = 0.0 if seg_len2 <= 0 else max(0.0, min(1.0, ((m["x"] - sx) * seg_dx + (m["y"] - sy) * seg_dy) / seg_len2))
                        cx, cy = sx + seg_dx * t_proj, sy + seg_dy * t_proj
                        if dist(cx, cy, m["x"], m["y"]) <= 68 + m["radius"]:
                            self._hit_minion(m, c_dmg, h["id"])
                h["hp"] = min(h["maxHp"], h["hp"] + h["chidoriHeal"])
                h["mana"] = min(h["maxMana"], h["mana"] + 20.0)

            # Đang bay trên không do chiêu R (Ôm Ném) của The Anh (0.5s)
            if h["knockbackUntil"] > 0.0:
                dur = max(0.05, h["knockbackDuration"])
                t_kb = min(1.0, max(0.0, (self.time - h["knockbackStartTime"]) / dur))
                h["x"] = h["knockbackStartX"] + (h["knockbackEndX"] - h["knockbackStartX"]) * t_kb
                h["y"] = h["knockbackStartY"] + (h["knockbackEndY"] - h["knockbackStartY"]) * t_kb
                self._clamp_to_map(h)
                h["vx"] = 0.0
                h["vy"] = 0.0
                if t_kb >= 1.0:
                    h["knockbackUntil"] = 0.0
                    self.effects.append({"type": "explosion", "x": h["x"], "y": h["y"], "radius": 68, "color": "#f97316", "ttl": 0.35})
                    h["stunUntil"] = max(h["stunUntil"], self.time + h["knockbackStun"])
                    self._apply_damage_to_hero(h, h["knockbackDamage"], h["knockbackAttacker"])
                continue

            # Hoàn tất tụ lực chiêu R của The Anh (Ôm Ném sau 1.0s -> bay tới con trỏ trong 0.5s)
            if h["rChargeUntil"] > 0.0 and self.time >= h["rChargeUntil"]:
                h["rChargeUntil"] = 0.0
                ang = float(inp.get("aimAngle", h["aimAngle"]))
                h["aimAngle"] = ang
                rad = h["rChargeRadius"]
                throw_d = h["rChargeThrowDist"]
                if "aimX" in inp and "aimY" in inp:
                    aim_x = float(inp["aimX"])
                    aim_y = float(inp["aimY"])
                    d_aim = dist(h["x"], h["y"], aim_x, aim_y)
                    if d_aim > throw_d and d_aim > 0:
                        tx = h["x"] + ((aim_x - h["x"]) / d_aim) * throw_d
                        ty = h["y"] + ((aim_y - h["y"]) / d_aim) * throw_d
                    elif d_aim > 0:
                        tx, ty = aim_x, aim_y
                    else:
                        tx = h["x"] + math.cos(ang) * throw_d
                        ty = h["y"] + math.sin(ang) * throw_d
                else:
                    tx = h["x"] + math.cos(ang) * throw_d
                    ty = h["y"] + math.sin(ang) * throw_d
                r_dmg = h["rChargeDamage"]
                r_stun = h["rChargeStun"]
                self.effects.append({"type": "explosion", "x": h["x"], "y": h["y"], "radius": rad, "color": "#f97316", "ttl": 0.45})
                for other in self.heroes.values():
                    if other["team"] != h["team"] and other["alive"] and dist(h["x"], h["y"], other["x"], other["y"]) <= rad + other["radius"]:
                        if self._cc_immune(other):  # Thế Anh địch cũng đang tụ lực: trúng sát thương nhưng không bị ném
                            self._apply_damage_to_hero(other, r_dmg, h["id"])
                            continue
                        other["chidoriChargeUntil"] = 0.0
                        other["shRideUntil"] = 0.0
                        other["knockbackStartX"] = other["x"]
                        other["knockbackStartY"] = other["y"]
                        other["knockbackEndX"] = tx
                        other["knockbackEndY"] = ty
                        other["knockbackStartTime"] = self.time
                        other["knockbackDuration"] = 0.7
                        other["knockbackUntil"] = self.time + 0.7
                        other["knockbackDamage"] = r_dmg
                        other["knockbackStun"] = r_stun
                        other["knockbackAttacker"] = h["id"]
                for m in list(self.minions.values()):
                    if m["team"] != h["team"] and dist(h["x"], h["y"], m["x"], m["y"]) <= rad + m["radius"]:
                        m["x"], m["y"] = tx, ty
                        self._hit_minion(m, r_dmg, h["id"])

            # The Anh chiêu Q: nằm ghế bench đẩy ngực 1.5s -> giáp ảo + hóa to 1.5x + tỏa vòng tròn 0.5s/lần trong 4s
            if h["benchChargeUntil"] > 0.0 and self.time >= h["benchChargeUntil"]:
                h["benchChargeUntil"] = 0.0
                dur = h["benchDuration"]
                h["benchBuffUntil"] = self.time + dur
                h["benchNextPulse"] = self.time
                h["shield"] = max(h["shield"], h["benchShield"])
                h["shieldUntil"] = max(h["shieldUntil"], h["benchBuffUntil"])
                self.effects.append({"type": "shield", "x": h["x"], "y": h["y"], "radius": 62, "color": "#f97316", "ttl": 0.42})

            if self.time < h["benchBuffUntil"] and self.time >= h["benchNextPulse"]:
                h["benchNextPulse"] += max(0.2, h["benchPulseInterval"])
                p_rad = h["benchPulseRadius"]
                p_dmg = h["benchPulseDamage"]
                p_slow = h["benchSlow"]
                p_slow_dur = h["benchSlowDuration"]
                self.effects.append({
                    "type": "bench_pulse",
                    "x": h["x"],
                    "y": h["y"],
                    "radius": p_rad,
                    "color": "#f97316",
                    "ttl": 0.42,
                    "maxTtl": 0.42,
                })
                for other in self.heroes.values():
                    if (other["team"] != h["team"] and other["alive"] and
                            other.get("prisonId") == h.get("prisonId") and
                            dist(h["x"], h["y"], other["x"], other["y"]) <= p_rad + other["radius"]):
                        self._apply_damage_to_hero(other, p_dmg, h["id"])
                        if not self._cc_immune(other):
                            other["slowFactor"] = max(other["slowFactor"] if self.time < other["slowUntil"] else 0.0, p_slow)
                            other["slowUntil"] = max(other["slowUntil"], self.time + p_slow_dur)
                for m in list(self.minions.values()):
                    if m["team"] != h["team"] and dist(h["x"], h["y"], m["x"], m["y"]) <= p_rad + m["radius"]:
                        self._hit_minion(m, p_dmg, h["id"])

            # Xe SH 2022 125i: va chạm tướng địch hoặc hết 3s -> xoay 1 vòng đáp đất làm choáng 0.3s
            if h["shRideUntil"] > 0.0:
                collided = any(
                    other["team"] != h["team"] and other["alive"] and dist(h["x"], h["y"], other["x"], other["y"]) <= h["radius"] + other["radius"] + 16.0
                    for other in self.heroes.values()
                )
                if collided or self.time >= h["shRideUntil"]:
                    h["shRideUntil"] = 0.0
                    h["speedBoostUntil"] = 0.0
                    h["shSpinUntil"] = self.time + 0.45
                    h["animState"] = "skill"
                    h["animActionUntil"] = self.time + 0.45
                    s_rad = h["shRadius"]
                    self.effects.append({"type": "explosion", "x": h["x"], "y": h["y"], "radius": s_rad, "color": "#be123c", "ttl": 0.38})
                    for other in self.heroes.values():
                        if other["team"] != h["team"] and other["alive"] and dist(h["x"], h["y"], other["x"], other["y"]) <= s_rad + other["radius"]:
                            self._apply_damage_to_hero(other, h["shDamage"], h["id"])
                            if not self._cc_immune(other):
                                other["stunUntil"] = max(other["stunUntil"], self.time + h["shStun"])
                    for m in list(self.minions.values()):
                        if m["team"] != h["team"] and dist(h["x"], h["y"], m["x"], m["y"]) <= s_rad + m["radius"]:
                            self._hit_minion(m, h["shDamage"], h["id"])

            if self.time < h["stunUntil"]:
                h["chidoriChargeUntil"] = 0.0
                h["rChargeUntil"] = 0.0
                h["benchChargeUntil"] = 0.0
                h["chainThrowUntil"] = 0.0
                h["vx"] = 0.0
                h["vy"] = 0.0
                if self.time >= h["animActionUntil"]:
                    h["animState"] = "idle"
                continue

            h["aimAngle"] = float(inp.get("aimAngle", h["aimAngle"]))
            if (self.time < h["chidoriChargeUntil"] or self.time < h["rChargeUntil"]
                    or self.time < h["benchChargeUntil"] or self.time < h["chainThrowUntil"]):
                h["vx"] = 0.0
                h["vy"] = 0.0
                h["animState"] = "skill"
                continue

            h["freeMove"] = True
            dx = (1.0 if inp.get("right") else 0.0) - (1.0 if inp.get("left") else 0.0)
            dy = (1.0 if inp.get("down") else 0.0) - (1.0 if inp.get("up") else 0.0)
            if "forcedWalk" in inp:
                h["freeMove"] = False
                dx, dy = inp["forcedWalk"]
            if self.time < h["rootUntil"] or self.time < h["maZoneUntil"]:
                # Minh Anh Q (bị khóa) / Minh Anh R (đứng im cưỡi dê): bị dung dịch trắng khóa chặt -> không di chuyển được
                dx = dy = 0.0
            if dx != 0.0 or dy != 0.0:
                mag = math.hypot(dx, dy)
                dx /= mag
                dy /= mag
                slow = h["slowFactor"] if self.time < h["slowUntil"] else 0.0
                boost = h["speedBoostFactor"] if self.time < h["speedBoostUntil"] else 0.0
                spd = h["speed"] * max(0.2, 1.0 - slow + boost)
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

            if inp.get("flash"):
                self._cast_skill(h, "flash", inp)
            if inp.get("skillQ"):
                self._cast_skill(h, "Q", inp)
            if inp.get("skillE"):
                self._cast_skill(h, "E", inp)
            if inp.get("skillR"):
                self._cast_skill(h, "R", inp)

            if inp.get("attack") and h["atkTimer"] <= 0.0:
                is_baton = self.time < h["batonUntil"]
                atk_spd_mult = (1.0 + float(h.get("batonAttackSpeedBoost", 0.25))) if is_baton else 1.0
                if self.time < h["bloodUntil"]:
                    atk_spd_mult += float((self._hot_blood(h) or {}).get("attackSpeed", 0.2))
                if self.time < h["frenzyUntil"]:  # Vanh: Lên Cơn
                    atk_spd_mult += float(self.config["heroes"][h["heroId"]]["skills"]["R"].get("attackSpeed", 0.4))
                if self.time < h["betWinUntil"]:  # Kai: thắng Tất Tay
                    atk_spd_mult += float(self.config["heroes"][h["heroId"]]["skills"]["R"].get("winAttackSpeed", 0.4))
                h["atkTimer"] = h["attackCooldown"] / atk_spd_mult
                h["lastAttackTime"] = self.time
                self._break_stealth_on_action(h)
                h["animState"] = "attack"
                h["animActionUntil"] = self.time + 0.24
                h["attackCombo"] = (h["attackCombo"] + 1) % 2
                ang = h["aimAngle"]
                tpl = self.config["heroes"][h["heroId"]]

                # Dũng chiêu Q: đang cầm gậy trắng công an -> vung gậy hình quạt phía trước, tăng tốc đánh, hút máu & làm chậm
                if is_baton:
                    b_rng = h["batonRange"]
                    b_dmg = h["damage"] * 1.15
                    total_dealt = 0.0
                    self.effects.append({
                        "type": "baton_fan",
                        "x": h["x"],
                        "y": h["y"],
                        "angle": ang,
                        "radius": b_rng,
                        "color": "#f8fafc",
                        "ttl": 0.24,
                    })
                    for other in self.heroes.values():
                        if other["team"] != h["team"] and other["alive"] and other.get("prisonId") == h.get("prisonId"):
                            d = dist(h["x"], h["y"], other["x"], other["y"])
                            if d <= b_rng + other["radius"]:
                                ang_to = math.atan2(other["y"] - h["y"], other["x"] - h["x"])
                                diff = abs((ang_to - ang + math.pi) % (2.0 * math.pi) - math.pi)
                                if diff <= 1.32:
                                    self._apply_damage_to_hero(other, b_dmg, h["id"], is_basic=True)
                                    if not self._cc_immune(other):
                                        other["slowFactor"] = max(other["slowFactor"], h["batonSlow"])
                                        other["slowUntil"] = max(other["slowUntil"], self.time + h["batonSlowDuration"])
                                    total_dealt += b_dmg
                    if not h.get("prisonId"):
                        for m in list(self.minions.values()):
                            if m["team"] != h["team"] and m["hp"] > 0:
                                d = dist(h["x"], h["y"], m["x"], m["y"])
                                if d <= b_rng + m["radius"]:
                                    ang_to = math.atan2(m["y"] - h["y"], m["x"] - h["x"])
                                    diff = abs((ang_to - ang + math.pi) % (2.0 * math.pi) - math.pi)
                                    if diff <= 1.32:
                                        self._hit_minion(m, b_dmg, h["id"])
                                        total_dealt += b_dmg
                    if total_dealt > 0:
                        heal = total_dealt * h["batonLifesteal"]
                        h["hp"] = min(h["maxHp"], h["hp"] + heal)
                elif h["kunaiCharges"] > 0 and self.time < h["kunaiUntil"]:
                    self._bach_throw_kunai(h, ang)
                else:
                    atk_color = "#a855f7" if (tpl.get("attackShape") == "slash_arc" and self.time < h["susanooUntil"]) else tpl.get("attackColor", "#f8fafc")
                    shots, ratio = (ang,), 1.0
                    if self.time < h["tripleUntil"]:  # Kai: đòn đầu tiên sau Rút Vốn ném ba xu cùng lúc
                        h["tripleUntil"] = 0.0
                        e_skill = tpl["skills"]["E"]
                        ratio = float(e_skill.get("chipRatio", 0.6))
                        spread = float(e_skill.get("chipSpread", 0.12))
                        shots = (ang - spread, ang, ang + spread)
                    for a in shots:
                        self.projectiles.append({
                            "ownerId": h["id"],
                            "team": h["team"],
                            "prisonId": h.get("prisonId"),
                            "x": h["x"] + math.cos(a) * (h["radius"] + 6),
                            "y": h["y"] + math.sin(a) * (h["radius"] + 6),
                            "vx": math.cos(a) * h["projectileSpeed"],
                            "vy": math.sin(a) * h["projectileSpeed"],
                            "radius": 12 if tpl.get("attackShape") == "slash_arc" else (11 if tpl.get("attackShape") == "boxing_glove" else (10 if tpl.get("attackShape") == "basketball" else (9 if tpl.get("attackShape") == "billiard_ball" else (8 if tpl.get("attackShape") == "shuttlecock" else 7)))),
                            "damage": h["damage"] * self._blood_mult(h) * ratio,
                            "rangeLeft": h["attackRange"] + 25,
                            "color": atk_color,
                            "shape": tpl.get("attackShape", "orb"),
                            "angle": round(a, 3),
                            "isSkill": False,
                        })

        # Lực tách mềm giữa các tướng cùng không gian tránh chồng đè
        hero_list = [h for h in self.heroes.values() if h["alive"]]
        for i in range(len(hero_list)):
            for j in range(i + 1, len(hero_list)):
                a, b = hero_list[i], hero_list[j]
                if a.get("prisonId") != b.get("prisonId"):
                    continue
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
                        self._hit_minion(self.minions[target_id], m["damage"], None)
                    elif target_kind == "hero" and target_id in self.heroes:
                        self._apply_damage_to_hero(self.heroes[target_id], m["damage"])
                    elif target_kind == "structure":
                        self.damage_structure(target_id, m["damage"], m["team"])
            else:
                if target_pos:
                    ang = math.atan2(target_pos[1] - m["y"], target_pos[0] - m["x"])
                else:
                    ang = self.bridge_angle_blue if m["team"] == "blue" else (self.bridge_angle_blue + math.pi)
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
                    "vx": math.cos(ang) * TURRET_SHOT_SPEED,
                    "vy": math.sin(ang) * TURRET_SHOT_SPEED,
                    "radius": 10,
                    "damage": st["damage"],
                    "targetId": target_ent["id"],
                    "targetKind": target_kind,
                    "color": "#f43f5e" if st["team"] == "red" else "#38bdf8",
                    "isTurret": True,
                })

        # Cập nhật Đạn
        alive_proj = []
        for p in self.projectiles:
            if p.get("isTurret"):
                if self._update_turret_shot(p, dt):
                    alive_proj.append(p)
                continue
            step_x = p["vx"] * dt
            step_y = p["vy"] * dt
            p["x"] += step_x
            p["y"] += step_y
            p["rangeLeft"] -= math.hypot(step_x, step_y)
            if p.get("kind") == "chain":
                owner = self.heroes.get(p["ownerId"])
                if owner and owner["alive"]:
                    p["ox"] = owner["x"]
                    p["oy"] = owner["y"]
            kind_pre = p.get("kind")
            if kind_pre == "eight_ball":
                owner = self.heroes.get(p["ownerId"])
                if self.time >= p["expireAt"] or not owner or not owner["alive"] or owner["eightBallUntil"] <= 0.0:
                    continue
                if p["rangeLeft"] <= 0:
                    # Bi lăn tới điểm chuột thì dừng lại chờ Đạt Trịnh dịch chuyển tới
                    p["x"] -= p["vx"] * (-p["rangeLeft"]) / max(1e-6, math.hypot(p["vx"], p["vy"]))
                    p["y"] -= p["vy"] * (-p["rangeLeft"]) / max(1e-6, math.hypot(p["vx"], p["vy"]))
                    p["vx"] = p["vy"] = 0.0
                    p["rangeLeft"] = 0.0
                tmp_ball = {"x": p["x"], "y": p["y"], "radius": p["radius"], "prisonId": p.get("prisonId")}
                self._clamp_to_map(tmp_ball)
                p["x"], p["y"] = tmp_ball["x"], tmp_ball["y"]
                alive_proj.append(p)
                continue
            if kind_pre == "void_eye":
                if p.get("explodeAt") is None and p["rangeLeft"] <= 0:
                    # Stop on the target point, then hold the eye for 0.3s before bursting.
                    overshoot = max(0.0, -p["rangeLeft"])
                    step_len = math.hypot(step_x, step_y)
                    if step_len > 0.0 and overshoot > 0.0:
                        p["x"] -= step_x * min(1.0, overshoot / step_len)
                        p["y"] -= step_y * min(1.0, overshoot / step_len)
                    p["vx"] = 0.0
                    p["vy"] = 0.0
                    p["rangeLeft"] = 0.0
                    p["explodeAt"] = self.time + max(0.0, float(p.get("detonationDelay", 0.3)))
                if p.get("explodeAt") is not None and self.time >= p["explodeAt"]:
                    self._bach_eye_burst(p)
                    continue
                alive_proj.append(p)
                continue
            if p["rangeLeft"] <= 0:
                if kind_pre == "kai_dice":
                    self._kai_dice_land(p)
                continue
            if kind_pre in ("decor", "kai_dice"):
                alive_proj.append(p)
                continue
            if kind_pre in ("cue_ball", "kunai"):
                # Bi của R thức 3 xuyên qua mục tiêu, mỗi địch chỉ trúng 1 lần cho cả 5 viên
                hit_ids = p["hitIds"]
                for other in self.heroes.values():
                    if other["team"] == p["team"] or not other["alive"] or other.get("prisonId") != p.get("prisonId"):
                        continue
                    if other["id"] in hit_ids or dist(p["x"], p["y"], other["x"], other["y"]) > p["radius"] + other["radius"]:
                        continue
                    hit_ids.append(other["id"])
                    self._apply_damage_to_hero(other, p["damage"], p["ownerId"])
                    self.effects.append({"type": p.get("hitFx", "cue_hit"), "x": other["x"], "y": other["y"], "radius": 22, "color": "#f8fafc", "ttl": 0.2})
                if not p.get("prisonId"):
                    for mid, m in list(self.minions.items()):
                        key = "m:" + str(mid)
                        if m["team"] == p["team"] or key in hit_ids:
                            continue
                        if dist(p["x"], p["y"], m["x"], m["y"]) <= p["radius"] + m["radius"]:
                            hit_ids.append(key)
                            self._hit_minion(m, p["damage"], p["ownerId"])
                alive_proj.append(p)
                continue

            hit = False
            proj_prison = p.get("prisonId")
            # Kim hồi phục có thể trúng đồng minh hoặc kẻ địch; đạn thường chỉ trúng địch.
            support_syringe = p.get("kind") == "healing_syringe"
            for h in self.heroes.values():
                eligible_team = True if support_syringe else h["team"] != p["team"]
                if eligible_team and h["id"] != p.get("ownerId") and h["alive"] and h.get("prisonId") == proj_prison:
                    if dist(p["x"], p["y"], h["x"], h["y"]) <= p["radius"] + h["radius"]:
                        if support_syringe:
                            if h["id"] in p["hitHeroIds"]:
                                continue
                            p["hitHeroIds"].append(h["id"])
                            if h["team"] == p["team"]:
                                h["hp"] = min(h["maxHp"], h["hp"] + p.get("heal", 0.0))
                                self.effects.append({"type": "heal_pulse", "x": h["x"], "y": h["y"], "radius": h["radius"] + 17.0, "color": "#86efac", "ttl": 0.65})
                            else:
                                self._apply_damage_to_hero(h, p["damage"], p["ownerId"], is_basic=False)
                                if not self._cc_immune(h):
                                    h["slowFactor"] = max(h["slowFactor"], p.get("slow", 0.35))
                                    h["slowUntil"] = max(h["slowUntil"], self.time + p.get("slowDuration", 1.5))
                                self.effects.append({"type": "explosion", "x": h["x"], "y": h["y"], "radius": h["radius"] + 20.0, "color": "#38bdf8", "ttl": 0.35})
                            continue
                        kind = p.get("kind")
                        self._apply_damage_to_hero(h, p["damage"], p["ownerId"], is_basic=not p.get("isSkill"))
                        if kind == "chain":
                            owner = self.heroes.get(p["ownerId"])
                            dash_t = float(p.get("dashTime", 0.5))
                            stun_t = max(float(p.get("stun", dash_t)), dash_t)
                            if not self._cc_immune(h):
                                h["stunUntil"] = max(h["stunUntil"], self.time + stun_t)
                            if owner:
                                owner["chainThrowUntil"] = 0.0
                            if owner and owner["alive"] and owner.get("prisonId") == h.get("prisonId"):
                                ang_to = math.atan2(h["y"] - owner["y"], h["x"] - owner["x"])
                                owner["chainDashStartX"] = owner["x"]
                                owner["chainDashStartY"] = owner["y"]
                                owner["chainDashEndX"] = h["x"] - math.cos(ang_to) * (h["radius"] + owner["radius"] + 6)
                                owner["chainDashEndY"] = h["y"] - math.sin(ang_to) * (h["radius"] + owner["radius"] + 6)
                                owner["chainDashStartTime"] = self.time
                                owner["chainDashDuration"] = dash_t
                                owner["chainDashUntil"] = self.time + dash_t
                                if not self._cc_immune(h):
                                    h["stunUntil"] = max(h["stunUntil"], owner["chainDashUntil"])
                                owner["aimAngle"] = ang_to
                                self.effects.append({"type": "explosion", "x": h["x"], "y": h["y"], "radius": 44, "color": "#94a3b8", "ttl": 0.28})
                        elif kind == "handcuffs":
                            owner = self.heroes.get(p["ownerId"])
                            if owner and owner["alive"] and h["alive"] and not owner.get("prisonId") and not h.get("prisonId"):
                                pid = f"prison_{self._next_id}"
                                self._next_id += 1
                                cx, cy = 1800.0, -1200.0
                                half_s = float(p.get("prisonHalfSize", 360.0))
                                dur = float(p.get("prisonDuration", 10.0))
                                self.prisons[pid] = {
                                    "id": pid,
                                    "casterId": owner["id"],
                                    "targetId": h["id"],
                                    "cx": cx,
                                    "cy": cy,
                                    "halfSize": half_s,
                                    "endAt": self.time + dur,
                                    "power": float(p.get("prisonPower", 0.0)),
                                    "casterOrigX": owner["x"],
                                    "casterOrigY": owner["y"],
                                    "targetOrigX": h["x"],
                                    "targetOrigY": h["y"],
                                }
                                owner["prisonId"] = pid
                                h["prisonId"] = pid
                                owner["hp"] = min(owner["maxHp"], owner["hp"] + owner["maxHp"] * float(p.get("prisonHeal", 0.0)))
                                owner["chainDashUntil"] = 0.0
                                h["chainDashUntil"] = 0.0
                                owner["x"], owner["y"] = cx - 185.0, cy
                                h["x"], h["y"] = cx + 185.0, cy
                                owner["aimAngle"] = 0.0
                                h["aimAngle"] = math.pi
                                self.effects.append({"type": "heal", "x": owner["x"], "y": owner["y"], "radius": 52, "color": "#4ade80", "ttl": 0.45})
                                self.effects.append({"type": "indra", "x": cx, "y": cy, "radius": 180, "color": "#facc15", "ttl": 0.55})
                        hit = True
                        break
            if hit:
                continue

            # Kim Q cũng gây sát thương lên lính địch.
            if not proj_prison:
                for m in self.minions.values():
                    if m["team"] != p["team"] and m["hp"] > 0:
                        if dist(p["x"], p["y"], m["x"], m["y"]) <= p["radius"] + m["radius"]:
                            if support_syringe:
                                if m["id"] in p["hitMinionIds"]:
                                    continue
                                p["hitMinionIds"].append(m["id"])
                            self._hit_minion(m, p["damage"], p.get("ownerId"))
                            if support_syringe:
                                self.effects.append({"type": "explosion", "x": m["x"], "y": m["y"], "radius": m["radius"] + 20.0, "color": "#38bdf8", "ttl": 0.35})
                                continue
                            if p.get("kind") == "chain":
                                owner = self.heroes.get(p["ownerId"])
                                if owner:
                                    owner["chainThrowUntil"] = 0.0
                            hit = True
                            break
            if hit:
                continue

            # Trúng công trình địch (chỉ ngoài bản đồ chính)
            if not proj_prison and not support_syringe:
                for st_id, st in self.structures.items():
                    if st["team"] != p["team"] and self._is_structure_vulnerable(st):
                        if dist(p["x"], p["y"], st["x"], st["y"]) <= p["radius"] + st["radius"]:
                            self.damage_structure(st_id, p["damage"], p["team"])
                            if p.get("kind") == "chain":
                                owner = self.heroes.get(p["ownerId"])
                                if owner:
                                    owner["chainThrowUntil"] = 0.0
                            hit = True
                            break

            if not hit:
                alive_proj.append(p)
        self.projectiles = alive_proj

        # Cập nhật Health Relics (Hồi máu ARAM)
        for r in self.relics:
            if not r["active"]:
                r["timer"] -= dt
                if r["timer"] <= 0:
                    r["active"] = True
            else:
                for h in self.heroes.values():
                    if h["alive"] and dist(h["x"], h["y"], r["x"], r["y"]) <= r["radius"] + h["radius"]:
                        r["active"] = False
                        r["timer"] = r["cooldown"]
                        h["hp"] = min(h["maxHp"], h["hp"] + 180.0 + h["level"] * 20.0)
                        h["mana"] = min(h["maxMana"], h["mana"] + 110.0)
                        self.effects.append({"type": "levelup", "x": r["x"], "y": r["y"], "radius": 44, "color": "#34d399", "ttl": 0.55})
                        break

    def _update_turret_shot(self, p: dict, dt: float) -> bool:
        # Đạn trụ ghim mục tiêu: đuổi theo tới khi trúng, không trúng ai khác trên đường bay.
        # Trả về False khi đạn đã trúng, hoặc mục tiêu đã chết hay bị kéo vào nhà tù.
        is_hero = p["targetKind"] == "hero"
        target = (self.heroes if is_hero else self.minions).get(p["targetId"])
        if not target or target["hp"] <= 0 or target.get("prisonId"):
            return False
        dx, dy = target["x"] - p["x"], target["y"] - p["y"]
        gap = math.hypot(dx, dy)
        step = TURRET_SHOT_SPEED * dt
        if gap <= step + p["radius"] + target["radius"]:
            if is_hero:
                self._apply_damage_to_hero(target, p["damage"])
            else:
                self._hit_minion(target, p["damage"], p["ownerId"])
            return False
        p["vx"], p["vy"] = dx / gap * TURRET_SHOT_SPEED, dy / gap * TURRET_SHOT_SPEED
        p["x"] += p["vx"] * dt
        p["y"] += p["vy"] * dt
        return True

    def _hit_minion(self, m: dict, amount: float, attacker_id: Optional[str]):
        # Trừ máu lính và ghi nhớ ai đánh đòn cuối (None = lính/trụ đánh)
        m["hp"] -= amount
        m["lastHitBy"] = attacker_id if attacker_id in self.heroes else None

    def _on_minion_death(self, m: dict):
        # Người last hit nhận đủ EXP; tướng phe đối địch đứng gần chỉ nhận một phần
        cfg = self.config.get("minionExp", {})
        enemy_team = "red" if m["team"] == "blue" else "blue"
        exp_val = cfg.get("ranged", 55) if m["kind"] == "ranged" else cfg.get("melee", 42)
        share = cfg.get("nearbyShare", 0.4)
        share_range = cfg.get("shareRange", 500)
        killer_id = m.get("lastHitBy")
        killer = self.heroes.get(killer_id) if killer_id else None
        if killer and killer["team"] == enemy_team and killer["alive"]:
            self.grant_exp(killer_id, exp_val)
        else:
            killer_id = None
        for h in self.heroes.values():
            if (h["id"] != killer_id and h["team"] == enemy_team and h["alive"] and
                    dist(h["x"], h["y"], m["x"], m["y"]) <= share_range):
                self.grant_exp(h["id"], int(round(exp_val * share)))

    def _projectile_id(self, p: dict) -> int:
        # Gán id ổn định cho đạn để client nội suy được vị trí giữa 2 snapshot
        pid = p.get("_nid")
        if pid is None:
            self._next_proj_id = getattr(self, "_next_proj_id", 0) + 1
            pid = p["_nid"] = self._next_proj_id
        return pid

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
                if self.time < h["stealthUntil"]:
                    continue
                b = self._bush_for_pos(h["x"], h["y"])
                if b and b not in allied_bushes and (self.time - h["lastAttackTime"] > reveal_dur):
                    continue
            knockback_t = max(0.0, min(1.0, (self.time - h["knockbackStartTime"]) / max(0.05, h["knockbackDuration"])))
            jump_t = max(0.0, min(1.0, (self.time - h["minhJumpStartTime"]) / max(0.05, h["minhJumpDuration"])))
            knockback_height = 4.0 * knockback_t * (1.0 - knockback_t) * 145.0 if self.time < h["knockbackUntil"] else 0.0
            jump_height = 4.0 * jump_t * (1.0 - jump_t) * 72.0 if self.time < h["minhJumpUntil"] else 0.0
            visible_heroes.append({
                "id": h["id"],
                "name": h["name"],
                "team": h["team"],
                "heroId": h["heroId"],
                "x": round(h["x"], 1),
                "y": round(h["y"], 1),
                "aimAngle": round(h["aimAngle"], 3),
                # Dùng cho client prediction: tốc chạy hiện tại + có đang tự do di chuyển không
                "spd": round(h["speed"] * max(0.2, 1.0 - (h["slowFactor"] if self.time < h["slowUntil"] else 0.0)
                                              + (h["speedBoostFactor"] if self.time < h["speedBoostUntil"] else 0.0)), 1),
                "free": bool(h.get("freeMove", False)),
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
                "skillPoints": h["skillPoints"],
                "skillLevels": dict(h["skillLevels"]),
                "kills": h["kills"],
                "deaths": h["deaths"],
                "assists": h["assists"],
                "anim": h["animState"],
                "combo": h["attackCombo"],
                "susanoo": self.time < h["susanooUntil"],
                "susanooShoot": self.time < h["susanooShootUntil"],
                "chidoriCharge": self.time < h["chidoriChargeUntil"],
                "chidoriDash": self.time < h["chidoriDashUntil"],
                "shRide": self.time < h["shRideUntil"],
                "shSpin": self.time < h["shSpinUntil"],
                "minhJump": self.time < h["minhJumpUntil"],
                "rCharge": round(max(0.0, h["rChargeUntil"] - self.time), 2) if self.time < h["rChargeUntil"] else 0.0,
                "rChargeMax": 1.0,
                "rChargeRadius": h["rChargeRadius"],
                "benchPress": self.time < h["benchChargeUntil"],
                "benchBuff": self.time < h["benchBuffUntil"],
                "airborneHeight": round(max(knockback_height, jump_height), 1),
                "dodgeQ": round(max(0.0, h["dodgeUntil"] - self.time), 2) if self.time < h["dodgeUntil"] else 0.0,
                "dodgeQMax": 4.0,
                "baton": self.time < h["batonUntil"],
                "chainCharge": self.time < h["chainChargeUntil"],
                "prisonId": h.get("prisonId"),
                "stealth": self.time < h["stealthUntil"],
                "amaterasu": self.time < h["amaterasuUntil"],
                "stunned": self.time < h["stunUntil"],
                "recastQ": round(max(0.0, h["counterUntil"] - self.time), 2) if (h["counterTarget"] and self.time < h["counterUntil"]) else 0.0,
                "recastQMax": 3.5,
                "recastR": round(max(0.0, h["susanooUntil"] - self.time), 2) if (h["indraReady"] and self.time < h["susanooUntil"])
                else (round(max(0.0, h["cueFormUntil"] - self.time), 2) if (h["cueFormNext"] and self.time < h["cueFormUntil"])
                      else (round(max(0.0, h["maZoneUntil"] - self.time), 2) if self.time >= h["maCancelAt"] else 0.0)),
                # Còn bao lâu mới bấm được thức kế tiếp (R Đạt Trịnh)
                "lockR": round(max(0.0, h["cueFormLock"] - self.time), 2) if (h["cueFormNext"] and self.time < h["cueFormUntil"]) else 0.0,
                "rForm": h["cueFormNext"] if self.time < h["cueFormUntil"] else 0,
                "recastE": round(max(0.0, h["eightBallUntil"] - self.time), 2) if self.time < h["eightBallUntil"]
                else round(max(0.0, h["windUntil"] - self.time, h["catUntil"] - self.time), 2),
                "recastEMax": h["eightBallMax"] if self.time < h["eightBallUntil"] else (h["catMax"] if self.time < h["catUntil"] else h["windMax"]),
                "cueSpin": self.time < h["cueSpinUntil"],
                "cueGiant": self.time < h["cueGiantUntil"],
                "cueThrust": self.time < h["cueThrustUntil"],
                "cueAim": self.time < h["cueQuadLaunchAt"],
                "rooted": round(max(0.0, h["rootUntil"] - self.time), 2),
                "racketSmash": self.time < h["maRacketUntil"],
                "goatRide": self.time < h["maZoneUntil"],
                "prisonPower": self._prison_power(h) > 0.0,
                "blind": round(max(0.0, h["blindUntil"] - self.time), 2),
                "rage": self._rage_snapshot(h),
                "blood": round(max(0.0, h["bloodUntil"] - self.time), 2),
                "taunted": round(max(0.0, h["tauntUntil"] - self.time), 2),
                "dangDash": h["dangDashUntil"] > 0.0,
                "dangStagger": self.time < h["dangStaggerUntil"],
                "dangWind": h["dangRStage"] == 1 and self.time < h["dangRNext"],
                "dangPunch": h["dangPunch"] if self.time < h["dangPunchUntil"] else 0,
                # Vanh: chỗ mèo đang đợi (None = đi cạnh chủ), còn bao lâu hết Lên Cơn
                "cat": [round(h["catX"], 1), round(h["catY"], 1)] if self.time < h["catUntil"] and h["catPrison"] == h.get("prisonId") else None,
                "frenzy": round(max(0.0, h["frenzyUntil"] - self.time), 2),
                # Kai: sắp ném ba xu, đang thắng cược; bet = ván Tất Tay đang đặt lên tướng này
                "triple": self.time < h["tripleUntil"],
                "betWin": round(max(0.0, h["betWinUntil"] - self.time), 2),
                "bet": self._bet_on(h),
                "windState": (1 if self.time < h["windPrepUntil"] else 2) if self.time < h["windUntil"] else 0,
                "kunai": h["kunaiCharges"] if self.time < h["kunaiUntil"] else 0,
                "recastRMax": h["cueFormWindow"] if h["cueFormNext"] else (h["maZoneMax"] if self.time < h["maZoneUntil"] else 8.0),
                "inBush": bool(self._bush_for_pos(h["x"], h["y"])),
            })

        return {
            "t": round(self.time, 2),
            "winner": self.winner,
            "endReason": self.end_reason,
            "surrenderedTeam": self.surrendered_team,
            "heroes": visible_heroes,
            "prisons": [
                {
                    "id": pr["id"],
                    "cx": pr["cx"],
                    "cy": pr["cy"],
                    "halfSize": pr["halfSize"],
                    "timeLeft": round(max(0.0, pr["endAt"] - self.time), 1),
                }
                for pr in self.prisons.values()
            ],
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
                    "id": self._projectile_id(p),
                    "x": round(p["x"], 1),
                    "y": round(p["y"], 1),
                    "ox": round(p["ox"], 1) if "ox" in p else None,
                    "oy": round(p["oy"], 1) if "oy" in p else None,
                    "r": p["radius"],
                    "color": p["color"],
                    "shape": p.get("shape", "orb"),
                    "angle": p.get("angle", 0),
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
                    "maxTtl": round(e.get("maxTtl", e["ttl"]), 2),
                    **({"n": e["n"]} if "n" in e else {}),  # mặt xúc xắc / nhát cào thứ mấy
                }
                for e in self.effects
            ],
            "relics": [
                {"id": r["id"], "x": r["x"], "y": r["y"], "active": r["active"], "timer": round(r["timer"], 1)}
                for r in self.relics
            ],
        }
