"""Phòng bóng rổ online (bong-ro/online.py): ghép đội, chuyển tin, rớt mạng, đóng phòng."""
import importlib.util
import unittest
from pathlib import Path

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

FILE = Path(__file__).resolve().parent.parent / "bong-ro" / "online.py"
spec = importlib.util.spec_from_file_location("bong_ro_online", FILE)
online = importlib.util.module_from_spec(spec)
spec.loader.exec_module(online)


class BongRoOnline(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        online.rooms.clear()
        app = web.Application()
        app["share_link"] = lambda: {"link": "http://test"}
        online.setup(app)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()

    async def asyncTearDown(self):
        await self.client.close()

    async def open(self, **first):
        ws = await self.client.ws_connect("/ws/bong-ro")
        await ws.send_json(first)
        return ws, await ws.receive_json(timeout=3)

    async def pair(self, size=1):
        a, room = await self.open(t="create", name="An", size=size, target=7, level=0)
        b, other = await self.open(t="join", name="An", code=room["code"].lower())
        await a.receive_json(timeout=3)
        return a, b, room, other

    async def test_create_join_and_relay(self):
        a, b, room, other = await self.pair()
        self.assertTrue(room["host"])
        self.assertFalse(other["host"])
        self.assertEqual([s["team"] for s in other["seats"]], [0, 1])
        self.assertNotEqual(*[s["name"] for s in other["seats"]])
        await a.send_json({"t": "start"})
        for ws in (a, b):
            self.assertEqual((await ws.receive_json(timeout=3))["t"], "start")
        await a.send_str('{"t":"s","d":{"T":1}}')
        self.assertEqual((await b.receive_json(timeout=3))["d"], {"T": 1})
        await b.send_json({"t": "i", "d": {"x": 1}})
        self.assertEqual(await a.receive_json(timeout=3), {"t": "i", "from": other["me"], "d": {"x": 1}})

    async def test_full_missing_and_running_rooms(self):
        a, b, room, _ = await self.pair()
        for code, text in ((room["code"], "đủ người"), ("ZZZZZ", "Không có phòng")):
            _, err = await self.open(t="join", name="C", code=code)
            self.assertIn(text, err["text"])
        big, info = await self.open(t="create", name="D", size=3)
        await big.send_json({"t": "start"})
        await big.receive_json(timeout=3)
        _, err = await self.open(t="join", name="E", code=info["code"])
        self.assertIn("đang chơi", err["text"])

    async def test_guest_cannot_start_or_fake_state(self):
        a, b, _, _ = await self.pair()
        await b.send_json({"t": "start"})
        await b.send_str('{"t":"s","d":{"T":9}}')
        await b.send_json({"t": "ping", "at": 5})
        self.assertEqual((await b.receive_json(timeout=3))["t"], "pong")
        await a.send_json({"t": "ping", "at": 6})
        self.assertEqual((await a.receive_json(timeout=3))["t"], "pong")

    async def test_drop_resume_and_host_leaves(self):
        a, b, room, other = await self.pair(size=3)
        await a.send_json({"t": "start"})
        await a.receive_json(timeout=3)
        await b.receive_json(timeout=3)
        await b.close()
        self.assertFalse((await a.receive_json(timeout=3))["seats"][1]["on"])
        c, back = await self.open(t="resume", code=room["code"], token=other["token"])
        self.assertEqual((back["me"], back["playing"]), (other["me"], True))
        self.assertTrue((await a.receive_json(timeout=3))["seats"][1]["on"])
        await a.send_json({"t": "leave"})
        self.assertEqual((await c.receive_json(timeout=3))["t"], "gone")
        self.assertEqual(online.rooms, {})

    async def test_look_is_filtered(self):
        look = {"number": 123456, "outfit": {"shirt": "#fff", "bad": {"x": 1}, "long": "x" * 99, "headband": True}, "evil": 1}
        _, room = await self.open(t="create", name="A", look=look)
        self.assertEqual(room["seats"][0]["look"], {"number": "12", "outfit": {"shirt": "#fff", "headband": True}})


if __name__ == "__main__":
    unittest.main()
