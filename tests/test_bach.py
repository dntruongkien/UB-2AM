import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine  # noqa: E402


class TestBachSkills(unittest.TestCase):
    def _setup(self, enemies=((300.0, 0.0),)):
        players = [{"id": "b", "name": "Bach", "team": "blue", "hero_id": "bach"}]
        for i, _ in enumerate(enemies):
            players.append({"id": f"e{i}", "name": f"E{i}", "team": "red", "hero_id": "the_anh"})
        eng = GameEngine(players)
        b = eng.heroes["b"]
        b["x"], b["y"] = 1800.0, 1400.0
        b["skillLevels"] = {"Q": 1, "E": 1, "R": 1}
        b["mana"] = b["maxMana"] = 1000.0
        es = []
        for i, (dx, dy) in enumerate(enemies):
            e = eng.heroes[f"e{i}"]
            e["x"], e["y"] = b["x"] + dx, b["y"] + dy
            e["hp"] = e["maxHp"] = 5000.0
            es.append(e)
        eng.minions.clear()
        return eng, b, es

    def _cast(self, eng, b, key, aim=(1.0, 0.0), dist=300.0):
        inp = {"aimAngle": math.atan2(aim[1], aim[0]), "aimX": b["x"] + aim[0] * dist, "aimY": b["y"] + aim[1] * dist}
        eng._cast_skill(b, key, inp)

    def _run(self, eng, seconds, inp=None):
        for _ in range(int(seconds * 120)):
            if inp is not None:
                eng.set_input("b", dict(inp))
            eng.step(1 / 120)

    def test_q_eye_flies_then_blinds(self):
        eng, b, (e,) = self._setup(((300.0, 60.0),))
        self._cast(eng, b, "Q", dist=300.0)
        self.assertTrue(any(p.get("kind") == "void_eye" for p in eng.projectiles))
        self.assertEqual(e["hp"], 5000.0)  # chưa tới nơi
        self._run(eng, 0.7)
        self.assertFalse(any(p.get("kind") == "void_eye" for p in eng.projectiles))
        self.assertLess(e["hp"], 5000.0)
        snap = eng.get_snapshot_for_team("red")
        me = next(h for h in snap["heroes"] if h["id"] == "e0")
        self.assertGreater(me["blind"], 1.0)
        self._run(eng, 1.6)
        self.assertEqual(eng.get_snapshot_for_team("red")["heroes"][1]["blind"], 0.0)

    def test_q_misses_outside_blast(self):
        eng, b, (e,) = self._setup(((300.0, 260.0),))
        self._cast(eng, b, "Q", dist=300.0)
        self._run(eng, 0.8)
        self.assertEqual(e["hp"], 5000.0)
        self.assertEqual(e["blindUntil"], 0.0)

    def test_e_prep_then_dash(self):
        eng, b, _ = self._setup(((900.0, 900.0),))
        x0 = b["x"]
        self._cast(eng, b, "E")
        self.assertEqual(b["cdE"], 0.0)
        snap = eng.get_snapshot_for_team("blue")
        self.assertEqual(next(h for h in snap["heroes"] if h["id"] == "b")["windState"], 1)
        self._cast(eng, b, "E")  # bấm sớm: chưa được lướt
        self._run(eng, 0.3)
        self.assertAlmostEqual(b["x"], x0, delta=1)
        self._run(eng, 0.75)
        self._cast(eng, b, "E")
        self._run(eng, 0.3)
        self.assertAlmostEqual(b["x"], x0 + 280, delta=3)
        self.assertGreater(b["cdE"], 0)

    def test_e_window_expires(self):
        eng, b, _ = self._setup(((900.0, 900.0),))
        self._cast(eng, b, "E")
        self._run(eng, 4.1)
        self.assertGreater(b["cdE"], 0)
        x = b["x"]
        self._cast(eng, b, "E")
        self._run(eng, 0.3)
        self.assertEqual(b["x"], x)

    def test_r_five_piercing_kunai(self):
        eng, b, (e1, e2) = self._setup(((200.0, 0.0), (420.0, 0.0)))
        self._cast(eng, b, "R")
        self.assertEqual(b["kunaiCharges"], 5)
        inp = {"attack": True, "aimAngle": 0.0}
        self._run(eng, 0.05, inp)
        self.assertEqual(b["kunaiCharges"], 4)
        k = next(p for p in eng.projectiles if p.get("kind") == "kunai")
        self._run(eng, 0.7)
        # xuyên qua địch đầu, trúng cả địch sau
        self.assertLess(e1["hp"], 5000.0)
        self.assertLess(e2["hp"], 5000.0)
        self.assertEqual(sorted(k["hitIds"]), ["e0", "e1"])
        self._run(eng, 5.0, inp)
        self.assertEqual(b["kunaiCharges"], 0)
        b["atkTimer"] = 0.0
        n_before = len(eng.projectiles)
        self._run(eng, 1 / 120, inp)
        self.assertEqual(len(eng.projectiles), n_before + 1)
        self.assertNotEqual(eng.projectiles[-1].get("kind"), "kunai")  # hết 5 kunai -> đánh thường lại


if __name__ == "__main__":
    unittest.main()
