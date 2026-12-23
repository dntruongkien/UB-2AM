import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine  # noqa: E402


class TestCooldownWhileDead(unittest.TestCase):
    def _setup(self, hero):
        eng = GameEngine([
            {"id": "a", "name": "A", "team": "blue", "hero_id": hero},
            {"id": "b", "name": "B", "team": "red", "hero_id": "the_anh"},
        ])
        a = eng.heroes["a"]
        a["skillLevels"] = {"Q": 1, "E": 1, "R": 1}
        a["mana"] = a["maxMana"] = 1000.0
        eng.minions.clear()
        return eng, a

    def _run(self, eng, seconds):
        for _ in range(round(seconds * 120)):
            eng.step(1 / 120)

    def _kill(self, eng, a, respawn=10.0):
        eng._apply_damage_to_hero(a, 1e6, "b")
        self.assertFalse(a["alive"])
        a["respawnTimer"] = respawn

    def test_all_cooldowns_run_while_dead_and_through_respawn(self):
        eng, a = self._setup("the_anh")
        a.update({"cdQ": 3.0, "cdE": 8.0, "cdR": 20.0, "cdFlash": 60.0})
        self._kill(eng, a)
        self._run(eng, 5.0)
        self.assertFalse(a["alive"])
        snap = next(h for h in eng.get_snapshot_for_team("blue")["heroes"] if h["id"] == "a")
        self.assertEqual((snap["cdQ"], snap["cdE"], snap["cdR"], snap["cdFlash"]), (0.0, 3.0, 15.0, 55.0))
        self._run(eng, 7.0)
        self.assertTrue(a["alive"])
        self.assertAlmostEqual(a["cdR"], 8.0, places=1)  # không bị giảm hai lần ở lúc hồi sinh

    def test_multi_stage_skills_start_cooldown_on_death(self):
        for hero, key, cd, full in (("dat_trinh", "R", "cdR", "cueFormCd"), ("bach", "E", "cdE", "windCd")):
            with self.subTest(hero=hero):
                eng, a = self._setup(hero)
                eng._cast_skill(a, key, {"aimAngle": 0.0, "aimX": a["x"] + 200, "aimY": a["y"]})
                self._run(eng, 0.2)
                self.assertEqual(a[cd], 0.0)  # còn trong thời gian nối chiêu
                self._kill(eng, a)
                self._run(eng, 3.0)
                self.assertGreater(a[full], 3.0)
                self.assertAlmostEqual(a[cd], a[full] - 3.0, places=1)


if __name__ == "__main__":
    unittest.main()
