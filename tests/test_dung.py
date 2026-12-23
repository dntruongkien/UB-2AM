import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine  # noqa: E402


class TestDungPrison(unittest.TestCase):
    def _jail(self, hp_ratio):
        eng = GameEngine([
            {"id": "d", "name": "Dung", "team": "blue", "hero_id": "dung"},
            {"id": "e", "name": "Enemy", "team": "red", "hero_id": "kai"},
        ])
        d, e = eng.heroes["d"], eng.heroes["e"]
        d["x"], d["y"], e["x"], e["y"] = 1800.0, 1400.0, 1950.0, 1400.0
        d["skillLevels"] = {"Q": 1, "E": 1, "R": 1}
        d["mana"] = d["maxMana"] = 1000.0
        for h in (d, e):
            h["maxHp"] = 10000.0
        d["hp"], e["hp"] = 10000.0 * hp_ratio, 10000.0
        eng.minions.clear()
        eng.config["relics"] = []
        eng._cast_skill(d, "R", {"aimAngle": 0.0, "aimX": e["x"], "aimY": e["y"]})
        for _ in range(60):
            eng.step(1 / 120)
            if d["prisonId"]:
                break
        self.assertTrue(d["prisonId"])
        return eng, d, e

    def test_heals_part_of_max_hp_only(self):
        cfg = GameEngine([{"id": "d", "name": "D", "team": "blue", "hero_id": "dung"}]).config
        pct = cfg["heroes"]["dung"]["skills"]["R"]["healPercent"]
        _, d, _ = self._jail(0.2)
        self.assertAlmostEqual(d["hp"], 10000.0 * (0.2 + pct), delta=5.0)
        _, d, _ = self._jail(0.95)
        self.assertEqual(d["hp"], 10000.0)  # không vượt máu tối đa

    def test_stronger_only_inside_own_prison(self):
        eng, d, e = self._jail(0.5)
        bonus = eng.config["heroes"]["dung"]["skills"]["R"]["damageBonus"]
        self.assertTrue(next(h for h in eng.get_snapshot_for_team("blue")["heroes"] if h["id"] == "d")["prisonPower"])

        def hit(target, src):
            before = target["hp"]
            eng._apply_damage_to_hero(target, 100.0, src["id"])
            return before - target["hp"]

        self.assertAlmostEqual(hit(e, d), 100.0 * (1.0 + bonus))
        self.assertAlmostEqual(hit(d, e), 100.0)  # người bị nhốt không được cộng
        eng._release_prison(d["prisonId"])
        self.assertAlmostEqual(hit(e, d), 100.0)


if __name__ == "__main__":
    unittest.main()
