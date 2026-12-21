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
            {"id": "p1", "name": "Blue1", "team": "blue", "hero_id": "kien"},
            {"id": "p2", "name": "Red1", "team": "red", "hero_id": "bach"},
        ]
        return GameEngine(players)

    def test_minion_exp_last_hit_full_nearby_share(self):
        players = [
            {"id": "b1", "name": "B1", "team": "blue", "hero_id": "kien"},
            {"id": "b2", "name": "B2", "team": "blue", "hero_id": "minh"},
            {"id": "r1", "name": "R1", "team": "red", "hero_id": "bach"},
        ]
        engine = GameEngine(players)
        b1, b2 = engine.heroes["b1"], engine.heroes["b2"]
        m = {"id": "m_x", "team": "red", "kind": "melee", "x": b1["x"] + 50, "y": b1["y"], "hp": 10.0}
        b2["x"], b2["y"] = m["x"] + 100, m["y"]
        engine._hit_minion(m, 20, "b1")
        engine._on_minion_death(m)
        self.assertEqual(b1["exp"], 42)
        self.assertEqual(b2["exp"], round(42 * 0.4))
        self.assertEqual(engine.heroes["r1"]["exp"], 0)

        # Lính chết bởi lính/trụ: tướng đứng gần chỉ nhận phần chia sẻ
        b1["exp"] = 0
        m2 = dict(m, id="m_y", hp=10.0)
        engine._hit_minion(m2, 20, None)
        engine._on_minion_death(m2)
        self.assertEqual(b1["exp"], round(42 * 0.4))

    def test_passive_exp_over_time(self):
        engine = self._make_engine()
        cfg = engine.config["passiveExp"]
        steps = int(round(cfg["interval"] * 3 * engine.tick_rate)) + 1
        for _ in range(steps):
            engine.step(1.0 / engine.tick_rate)
        self.assertGreaterEqual(engine.heroes["p1"]["exp"], cfg["amount"] * 3)
        self.assertGreaterEqual(engine.heroes["p2"]["exp"], cfg["amount"] * 3)

    def test_tick_rate_at_least_60hz(self):
        engine = self._make_engine()
        self.assertGreaterEqual(engine.tick_rate, 60)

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

        # Không thể đánh red_nexus khi red_inhib / red_nt1 / red_nt2 còn sống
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

        # Phá toàn bộ lớp công trình ngoài -> mới phá được red_nexus -> blue thắng
        for sid in ("red_t1", "red_t2", "red_inhib", "red_nt1", "red_nt2"):
            engine.structures[sid]["hp"] = 0
        engine.damage_structure("red_nexus", 99999)
        self.assertEqual(engine.winner, "blue")

    def test_kien_skills_shunshin_chidori_susanoo_and_amaterasu(self):
        engine = GameEngine([
            {"id": "k1", "name": "Kien", "team": "blue", "hero_id": "kien"},
            {"id": "e1", "name": "Enemy", "team": "red", "hero_id": "dat_trinh"},
        ])
        k1 = engine.heroes["k1"]
        e1 = engine.heroes["e1"]
        k1["x"], k1["y"] = 1800.0, 1400.0
        e1["x"], e1["y"] = 1880.0, 1400.0

        # Chiêu bắt đầu ở cấp 0 (chưa mở khóa), R cần cấp 4 mới nâng được như Liên Quân
        self.assertEqual(k1["skillPoints"], 1)
        self.assertFalse(engine.upgrade_skill("k1", "R"))
        self.assertTrue(engine.upgrade_skill("k1", "Q"))
        engine.grant_exp("k1", 600)
        self.assertGreaterEqual(k1["level"], 4)
        self.assertTrue(engine.upgrade_skill("k1", "E"))
        self.assertTrue(engine.upgrade_skill("k1", "R"))

        # 1. Q (Thuấn Di Thuật): chặn đòn đánh thường -> ẩn thân, giảm 75% CD Chidori, tái kích hoạt choáng
        k1["cdE"] = 4.0
        engine.set_input("k1", {"skillQ": True, "aimAngle": 0.0})
        engine.step(1.0 / 60.0)
        self.assertGreater(k1["dodgeUntil"], engine.time)

        hp_before = k1["hp"]
        engine._apply_damage_to_hero(k1, 60.0, attacker_id="e1", is_basic=True)
        self.assertEqual(k1["hp"], hp_before)
        self.assertGreater(k1["stealthUntil"], engine.time)
        self.assertLessEqual(k1["cdE"], 1.1)
        self.assertEqual(k1["counterTarget"], "e1")

        # Tái kích hoạt Q -> hủy ẩn thân, dịch chuyển, gây sát thương & choáng
        engine.set_input("k1", {"skillQ": True, "aimAngle": 0.0})
        engine.step(1.0 / 60.0)
        self.assertLessEqual(k1["stealthUntil"], engine.time)
        self.assertGreater(e1["stunUntil"], engine.time)
        self.assertGreater(e1["amaterasuUntil"], engine.time)

        # 2. R (Susanoo) -> E (Chidori) -> gây choáng nhờ dấu ấn Susanoo & hồi máu
        e1["stunUntil"] = 0.0
        k1["cdE"] = 0.0
        k1["hp"] = 300.0
        k1["mana"] = 250.0
        engine.set_input("k1", {"skillR": True, "aimAngle": 0.0})
        engine.step(1.0 / 60.0)
        self.assertGreater(k1["susanooUntil"], engine.time)
        self.assertTrue(k1["indraReady"])
        self.assertGreater(e1["susanooMarkUntil"], engine.time)

        k1["x"], k1["y"] = 1750.0, 1400.0
        e1["x"], e1["y"] = 1860.0, 1400.0
        engine.set_input("k1", {"skillE": True, "aimAngle": 0.0})
        engine.step(1.0 / 60.0)
        self.assertGreater(k1["chidoriChargeUntil"], engine.time)
        self.assertEqual(k1["hp"], 300.0)
        engine.set_input("k1", {"aimAngle": 0.0})
        for _ in range(32):
            engine.step(1.0 / 60.0)
        self.assertGreater(k1["hp"], 300.0)
        self.assertGreater(e1["stunUntil"], engine.time)

        # 3. Tái kích hoạt R -> Mũi Tên Indra (chờ 1s rơi xuống mới gây sát thương)
        e1_hp_before = e1["hp"]
        engine.set_input("k1", {"skillR": True, "aimAngle": 0.0, "aimX": e1["x"], "aimY": e1["y"]})
        engine.step(1.0 / 60.0)
        self.assertFalse(k1["indraReady"])
        self.assertGreater(k1["cdR"], 0.0)
        self.assertEqual(e1["hp"], e1_hp_before)
        engine.set_input("k1", {})
        for _ in range(60):
            engine.step(1.0 / 60.0)
        self.assertLess(e1["hp"], e1_hp_before)

    def test_the_anh_sh_ride_and_bearhug_throw(self):
        engine = GameEngine([
            {"id": "t1", "name": "The Anh", "team": "blue", "hero_id": "the_anh"},
            {"id": "e1", "name": "Enemy", "team": "red", "hero_id": "dat_trinh"},
        ])
        t1, e1 = engine.heroes["t1"], engine.heroes["e1"]
        t1["level"] = 4
        t1["skillPoints"] = 3
        self.assertTrue(engine.upgrade_skill("t1", "Q"))
        self.assertTrue(engine.upgrade_skill("t1", "E"))
        self.assertTrue(engine.upgrade_skill("t1", "R"))

        # 0. Chiêu Q: đẩy ngực 1.5s -> nhận giáp ảo + hóa to 4s + tỏa vòng tròn gây dame nhỏ & làm chậm
        t1["x"], t1["y"] = 1700.0, 1400.0
        e1["x"], e1["y"] = 1790.0, 1400.0
        e1_hp_before = e1["hp"]
        engine.set_input("t1", {"skillQ": True, "aimAngle": 0.0})
        engine.step(1.0 / 60.0)
        self.assertGreater(t1["benchChargeUntil"], engine.time)
        engine.set_input("t1", {"aimAngle": 0.0})
        for _ in range(95):
            engine.step(1.0 / 60.0)
        self.assertGreater(t1["benchBuffUntil"], engine.time)
        self.assertGreater(t1["shield"], 0.0)
        self.assertLess(e1["hp"], e1_hp_before)
        self.assertGreater(e1["slowUntil"], engine.time)
        t1["benchBuffUntil"] = 0.0
        t1["shield"] = 0.0
        t1["shieldUntil"] = 0.0
        e1["slowUntil"] = 0.0

        # 1. Chiêu E: lái SH 2022 tăng tốc trong 3s, va vào địch -> xoay đáp đất, choáng 0.3s
        t1["x"], t1["y"] = 1700.0, 1400.0
        e1["x"], e1["y"] = 1900.0, 1400.0
        engine.set_input("t1", {"skillE": True, "aimAngle": 0.0})
        engine.step(1.0 / 60.0)
        self.assertGreater(t1["shRideUntil"], engine.time)
        self.assertGreater(t1["speedBoostUntil"], engine.time)
        hp_before = t1["hp"]
        engine._apply_damage_to_hero(t1, 100.0)
        self.assertAlmostEqual(hp_before - t1["hp"], 70.0, places=1)

        # Va chạm địch -> tắt SH, bật xoay 1 vòng, làm choáng 0.3s
        t1["x"], t1["y"] = 1860.0, 1400.0
        engine.set_input("t1", {"aimAngle": 0.0})
        engine.step(1.0 / 60.0)
        self.assertEqual(t1["shRideUntil"], 0.0)
        self.assertGreater(t1["shSpinUntil"], engine.time)
        self.assertGreater(e1["stunUntil"], engine.time)

        # 2. Chiêu R: tụ lực 1s, ôm hết địch trong vòng tròn ném bay 0.5s về vị trí con trỏ
        e1["stunUntil"] = 0.0
        t1["x"], t1["y"] = 1700.0, 1400.0
        e1["x"], e1["y"] = 1780.0, 1400.0
        e1_x_before = e1["x"]
        engine.set_input("t1", {"skillR": True, "aimAngle": 0.0, "aimX": 2240.0, "aimY": 1400.0})
        engine.step(1.0 / 60.0)
        self.assertGreater(t1["rChargeUntil"], engine.time)
        self.assertEqual(e1["x"], e1_x_before)
        engine.set_input("t1", {"aimAngle": 0.0, "aimX": 2240.0, "aimY": 1400.0})
        for _ in range(62):
            engine.step(1.0 / 60.0)
        # Bắt đầu bay 0.7s tới con trỏ (chưa chạm đất ngay)
        self.assertGreater(e1["knockbackUntil"], engine.time)
        self.assertLess(e1["x"], 2240.0)
        for _ in range(44):
            engine.step(1.0 / 60.0)
        self.assertAlmostEqual(e1["x"], 2240.0, delta=2.0)
        self.assertGreater(e1["stunUntil"], engine.time)


if __name__ == "__main__":
    unittest.main()
