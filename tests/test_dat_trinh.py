import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine  # noqa: E402


class TestDatTrinhSkills(unittest.TestCase):
    def _setup(self, enemy_offset=(100.0, 0.0)):
        eng = GameEngine([
            {"id": "d", "name": "Dat", "team": "blue", "hero_id": "dat_trinh"},
            {"id": "e", "name": "Enemy", "team": "red", "hero_id": "bach"},
        ])
        d, e = eng.heroes["d"], eng.heroes["e"]
        d["x"], d["y"] = 1800.0, 1400.0
        e["x"], e["y"] = d["x"] + enemy_offset[0], d["y"] + enemy_offset[1]
        d["skillLevels"] = {"Q": 1, "E": 1, "R": 1}
        d["mana"] = d["maxMana"] = 1000.0
        e["hp"] = e["maxHp"] = 5000.0
        eng.minions.clear()
        return eng, d, e

    def _cast(self, eng, d, key, aim=(1.0, 0.0)):
        inp = {"aimAngle": math.atan2(aim[1], aim[0]), "aimX": d["x"] + aim[0] * 300, "aimY": d["y"] + aim[1] * 300}
        eng._cast_skill(d, key, inp)

    def _run(self, eng, seconds):
        for _ in range(int(seconds * 120)):
            eng.step(1 / 120)

    def test_q_spin_knocks_up_and_stuns(self):
        eng, d, e = self._setup((120.0, 0.0))
        self._cast(eng, d, "Q")
        self.assertLess(e["hp"], 5000.0)
        self.assertGreater(e["knockbackUntil"], eng.time)
        self.assertAlmostEqual(e["stunUntil"] - eng.time, 0.6, places=2)
        snap = eng.get_snapshot_for_team("red")
        dat = next(h for h in snap["heroes"] if h["id"] == "d")
        self.assertTrue(dat["cueSpin"])

    def test_q_misses_outside_radius(self):
        eng, d, e = self._setup((400.0, 0.0))
        self._cast(eng, d, "Q")
        self.assertEqual(e["hp"], 5000.0)

    def test_e_ball_and_teleport_recast(self):
        eng, d, e = self._setup((300.0, 40.0))
        self._cast(eng, d, "E")
        self.assertTrue(any(p.get("kind") == "eight_ball" for p in eng.projectiles))
        self._run(eng, 0.6)
        ball = next(p for p in eng.projectiles if p.get("kind") == "eight_ball")
        self.assertEqual(ball["vx"], 0.0)  # đã dừng ở điểm chuột (300)
        self.assertAlmostEqual(ball["x"], 1800.0 + 300.0, delta=12)
        hp_before = e["hp"]
        self._cast(eng, d, "E")
        self.assertAlmostEqual(d["x"], ball["x"], delta=1)
        self.assertLess(e["hp"], hp_before)
        self.assertFalse(any(p.get("kind") == "eight_ball" for p in eng.projectiles))
        self.assertGreater(d["cdE"], 0)

    def test_e_ball_expires(self):
        eng, d, e = self._setup((900.0, 0.0))
        self._cast(eng, d, "E")
        self._run(eng, 1.6)
        self.assertFalse(any(p.get("kind") == "eight_ball" for p in eng.projectiles))
        x = d["x"]
        self._cast(eng, d, "E")  # đang hồi chiêu -> không làm gì
        self.assertEqual(d["x"], x)

    def test_r_three_forms(self):
        eng, d, e = self._setup((150.0, 0.0))
        d["hp"] = 300.0
        self._cast(eng, d, "R")
        hp1 = e["hp"]
        self.assertLess(hp1, 5000.0)
        self.assertGreater(e["slowUntil"], eng.time)
        self.assertGreater(d["hp"], 300.0)  # thức 1 hồi máu
        self.assertEqual(d["cdR"], 0.0)  # chưa hồi chiêu khi còn thức
        self.assertEqual(d["cueFormNext"], 2)
        self._run(eng, 0.4)
        x0 = d["x"]
        hp_b = e["hp"]
        self._cast(eng, d, "R")  # thức 2: chọc + lướt
        self.assertLess(e["hp"], hp_b)
        self._run(eng, 0.4)
        self.assertGreater(d["x"], x0 + 100)
        d["hp"] = 300.0
        hp2, my_hp = e["hp"], d["hp"]
        self._cast(eng, d, "R")  # thức 3: 5 viên bi vùng tứ giác
        self.assertLess(e["hp"], hp2)
        self.assertGreater(d["hp"], my_hp)
        self.assertEqual(sum(1 for p in eng.projectiles if p.get("kind") == "decor"), 5)
        self.assertGreater(d["cdR"], 0)
        self.assertEqual(d["cueFormNext"], 0)

    def test_r_window_expiry_starts_cooldown(self):
        eng, d, e = self._setup((150.0, 0.0))
        self._cast(eng, d, "R")
        self._run(eng, 4.2)
        self.assertEqual(d["cueFormNext"], 0)
        self.assertGreater(d["cdR"], 0)

    def test_r_form3_quad_shape(self):
        eng, d, e = self._setup((320.0, 150.0))  # gần mép xa, lệch ngang 150 < farWidth 180
        d["cueFormNext"], d["cueFormUntil"], d["cueFormCd"] = 3, eng.time + 4, 20
        self._cast(eng, d, "R")
        self.assertLess(e["hp"], 5000.0)
        eng2, d2, e2 = self._setup((60.0, 150.0))  # gần mình nhưng lệch ngang quá nearWidth
        d2["cueFormNext"], d2["cueFormUntil"], d2["cueFormCd"] = 3, eng2.time + 4, 20
        self._cast(eng2, d2, "R")
        self.assertEqual(e2["hp"], 5000.0)


if __name__ == "__main__":
    unittest.main()
