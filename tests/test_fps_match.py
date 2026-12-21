import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server.fps_match import FpsMatch, SITES, PLANT_TIME, DEFUSE_TIME, BUY_TIME, BOMB_TIME, ROUND_TIME


def run(m, t0, seconds, step=0.05):
    t = t0
    ev = []
    while t < t0 + seconds:
        t += step
        ev += m.tick(t, step)
    return t, ev


class FpsMatchTest(unittest.TestCase):
    def setUp(self):
        self.m = FpsMatch(0.0)
        self.m.join("a", "Atk", 0.0)
        self.m.join("d", "Def", 0.0)
        self.atk = self.m.players["a"]
        self.dfn = self.m.players["d"]

    def test_two_players_start_round_on_opposite_sides(self):
        self.assertEqual(self.m.phase, "buy")
        self.assertEqual(self.m.round, 1)
        self.assertEqual(self.m.side_of(self.atk["squad"]), "atk")
        self.assertEqual(self.m.side_of(self.dfn["squad"]), "def")
        self.assertEqual(self.m.bomb["carrier"], "a")

    def test_buy_spends_credits_and_only_in_buy_phase(self):
        self.assertIsNotNone(self.m.buy("a", "thunder"))  # 800 < 2900
        self.assertIsNone(self.m.buy("a", "magnum"))
        self.assertEqual(self.atk["credits"], 0)
        run(self.m, 0, BUY_TIME + 0.1)
        self.assertEqual(self.m.phase, "live")
        self.assertIsNotNone(self.m.buy("a", "smoke"))

    def test_headshot_kill_ends_round_by_elimination(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.dfn.update(x=0, z=13)
        self.atk.update(x=0, z=23)
        ev = self.m.shot("a", {"weapon": "ranger", "hits": [{"target": "d", "zone": "head", "dist": 10}]}, t)
        self.assertEqual(self.dfn["hp"], 22)
        ev = self.m.shot("a", {"weapon": "ranger", "hits": [{"target": "d", "zone": "body", "dist": 10}]}, t + 0.05)
        self.assertEqual(self.dfn["hp"], 22, "bắn nhanh hơn tốc độ súng phải bị bỏ qua")
        ev = self.m.shot("a", {"weapon": "ranger", "hits": [{"target": "d", "zone": "body", "dist": 10}]}, t + 0.2)
        self.assertFalse(self.dfn["alive"])
        self.assertTrue(any(e["type"] == "round_end" and e["winner"] == "atk" for e in ev))
        self.assertEqual(self.m.score[self.atk["squad"]], 1)

    def test_far_claimed_distance_rejected(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.dfn.update(x=0, z=-20)
        self.m.shot("a", {"weapon": "ranger", "hits": [{"target": "d", "zone": "head", "dist": 5}]}, t)
        self.assertEqual(self.dfn["hp"], 100)

    def test_plant_then_defuse(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        sx, sz, _ = SITES["A"]
        self.m.input("a", {"x": sx, "z": sz, "yaw": 0}, t)
        self.assertIsNone(self.m.action("a", "plant", True, t + 0.01))
        t, ev = run(self.m, t, PLANT_TIME + 0.2)
        self.assertEqual(self.m.phase, "planted")
        self.assertTrue(any(e["type"] == "planted" for e in ev))
        self.m.input("d", {"x": sx + 1, "z": sz}, t)
        self.assertIsNone(self.m.action("d", "defuse", True, t + 0.01))
        t, ev = run(self.m, t, DEFUSE_TIME + 0.2)
        self.assertTrue(any(e["type"] == "round_end" and e["reason"] == "defuse" for e in ev))

    def test_moving_cancels_plant_and_bomb_explodes(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        sx, sz, _ = SITES["B"]
        self.m.input("a", {"x": sx, "z": sz}, t)
        self.m.action("a", "plant", True, t + 0.01)
        t, _ = run(self.m, t, 1.0)
        self.m.input("a", {"x": sx + 0.5, "z": sz}, t)
        t, _ = run(self.m, t, PLANT_TIME)
        self.assertEqual(self.m.phase, "live")
        self.m.action("a", "plant", True, t)
        t, _ = run(self.m, t, PLANT_TIME + 0.2)
        self.assertEqual(self.m.phase, "planted")
        t, ev = run(self.m, t, BOMB_TIME + 0.2)
        self.assertTrue(any(e["type"] == "round_end" and e["reason"] == "bomb" for e in ev))

    def test_time_out_defenders_win_and_next_round(self):
        t, ev = run(self.m, 0, BUY_TIME + ROUND_TIME + 0.3)
        self.assertTrue(any(e["type"] == "round_end" and e["reason"] == "time" and e["winner"] == "def" for e in ev))
        t, ev = run(self.m, t, 5.2)
        self.assertEqual(self.m.round, 2)
        self.assertEqual(self.dfn["credits"], 800 + 3000)
        self.assertEqual(self.atk["credits"], 800 + 1900)

    def test_frag_damages_enemy(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.dfn.update(x=0, z=0)
        self.atk.update(x=0, z=2)
        self.m.buy  # mua lựu đạn không còn được, cho thẳng
        self.atk["utils"]["frag"] = 1
        self.m.throw("a", {"kind": "frag", "pos": [0, 1.5, 2], "vel": [0, 0, -1]}, t)
        t, ev = run(self.m, t, 2.2)
        self.assertLess(self.dfn["hp"], 100)


if __name__ == "__main__":
    unittest.main()


class FpsRoomsTest(unittest.TestCase):
    def setUp(self):
        from server.fps_rooms import FpsRooms
        self.rooms = FpsRooms(["kien", "bach", "minh"])

    def test_room_flow_to_match_on_campus(self):
        r = self.rooms.create("a", "Kien")
        self.assertEqual(len(r.code), 5)
        self.rooms.join("b", "Bach", r.code.lower())
        self.assertEqual(r.members["b"]["squad"], 2)
        self.assertIsNotNone(self.rooms.start("b", 0.0), "chỉ chủ phòng được bắt đầu")
        self.assertIsNone(self.rooms.start("a", 0.0))
        self.assertEqual(r.state, "select")
        self.assertIsNone(self.rooms.pick("a", "kien"))
        err, ev = self.rooms.lock("a", 1.0)
        self.assertIsNone(err)
        self.assertEqual(r.state, "select")
        # b không chọn: hết giờ thì được chọn ngẫu nhiên
        out = self.rooms.tick(31.0, 0.05)
        self.assertEqual(r.state, "playing")
        m = r.match
        self.assertEqual(m.map_id, "campus")
        self.assertEqual(m.win_rounds, 8)
        self.assertEqual(m.phase, "buy")
        self.assertEqual(m.players["a"]["hero"], "kien")
        self.assertIn(m.players["b"]["hero"], ["kien", "bach", "minh"])
        # xuất phát ở cổng chính / sân Tây
        atk = m.players["a"] if m.side_of(m.players["a"]["squad"]) == "atk" else m.players["b"]
        self.assertAlmostEqual(atk["x"], 65.0, delta=4)

    def test_teammates_cannot_pick_same_hero_and_forfeit(self):
        r = self.rooms.create("a", "A")
        self.rooms.join("b", "B", r.code)
        self.rooms.join("c", "C", r.code)  # đội 1 cùng a
        self.assertEqual(r.members["c"]["squad"], 1)
        self.rooms.start("a", 0.0)
        self.assertIsNone(self.rooms.pick("a", "kien"))
        self.assertIsNotNone(self.rooms.pick("c", "kien"))
        self.assertIsNone(self.rooms.pick("b", "kien"))  # đội khác được trùng
        for pid in "abc":
            if not r.members[pid]["hero"]:
                self.rooms.pick(pid, "minh")
            self.rooms.lock(pid, 1.0)
        self.assertEqual(r.state, "playing")
        _, ev = self.rooms.leave("b", 2.0)
        self.assertTrue(any(e["type"] == "game_over" and e["squad"] == 1 for e in ev))
        self.rooms.tick(2.0 + 11, 0.05)
        self.assertEqual(r.state, "lobby")
        self.assertEqual(r.last_result["squad"], 1)

    def test_first_to_8_wins(self):
        m = FpsMatch(0.0, "campus", win_rounds=8, half_rounds=7, warmup=False)
        m.join("a", "A", 0.0, squad=1)
        m.join("d", "D", 0.0, squad=2)
        m.start(0.0)
        t = 0.0
        for _ in range(7):
            t, _ = run(m, t, BUY_TIME + ROUND_TIME + 5.6)
        self.assertEqual(m.round, 8)
        self.assertTrue(m.swapped, "đổi phe sau hiệp 7")
        self.assertEqual(m.score[2], 7)
        # Hiệp 8: đội 2 sang công. Cho đội 2 thắng hiệp này -> chạm 8 là thắng
        m.score[2] = 7
        m._end_round(m.side_of(2), "elim", t)
        t, ev = run(m, t, 5.2)
        self.assertEqual(m.phase, "gameover")
        self.assertEqual(m.score[2], 8)
        self.assertEqual(m.result["squad"], 2)

    def test_campus_detonate_from_thrower_with_los(self):
        m = FpsMatch(0.0, "campus", warmup=False)
        m.join("a", "A", 0.0, squad=1)
        m.join("d", "D", 0.0, squad=2)
        m.start(0.0)
        t, _ = run(m, 0, BUY_TIME + 0.1)
        m.players["a"].update(x=0, y=0, z=2)
        m.players["d"].update(x=0, y=0, z=0)
        m.players["a"]["utils"]["frag"] = 1
        ev = m.throw("a", {"kind": "frag", "pos": [0, 1.5, 2], "vel": [0, 0, -1]}, t)
        tid = ev[0]["id"]
        self.assertEqual(m.detonate("a", {"id": tid, "pos": [0, 0.1, 0.5], "los": []}, t + 0.5), [])  # quá sớm
        ev = m.detonate("a", {"id": tid, "pos": [0, 0.1, 0.5], "los": []}, t + 2.0)
        self.assertTrue(any(e["type"] == "detonate" for e in ev))
        self.assertEqual(m.players["d"]["hp"], 100, "bị tường che thì không trúng")
