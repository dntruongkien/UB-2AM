"""Rớt mạng rồi vào lại: giữ chỗ trong phòng ARAM và VALORANT."""
import asyncio
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server.accounts import AccountStore
from server.fps_rooms import FpsRooms

try:
    from aiohttp.test_utils import TestClient, TestServer
except ImportError:
    TestClient = None


class FpsHoldTest(unittest.TestCase):
    def setUp(self):
        self.rooms = FpsRooms(["kien", "bach", "minh"])
        self.r = self.rooms.create("a", "A")
        self.rooms.join("b", "B", self.r.code)
        self.rooms.join("c", "C", self.r.code)  # cùng đội 1 với a
        self.rooms.start("a", 0.0)
        for pid, hero in (("a", "kien"), ("b", "bach"), ("c", "minh")):
            self.rooms.pick(pid, hero)
            self.rooms.lock(pid, 0.0)
        self.m = self.r.match

    def test_offline_player_keeps_seat_and_drops_bomb(self):
        m = self.m
        self.rooms.tick(16.0, 0.05)
        self.assertEqual(m.phase, "live")
        m.bomb.update({"state": "carried", "carrier": "a"})
        m.players["c"]["x"] = 0.0  # đứng xa bom
        _, ev = self.rooms.set_online("a", False, 16.0)
        self.assertTrue(any("mất kết nối" in e["text"] for e in ev))
        self.assertEqual(m.phase, "live", "trận vẫn tiếp tục")
        self.assertTrue(m.players["a"]["alive"])
        self.assertEqual(m.bomb["state"], "dropped")
        self.rooms.tick(16.1, 0.05)
        self.assertEqual(m.bomb["state"], "dropped", "người đang rớt mạng không tự nhặt lại bom")
        m.players["c"].update({"x": m.bomb["x"], "z": m.bomb["z"]})
        self.rooms.tick(16.2, 0.05)
        self.assertEqual(m.bomb["carrier"], "c")
        self.rooms.set_online("a", True, 17.0)
        self.assertTrue(m.players["a"]["online"])

    def test_bomb_goes_to_online_attacker(self):
        self.rooms.set_online("a", False, 1.0)
        for _ in range(20):
            self.m._start_round(1.0)
            self.assertEqual(self.m.bomb["carrier"], "c")

    def test_drop_during_select_still_joins_match_offline(self):
        rooms = FpsRooms(["kien", "bach"])
        r = rooms.create("a", "A")
        rooms.join("b", "B", r.code)
        rooms.start("a", 0.0)
        rooms.set_online("b", False, 1.0)
        rooms.tick(31.0, 0.05)
        self.assertEqual(r.state, "playing")
        self.assertFalse(r.match.players["b"]["online"])


