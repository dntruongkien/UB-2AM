"""Trao đổi đồ và tiền: không nhân đôi, không mất, không tráo đồ phút chót."""
import asyncio
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server.accounts import INITIAL_WALLET_BALANCE as START, MAX_WALLET_BALANCE, AccountError, AccountStore
from server.trade import DECLINE_COOLDOWN, INVITE_SECONDS, Side, TradeDesk, TradeError

try:
    from aiohttp.test_utils import TestClient, TestServer
except ImportError:
    TestClient = None

CATALOG = {k: {"id": k} for k in ("vandal_oni", "frame_neon_cyan", "name_rainbow")}


def give(store, uid, items, equipped=None):
    with store._db:
        store._db.execute("UPDATE users SET inventory = ?, equipped = ? WHERE id = ?",
                          (json.dumps(items), json.dumps(equipped or {}), uid))


class ExecuteTradeTest(unittest.TestCase):
    def setUp(self):
        self.s = AccountStore(":memory:")
        self.a = self.s.register("aaa", "123456")[1]["id"]
        self.b = self.s.register("bbb", "123456")[1]["id"]
        give(self.s, self.a, ["x", "y"], {"frame": "x", "nameColor": "y"})
        give(self.s, self.b, ["z"], {"frame": "z"})

    def prof(self, uid):
        return self.s._profile(self.s._user_row(uid))

    def test_swaps_items_and_money(self):
        a, b = self.s.execute_trade(self.a, ["x"], 1_000, self.b, ["z"], 300)
        self.assertEqual((a["inventory"], b["inventory"]), (["y", "z"], ["x"]))
        self.assertEqual((a["walletBalance"], b["walletBalance"]), (START - 700, START + 700))
        self.assertEqual(a["equipped"], {"nameColor": "y"}, "món đang đeo mà đưa đi thì tự tháo")
        self.assertEqual(b["equipped"], {})
        self.assertEqual(self.s._db.execute("SELECT COUNT(*) FROM trades").fetchone()[0], 1)

    def test_any_problem_changes_nothing(self):
        before = (self.prof(self.a), self.prof(self.b))
        give_same = lambda: self.s.execute_trade(self.a, ["x"], 0, self.b, ["x"], 0)
        bad = [
            lambda: self.s.execute_trade(self.a, ["q"], 0, self.b, [], 0),
            lambda: self.s.execute_trade(self.a, ["x", "x"], 0, self.b, [], 0),
            lambda: self.s.execute_trade(self.a, ["x"], 0, self.b, ["z"], START + 1),
            lambda: self.s.execute_trade(self.a, ["x"], -5, self.b, [], 0),
            lambda: self.s.execute_trade(self.a, ["x"], 0, self.a, [], 0),
            give_same,
        ]
        for i, go in enumerate(bad):
            with self.subTest(i), self.assertRaises(AccountError):
                go()
        self.assertEqual((self.prof(self.a), self.prof(self.b)), before)

    def test_receiver_already_owns(self):
        give(self.s, self.b, ["x"])
        with self.assertRaises(AccountError):
            self.s.execute_trade(self.a, ["x"], 0, self.b, [], 0)

    def test_wallet_limit(self):
        with self.s._db:
            self.s._db.execute("UPDATE users SET wallet_balance = ? WHERE id = ?", (MAX_WALLET_BALANCE, self.b))
        with self.assertRaises(AccountError):
            self.s.execute_trade(self.a, [], 1, self.b, [], 0)
        self.assertEqual(self.prof(self.a)["walletBalance"], START)


