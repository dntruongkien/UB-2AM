import math
import sys
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine  # noqa: E402

CC = ("stunUntil", "rootUntil", "slowUntil", "blindUntil", "knockbackUntil", "datDashUntil", "tauntUntil")


class TestTheAnhBearhug(unittest.TestCase):
    def _setup(self, enemy, gap=60.0):
        eng = GameEngine([
            {"id": "t", "name": "TheAnh", "team": "blue", "hero_id": "the_anh"},
            {"id": "e", "name": "Enemy", "team": "red", "hero_id": enemy},
        ])
        t, e = eng.heroes["t"], eng.heroes["e"]
        t["x"], t["y"] = 1800.0, 1400.0
        e["x"], e["y"] = 1800.0 + gap, 1400.0
        for h in (t, e):
            h["skillLevels"] = {"Q": 1, "E": 1, "R": 1}
            h["mana"] = h["maxMana"] = 1000.0
            h["hp"] = h["maxHp"] = 50000.0
        eng.minions.clear()
        return eng, t, e

    def _inp(self, src, dst, **keys):
        return {"aimAngle": math.atan2(dst["y"] - src["y"], dst["x"] - src["x"]), "aimX": dst["x"], "aimY": dst["y"], **keys}

    def _run(self, eng, seconds, inputs=None, each=None):
        for _ in range(int(seconds * 120)):
            for pid, inp in (inputs or {}).items():
                eng.set_input(pid, dict(inp))
            eng.step(1 / 120)
            if each:
                each()

    def _assert_free(self, eng, t):
        for k in CC:
            self.assertLessEqual(t[k], eng.time, k)

    def test_no_enemy_skill_controls_him_while_charging(self):
        """Từng chiêu của từng tướng đánh trúng lúc Thế Anh tụ lực: có thể mất máu, không bị khống chế."""
        heroes = GameEngine([{"id": "x", "name": "x", "team": "blue", "hero_id": "the_anh"}]).config["heroes"]
        controlled = set()
        for hid, tpl in heroes.items():
            for key in tpl.get("skills", {}):
                for charging in (True, False):
                    with self.subTest(hero=hid, skill=key, charging=charging), \
                            mock.patch("random.random", return_value=0.0), mock.patch("random.randint", return_value=6):
                        eng, t, e = self._setup(hid)
                        if hid == "the_anh" and key == "R":
                            continue  # kiểm tra riêng ở test_two_the_anh_charging_together
                        hit = []

                        def watch():
                            if charging:
                                t["rChargeUntil"] = eng.time + 1.0  # giữ trạng thái tụ lực để bắt cả đòn đến muộn
                                self._assert_free(eng, t)
                            elif any(t[k] > eng.time for k in CC):
                                hit.append(1)
                        if charging:
                            eng._cast_skill(t, "R", self._inp(t, e))
                            self.assertGreater(t["rChargeUntil"], 0.0)
                        eng._cast_skill(e, key, self._inp(e, t))
                        if hid != "the_anh":
                            self._run(eng, 0.3, {"e": self._inp(e, t)}, watch)
                        self._run(eng, 2.2, {"e": self._inp(e, t, attack=True)}, watch)
                        if hit:
                            controlled.add(hid + key)
        # Bình thường (không tụ lực) thì các chiêu này vẫn khống chế được: phép thử có trúng thật
        for name in ("dat_trinhQ", "minh_anhQ", "minh_anhE", "minh_anhR", "bachQ", "the_anhQ", "the_anhE", "dungE", "minhQ", "kienR", "dangQ", "dangR", "kaiQ"):
            self.assertIn(name, controlled)

    def test_charge_completes_and_throws_after_knockup(self):
        eng, t, e = self._setup("dat_trinh")
        eng._cast_skill(t, "R", self._inp(t, e))
        self._run(eng, 0.5)
        hp = t["hp"]
        eng._cast_skill(e, "Q", self._inp(e, t))
        self.assertLess(t["hp"], hp)
        self._assert_free(eng, t)
        self._run(eng, 0.6)
        self.assertGreater(e["knockbackUntil"], eng.time)  # địch bị ném đi

    def test_control_works_again_after_the_throw(self):
        eng, t, e = self._setup("dat_trinh")
        e["x"] += 2000.0
        eng._cast_skill(t, "R", self._inp(t, e))
        self._run(eng, 1.1)
        e["x"] = t["x"] + 60.0
        e["y"] = t["y"]
        eng._cast_skill(e, "Q", self._inp(e, t))
        self.assertGreater(t["stunUntil"], eng.time)

    def test_two_the_anh_charging_together(self):
        eng, t, e = self._setup("the_anh")
        eng._cast_skill(t, "R", self._inp(t, e))
        self._run(eng, 0.3)
        eng._cast_skill(e, "R", self._inp(e, t))
        hp = e["hp"]
        self._run(eng, 0.75)
        self.assertLess(e["hp"], hp)
        self.assertEqual(e["knockbackUntil"], 0.0)
        self._run(eng, 0.3)
        self.assertGreater(t["knockbackUntil"], eng.time)


if __name__ == "__main__":
    unittest.main()
