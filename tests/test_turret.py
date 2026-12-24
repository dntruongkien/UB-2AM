import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.game_engine import GameEngine, dist  # noqa: E402

DT = 1 / 120


class TestTurretShot(unittest.TestCase):
    """Đạn trụ ghim mục tiêu: đi bộ hay lướt đều không né được, và chỉ trúng đúng người bị bắn."""

    def setUp(self):
        self.eng = GameEngine([
            {"id": "b", "name": "B", "team": "blue", "hero_id": "bach"},
            {"id": "b2", "name": "B2", "team": "blue", "hero_id": "dung"},
            {"id": "r", "name": "R", "team": "red", "hero_id": "dung"},
        ])
        self.eng._next_wave_time = 1e9
        for r in self.eng.relics:
            r["active"], r["timer"] = False, 1e9
        self.turret = next(s for s in self.eng.structures.values() if s["team"] == "red" and s["type"] == "turret")
        for st in self.eng.structures.values():
            st["cdTimer"] = 1e9
        self.turret["cdTimer"] = 0.0
        self.hero, self.ally = self.eng.heroes["b"], self.eng.heroes["b2"]
        self.ally["x"], self.ally["y"] = 300.0, 2700.0
        # Đứng về phía cầu của đội xanh, sát mép tầm trụ
        self._place(self.hero, self.turret["range"] - 5)

    def _place(self, h, d):
        h["x"] = self.turret["x"] - self.eng.ux * d
        h["y"] = self.turret["y"] - self.eng.uy * d

    def _shots(self):
        return [p for p in self.eng.projectiles if p.get("isTurret")]

    def _fire(self):
        self.eng.step(DT)
        self.assertEqual(len(self._shots()), 1)
        self.turret["cdTimer"] = 1e9

    def _run_until_gone(self, each=lambda: None, limit=5.0):
        for _ in range(int(limit / DT)):
            each()
            self.eng.step(DT)
            if not self._shots():
                return
        self.fail("đạn trụ không tới nơi")

    def test_running_sideways_or_away_still_gets_hit(self):
        for dx, dy in ((self.eng.nx, self.eng.ny), (-self.eng.ux, -self.eng.uy)):
            with self.subTest(dx=dx):
                self.setUp()
                self._fire()
                hp = self.hero["hp"]

                def run():
                    self.hero["x"] += dx * 300 * DT
                    self.hero["y"] += dy * 300 * DT

                self._run_until_gone(run)
                self.assertAlmostEqual(hp - self.hero["hp"], self.turret["damage"], delta=1.0)

    def test_blink_out_of_range_still_gets_hit(self):
        self._fire()
        hp = self.hero["hp"]
        self._place(self.hero, self.turret["range"] + 500)
        self._run_until_gone()
        self.assertGreater(dist(self.hero["x"], self.hero["y"], self.turret["x"], self.turret["y"]), self.turret["range"])
        self.assertAlmostEqual(hp - self.hero["hp"], self.turret["damage"], delta=1.0)

    def test_ally_in_the_way_is_not_hit(self):
        self._fire()
        self._place(self.ally, self.turret["range"] / 2)
        ally_hp, hp = self.ally["hp"], self.hero["hp"]
        self._run_until_gone()
        self.assertGreaterEqual(self.ally["hp"], ally_hp)
        self.assertLess(self.hero["hp"], hp)

    def test_stealth_does_not_drop_the_shot(self):
        self._fire()
        hp = self.hero["hp"]
        self.hero["stealthUntil"] = self.eng.time + 5
        self._run_until_gone()
        self.assertLess(self.hero["hp"], hp)

    def test_shot_disappears_when_target_dies_or_is_imprisoned(self):
        for field, value in (("alive", False), ("prisonId", "prison_x")):
            with self.subTest(field=field):
                self.setUp()
                self._fire()
                hp = self.hero["hp"]
                self.hero[field] = value
                if field == "alive":
                    self.hero["hp"], self.hero["respawnTimer"], hp = 0.0, 99.0, 0.0
                shot = self._shots()[0]
                self.assertFalse(self.eng._update_turret_shot(shot, DT))
                self.assertEqual(self.hero["hp"], hp)

    def test_minion_target_is_hit(self):
        self.hero["x"], self.hero["y"] = 300.0, 2700.0
        self.eng._spawn_minion_wave()
        m = next(m for m in self.eng.minions.values() if m["team"] == "blue")
        for mid in [k for k, v in self.eng.minions.items() if v is not m]:
            del self.eng.minions[mid]
        self._place(m, self.turret["range"] - 20)
        m["hp"] = m["maxHp"] = 5000.0
        self._fire()
        self._run_until_gone()
        self.assertAlmostEqual(5000.0 - m["hp"], self.turret["damage"], delta=1.0)


if __name__ == "__main__":
    unittest.main()
