import asyncio
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.accounts import AccountStore, AccountError


class TestAccountStore(unittest.TestCase):
    def setUp(self):
        self.store = AccountStore(":memory:")

    def test_register_login_and_token(self):
        token, prof = self.store.register("kien_2am", "matkhau123")
        self.assertEqual(prof["displayName"], "")  # chọn tên trong game sau khi tạo
        prof = self.store.update_profile(prof["id"], display_name="Kien")
        self.assertEqual(prof["displayName"], "Kien")
        self.assertEqual(self.store.user_for_token(token)["username"], "kien_2am")
        # Đăng nhập không phân biệt hoa thường tên đăng nhập
        token2, prof2 = self.store.login("KIEN_2AM", "matkhau123")
        self.assertEqual(prof2["id"], prof["id"])
        self.assertNotEqual(token, token2)
        self.store.logout(token)
        self.assertIsNone(self.store.user_for_token(token))
        self.assertIsNotNone(self.store.user_for_token(token2))

    def test_password_not_stored_plain(self):
        self.store.register("abc", "secret99")
        row = self.store._db.execute("SELECT pw_hash FROM users").fetchone()
        self.assertNotIn(b"secret99", bytes(row["pw_hash"]))

    def test_rejects_bad_input(self):
        with self.assertRaises(AccountError):
            self.store.register("ab", "123456")  # tên quá ngắn
        with self.assertRaises(AccountError):
            self.store.register("tên có dấu", "123456")
        with self.assertRaises(AccountError):
            self.store.register("hople", "123")  # mật khẩu quá ngắn
        self.store.register("hople", "123456")
        with self.assertRaises(AccountError):
            self.store.register("HoPle", "abcdef")  # trùng tên
        with self.assertRaises(AccountError):
            self.store.login("hople", "sai_mat_khau")
        with self.assertRaises(AccountError):
            self.store.login("khongton", "123456")

    def test_record_match_and_history(self):
        _, prof = self.store.register("minhanh", "123456")
        uid = prof["id"]
        self.store.record_match(uid, "kien", "blue", True, 5, 2, 3, 9, 600.0)
        self.store.record_match(uid, "kien", "red", False, 1, 4, 0, 6, 420.0)
        self.store.record_match(uid, "bach", "red", True, 2, 0, 7, 8, 500.0)
        token, prof = self.store.login("minhanh", "123456")
        s = prof["stats"]
        self.assertEqual((s["matches"], s["wins"], s["losses"]), (3, 2, 1))
        self.assertEqual((s["kills"], s["deaths"], s["assists"]), (8, 6, 10))
        self.assertEqual(prof["heroStats"]["kien"]["matches"], 2)
        self.assertEqual(prof["heroStats"]["bach"]["wins"], 1)
        hist = self.store.recent_matches(uid)
        self.assertEqual(len(hist), 3)
        self.assertEqual(hist[0]["heroId"], "bach")

    def test_profile_and_password_change(self):
        token, prof = self.store.register("player1", "123456")
        with self.assertRaises(AccountError):
            self.store.update_profile(prof["id"], display_name=" a ")  # quá ngắn
        prof = self.store.update_profile(prof["id"], display_name="  Tên   Mới  ", settings={"quality": "low"})
        self.assertEqual(prof["displayName"], "Tên Mới")
        self.assertEqual(prof["settings"], {"quality": "low"})
        with self.assertRaises(AccountError):
            self.store.change_password(prof["id"], "sai", "abcdef")
        self.store.change_password(prof["id"], "123456", "abcdef")
        with self.assertRaises(AccountError):
            self.store.login("player1", "123456")
        self.store.login("player1", "abcdef")

    def test_name_rejects_angle_brackets_but_old_names_still_work(self):
        _, prof = self.store.register("player2", "123456")
        for bad in ("<b>An</b>", "a<b", "a>b"):
            with self.subTest(bad), self.assertRaises(AccountError):
                self.store.update_profile(prof["id"], display_name=bad)
        with self.store._db:  # tên đặt từ trước khi có luật này
            self.store._db.execute("UPDATE users SET display_name = '<An>' WHERE id = ?", (prof["id"],))
        self.assertEqual(self.store.login("player2", "123456")[1]["displayName"], "<An>")
        self.store.update_profile(prof["id"], display_name="<An>", settings={"quality": "low"})

    def test_password_change_drops_other_sessions(self):
        here, prof = self.store.register("player3", "123456")
        there = self.store.login("player3", "123456")[0]
        friend = self.store.register("player4", "123456")[0]
        with self.assertRaises(AccountError):
            self.store.change_password(prof["id"], "sai", "abcdef", here)
        self.assertIsNotNone(self.store.user_for_token(there), "sai mật khẩu cũ thì không ai bị đăng xuất")
        self.store.change_password(prof["id"], "123456", "abcdef", here)
        self.assertIsNotNone(self.store.user_for_token(here))
        self.assertIsNone(self.store.user_for_token(there))
        self.assertIsNotNone(self.store.user_for_token(friend))

    def test_fps_results_stay_apart_from_aram(self):
        uid = self.store.register("vala", "123456")[1]["id"]
        self.store.record_match(uid, "kien", "blue", True, 5, 2, 3, 9, 600.0)
        self.store.record_fps_match(uid, "kien", 1, True, 12, 7, 3, 2140, "8-5", 900.0)
        self.store.record_fps_match(uid, "bach", 2, False, 4, 8, 1, 700, "2-8", 500.0)
        prof = self.store.login("vala", "123456")[1]
        self.assertEqual(prof["stats"], {"matches": 1, "wins": 1, "losses": 0, "kills": 5, "deaths": 2, "assists": 3})
        self.assertEqual(prof["fpsStats"], {"matches": 2, "wins": 1, "losses": 1, "kills": 16, "deaths": 15, "assists": 4})
        self.assertEqual(prof["heroStats"]["kien"]["kills"], 5)
        self.assertEqual(prof["fpsHeroStats"]["kien"]["kills"], 12)
        self.assertEqual([m["mode"] for m in self.store.recent_matches(uid)], ["aram"])
        self.assertEqual([(m["heroId"], m["score"], m["dmg"]) for m in self.store.recent_matches(uid, mode="valorant")],
                         [("bach", "2-8", 700), ("kien", "8-5", 2140)])

    def test_old_database_keeps_its_results(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "acc.db")
            old = AccountStore(path)
            uid = old.register("cu_1", "123456")[1]["id"]
            old.record_match(uid, "kien", "blue", True, 5, 2, 3, 9, 600.0)
            for sql in ("ALTER TABLE users DROP COLUMN fps_stats", "ALTER TABLE match_history DROP COLUMN mode",
                        "ALTER TABLE match_history DROP COLUMN score", "ALTER TABLE match_history DROP COLUMN dmg"):
                old._db.execute(sql)
            old._db.close()
            store = AccountStore(path)
            prof = store.login("cu_1", "123456")[1]
            self.assertEqual((prof["stats"]["wins"], prof["fpsStats"]["matches"]), (1, 0))
            self.assertEqual([m["kills"] for m in store.recent_matches(uid)], [5])
            store._db.close()

    def test_data_persists_on_disk(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "sub", "acc.db")
            token, _ = AccountStore(path).register("luu_lai", "123456")
            again = AccountStore(path)
            self.assertEqual(again.user_for_token(token)["username"], "luu_lai")
            again._db.close()


