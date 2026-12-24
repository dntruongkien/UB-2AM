"""Chat trong trận: ai nhận được tin nào, và chặn gửi dồn dập."""
import asyncio
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server.accounts import AccountStore

try:
    from aiohttp.test_utils import TestClient, TestServer
except ImportError:
    TestClient = None


@unittest.skipIf(TestClient is None, "cần aiohttp")
class ChatTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        os.environ.setdefault("UB2AM_DB", ":memory:")
        from server import app as m
        from server.fps_rooms import FpsRooms
        self.m = m
        for name, value in (("accounts", AccountStore(":memory:")), ("fps_rooms", FpsRooms(["kien", "bach", "minh"]))):
            p = mock.patch.object(m, name, value)
            p.start()
            self.addCleanup(p.stop)
        app = m.web.Application()
        app.router.add_get("/ws", m.ws_handler)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.ws, self.pid = {}, {}
        for who in ("an", "binh", "chi"):
            token, prof = m.accounts.register(f"ten_{who}", "123456")
            m.accounts.update_profile(prof["id"], display_name=who.title())
            self.ws[who] = await self.client.ws_connect(f"/ws?auth={token}")
            self.pid[who] = (await self.ws[who].receive_json())["playerId"]

    async def asyncTearDown(self):
        for ws in self.ws.values():
            await ws.close()
        await self.client.close()
        for t in list(self.m.pending_leave.values()):
            t.cancel()
        self.m.pending_leave.clear()

    async def got(self, who, kind):
        """Các tin loại `kind` đã tới máy này."""
        await self.ws[who].send_json({"type": "list_rooms"})
        out = []
        while True:
            msg = json.loads((await asyncio.wait_for(self.ws[who].receive(), 3)).data)
            if msg["type"] == "room_list":
                return out
            if msg["type"] == kind:
                out.append(msg)

    async def check_scopes(self, kind, set_state):
        """An và Bình cùng đội, Chi đội kia."""
        for state, to, chi_sees in (("lobby", "team", True), ("playing", "team", False), ("playing", "all", True)):
            with self.subTest(state=state, to=to):
                set_state(state)
                await self.ws["an"].send_json({"type": kind, "text": " <b>hi</b> ", "to": to})
                mine = await self.got("an", kind)
                self.assertEqual([(x["name"], x["text"], x["teamOnly"]) for x in mine], [("An", "<b>hi</b>", not chi_sees)])
                self.assertEqual(len(await self.got("binh", kind)), 1)
                self.assertEqual(len(await self.got("chi", kind)), int(chi_sees))

    async def test_aram_scopes(self):
        rm = self.m.room_manager
        room = rm.create_room(self.pid["an"], "An")
        self.addCleanup(lambda: [rm.leave_room(p) for p in self.pid.values()])
        for who in ("binh", "chi"):
            rm.join_room(room.code, self.pid[who], who.title())
        for who, team in (("an", "blue"), ("binh", "blue"), ("chi", "red")):
            room.players[self.pid[who]].team = team
        await self.check_scopes("chat", lambda s: setattr(room, "state", s))

    async def test_valorant_scopes(self):
        rooms = self.m.fps_rooms
        room = rooms.create(self.pid["an"], "An")
        for who in ("binh", "chi"):
            rooms.join(self.pid[who], who.title(), room.code)
        for who, squad in (("an", 1), ("binh", 1), ("chi", 2)):
            room.members[self.pid[who]]["squad"] = squad
        await self.check_scopes("fps_chat", lambda s: setattr(room, "state", s))

    async def test_flood_is_stopped(self):
        room = self.m.fps_rooms.create(self.pid["an"], "An")
        self.m.fps_rooms.join(self.pid["binh"], "Binh", room.code)
        for i in range(20):
            await self.ws["an"].send_json({"type": "fps_chat", "text": str(i)})
        await self.got("an", "chat_slow")
        self.assertEqual(len(await self.got("binh", "fps_chat")), self.m.CHAT_BURST)
        await self.ws["chi"].send_json({"type": "fps_chat", "text": "người ngoài phòng"})
        await self.got("chi", "fps_chat")
        self.assertEqual(await self.got("binh", "fps_chat"), [])


if __name__ == "__main__":
    unittest.main()