@unittest.skipIf(TestClient is None, "cần aiohttp")
class ReconnectWsTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        os.environ.setdefault("UB2AM_DB", ":memory:")
        from server import app as m
        self.m = m
        self.saved = (m.accounts, m.fps_rooms, m.GRACE_PLAYING, m.GRACE_LOBBY, m.PROBE_TIMEOUT)
        m.accounts = AccountStore(":memory:")
        m.fps_rooms = FpsRooms(["kien", "bach"])
        m.PROBE_TIMEOUT = 0.3
        app = m.web.Application()
        app.router.add_get("/ws", m.ws_handler)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.auth = {}
        for name in ("an", "bo"):
            user = f"user_{name}"
            token, prof = m.accounts.register(user, "123456")
            m.accounts.update_profile(prof["id"], name, None)
            self.auth[name] = token

    async def asyncTearDown(self):
        await self.client.close()
        for t in list(self.m.pending_leave.values()):
            t.cancel()
        self.m.pending_leave.clear()
        (self.m.accounts, self.m.fps_rooms, self.m.GRACE_PLAYING, self.m.GRACE_LOBBY, self.m.PROBE_TIMEOUT) = self.saved

    async def until(self, ws, kind, ok=lambda m: True):
        async def go():
            while True:
                msg = json.loads((await ws.receive()).data)
                if msg["type"] == kind and ok(msg):
                    return msg
        return await asyncio.wait_for(go(), 3)

    async def join(self, name, token=""):
        ws = await self.client.ws_connect(f"/ws?auth={self.auth[name]}&token={token}")
        return ws, await self.until(ws, "welcome")

    async def valorant(self):
        a, wa = await self.join("an")
        b, wb = await self.join("bo")
        await a.send_json({"type": "fps_room_create"})
        code = (await self.until(a, "fps_room"))["room"]["code"]
        await b.send_json({"type": "fps_room_join", "code": code})
        await self.until(b, "fps_room")
        await a.send_json({"type": "fps_room_start"})
        for ws, hero in ((a, "kien"), (b, "bach")):
            await ws.send_json({"type": "fps_room_pick", "hero": hero})
            await ws.send_json({"type": "fps_room_lock"})
        await self.until(b, "fps_state")
        return a, wa, b, wb, self.m.fps_rooms.rooms[code]

    async def test_valorant_drop_and_resume(self):
        a, _, b, wb, room = await self.valorant()
        await b.close()
        await self.until(a, "fps_room", lambda m: any(not x["online"] for x in m["room"]["members"]))
        self.assertNotEqual(room.match.phase, "gameover")
        b2, w = await self.join("bo", wb["token"])
        self.assertTrue(w["resumed"] and w["fpsRoom"])
        self.assertEqual((await self.until(b2, "fps_joined"))["id"], wb["playerId"])
        state = await self.until(b2, "fps_state")
        self.assertEqual(state["you"]["id"], wb["playerId"])
        self.assertIn("y", state["you"])
        self.assertFalse(self.m.pending_leave)

    async def test_valorant_forfeit_after_grace(self):
        self.m.GRACE_PLAYING = 0.2
        a, _, b, wb, room = await self.valorant()
        await b.close()
        await self.until(a, "fps_events", lambda m: any(e["type"] == "game_over" for e in m["events"]))
        _, w = await self.join("bo", wb["token"])
        self.assertFalse(w["resumed"])

    async def test_leave_button_does_not_hold_seat(self):
        a, _, b, _, room = await self.valorant()
        await b.send_json({"type": "fps_room_leave"})
        await self.until(a, "fps_events", lambda m: any(e["type"] == "game_over" for e in m["events"]))

    async def test_aram_takeover_when_old_socket_is_dead(self):
        a, wa = await self.join("an")
        await a.send_json({"type": "create_room"})
        await self.until(a, "room_state")
        # Không trả lời câu hỏi thăm: giống mạng cũ đã chết mà server chưa biết
        a2, w = await self.join("an", wa["token"])
        self.assertTrue(w["resumed"])
        self.assertEqual(w["playerId"], wa["playerId"])
        room = self.m.room_manager.get_room_by_player(wa["playerId"])
        await asyncio.wait_for(self._drain(a), 3)  # kết nối cũ bị đóng
        await asyncio.sleep(0.05)
        self.assertTrue(room.players[wa["playerId"]].online, "kết nối cũ đóng không được làm rớt kết nối mới")
        self.assertFalse(self.m.pending_leave)
        await a2.send_json({"type": "leave_room"})
        await self.until(a2, "left_room")

    async def _drain(self, ws):
        async for _ in ws:
            pass

    async def test_duplicated_tab_is_a_separate_player(self):
        a, wa = await self.join("an")

        async def reply():
            msg = await self.until(a, "probe")
            await a.send_json({"type": "alive", "n": msg["n"]})
        task = asyncio.create_task(reply())
        _, w = await self.join("an", wa["token"])
        await task
        self.assertFalse(w["resumed"])
        self.assertNotEqual(w["playerId"], wa["playerId"])
        self.assertFalse(a.closed)


if __name__ == "__main__":
    unittest.main()
