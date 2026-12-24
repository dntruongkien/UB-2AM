import math
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine, dist  # noqa: E402


class Base(unittest.TestCase):
    def _setup(self, hero, *enemies, ally=None):
        """enemies: (dx, dy) so với tướng đang thử; địch là Kiên."""
        specs = [{"id": "a", "name": "A", "team": "blue", "hero_id": hero}]
        specs += [{"id": f"e{i}", "name": "E", "team": "red", "hero_id": "kien"} for i in range(len(enemies))]
        if ally:
            specs.append({"id": "b", "name": "B", "team": "blue", "hero_id": ally})
        eng = GameEngine(specs)
        a = eng.heroes["a"]
        a["x"], a["y"] = 1800.0, 1400.0
        for i, (dx, dy) in enumerate(enemies):
            eng.heroes[f"e{i}"].update(x=1800.0 + dx, y=1400.0 + dy)
        for h in eng.heroes.values():
            h["hp"] = h["maxHp"] = 5000.0
            h["mana"] = h["maxMana"] = 1000.0
            h["skillLevels"] = {"Q": 1, "E": 1, "R": 1}
        eng._next_wave_time = 1e9
        for r in eng.relics:
            r.update(active=False, timer=1e9)
        return eng, a, [eng.heroes[f"e{i}"] for i in range(len(enemies))]

    def _cast(self, eng, h, key, ang=0.0, d=200.0):
        eng._cast_skill(h, key, {"aimAngle": ang, "aimX": h["x"] + d * math.cos(ang), "aimY": h["y"] + d * math.sin(ang)})

    def _run(self, eng, seconds, inputs=None):
        for _ in range(round(seconds * 120)):
            for pid, inp in (inputs or {}).items():
                eng.set_input(pid, dict(inp))
            eng.step(1 / 120)

    def _snap(self, eng, hid="a", team="blue"):
        return next(h for h in eng.get_snapshot_for_team(team)["heroes"] if h["id"] == hid)