class DeskTest(unittest.TestCase):
    def setUp(self):
        self.d = TradeDesk()
        self.acc = {"inventory": ["vandal_oni"], "walletBalance": 100}
        self.none = {"inventory": [], "walletBalance": 100}

    def sit(self):
        self.d.invite("a", "b", 0.0)
        return self.d.accept(Side("a", 1, "A"), Side("b", 2, "B"), 1.0)

    def test_change_after_lock_needs_new_agreement(self):
        t = self.sit()
        self.d.set_offer("a", ["vandal_oni"], 0, self.acc, self.none, CATALOG)
        old = t.rev
        self.d.lock("b", old)
        self.d.set_offer("a", [], 0, self.acc, self.none, CATALOG)  # tráo đồ
        self.assertFalse(t.sides["b"].locked)
        with self.assertRaises(TradeError):
            self.d.lock("b", old)
        with self.assertRaises(TradeError):
            self.d.confirm("b", old)

    def test_lock_then_confirm(self):
        t = self.sit()
        self.d.set_offer("a", [], 50, self.acc, self.none, CATALOG)
        self.d.lock("a", t.rev)
        with self.assertRaises(TradeError):
            self.d.confirm("a", t.rev)
        with self.assertRaises(TradeError):
            self.d.set_offer("a", [], 1, self.acc, self.none, CATALOG)
        self.d.lock("b", t.rev)
        self.assertFalse(self.d.confirm("a", t.rev))
        self.assertTrue(self.d.confirm("b", t.rev))
        self.assertIsNone(self.d.leave("a"), "đang ghi DB thì không hủy được")
        with self.assertRaises(TradeError):
            self.d.confirm("a", t.rev)

    def test_bad_offers(self):
        self.sit()
        for items, money in ((["name_rainbow"], 0), (["vandal_oni"] * 2, 0), ([["x"]], 0), ("x", 0), (["la"], 0),
                             ([], 101), ([], -1), ([], 1.5), ([], True), ([], None)):
            with self.subTest(items=items, money=money), self.assertRaises(TradeError):
                self.d.set_offer("a", items, money, self.acc, self.none, CATALOG)
        with self.assertRaises(TradeError):
            self.d.set_offer("a", ["vandal_oni"], 0, self.acc, self.acc, CATALOG)

    def test_invites(self):
        self.d.invite("a", "b", 0.0)
        with self.assertRaises(TradeError):
            self.d.accept(Side("a", 1, "A"), Side("b", 2, "B"), INVITE_SECONDS + 1)
        with self.assertRaises(TradeError):
            self.d.accept(Side("a", 1, "A"), Side("c", 3, "C"), 1.0)
        self.assertTrue(self.d.decline("a", "b", 1.0))
        with self.assertRaises(TradeError):
            self.d.invite("a", "b", 2.0)
        self.d.invite("a", "b", 2.0 + DECLINE_COOLDOWN)


