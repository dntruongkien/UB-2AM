"""Chế độ Trái Lạ: đánh, lên cấp, trái, lưu tiến trình, chặn gian lận."""
import json
import math
import os
import random
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server import fruit_world as fw
from server.accounts import AccountStore

try:
    from aiohttp.test_utils import TestClient, TestServer
except ImportError:
    TestClient = None

HEROES = ["kien", "bach"]


class Base(unittest.TestCase):
    def setUp(self):
        self.w = fw.FruitWorld(0.0, HEROES, rng=random.Random(7))
        self.t = 0.0

    def join(self, pid="a", uid=1, at=None, **progress):
        self.w.now = self.t
        p = self.w.join(pid, uid, pid.upper(), {**fw.new_progress(), **progress})
        if at:
            p["x"], p["z"] = at
            p["hp"] = fw.max_hp(p["g"])
        return p

    def run_for(self, sec, keep=True):
        for _ in range(round(sec / 0.05)):
            self.t += 0.05
            self.w.step(self.t, 0.05)

    def do(self, pid, kind, **d):
        self.w.handle(pid, kind, d, self.t)

    def evs(self, kind):
        return [e for _, e in self.w.events if e["e"] == kind]

    def mob(self, kind, x, z):
        """Chỉ để lại một con quái, đứng yên tại (x, z)."""
        self.w.mobs.clear()
        zone = next((q for q in fw.CFG["zones"] if q["mob"] == kind), None)
        m = self.w._spawn_mob(kind, zone)
        m["x"], m["z"], m["home"], m["until"] = x, z, (x, z), self.t + 99
        return m


class MapTest(Base):
    def test_places_are_reachable(self):
        c = self.w.campus
        for x, z in fw.FRUIT_SPOTS + [(n["x"], n["z"]) for n in fw.CFG["npcs"]] + [(fw.SPAWN["x"], fw.SPAWN["z"])]:
            self.assertTrue(c.is_free(x, z, 0.5), (x, z))
        for m in fw.MOBS.values():
            if m.get("boss"):
                self.assertTrue(c.is_free(*m["at"], 1.2), m["name"])

    def test_wall_stops_ray_and_dash(self):
        c = self.w.campus  # Tòa 3 chiếm x -24..41, z 11..24
        self.assertLess(c.ray((0, 1.2, 5), (0, 1.2, 30)), 0.6)
        self.assertEqual(c.ray((45, 1.2, 28), (54, 1.2, 28)), 1.0)
        x, z = c.sweep(49, 30, -1, 0, 3, 0.4)
        self.assertAlmostEqual(x, 46, places=1)

    def test_config_is_complete(self):
        for f in fw.FRUITS.values():
            self.assertEqual(tuple(f["skills"]), fw.SKILL_KEYS)
            for s in f["skills"].values():
                self.assertTrue(hasattr(fw.FruitWorld, "_cast_" + s["type"]), s)
                self.assertEqual("slow" in s, "slowT" in s)
        for q in fw.CFG["quests"]:
            self.assertIn(q["mob"], fw.MOBS)