class TestVanh(Base):
    def test_e_leaves_cat_then_returns_to_it(self):
        eng, a, (e,) = self._setup("vanh", (140, 0))
        self._cast(eng, a, "E")
        self.assertLess(e["hp"], 5000.0)  # cào người trên đường lao
        self._run(eng, 0.3)
        self.assertGreater(a["x"], 2050.0)
        snap = self._snap(eng)
        self.assertEqual(snap["cat"], [1800.0, 1400.0])
        self.assertGreater(snap["recastE"], 3.0)
        self.assertEqual(a["cdE"], 0.0)
        self._run(eng, 1.0, {"a": {"aimAngle": 0.0, "right": True}})
        eng.clear_input("a")
        self._cast(eng, a, "E")
        self._run(eng, 0.5)
        self.assertLess(dist(a["x"], a["y"], 1800.0, 1400.0), 5.0)
        self.assertIsNone(self._snap(eng)["cat"])
        self.assertGreater(a["cdE"], 9.0)

    def test_e_expires_without_return(self):
        eng, a, _ = self._setup("vanh")
        self._cast(eng, a, "E")
        self._run(eng, 4.1)
        self.assertIsNone(self._snap(eng)["cat"])
        self.assertGreater(a["cdE"], 10.0)
        x = a["x"]
        self._cast(eng, a, "E")
        self._run(eng, 0.4)
        self.assertEqual(a["x"], x)

    def test_e_cooldown_starts_on_death(self):
        eng, a, _ = self._setup("vanh")
        self._cast(eng, a, "E")
        self._run(eng, 0.3)
        eng._apply_damage_to_hero(a, 1e6)
        self._run(eng, 1.0)
        self.assertAlmostEqual(a["cdE"], 10.0, places=1)

    def test_rooted_cannot_dash_or_return(self):
        eng, a, _ = self._setup("vanh")
        a["rootUntil"] = 1.0
        self._cast(eng, a, "E")
        self.assertEqual((a["catUntil"], a["mana"]), (0.0, 1000.0))
        self._run(eng, 1.1)
        self._cast(eng, a, "E")
        self._run(eng, 0.3)
        a["rootUntil"] = eng.time + 1.0
        x = a["x"]
        self._cast(eng, a, "E")
        self._run(eng, 0.3)
        self.assertEqual(a["x"], x)
        self.assertGreater(a["catUntil"], 0.0)  # hết khóa vẫn quay về được

    def test_q_three_hits_in_front_only_and_cat_helps(self):
        eng, a, (front, back) = self._setup("vanh", (120, 0), (-120, 0))
        self._cast(eng, a, "Q")
        self._run(eng, 0.6)
        per_hit = 28 + 2.5
        self.assertAlmostEqual(5000.0 - front["hp"], 3 * per_hit, places=3)
        self.assertEqual(back["hp"], 5000.0)
        a["cdQ"] = 0.0
        a.update(catUntil=eng.time + 3.0, catX=back["x"], catY=back["y"])
        self._cast(eng, a, "Q")
        self._run(eng, 0.6)
        self.assertAlmostEqual(5000.0 - back["hp"], 1.5 * per_hit, places=3)

    def test_stun_stops_the_claws(self):
        eng, a, (e,) = self._setup("vanh", (120, 0))
        self._cast(eng, a, "Q")
        self._run(eng, 0.1)
        a["stunUntil"] = eng.time + 1.0
        self._run(eng, 1.2)
        self.assertAlmostEqual(5000.0 - e["hp"], 30.5, places=3)

    def test_r_heals_from_basic_attacks_then_tires(self):
        eng, a, (e,) = self._setup("vanh", (100, 0))
        a["hp"] = 1000.0
        self._cast(eng, a, "R")
        self._run(eng, 5.9, {"a": {"aimAngle": 0.0, "attack": True}})
        dealt = 5000.0 - e["hp"]
        self.assertAlmostEqual(a["hp"] - 1000.0, dealt * 0.18, places=3)
        self.assertGreaterEqual(dealt, 11 * 62.0)  # nhanh hơn hẳn 0.7s mỗi đòn
        self._run(eng, 0.2)
        self.assertLess(self._snap(eng)["spd"], a["speed"])
        self._run(eng, 1.1)
        self.assertAlmostEqual(self._snap(eng)["spd"], a["speed"], places=1)


