import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine  # noqa: E402


class TestEffectLifetime(unittest.TestCase):
    """Client nhận ra một hiệu ứng nhờ maxTtl, nên số này phải giữ nguyên qua các snapshot."""

    def _max_ttls(self, eng, etype, seconds=1.0):
        seen = []
        for _ in range(int(seconds * 60)):
            eng.step(1 / 60)
            seen += [e["maxTtl"] for e in eng.get_snapshot_for_team("blue")["effects"] if e["type"] == etype]
        return seen

    def _engine(self, hero_id):
        eng = GameEngine([{"id": "p", "name": "P", "team": "blue", "hero_id": hero_id}])
        h = eng.heroes["p"]
        h["skillLevels"] = {"Q": 1, "E": 1, "R": 1}
        h["mana"] = h["maxMana"] = 1000.0
        for r in eng.relics:
            r["active"], r["timer"] = False, 99.0
        return eng, h

    def test_bach_ready_keeps_one_max_ttl(self):
        eng, h = self._engine("bach")
        eng._cast_skill(h, "R", {"aimAngle": 0.0, "aimX": h["x"] + 100, "aimY": h["y"]})
        seen = self._max_ttls(eng, "bach_kunai_ready")
        self.assertGreater(len(seen), 5)
        self.assertEqual(set(seen), {0.4})

    def test_relic_heal_keeps_one_max_ttl(self):
        eng, h = self._engine("dung")
        relic = eng.relics[0]
        relic["active"] = True
        h["x"], h["y"] = relic["x"], relic["y"]
        seen = self._max_ttls(eng, "levelup")
        self.assertGreater(len(seen), 5)
        self.assertEqual(set(seen), {0.55})


if __name__ == "__main__":
    unittest.main()