class FightTest(Base):
    def test_every_skill_hurts_a_mob_in_front(self):
        for f, cfg in fw.FRUITS.items():
            for k, sk in cfg["skills"].items():
                with self.subTest(f"{f} {k}"):
                    self.setUp()
                    p = self.join(at=(49, 10), lv=50, fruit=f)
                    m = self.mob("vuathan", 49, 10 + sk["dist"] if sk["type"] == "blink" or sk.get("boom") and "dist" in sk else 14)
                    m["stun"] = 99
                    self.do("a", "skill", k=k, x=m["x"], y=1.0, z=m["z"])
                    self.run_for(4)
                    self.assertLess(m["hp"], m["cfg"]["hp"])
                    self.assertGreater(p["cd"][k], 0)

    def test_skill_waits_for_cooldown_and_level(self):
        self.join(at=(40, -10), lv=5, fruit="lua")
        self.do("a", "skill", k="V", x=30, y=1, z=-10)
        self.assertFalse(self.evs("skill"))
        self.do("a", "skill", k="Z", x=30, y=1, z=-10)
        self.do("a", "skill", k="Z", x=30, y=1, z=-10)
        self.assertEqual(len(self.evs("skill")), 1)

    def test_no_fighting_in_safe_zone(self):
        self.join(lv=50, fruit="lua")
        self.do("a", "skill", k="Z", x=30, y=1, z=-10)
        self.do("a", "hit", yaw=1.57)
        self.assertFalse(self.evs("skill") + self.evs("punch"))

    def test_kill_gives_exp_quest_and_level(self):
        p = self.join(at=(40, -10), quest={"id": "q1", "n": 5})
        m = self.mob("giangho", 40, -11.5)
        m["stun"], m["hp"] = 99, 3
        self.do("a", "hit", yaw=0)
        self.assertNotIn(m["id"], self.w.mobs)
        self.assertGreaterEqual(p["g"]["lv"], 2)
        self.assertEqual(p["g"]["xu"], fw.MOBS["giangho"]["xu"] + 120)
        self.assertEqual(p["g"]["quest"], {"id": "q1", "n": 0}, "xong thì tự nhận lại")
        self.assertEqual(p["g"]["pts"], 3 * (p["g"]["lv"] - 1))
        self.assertFalse(self.w.mobs)
        self.run_for(8)
        self.assertEqual([q["type"] for q in self.w.mobs.values()], ["giangho"], "hồi lại sau 7 giây")

    def test_mob_fights_back_and_gives_up(self):
        p = self.join(at=(40, -10), lv=20)
        m = self.mob("giangho", 40, -13)
        self.w._damage(m, 5, p)
        self.run_for(4)
        self.assertLess(p["hp"], fw.max_hp(p["g"]))
        p["x"], p["z"] = 66, 0
        self.run_for(16)
        self.assertEqual((m["mode"], m["hp"]), ("idle", m["cfg"]["hp"]))

    def test_player_out_of_reach_cannot_farm(self):
        """Đứng trên tầng bắn xuống: quái bỏ về và hồi đầy máu."""
        p = self.join(at=(40, -10), lv=20, fruit="lua")
        p["y"] = 8
        m = self.mob("giangho", 40, -13)
        m["hp"] = 50
        self.w._damage(m, 5, p)
        self.run_for(12)
        self.assertEqual(m["hp"], m["cfg"]["hp"])

    def test_pvp_needs_both_sides_and_level(self):
        a = self.join("a", 1, (40, -10), lv=20)
        b = self.join("b", 2, (40, -11.5), lv=20)
        self.w.mobs.clear()
        full = fw.max_hp(b["g"])
        for a_on, b_on, lv in ((True, False, 20), (False, True, 20), (True, True, 3)):
            a["g"]["pvp"], b["g"]["pvp"], b["g"]["lv"] = a_on, b_on, lv
            self.t += 1
            self.do("a", "hit", yaw=0)
            self.assertEqual(b["hp"], full)
        a["g"]["pvp"] = b["g"]["pvp"] = True
        b["g"]["lv"], b["hp"] = 20, 1
        self.t += 1
        self.do("a", "hit", yaw=0)
        self.assertTrue(b["dead"])
        first = a["g"]["bounty"]
        self.assertEqual(first, 50 + 200)
        self.run_for(6)
        self.assertFalse(b["dead"])
        b["x"], b["z"], b["hp"], a["x"], a["z"] = 40, -11.5, 1, 40, -10
        self.do("a", "hit", yaw=0)
        self.assertTrue(b["dead"])
        self.assertEqual(a["g"]["bounty"], first, "hạ lại ngay thì không được cộng")

    def test_boss_reward_is_shared(self):
        a, b = self.join("a", 1, (49, 28), lv=20), self.join("b", 2, (49, 34), lv=20)
        m = self.mob("vuathan", 49, 31)
        self.w._damage(m, 4500, a)
        self.w._damage(m, 4500, b)
        self.assertEqual(a["g"]["xu"], 900)
        self.assertEqual(b["g"]["xu"], 900)
        self.assertIsNotNone(self.w.boss_at["vuathan"])


class MoveTest(Base):
    def walk(self, p, x, z, **d):
        self.do(p["id"], "in", x=x, y=0, z=z, yaw=0, fix=p["fix"], **d)

    def test_normal_run_ok_teleport_refused(self):
        p = self.join(at=(40, -10))
        x = 40.0
        for _ in range(100):
            self.t += 0.05
            x -= fw.CFG["move"]["speed"] * 0.05
            self.walk(p, x, -10)
        self.assertAlmostEqual(p["x"], x)
        for _ in range(30):
            self.t += 0.05
            self.walk(p, x - 40, -10)
        self.assertGreater(p["x"], x - 1)
        self.assertTrue(self.evs("tp"), "sai mãi thì bị kéo về")

    def test_bad_numbers_are_ignored(self):
        p = self.join(at=(40, -10), lv=10, fruit="set", bag=["lua"])
        for bad in (None, "x", float("nan"), float("inf"), [], {}, 1e308):
            for kind, d in (("in", dict(x=bad, y=bad, z=bad, yaw=bad, fix=p["fix"])), ("skill", dict(k=bad)), ("eat", dict(f=bad)),
                            ("skill", dict(k="Z", x=bad, y=bad, z=bad)), ("stat", dict(k=bad, n=bad)), ("stat", dict(k="me", n=bad)),
                            ("quest", dict(id=bad)), ("look", dict(hero=bad)), ("hit", dict(yaw=bad)), ("drop", dict(f=bad))):
                self.t += 5
                self.w.handle("a", kind, d, self.t)
                self.w.step(self.t, 0.05)
        json.dumps([self.w.state(), self.w.private("a"), self.w.me("a")], allow_nan=False)

    def test_skill_dash_moves_player_and_waits_for_new_fix(self):
        p = self.join(at=(49, 10), lv=20, fruit="lua")
        old = p["fix"]
        self.do("a", "skill", k="C", x=49, y=1, z=30)
        self.run_for(0.5)
        self.assertAlmostEqual(p["z"], 22, places=0)
        self.do("a", "in", x=49, y=0, z=10, yaw=0, fix=old)
        self.assertAlmostEqual(p["z"], 22, places=0)


