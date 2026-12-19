import math
import random
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine  # noqa: E402


class TestMinhAnhSkills(unittest.TestCase):
    def _setup(self, enemies=((300.0, 0.0),)):
        players = [{"id": "m", "name": "MinhAnh", "team": "blue", "hero_id": "minh_anh"}]
        for i, _ in enumerate(enemies):
            players.append({"id": f"e{i}", "name": f"E{i}", "team": "red", "hero_id": "the_anh"})
        eng = GameEngine(players)
        m = eng.heroes["m"]
        m["x"], m["y"] = 1800.0, 1400.0
        m["skillLevels"] = {"Q": 1, "E": 1, "R": 1}
        m["mana"] = m["maxMana"] = 1000.0
        es = []
        for i, (dx, dy) in enumerate(enemies):
            e = eng.heroes[f"e{i}"]
            e["x"], e["y"] = m["x"] + dx, m["y"] + dy
            e["hp"] = e["maxHp"] = 50000.0
            es.append(e)
        eng.minions.clear()
        return eng, m, es

    def _cast(self, eng, m, key, aim=(1.0, 0.0), dist=300.0):
        inp = {"aimAngle": math.atan2(aim[1], aim[0]), "aimX": m["x"] + aim[0] * dist, "aimY": m["y"] + aim[1] * dist}
        eng._cast_skill(m, key, inp)

    def _run(self, eng, seconds, inputs=None):
        for _ in range(int(seconds * 120)):
            for pid, inp in (inputs or {}).items():
                eng.set_input(pid, dict(inp))
            eng.step(1 / 120)

    def test_q_delayed_root_blocks_movement(self):
        eng, m, (e,) = self._setup(((300.0, 40.0),))
        self._cast(eng, m, "Q")
        self.assertTrue(any(fx["type"] == "ma_warn" for fx in eng.effects))
        self._run(eng, 0.5)
        self.assertEqual(e["hp"], 50000.0)  # chưa nổ
        self._run(eng, 0.15)
        self.assertLess(e["hp"], 50000.0)
        snap = eng.get_snapshot_for_team("red")
        self.assertGreater(next(h for h in snap["heroes"] if h["id"] == "e0")["rooted"], 1.0)
        x0 = e["x"]
        self._run(eng, 0.8, {"e0": {"right": True}})
        self.assertAlmostEqual(e["x"], x0, places=3)  # bất động
        self._run(eng, 0.6, {"e0": {"right": True}})
        self.assertGreater(e["x"], x0 + 5)  # hết khóa thì đi được

    def test_e_quad_hits_and_pushes(self):
        eng, m, (front, side) = self._setup(((150.0, 0.0), (150.0, 220.0)))
        x0 = front["x"]
        self._cast(eng, m, "E")
        self.assertLess(front["hp"], 50000.0)
        self.assertEqual(side["hp"], 50000.0)
        self._run(eng, 0.4)
        self.assertGreater(front["x"], x0 + 150)

    def test_r_cup_rain_slows_and_bonus_on_rooted(self):
        random.seed(3)
        eng, m, (a, b) = self._setup(((400.0, 0.0), (400.0, 60.0)))
        b["rootUntil"] = 10.0
        b["x"] = a["x"]  # cùng vị trí để nhận số cúp như nhau
        b["y"] = a["y"]
        self._cast(eng, m, "R", dist=400.0)
        self.assertTrue(any(fx["type"] == "ma_zone" for fx in eng.effects))
        self._run(eng, 4.8)
        da, db = 50000.0 - a["hp"], 50000.0 - b["hp"]
        self.assertGreater(da, 0)
        self.assertAlmostEqual(db / da, 2.5, places=3)
        self.assertGreater(a["slowUntil"], 0.0)
        self.assertEqual(m["maZoneUntil"], 0.0)
        self.assertEqual(eng.ma_cups, [])


if __name__ == "__main__":
    unittest.main()
