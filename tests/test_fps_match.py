import os
import re
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server.fps_match import FpsMatch, SITES, PLANT_TIME, DEFUSE_TIME, BUY_TIME, BOMB_TIME, END_TIME, ROUND_TIME, SPAWN_ZONE, WEAPONS


def run(m, t0, seconds, step=0.05):
    t = t0
    ev = []
    while t < t0 + seconds:
        t += step
        ev += m.tick(t, step)
    return t, ev


def put(m, pid, x, z, t):
    """Đặt người chơi vào chỗ cần thử, không tính là đi tới đó."""
    m.players[pid].update(x=x, y=0.0, z=z, lastMove=t)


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

    def test_skin_follows_the_weapon_in_hand(self):
        self.atk["primary"] = "thunder"
        skin = lambda: next(p for p in self.m.public_state(0.0)["players"] if p["id"] == "a")["skin"]
        self.m.input("a", {"weapon": "thunder", "skin": "vandal_gaia"}, 0.0)
        self.assertEqual(skin(), "vandal_gaia")
        self.m.input("a", {"weapon": "ranger", "skin": None}, 0.0)
        self.assertIsNone(skin())
        self.m.input("a", {"weapon": "ghost", "skin": "phantom_oni"}, 0.0)  # không có Phantom trong tay
        self.assertIsNone(skin())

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

    def test_scoreboard_damage_and_assists(self):
        self.m.join("d2", "Def 2", 0.0)
        self.m.join("a2", "Atk 2", 0.0)
        helper = next(p for p in self.m.players.values() if p["squad"] == self.atk["squad"] and p is not self.atk)
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.dfn.update(armor=25, armorMax=25)
        self.m._damage(self.dfn, 40, helper, "ranger", False, t)
        self.assertEqual(helper["dmg"], 40, "phần giáp đỡ cũng là sát thương đã gây")
        self.m._damage(self.dfn, 160, self.atk, "thunder", True, t)
        self.assertEqual(self.atk["dmg"], 85, "chỉ tính máu và giáp còn lại, không tính phần thừa")
        self.assertEqual((self.atk["kills"], self.atk["assists"]), (1, 0))
        self.assertEqual((helper["kills"], helper["assists"]), (0, 1))
        row = next(p for p in self.m.public_state(t)["players"] if p["id"] == helper["id"])
        self.assertEqual((row["assists"], row["dmg"]), (1, 40))

    def test_small_or_old_damage_is_not_an_assist(self):
        self.m.join("d2", "Def 2", 0.0)
        self.m.join("a2", "Atk 2", 0.0)
        helper = next(p for p in self.m.players.values() if p["squad"] == self.atk["squad"] and p is not self.atk)
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.m._damage(self.dfn, 22, helper, "ranger", False, t)
        self.m._damage(self.dfn, 160, self.atk, "thunder", True, t)
        self.assertEqual(helper["assists"], 0, "dưới 25 sát thương thì không tính")
        self.m._spawn(self.dfn, t)
        self.m._damage(self.dfn, 30, helper, "ranger", False, t)
        self.m._spawn(self.dfn, t)
        self.m._damage(self.dfn, 160, self.atk, "thunder", True, t)
        self.assertEqual(helper["assists"], 0, "sát thương hiệp trước không tính")

    def test_own_grenade_gives_no_damage_score(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.m._damage(self.atk, 60, self.atk, "frag", False, t)
        self.assertEqual(self.atk["dmg"], 0)

    def test_armor_price_and_absorb(self):
        self.atk["credits"] = 1500
        self.assertIsNone(self.m.buy("a", "light"))
        self.assertEqual((self.atk["credits"], self.atk["armor"]), (1100, 25))
        self.assertIsNotNone(self.m.buy("a", "light"))  # đang đầy, không trừ tiền
        self.assertIsNone(self.m.buy("a", "heavy"))
        self.assertEqual((self.atk["credits"], self.atk["armor"]), (100, 50))
        self.assertIsNotNone(self.m.buy("a", "light"))  # giáp đang mặc tốt hơn
        self.assertIsNotNone(self.m.buy("d", "heavy"))  # 800 < 1000
        self.m._damage(self.atk, 40, self.dfn, "thunder", False, 1.0)
        self.assertEqual((self.atk["hp"], self.atk["armor"]), (86, 24))  # giáp chịu 26, máu mất 14
        self.m._damage(self.atk, 100, self.dfn, "thunder", False, 1.0)
        self.assertEqual((self.atk["hp"], self.atk["armor"]), (10, 0))  # giáp vỡ, phần dư vào máu

    def test_armor_kept_by_survivor_and_lost_on_death(self):
        self.atk["credits"] = self.dfn["credits"] = 2000
        self.m.buy("a", "heavy")
        self.m.buy("d", "heavy")
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.assertIsNotNone(self.m.buy("a", "light"))  # hết giờ mua
        self.atk["armor"] = 30
        self.m._damage(self.dfn, 149, self.atk, "longbow", True, t)
        self.assertEqual((self.dfn["alive"], self.dfn["hp"]), (True, 1))  # 150 máu cả giáp
        self.m._damage(self.dfn, 5, self.atk, "ranger", False, t)
        self.assertFalse(self.dfn["alive"])
        t, _ = run(self.m, t, END_TIME + 0.2)
        self.assertEqual(self.m.phase, "buy")
        self.assertEqual((self.atk["armor"], self.atk["armorMax"], self.dfn["armor"]), (30, 50, 0))
        self.assertIsNone(self.m.buy("a", "heavy"))  # mua lại để đầy giáp
        self.assertEqual(self.atk["armor"], 50)

    def test_refund_restores_money_and_previous_item(self):
        a = self.atk
        a["credits"] = 9000
        a["primary"] = "hornet"  # mang từ hiệp trước
        self.assertIsNotNone(self.m.refund("a", "hornet"))
        for item in ("thunder", "ghost", "light", "heavy", "smoke", "smoke"):
            self.assertIsNone(self.m.buy("a", item))
        self.assertIsNone(self.m.refund("a", "thunder"))  # đã bị Phantom đè: chỉ trả tiền
        self.assertEqual(a["primary"], "ghost")
        self.assertIsNone(self.m.refund("a", "ghost"))
        self.assertEqual((a["primary"], a["weapon"]), ("hornet", "hornet"))
        self.assertIsNone(self.m.refund("a", "heavy"))
        self.assertEqual((a["armor"], a["armorMax"]), (25, 25))
        self.assertIsNone(self.m.refund("a", "light"))
        self.assertIsNone(self.m.refund("a", "smoke"))
        self.assertIsNone(self.m.refund("a", "smoke"))
        self.assertIsNotNone(self.m.refund("a", "smoke"))
        self.assertEqual((a["credits"], a["armor"], a["utils"]["smoke"]), (9000, 0, 0))

    def test_refund_damaged_armor_from_last_round(self):
        a = self.atk
        a.update({"credits": 1000, "armor": 12, "armorMax": 50})
        self.assertIsNone(self.m.buy("a", "heavy"))
        self.assertIsNone(self.m.refund("a", "heavy"))
        self.assertEqual((a["credits"], a["armor"], a["armorMax"]), (1000, 12, 50))

    def test_refund_only_in_same_buy_phase(self):
        self.atk["credits"] = 9000
        self.m.buy("a", "thunder")
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.assertIsNotNone(self.m.refund("a", "thunder"))
        self.assertEqual(self.m.private_state("a")["refund"], {})
        self.m._end_round("atk", "time", t)
        run(self.m, t, END_TIME + 0.2)
        self.assertEqual((self.m.phase, self.atk["primary"]), ("buy", "thunder"))
        self.assertIsNotNone(self.m.refund("a", "thunder"))  # mua từ hiệp trước

    def test_armor_reset_on_side_swap(self):
        self.m.round = self.m.half_rounds
        self.atk["armor"] = self.atk["armorMax"] = 50
        self.m._after_end(1.0)
        self.assertEqual(self.atk["armor"], 0)

    def test_far_claimed_distance_rejected(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.dfn.update(x=0, z=-20)
        self.m.shot("a", {"weapon": "ranger", "hits": [{"target": "d", "zone": "head", "dist": 5}]}, t)
        self.assertEqual(self.dfn["hp"], 100)

    def test_plant_then_defuse(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        sx, sz, _ = SITES["A"]
        put(self.m, "a", sx, sz, t)
        self.assertIsNone(self.m.action("a", "plant", True, t + 0.01))
        t, ev = run(self.m, t, PLANT_TIME + 0.2)
        self.assertEqual(self.m.phase, "planted")
        self.assertTrue(any(e["type"] == "planted" for e in ev))
        put(self.m, "d", sx + 1, sz, t)
        self.assertIsNone(self.m.action("d", "defuse", True, t + 0.01))
        t, ev = run(self.m, t, DEFUSE_TIME + 0.2)
        self.assertTrue(any(e["type"] == "round_end" and e["reason"] == "defuse" for e in ev))

    def _planted(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        sx, sz, _ = SITES["A"]
        put(self.m, "a", sx, sz, t)
        self.m.action("a", "plant", True, t + 0.01)
        t, _ = run(self.m, t, PLANT_TIME + 0.2)
        self.assertEqual(self.m.phase, "planted")
        put(self.m, "d", sx + 1, sz, t)
        return t

    def test_half_defuse_is_kept(self):
        t = self._planted()
        self.m.action("d", "defuse", True, t)
        t, ev = run(self.m, t, DEFUSE_TIME / 2 + 0.2)
        self.assertEqual([e["by"] for e in ev if e["type"] == "defuse_half"], ["d"])
        self.m.action("d", "defuse", False, t)
        self.assertTrue(self.m.public_state(t)["bomb"]["half"])
        t, _ = run(self.m, t, 1.0)
        self.m.action("d", "defuse", True, t)
        self.assertAlmostEqual(self.m.public_state(t)["players"][1]["actT"], DEFUSE_TIME / 2)
        t, ev = run(self.m, t, DEFUSE_TIME / 2 - 0.3)
        self.assertEqual((self.m.phase, ev), ("planted", []))
        t, ev = run(self.m, t, 0.5)
        self.assertTrue(any(e["type"] == "round_end" and e["reason"] == "defuse" for e in ev))
        run(self.m, t, END_TIME + 0.2)
        self.assertFalse(self.m.bomb["half"], "hiệp mới phải gỡ lại từ đầu")

    def test_defuse_released_before_half_starts_over(self):
        t = self._planted()
        self.m.action("d", "defuse", True, t)
        t, _ = run(self.m, t, DEFUSE_TIME / 2 - 0.2)
        self.m.action("d", "defuse", False, t)
        self.assertFalse(self.m.bomb["half"])
        self.m.action("d", "defuse", True, t)
        t, _ = run(self.m, t, DEFUSE_TIME - 0.3)
        self.assertEqual(self.m.phase, "planted")
        run(self.m, t, 0.5)
        self.assertNotEqual(self.m.phase, "planted")

    def test_moving_cancels_plant_and_bomb_explodes(self):
        t, _ = run(self.m, 0, BUY_TIME + 0.1)
        sx, sz, _ = SITES["B"]
        put(self.m, "a", sx, sz, t)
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


class MoveAndAmmoCheckTest(unittest.TestCase):
    """Server chặn chạy quá nhanh và bắn quá số đạn, nhưng không phạt người mạng yếu."""

    def setUp(self):
        self.m = FpsMatch(0.0, "campus")
        self.m.join("a", "Atk", 0.0)
        self.m.join("d", "Def", 0.0)
        self.t, _ = run(self.m, 0, BUY_TIME + 0.1)
        self.p = self.m.players["a"]
        put(self.m, "a", 0.0, 0.0, self.t)
        self.m._reset_move(self.p, self.t)

    def send(self, t, x, y=0.0, **extra):
        self.m.input("a", {"x": x, "y": y, "z": 0.0, "fix": self.p["fix"], **extra}, t)

    def run_for(self, seconds, speed, x=0.0, step=0.05):
        """Chạy đều theo trục x, mỗi tin cách nhau step giây."""
        for _ in range(round(seconds / step)):
            self.t += step
            x += speed * step
            self.send(self.t, x)
        return x

    def test_normal_run_is_never_held(self):
        x = self.run_for(10, 5.35)
        self.assertAlmostEqual(self.p["x"], x)
        self.assertEqual(self.p["fix"], 0)

    def test_teleport_is_ignored_then_pulled_back(self):
        self.t += 0.05
        self.send(self.t, 60.0)
        self.assertEqual(self.p["x"], 0.0)
        for _ in range(24):
            self.t += 0.05
            self.send(self.t, 60.0)
        self.assertEqual((self.p["x"], self.p["fix"]), (0.0, 1))
        self.assertEqual(self.m.private_state("a")["fix"], 1)
        self.send(self.t + 0.05, 1.0, fix=0)  # tin gửi trước khi client biết mình bị kéo về
        self.assertEqual(self.p["x"], 0.0)
        self.send(self.t + 0.05, 0.2)
        self.assertEqual(self.p["x"], 0.2)

    def test_speed_hack_gains_nothing(self):
        for step in (0.05, 0.25, 0.5):  # gửi thưa ra cũng không được cộng thêm quãng đường
            with self.subTest(step=step):
                self.setUp()
                self.run_for(8, 9.0, step=step)
                self.assertLess(self.p["x"], 8 * 5.9 + 3.1)
                self.assertGreater(self.p["fix"], 0)

    def test_two_second_stall_is_forgiven(self):
        x = self.run_for(1, 5.35)
        sent = self.t
        self.t += 2.0
        for i in range(1, 41):  # 40 tin bị dồn tới cùng lúc
            self.send(self.t + i * 0.001, x + 5.35 * 0.05 * i)
        self.assertAlmostEqual(self.p["x"], x + 5.35 * 2.0)
        self.assertEqual(self.p["fix"], 0)
        self.assertGreater(self.t, sent)

    def test_jump_and_fall_allowed_but_not_flying_up(self):
        self.t += 0.05
        self.send(self.t, 0.0, 0.83)
        self.assertEqual(self.p["y"], 0.83)
        self.t += 0.05
        self.send(self.t, 0.0, 12.0)
        self.assertEqual(self.p["y"], 0.83)
        self.p["y"] = 9.0
        self.send(self.t + 0.05, 0.0, 0.0)
        self.assertEqual(self.p["y"], 0.0)

    def fire(self, weapon):
        return bool(self.m.shot("a", {"weapon": weapon}, self.t))

    def test_magazine_needs_a_reload(self):
        self.p["primary"] = "thunder"
        shots = 0
        for _ in range(60):
            self.t += 1 / 9.75
            shots += self.fire("thunder")
        self.assertLess(shots, 60)
        self.assertGreaterEqual(shots, 25)

    def test_ammo_runs_out_and_refills_next_life(self):
        shots = 0
        for _ in range(80):  # nghỉ đủ lâu để nạp giữa các phát, vẫn chỉ có 12 + 36 viên
            self.t += 2.0
            shots += self.fire("ranger")
        self.assertEqual(shots, 48)
        self.assertEqual(self.m.private_state("a")["ammo"]["secondary"], [0, 0])
        self.m._spawn(self.p, self.t)
        self.t += 1
        self.assertTrue(self.fire("ranger"))

    def test_early_reload_is_not_punished(self):
        self.p["primary"] = "thunder"
        for burst in (10, 25):
            for _ in range(burst):
                self.t += 1 / 9.75
                self.assertTrue(self.fire("thunder"))
            self.t += 2.5 - 0.5  # phát cuối tới trễ nửa giây nên khoảng nghỉ trông ngắn hơn lúc nạp
        self.t += 0.5
        self.assertTrue(self.fire("thunder"))

    def test_weapon_numbers_match_client(self):
        with open(os.path.join(os.path.dirname(__file__), "..", "public", "js", "tactical.js"), encoding="utf8") as f:
            src = f.read()
        for wid, w in WEAPONS.items():
            if wid == "knife":
                continue
            block = re.search(r"\n  %s: \{\n.*?\n  \},\n" % wid, src, re.S).group()
            for key in ("rate", "mag", "reserve", "reload"):
                self.assertEqual(float(re.search(r"\b%s: ([\d.]+)" % key, block).group(1)), w[key], (wid, key))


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
        self.assertAlmostEqual(atk["x"], 69.0, delta=4)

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

    def test_buy_phase_moves_only_inside_spawn_zone(self):
        m = FpsMatch(0.0, "campus", warmup=False)
        m.join("a", "A", 0.0, squad=1)
        m.join("d", "D", 0.0, squad=2)
        m.start(0.0)
        a = m.players["a"]
        sx, sz, _ = m.spawns["atk"]
        seq = a["spawnSeq"]
        m.input("a", {"x": sx - 2, "z": sz + 1, "seq": seq}, 1.0)
        self.assertEqual((a["x"], a["z"]), (sx - 2, sz + 1))
        m.input("a", {"x": sx - 30, "z": sz, "seq": seq}, 1.1)
        self.assertAlmostEqual(a["x"], sx - SPAWN_ZONE)
        self.assertEqual(m.shot("a", {"weapon": "ranger", "hits": []}, 1.2), [])  # vẫn chưa được bắn
        m.input("a", {"x": sx, "z": sz, "seq": seq - 1}, 1.3)
        self.assertAlmostEqual(a["x"], sx - SPAWN_ZONE, msg="tin gửi từ hiệp trước phải bị bỏ")
        run(m, 1.3, BUY_TIME)
        m.input("a", {"x": sx - 10, "z": sz, "seq": seq}, 17.0)
        self.assertEqual(a["x"], sx - 10)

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

    def _campus(self):
        m = FpsMatch(0.0, "campus", warmup=False)
        m.join("a", "A", 0.0, squad=1)
        m.join("d", "D", 0.0, squad=2)
        m.start(0.0)
        t, _ = run(m, 0, BUY_TIME + 0.1)
        return m, t

    def test_smoke_pops_where_it_lands(self):
        m, t = self._campus()
        m.players["a"].update(x=0, y=0, z=0)
        m.players["a"]["utils"]["smoke"] = 1
        tid = m.throw("a", {"kind": "smoke", "pos": [0, 1.5, 0], "vel": [12, 2, 0]}, t)[0]["id"]
        # Khói nằm yên trên sàn sau 1.4 s, sớm hơn ngòi 2.6 s: phải bung ngay ở chỗ rơi
        ev = m.detonate("a", {"id": tid, "pos": [13, 0.07, 0], "los": []}, t + 1.4)
        self.assertEqual(ev[0]["pos"], [13, 0.07, 0])
        self.assertEqual(m.smokes[0]["pos"], [13, 0.07, 0])

    def test_unreported_smoke_does_not_pop_on_thrower(self):
        m, t = self._campus()
        m.players["a"].update(x=0, y=0, z=0)
        m.players["a"]["utils"]["smoke"] = 1
        m.throw("a", {"kind": "smoke", "pos": [0, 1.5, 0], "vel": [12, 2, 0]}, t)
        _, ev = run(m, t, 5)
        pos = next(e for e in ev if e["type"] == "detonate")["pos"]
        self.assertGreater(pos[0], 5)

    def test_own_frag_behind_wall_does_not_hurt_thrower(self):
        for los, hurt in (([], False), (["a"], True)):
            m, t = self._campus()
            m.players["a"].update(x=0, y=0, z=0)
            m.players["a"]["utils"]["frag"] = 1
            tid = m.throw("a", {"kind": "frag", "pos": [0, 1.5, 0], "vel": [0, 0, 1]}, t)[0]["id"]
            m.detonate("a", {"id": tid, "pos": [0, 0.1, 1.5], "los": los}, t + 2)
            self.assertEqual(m.players["a"]["hp"] < 100, hurt)

    def test_bomb_explosion_strips_weapons_of_the_dead(self):
        m, t = self._campus()
        sx, sz, _ = m.sites["A"]
        m.players["a"].update(x=sx, y=0, z=sz)
        self.assertIsNone(m.action("a", "plant", True, t))
        t, _ = run(m, t, PLANT_TIME + 0.2)
        self.assertEqual(m.phase, "planted")
        m.players["d"].update(x=sx + 2, y=0, z=sz, primary="ghost")
        m.players["a"].update(x=sx + 60, y=0, z=sz)
        _, ev = run(m, t, BOMB_TIME + 0.2)
        self.assertTrue(any(e["type"] == "exploded" for e in ev))
        self.assertFalse(m.players["d"]["alive"])
        self.assertIsNone(m.players["d"]["primary"])
