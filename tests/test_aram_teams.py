"""Phòng ARAM: cần đủ hai đội mới bắt đầu; một đội rời hết thì đội kia thắng."""
import asyncio
import json
import os
import sys
import unittest
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server.accounts import AccountStore
from server.room_manager import RoomManager

try:
    from aiohttp.test_utils import TestClient, TestServer
except ImportError:
    TestClient = None


class RoomTeamsTest(unittest.TestCase):
    def setUp(self):
        self.rm = RoomManager()
        self.room = self.rm.create_room("a", "A")          # xanh
        for pid in ("b", "c", "d"):
            self.rm.join_room(self.room.code, pid, pid)     # đỏ, xanh, đỏ

    def play(self):
        self.room.state = "playing"
        self.room.engine = SimpleNamespace(winner=None, end_reason=None)
        return self.room.engine

    def test_needs_both_teams(self):
        self.assertEqual(self.room.start_error(), "")
        for pid in ("b", "d"):
            self.rm.switch_team(self.room.code, pid, "blue")
        self.assertTrue(self.room.start_error())

    def test_other_team_wins_only_when_whole_team_left(self):
        eng = self.play()
        self.rm.leave_room("a")
        self.assertIsNone(eng.winner)
        self.rm.leave_room("c")
        self.assertEqual((eng.winner, eng.end_reason), ("red", "team_left"))

    def test_leaving_after_the_end_keeps_the_winner(self):
        eng = self.play()
        eng.winner, eng.end_reason = "blue", "nexus_destroyed"
        self.rm.leave_room("a")
        self.rm.leave_room("c")
        self.assertEqual((eng.winner, eng.end_reason), ("blue", "nexus_destroyed"))

    def test_empty_team_during_select_returns_to_lobby(self):
        self.room.state = "select"
        self.room.players["a"].ready = True
        self.rm.leave_room("b")
        self.assertEqual(self.room.state, "select")
        self.rm.leave_room("d")
        self.assertEqual(self.room.state, "lobby")
        self.assertFalse(self.room.players["a"].ready)


@unittest.skipIf(TestClient is None, "cần aiohttp")
class AramTeamsWsTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        os.environ.setdefault("UB2AM_DB", ":memory:")
        from server import app as m
        self.m = m
        self.saved = (m.accounts, m.GRACE_PLAYING)
        m.accounts = AccountStore(":memory:")
        app = m.web.Application()
        app.router.add_get("/ws", m.ws_handler)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.loop_task = asyncio.create_task(m.game_loop())

    async def asyncTearDown(self):
        self.loop_task.cancel()
        await self.client.close()
        for t in list(self.m.pending_leave.values()):
            t.cancel()
        self.m.pending_leave.clear()
        self.m.accounts, self.m.GRACE_PLAYING = self.saved

    async def until(self, ws, kind, ok=lambda m: True):
        async def go():
            while True:
                msg = json.loads((await ws.receive()).data)
                if msg["type"] == kind and ok(msg):
                    return msg
        return await asyncio.wait_for(go(), 5)

    async def join(self, name):
        token, prof = self.m.accounts.register(f"user_{name}", "123456")
        self.m.accounts.update_profile(prof["id"], name, None)
        ws = await self.client.ws_connect(f"/ws?auth={token}")
        await self.until(ws, "welcome")
        return ws, token

    async def match(self):
        a, ta = await self.join("an")
        await a.send_json({"type": "create_room"})
        code = (await self.until(a, "room_state"))["room"]["code"]
        b, tb = await self.join("bo")
        await b.send_json({"type": "join_room", "code": code})
        await self.until(b, "room_state")
        await a.send_json({"type": "goto_select"})
        await a.send_json({"type": "start_match"})
        await self.until(b, "state")
        return a, ta, b, tb

    async def test_start_refused_with_an_empty_team(self):
        a, _ = await self.join("an")
        await a.send_json({"type": "create_room"})
        code = (await self.until(a, "room_state"))["room"]["code"]
        for kind in ("goto_select", "start_match"):
            await a.send_json({"type": kind})
            self.assertIn("Mỗi đội", (await self.until(a, "error"))["message"])
        room = self.m.room_manager.rooms[code]
        self.assertEqual(room.state, "lobby")
        self.assertIsNone(room.engine)

    async def test_leaving_gives_the_win_to_the_other_team(self):
        a, ta, b, tb = await self.match()
        await a.send_json({"type": "leave_room"})   # chủ phòng thoát, đội xanh hết người
        end = (await self.until(b, "state", lambda m: m["state"]["winner"]))["state"]
        self.assertEqual((end["winner"], end["endReason"]), ("red", "team_left"))
        await asyncio.sleep(0.3)
        self.assertEqual(self.m.accounts.user_for_token(tb)["stats"]["wins"], 1)
        left = self.m.accounts.user_for_token(ta)["stats"]
        self.assertEqual((left["wins"], left["losses"]), (0, 0), "người thoát chưa bị tính thua")
        await b.send_json({"type": "back_to_lobby"})  # quyền chủ phòng đã chuyển sang
        await self.until(b, "room_state", lambda m: m["room"]["state"] == "lobby")

    async def test_lost_connection_counts_after_grace(self):
        self.m.GRACE_PLAYING = 0.2
        a, _, b, _ = await self.match()
        await b.close()
        end = (await self.until(a, "state", lambda m: m["state"]["winner"]))["state"]
        self.assertEqual((end["winner"], end["endReason"]), ("blue", "team_left"))


if __name__ == "__main__":
    unittest.main()