class ProgressTest(Base):
    def test_first_roll_is_free_then_costs(self):
        p = self.join()
        self.do("a", "roll")
        self.assertFalse(p["g"]["bag"], "đứng xa NPC")
        p["z"] = 4
        p["x"] = 63
        self.do("a", "roll")
        self.assertEqual(len(p["g"]["bag"]), 1)
        self.do("a", "roll")
        self.assertEqual(len(p["g"]["bag"]), 1)
        f = p["g"]["bag"][0]
        self.do("a", "eat", f=f)
        self.assertEqual((p["g"]["fruit"], p["g"]["bag"]), (f, []))

    def test_drop_and_pick_never_duplicates(self):
        a = self.join("a", 1, (40, -10), bag=["set"])
        b = self.join("b", 2, (40, -11))
        self.do("a", "drop", f="set")
        self.do("a", "drop", f="set")
        self.assertEqual(len(self.w.fruits), 1)
        self.do("b", "pick")
        self.do("a", "pick")
        self.assertEqual((a["g"]["bag"], b["g"]["bag"]), ([], ["set"]))

    def test_saved_progress_is_checked(self):
        g = fw.clean_progress({"lv": 999, "xu": -5, "fruit": "hack", "bag": ["lua", "lua", 3], "st": {"me": 9999}, "quest": {"id": []}})
        self.assertEqual((g["lv"], g["xu"], g["fruit"], g["bag"], g["quest"]), (50, 0, None, ["lua"], None))
        self.assertEqual(sum(g["st"].values()) + g["pts"], 49 * 3)
        self.assertEqual(fw.clean_progress("hỏng"), fw.new_progress())

    def test_leave_and_come_back(self):
        p = self.join(at=(40, -10), lv=9)
        p["hp"] = 12
        self.w.leave("a")
        q = self.w.join("b", 1, "A", None)
        self.assertEqual((q["x"], q["z"], q["hp"], q["g"]["lv"]), (40, -10, 12, 9))

    def test_store_round_trip(self):
        with tempfile.TemporaryDirectory() as d:
            s = AccountStore(os.path.join(d, "a.db"))
            uid = s.register("aaa", "123456")[1]["id"]
            self.assertIsNone(s.fruit_progress(uid))
            for lv in (3, 4):
                s.save_fruit_progress({uid: json.dumps({"lv": lv}), 999: "{}"})
            self.assertEqual(s.fruit_progress(uid), {"lv": 4})
            s._db.close()


@unittest.skipIf(TestClient is None, "cần aiohttp")
class NetTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from unittest import mock
        from server import app as srv
        self.srv = srv
        self.dir = tempfile.TemporaryDirectory()
        self.store = AccountStore(os.path.join(self.dir.name, "a.db"))
        self.patch = mock.patch.object(srv, "accounts", self.store)
        self.patch.start()
        self.c = TestClient(TestServer(srv.create_app()))
        await self.c.start_server()

    async def asyncTearDown(self):
        await self.c.close()
        self.patch.stop()
        self.store._db.close()
        self.dir.cleanup()

    async def enter(self, tok):
        ws = await self.c.ws_connect(f"/ws?auth={tok}")
        await ws.send_json({"type": "fr_join"})
        return ws

    async def until(self, ws, kind):
        while True:
            m = await ws.receive_json(timeout=5)
            if m["type"] == kind:
                return m

    async def test_join_play_save(self):
        tok, prof = self.store.register("aaa", "123456")
        ws = await self.enter(tok)
        self.assertIn("đăng nhập", (await self.until(ws, "fr_error"))["message"], "chưa đặt tên thì chưa vào được")
        await ws.close()
        self.store.update_profile(prof["id"], display_name="Kiên")
        ws = await self.enter(tok)
        j = await self.until(ws, "fr_joined")
        self.assertEqual(j["me"]["lv"], 1)
        s = await self.until(ws, "fr_state")
        self.assertEqual(s["s"]["p"][0][0], j["id"])
        self.assertTrue(s["s"]["m"])
        self.srv.fruit_world._reward(self.srv.fruit_world.players[j["id"]], 0, 77)
        # Tab thứ hai cùng tài khoản thế chỗ tab đầu
        ws2 = await self.enter(tok)
        await self.until(ws2, "fr_joined")
        await self.until(ws, "fr_error")
        self.assertEqual(len(self.srv.fruit_world.players), 1)
        await ws2.close()
        for _ in range(50):
            if (self.store.fruit_progress(prof["id"]) or {}).get("xu") == 77:
                break
            await __import__("asyncio").sleep(0.05)
        self.assertEqual(self.store.fruit_progress(prof["id"])["xu"], 77)
        self.assertFalse(self.srv.fruit_world.players)


if __name__ == "__main__":
    unittest.main()