class TestKai(Base):
    def _roll(self, face):
        eng, a, (e,) = self._setup("kai", (300, 0))
        with mock.patch("random.randint", return_value=face):
            self._cast(eng, a, "Q", d=300.0)
            self._run(eng, 0.6)
            self.assertEqual(e["hp"], 5000.0)  # còn đang lộ mặt, chưa nổ
            self._run(eng, 0.2)
        return eng, e

    def test_q_faces(self):
        for face in range(1, 7):
            with self.subTest(face=face):
                eng, e = self._roll(face)
                self.assertAlmostEqual(5000.0 - e["hp"], 60.0 * (1.5 if face == 6 else 1.0), places=3)
                self.assertEqual(e["stunUntil"] > eng.time, face == 6)
                self.assertEqual(e["slowUntil"] > eng.time, face in (4, 5))

    def test_q_face_is_in_snapshot(self):
        eng, a, _ = self._setup("kai")
        with mock.patch("random.randint", return_value=5):
            self._cast(eng, a, "Q", d=300.0)
            self._run(eng, 0.5)
        fx = [f for f in eng.get_snapshot_for_team("red")["effects"] if f["type"] == "kai_dice_land"]
        self.assertEqual([f["n"] for f in fx], [5])

    def test_e_dash_then_one_triple_throw(self):
        eng, a, (e,) = self._setup("kai", (300, 0))
        self._cast(eng, a, "E")
        self._run(eng, 0.25)
        self.assertAlmostEqual(a["x"], 2020.0, places=1)
        eng.set_input("a", {"aimAngle": 0.0, "attack": True})
        eng.step(1 / 120)
        self.assertEqual(len(eng.projectiles), 3)
        eng.clear_input("a")
        self._run(eng, 0.4)
        self.assertAlmostEqual(5000.0 - e["hp"], 3 * 0.6 * a["damage"], places=3)  # đứng gần: dính cả ba
        self._run(eng, 0.5)
        eng.set_input("a", {"aimAngle": 0.0, "attack": True})
        eng.step(1 / 120)
        self.assertEqual(len(eng.projectiles), 1)

    def test_r_needs_a_target(self):
        eng, a, _ = self._setup("kai", (900, 0))
        self._cast(eng, a, "R")
        self.assertEqual((a["cdR"], a["mana"]), (0.0, 1000.0))

    def test_r_bonus_only_on_the_bet_target(self):
        eng, a, (e, o) = self._setup("kai", (200, 0), (0, 200))
        self._cast(eng, a, "R")
        eng._apply_damage_to_hero(e, 100.0, "a")
        eng._apply_damage_to_hero(o, 100.0, "a")
        self.assertAlmostEqual(5000.0 - e["hp"], 115.0)
        self.assertAlmostEqual(5000.0 - o["hp"], 100.0)
        self.assertGreater(self._snap(eng, "e0", "red")["bet"], 5.0)
        self.assertEqual(self._snap(eng, "e1", "red")["bet"], 0.0)

    def test_r_ally_kill_wins(self):
        eng, a, (e,) = self._setup("kai", (200, 0), ally="bach")
        self._cast(eng, a, "R")
        a["cdQ"] = a["cdE"] = 9.0
        eng._apply_damage_to_hero(e, 1e6, "b")
        self.assertEqual((a["cdQ"], a["cdE"], a["betTarget"]), (0.0, 0.0, None))
        self._run(eng, 1.0)
        self.assertAlmostEqual(self._snap(eng)["betWin"], 4.0, places=1)
        self.assertAlmostEqual(a["cdR"], 27.0, places=1)

    def test_r_loses_when_time_runs_out(self):
        eng, a, (e,) = self._setup("kai", (200, 0))
        self._cast(eng, a, "R")
        self._run(eng, 6.1)
        self.assertAlmostEqual(a["cdR"], 28.0 - 6.1 + 6.0, places=1)
        self.assertEqual(a["betWinUntil"], 0.0)
        eng._apply_damage_to_hero(e, 1e6, "a")
        self.assertEqual(a["betWinUntil"], 0.0)

    def test_r_wins_whatever_kills_the_target(self):
        for killer in (None, "e1"):  # None: trụ, lính; e1: không phải đội Kai
            eng, a, (e, o) = self._setup("kai", (200, 0), (0, 200))
            self._cast(eng, a, "R")
            a["cdQ"] = a["cdE"] = 9.0
            eng._apply_damage_to_hero(e, 1e6, killer)
            self.assertFalse(e["alive"])
            self.assertEqual((a["cdQ"], a["cdE"], a["betTarget"]), (0.0, 0.0, None))
            self.assertGreater(a["betWinUntil"], eng.time)
            self.assertAlmostEqual(a["cdR"], 28.0)

    def test_r_weakens_the_target_until_the_bet_ends(self):
        eng, a, (e, o) = self._setup("kai", (200, 0), (0, 200), ally="bach")
        b = eng.heroes["b"]
        self._cast(eng, a, "R")
        for victim in (a, b):  # yếu với mọi tướng, không riêng Kai
            victim["hp"] = 5000.0
            eng._apply_damage_to_hero(victim, 100.0, "e0")
            self.assertAlmostEqual(5000.0 - victim["hp"], 85.0)
        a["hp"] = 5000.0
        eng._apply_damage_to_hero(a, 100.0, "e1")
        self.assertAlmostEqual(5000.0 - a["hp"], 100.0)
        self._run(eng, 6.1)
        a["hp"] = 5000.0
        eng._apply_damage_to_hero(a, 100.0, "e0")
        self.assertAlmostEqual(5000.0 - a["hp"], 100.0)


if __name__ == "__main__":
    unittest.main()
