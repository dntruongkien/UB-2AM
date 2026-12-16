import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.room_manager import RoomManager
from server.game_engine import GameEngine


class TestRoomManager(unittest.TestCase):
    def test_create_room_and_no_bots(self):
        rm = RoomManager()
        room = rm.create_room("p1", "Kien")
        self.assertEqual(len(room.code), 6)
        self.assertEqual(len(room.players), 1)
        self.assertEqual(room.host_id, "p1")
        # Đảm bảo không có bot nào được tự thêm
        self.assertFalse(any(getattr(p, "is_bot", False) for p in room.players.values()))

    def test_max_5_per_team_and_host_transfer(self):
        rm = RoomManager()
        room = rm.create_room("p1", "P1")
        # Đã có P1 ở blue, thêm 4 người nữa vào blue (tổng 5)
        for i in range(2, 6):
            ok, _ = rm.join_room(room.code, f"p{i}", f"P{i}", preferred_team="blue")
            self.assertTrue(ok)
        # Người thứ 6 xin vào blue phải bị từ chối hoặc không vượt quá 5
        ok, err = rm.switch_team(room.code, "p1", "blue")
        self.assertEqual(sum(1 for p in room.players.values() if p.team == "blue"), 5)
        # Thêm người thứ 6 vào phòng sẽ tự qua red
        ok6, _ = rm.join_room(room.code, "p6", "P6")
        self.assertTrue(ok6)
        self.assertEqual(room.players["p6"].team, "red")
        # Không cho chuyển qua blue khi blue đã đủ 5
        ok_sw, _ = rm.switch_team(room.code, "p6", "blue")
        self.assertFalse(ok_sw)

        # Chủ phòng p1 rời đi -> chuyển quyền host cho người khác
        rm.leave_room("p1")
        self.assertNotEqual(room.host_id, "p1")
        self.assertIn(room.host_id, room.players)


class TestGameEngine(unittest.TestCase):
    def _make_engine(self):
        players = [
            {"id": "p1", "name": "Blue1", "team": "blue", "hero_id": "kai"},
            {"id": "p2", "name": "Red1", "team": "red", "hero_id": "lyra"},
        ]
        return GameEngine(players)

    def test_tick_rate_is_60hz(self):
        engine = self._make_engine()
        self.assertEqual(engine.tick_rate, 60)

    def test_wasd_diagonal_movement_normalized(self):
        engine = self._make_engine()
        p1 = engine.heroes["p1"]
        start_x, start_y = p1["x"], p1["y"]
        engine.set_input("p1", {"up": True, "right": True, "down": False, "left": False, "aimAngle": 0})
        engine.step(1.0 / 60.0)
        dx = p1["x"] - start_x
        dy = p1["y"] - start_y
        dist = (dx * dx + dy * dy) ** 0.5
        max_step = p1["speed"] / 60.0
        self.assertLessEqual(dist, max_step + 1e-4)
        self.assertGreater(dist, 0)

    def test_structure_layer_protection(self):
        engine = self._make_engine()
        # Không thể đánh red_t2 khi red_t1 còn sống
        red_t2 = engine.structures["red_t2"]
        hp_before = red_t2["hp"]
        engine.damage_structure("red_t2", 500)
        self.assertEqual(red_t2["hp"], hp_before)

        # Phá red_t1 xong mới đánh được red_t2
        engine.structures["red_t1"]["hp"] = 0
        engine.damage_structure("red_t2", 500)
        self.assertEqual(red_t2["hp"], hp_before - 500)

        # Không thể đánh red_nexus khi red_t2 còn sống
        red_nexus = engine.structures["red_nexus"]
        nexus_hp = red_nexus["hp"]
        engine.damage_structure("red_nexus", 500)
        self.assertEqual(red_nexus["hp"], nexus_hp)

    def test_bush_stealth_hides_from_enemy_unless_attacking(self):
        engine = self._make_engine()
        p1 = engine.heroes["p1"]
        p2 = engine.heroes["p2"]
        # Đặt p1 vào bụi cỏ top_left, p2 đứng ngoài bụi
        bush = engine.config["bushes"][0]
        p1["x"] = bush["x"] + 50
        p1["y"] = bush["y"] + 40
        p1["lastAttackTime"] = -10.0
        p2["x"] = 2000
        p2["y"] = 450

        red_snap = engine.get_snapshot_for_team("red")
        visible_ids = {h["id"] for h in red_snap["heroes"]}
        self.assertNotIn("p1", visible_ids)

        # Khi p1 vừa tấn công -> lộ tầm nhìn trong 1.5s
        p1["lastAttackTime"] = engine.time
        red_snap_after = engine.get_snapshot_for_team("red")
        visible_ids_after = {h["id"] for h in red_snap_after["heroes"]}
        self.assertIn("p1", visible_ids_after)

    def test_exp_and_level_up_and_victory(self):
        engine = self._make_engine()
        p1 = engine.heroes["p1"]
        base_max_hp = p1["maxHp"]
        engine.grant_exp("p1", 120)
        self.assertGreaterEqual(p1["level"], 2)
        self.assertGreater(p1["maxHp"], base_max_hp)

        # Phá red_t1, red_t2, rồi red_nexus -> blue thắng
        engine.structures["red_t1"]["hp"] = 0
        engine.structures["red_t2"]["hp"] = 0
        engine.damage_structure("red_nexus", 99999)
        self.assertEqual(engine.winner, "blue")


if __name__ == "__main__":
    unittest.main()