@unittest.skipIf(TestClient is None, "cần aiohttp")
class TradeWsTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        os.environ.setdefault("UB2AM_DB", ":memory:")
        from server import app as m
        self.m = m
        self.store = AccountStore(":memory:")
        for name, value in (("accounts", self.store), ("trade_desk", TradeDesk()), ("fps_rooms", None)):
            p = mock.patch.object(m, name, value)
            p.start()
            self.addCleanup(p.stop)
        app = m.web.Application()
        app.router.add_get("/ws", m.ws_handler)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.uid, self.ws, self.pid = {}, {}, {}
        for name, items in (("an", ["frame_neon_cyan"]), ("bo", ["name_rainbow"])):
            token, prof = self.store.register(f"user_{name}", "123456")
            self.uid[name] = prof["id"]
            self.store.update_profile(prof["id"], name, None)
            give(self.store, prof["id"], items)
            self.ws[name] = await self.client.ws_connect(f"/ws?auth={token}")
            self.pid[name] = (await self.until(name, "welcome"))["playerId"]

    async def asyncTearDown(self):
        await self.client.close()

    async def until(self, who, kind, ok=lambda m: True):
        async def go():
            while True:
                msg = json.loads((await self.ws[who].receive()).data)
                if msg["type"] == kind and ok(msg):
                    return msg
        return await asyncio.wait_for(go(), 3)

    async def tell(self, who, kind, **data):
        await self.ws[who].send_json({"type": f"trade_{kind}", **data})

    async def sit(self):
        await self.tell("an", "list")
        players = (await self.until("an", "trade_players"))["players"]
        self.assertEqual([(p["name"], p["state"]) for p in players], [("bo", "free")])
        await self.tell("an", "invite", to=self.pid["bo"])
        await self.until("bo", "trade_invited")
        await self.tell("bo", "accept", **{"from": self.pid["an"]})
        await self.until("an", "trade_state")
        await self.until("bo", "trade_state")

    def prof(self, who):
        return self.store._profile(self.store._user_row(self.uid[who]))

    async def both_lock(self):
        await self.tell("an", "offer", items=["frame_neon_cyan"], money=5_000_000)
        rev = (await self.until("bo", "trade_state", lambda m: m["them"]["money"] == 5_000_000))["rev"]
        await self.tell("bo", "offer", items=["name_rainbow"], money=0)
        rev = (await self.until("an", "trade_state", lambda m: m["them"]["items"]))["rev"]
        await self.tell("an", "lock", rev=rev)
        await self.tell("bo", "lock", rev=rev)
        await self.until("an", "trade_state", lambda m: m["me"]["locked"] and m["them"]["locked"])
        return rev

    async def test_full_trade(self):
        await self.sit()
        rev = await self.both_lock()
        await self.tell("an", "confirm", rev=rev)
        await self.tell("bo", "confirm", rev=rev)
        acc = (await self.until("an", "account"))["account"]
        self.assertEqual((acc["inventory"], acc["walletBalance"]), (["name_rainbow"], START - 5_000_000))
        done = await self.until("bo", "trade_done")
        self.assertEqual((done["gotItems"], done["gotMoney"]), (["frame_neon_cyan"], 5_000_000))
        self.assertEqual(self.prof("bo")["inventory"], ["frame_neon_cyan"])
        self.assertFalse(self.m.trade_desk.trades)

    async def test_spent_money_blocks_trade(self):
        await self.sit()
        rev = await self.both_lock()
        self.store.adjust_wallet(self.uid["an"], -START + 1)  # tiêu hết tiền sau khi khóa
        await self.tell("an", "confirm", rev=rev)
        await self.tell("bo", "confirm", rev=rev)
        self.assertIn("không đủ", (await self.until("bo", "trade_error"))["message"])
        st = await self.until("bo", "trade_state")
        self.assertFalse(st["me"]["locked"])
        self.assertEqual(self.prof("bo")["inventory"], ["name_rainbow"])

    async def test_disconnect_closes_table(self):
        await self.sit()
        await self.both_lock()
        await self.ws["bo"].close()
        self.assertIn("mất kết nối", (await self.until("an", "trade_closed"))["message"])
        self.assertEqual(self.prof("an")["inventory"], ["frame_neon_cyan"])
        self.assertFalse(self.m.trade_desk.trades)

    async def test_logout_closes_table(self):
        await self.sit()
        await self.ws["bo"].send_json({"type": "auth", "token": ""})
        await self.until("an", "trade_closed")

    async def test_lobby_boards(self):
        self.store.adjust_wallet(self.uid["bo"], 1_000)
        await self.ws["bo"].send_json({"type": "create_room"})
        await self.until("bo", "room_state")
        with mock.patch.object(self.m, "_lobby_rich", (float("-inf"), [])):
            await self.ws["an"].send_json({"type": "lobby_boards"})
            msg = await self.until("an", "lobby_boards")
        self.assertEqual([(p["name"], p["activity"]) for p in msg["online"]], [("an", "home"), ("bo", "aram_room")])
        self.assertEqual([(r["name"], r["balance"]) for r in msg["rich"]], [("bo", START + 1_000), ("an", START)])
        self.assertNotIn("username", msg["rich"][0], "không lộ tên đăng nhập")

    async def test_busy_player_cannot_be_invited(self):
        await self.ws["bo"].send_json({"type": "create_room"})
        await self.until("bo", "room_state")
        self.m.room_manager.get_room_by_player(self.pid["bo"]).state = "playing"
        await self.tell("an", "invite", to=self.pid["bo"])
        self.assertIn("trong trận", (await self.until("an", "trade_error"))["message"])


if __name__ == "__main__":
    unittest.main()
