import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine  # noqa: E402


class TestDangSkills(unittest.TestCase):
    def _setup(self, *enemies, level=1):
        """enemies: (hero_id, dx, dy) so với Đăng."""
        eng = GameEngine([{"id": "d", "name": "Dang", "team": "blue", "hero_id": "dang"}]
                         + [{"id": f"e{i}", "name": f"E{i}", "team": "red", "hero_id": e[0]} for i, e in enumerate(enemies)])
        d = eng.heroes["d"]
        d["x"], d["y"] = 1800.0, 1400.0
        d["level"] = level
        es = []
        for i, (_, dx, dy) in enumerate(enemies):
            e = eng.heroes[f"e{i}"]
            e["x"], e["y"] = d["x"] + dx, d["y"] + dy
            es.append(e)
        for h in (d, *es):
            h["hp"] = h["maxHp"] = 5000.0
            h["mana"] = h["maxMana"] = 1000.0
            h["skillLevels"] = {"Q": 1, "E": 1, "R": 1}
        eng.minions.clear()
        eng._next_wave_time = 1e9
        for r in eng.relics:  # không để hộp máu làm lệch số đo
            r.update(active=False, timer=1e9)
        return eng, d, es

    def _cast(self, eng, h, key, ang=0.0):
        eng._cast_skill(h, key, {"aimAngle": ang, "aimX": h["x"] + 200 * math.cos(ang), "aimY": h["y"] + 200 * math.sin(ang)})

    def _run(self, eng, seconds, inputs=None, each=None):
        for _ in range(round(seconds * 120)):
            for pid, inp in (inputs or {}).items():
                eng.set_input(pid, dict(inp))
            eng.step(1 / 120)
            if each:
                each()

    def _snap(self, eng, hid="d"):
        return next(h for h in eng.get_snapshot_for_team("blue")["heroes"] if h["id"] == hid)

    # ---- nội tại
    def test_rage_fills_from_hero_hits_then_blood_for_six_seconds(self):
        eng, d, (e,) = self._setup(("kien", 60, 0))
        eng._apply_damage_to_hero(d, 100.0)  # lính / trụ không cho Nộ
        self.assertEqual(d["rage"], 0.0)
        n = 0
        while not d["bloodUntil"]:
            eng._apply_damage_to_hero(d, 500.0, "e0")
            d["hp"] = 5000.0
            self._run(eng, 0.25)
            n += 1
            self.assertLess(n, 20)
        self.assertGreater(n, 3)
        self.assertGreater(self._snap(eng)["blood"], 5.0)
        hp = d["hp"]
        eng._apply_damage_to_hero(d, 100.0, "e0")
        self.assertAlmostEqual(hp - d["hp"], 110.0)  # thủ giảm 10%
        self._run(eng, 6.0)
        self.assertEqual((d["bloodUntil"], d["rage"]), (0.0, 0.0))
        hp = d["hp"]
        eng._apply_damage_to_hero(d, 100.0, "e0")
        self.assertAlmostEqual(hp - d["hp"], 100.0)

    def test_blood_boosts_attack_speed_and_damage(self):
        eng, d, _ = self._setup(("kien", 900, 0))
        self._run(eng, 1 / 120, {"d": {"attack": True, "aimAngle": 0.0}})
        normal, dmg = d["atkTimer"], eng.projectiles[-1]["damage"]
        eng._gain_rage(d, 100.0)
        d["atkTimer"] = 0.0
        self._run(eng, 1 / 120, {"d": {"attack": True, "aimAngle": 0.0}})
        self.assertAlmostEqual(normal / d["atkTimer"], 1.2, places=3)
        self.assertAlmostEqual(eng.projectiles[-1]["damage"] / dmg, 1.15, places=3)

    def test_rage_decays_out_of_combat_and_resets_on_respawn(self):
        eng, d, _ = self._setup(("kien", 900, 0))
        eng._gain_rage(d, 50.0)
        self._run(eng, 5.9)
        self.assertEqual(d["rage"], 50.0)
        self._run(eng, 3.0)
        self.assertLess(d["rage"], 30.0)
        eng._gain_rage(d, 40.0)
        eng._apply_damage_to_hero(d, 1e6, "e0")
        d["respawnTimer"] = 0.1
        self._run(eng, 0.2)
        self.assertTrue(d["alive"])
        self.assertEqual(d["rage"], 0.0)

    def test_other_heroes_have_no_rage(self):
        eng, d, (e,) = self._setup(("kien", 60, 0))
        eng._apply_damage_to_hero(e, 500.0, "d")
        self.assertEqual(e["rage"], 0.0)
        self.assertIsNone(self._snap(eng, "e0")["rage"])

    # ---- Q
    def test_q_forces_enemies_to_walk_in_and_hit_him(self):
        eng, d, (near, far) = self._setup(("kien", 195, 0), ("dung", 500, 0))
        self._cast(eng, d, "Q")
        self.assertGreater(near["tauntUntil"], eng.time)
        self.assertEqual(far["tauntUntil"], 0.0)
        self.assertEqual(d["rage"], 10.0)
        near["cdFlash"] = 0.0
        away = {"right": True, "aimAngle": 0.0, "skillQ": True, "skillE": True, "skillR": True, "flash": True}
        x, hp = near["x"], d["hp"]
        self._run(eng, 0.9, {"e0": away})
        self.assertLess(near["x"], x)  # bị kéo về phía Đăng dù đang bấm chạy ra
        self.assertLess(d["hp"], hp)
        self.assertGreater(d["rage"], 25.0)  # 10 (khiêu khích) + 9 + 10 (đòn của kẻ bị khiêu khích)
        self.assertEqual((near["cdQ"], near["cdE"], near["cdR"], near["cdFlash"]), (0.0, 0.0, 0.0, 0.0))
        self._run(eng, 0.3, {"e0": {"right": True}})
        x = near["x"]
        self._run(eng, 0.2, {"e0": {"right": True}})
        self.assertGreater(near["x"], x)  # hết khiêu khích thì tự do

    def test_taunt_ends_when_dang_dies(self):
        eng, d, (e,) = self._setup(("kien", 150, 0))
        self._cast(eng, d, "Q")
        eng._apply_damage_to_hero(d, 1e6, "e0")
        x = e["x"]
        self._run(eng, 0.2, {"e0": {"right": True}})
        self.assertGreater(e["x"], x)

    # ---- E
    def test_e_stops_on_first_enemy_and_only_stuns_taunted(self):
        lost = []
        for taunted in (False, True):
            eng, d, (e,) = self._setup(("kien", 160, 0))
            if taunted:
                e["tauntUntil"], e["tauntBy"] = eng.time + 5.0, "d"
            hp = e["hp"]
            self._cast(eng, d, "E")
            self._run(eng, 0.25)
            lost.append(hp - e["hp"])
            self.assertEqual(e["stunUntil"] > eng.time, taunted)
            self.assertEqual(d["dangStaggerUntil"], 0.0)
            self.assertLess(d["x"], e["x"])
        self.assertAlmostEqual(lost[1] / lost[0], 1.35, places=3)

    def test_e_miss_staggers(self):
        eng, d, _ = self._setup(("kien", 0, 200))
        self._cast(eng, d, "E")
        self._run(eng, 0.24)
        x = d["x"]
        self.assertAlmostEqual(x, 2065.0, delta=1.0)
        self._run(eng, 0.3, {"d": {"left": True}})
        self.assertEqual(d["x"], x)  # đang khựng
        self._run(eng, 0.3, {"d": {"left": True}})
        self.assertLess(d["x"], x)

    def test_e_and_r_blocked_while_rooted(self):
        eng, d, _ = self._setup(("kien", 100, 0))
        d["rootUntil"] = eng.time + 1.0
        for k in "ER":
            self._cast(eng, d, k)
            self.assertEqual(d["cd" + k], 0.0)
        self.assertEqual(d["mana"], 1000.0)

    # ---- R
    def test_r_five_punches_then_launch(self):
        eng, d, (e,) = self._setup(("the_anh", 250, 0))
        losses, last = [], [e["hp"]]

        def watch():
            if e["hp"] < last[0]:
                losses.append(last[0] - e["hp"])
                last[0] = e["hp"]
        self._cast(eng, d, "R")
        self._run(eng, 2.0, each=watch)
        self.assertEqual(len(losses), 5)
        self.assertAlmostEqual(losses[4] / losses[0], 2.5, places=3)
        self.assertGreater(e["x"], 2050.0 + 120.0)  # bị hất văng ra xa
        self.assertEqual(d["dangRStage"], 0)

    def test_r_scales_with_rage(self):
        total = []
        for rage in (0.0, 99.0):
            eng, d, (e,) = self._setup(("the_anh", 100, 0))
            d["rage"] = rage
            self._cast(eng, d, "R")
            self._run(eng, 2.0)
            total.append(5000.0 - e["hp"])
        self.assertAlmostEqual(total[1] / total[0], 1.495, places=2)

    def test_r_needs_target_and_stops_when_stunned(self):
        eng, d, (e,) = self._setup(("the_anh", 700, 0))
        self._cast(eng, d, "R")
        self.assertEqual((d["cdR"], d["mana"]), (0.0, 1000.0))
        e["x"] = d["x"] + 90.0
        self._cast(eng, d, "R")
        self._run(eng, 0.5)
        d["stunUntil"] = eng.time + 0.5
        self._run(eng, 0.05)
        hp = e["hp"]
        self._run(eng, 1.0)
        self.assertEqual(e["hp"], hp)
        self.assertEqual(d["dangRStage"], 0)

    def test_prison_cancels_flurry_cleanly(self):
        eng, d, (e, dung) = self._setup(("the_anh", 90, 0), ("dung", 200, 60))
        self._cast(eng, d, "R")
        self._run(eng, 0.4)
        d["prisonId"] = "prison_x"
        eng.prisons["prison_x"] = {"id": "prison_x", "casterId": "e1", "targetId": "d", "cx": 1800.0, "cy": -1200.0, "halfSize": 360.0,
                                   "endAt": eng.time + 5, "casterOrigX": 0, "casterOrigY": 0, "targetOrigX": 1800.0, "targetOrigY": 1400.0}
        d["x"], d["y"] = 1900.0, -1200.0
        self._run(eng, 0.1)
        self.assertEqual(d["dangRStage"], 0)
        self.assertAlmostEqual(d["y"], -1200.0, delta=1.0)


if __name__ == "__main__":
    unittest.main()