try:
    from aiohttp.test_utils import TestClient, TestServer
except ImportError:  # máy không cài aiohttp thì bỏ qua phần kiểm thử API
    TestClient = None


@unittest.skipIf(TestClient is None, "cần aiohttp")
class TestAccountApi(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        os.environ.setdefault("UB2AM_DB", ":memory:")
        from server import app as app_module
        self.app_module = app_module
        self._old_store = app_module.accounts
        app_module.accounts = AccountStore(":memory:")
        app_module.login_failures.clear()
        app = app_module.web.Application()
        for method, path, handler in [
            ("POST", "/api/register", app_module.api_register),
            ("POST", "/api/login", app_module.api_login),
            ("POST", "/api/logout", app_module.api_logout),
            ("GET", "/api/me", app_module.api_me),
            ("POST", "/api/profile", app_module.api_profile),
            ("POST", "/api/password", app_module.api_password),
            ("GET", "/ws", app_module.ws_handler),
        ]:
            app.router.add_route(method, path, handler)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()
        self.app_module.accounts = self._old_store

    async def test_register_me_and_ws_name(self):
        # Chưa đăng nhập thì không tạo phòng được
        ws = await self.client.ws_connect("/ws")
        await ws.receive_json()
        await ws.send_json({"type": "create_room", "name": "Khach"})
        self.assertEqual((await ws.receive_json())["type"], "error")
        await ws.close()

        r = await self.client.post("/api/register", json={"username": "kien", "password": "123456"})
        data = await r.json()
        self.assertTrue(data["ok"])
        token = data["token"]
        auth = {"Authorization": f"Bearer {token}"}

        # Có tài khoản nhưng chưa đặt tên trong game: vẫn chưa vào phòng được
        ws = await self.client.ws_connect(f"/ws?auth={token}")
        welcome = await ws.receive_json()
        self.assertEqual(welcome["account"]["username"], "kien")
        await ws.send_json({"type": "create_room", "name": "x"})
        self.assertEqual((await ws.receive_json())["type"], "error")

        r = await self.client.post("/api/profile", json={"displayName": "Kiên"}, headers=auth)
        self.assertEqual((await r.json())["account"]["displayName"], "Kiên")
        r = await self.client.get("/api/me", headers=auth)
        self.assertEqual((await r.json())["account"]["displayName"], "Kiên")
        r = await self.client.get("/api/me")
        self.assertEqual(r.status, 401)

        await ws.send_json({"type": "create_room", "name": "TenKhac"})
        msg = await ws.receive_json()
        self.assertEqual(msg["room"]["players"][0]["name"], "Kiên")
        await ws.send_json({"type": "leave_room"})
        await ws.close()

    async def test_login_rate_limit(self):
        await self.client.post("/api/register", json={"username": "abc", "password": "123456"})
        for _ in range(self.app_module.LOGIN_FAIL_LIMIT):
            r = await self.client.post("/api/login", json={"username": "abc", "password": "sai"})
            self.assertEqual(r.status, 401)
        r = await self.client.post("/api/login", json={"username": "abc", "password": "123456"})
        self.assertEqual(r.status, 429)


    async def test_password_change_kicks_open_connections(self):
        async def post(path, body, token=""):
            r = await self.client.post(path, json=body, headers={"Authorization": f"Bearer {token}"})
            return await r.json()

        login = {"username": "doimk", "password": "123456"}
        here = (await post("/api/register", login))["token"]
        there = (await post("/api/login", login))["token"]
        await post("/api/profile", {"displayName": "Đổi"}, here)
        friend = (await post("/api/register", {"username": "banbe", "password": "123456"}))["token"]
        ws = {}
        for who, token in (("here", here), ("there", there), ("friend", friend)):
            ws[who] = await self.client.ws_connect(f"/ws?auth={token}")
            await ws[who].receive_json()

        data = await post("/api/password", {"oldPassword": "123456", "newPassword": "abcdef"}, here)
        self.assertTrue(data["ok"])
        self.assertEqual(await ws["there"].receive_json(), {"type": "account", "account": None})
        await ws["there"].send_json({"type": "create_room"})
        self.assertEqual((await ws["there"].receive_json())["type"], "error")
        for who in ("here", "friend"):  # không nhận tin đăng xuất: tin kế tiếp là câu trả lời
            await ws[who].send_json({"type": "list_rooms"})
            self.assertEqual((await ws[who].receive_json())["type"], "room_list")
        for w in ws.values():
            await w.close()

    async def test_fps_results_saved_when_a_team_wins(self):
        from server.fps_rooms import FpsRooms
        m = self.app_module
        rooms = FpsRooms(["kien", "bach", "minh"])
        old_rooms, m.fps_rooms = m.fps_rooms, rooms
        prof = {pid: m.accounts.register(f"nguoi_{pid}", "123456")[1] for pid in "abcd"}
        m.player_accounts.update(prof)
        try:
            room = rooms.create("a", "a")
            for pid in "bcd":
                rooms.join(pid, pid, room.code)
            for pid, squad in zip("abcd", (1, 1, 2, 2)):
                rooms.set_team(pid, squad)
            rooms.start("a", 0.0)
            rooms.tick(1000.0, 0.02)  # hết giờ chọn nhân vật thì vào trận
            room.match.players["a"].update(kills=3, deaths=1, assists=2, dmg=450)
            room.match.score = {1: 4, 2: 1}
            m._fps_leave("b", 1001.0)  # thoát giữa chừng, đội vẫn còn người
            m._fps_leave("c", 1002.0)
            m._fps_leave("d", 1003.0)  # đội 2 bỏ hết: đội 1 thắng
            await asyncio.sleep(0.1)
            saved = {pid: m.accounts.recent_matches(p["id"], mode="valorant") for pid, p in prof.items()}
            self.assertEqual({pid: len(rows) for pid, rows in saved.items()}, {"a": 1, "b": 0, "c": 0, "d": 0})
            row = saved["a"][0]
            self.assertEqual((row["won"], row["score"], row["kills"], row["assists"], row["dmg"]), (True, "4-1", 3, 2, 450))
            m._fps_leave("a", 1004.0)
            await asyncio.sleep(0.05)
            self.assertEqual(len(m.accounts.recent_matches(prof["a"]["id"], mode="valorant")), 1, "thoát sau trận không ghi thêm")
        finally:
            m.fps_rooms = old_rooms
            for pid in prof:
                m.player_accounts.pop(pid, None)

    async def test_match_results_saved_for_logged_in_players(self):
        from server.game_engine import GameEngine
        m = self.app_module
        _, prof = m.accounts.register("thang", "123456")
        rm = m.room_manager
        room = rm.create_room("pA", "A")
        rm.join_room(room.code, "pB", "B")
        m.player_accounts["pA"] = prof
        try:
            specs = [{"id": p.id, "name": p.name, "team": p.team, "hero_id": p.hero_id} for p in room.players.values()]
            room.engine = GameEngine(specs)
            room.engine.heroes["pA"]["kills"] = 4
            room.engine.winner = room.engine.heroes["pA"]["team"]
            results = m._collect_match_results(room)
            self.assertEqual(len(results), 1)  # pB chơi khách, không lưu
            await m._save_match_results(results)
            stats = m.accounts.user_for_token(m.accounts.login("thang", "123456")[0])["stats"]
            self.assertEqual((stats["matches"], stats["wins"], stats["kills"]), (1, 1, 4))
        finally:
            m.player_accounts.pop("pA", None)
            rm.leave_room("pA")
            rm.leave_room("pB")


if __name__ == "__main__":
    unittest.main()
