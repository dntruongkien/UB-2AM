"""Server của tổ hợp Thể Thao 2AM: trang của các môn, chặn file riêng, và phòng cầu lông, tài khoản chạy qua server chung."""
import asyncio
import importlib
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "the-thao"))
import may_chu

OUTFIT = {"pattern": "pro", "shirt": "#225096", "trim": "#5fd4e8", "shorts": "#172845", "shoes": "arctic", "skin": "#c98f68",
          "hair": "#171311", "hairStyle": "afro", "cut": "tank", "legs": "long", "headband": True, "wristband": False}


class Pages(unittest.TestCase):
    def test_serves_lobby_and_badminton(self):
        self.assertEqual(may_chu.find("/")[1].name, "goc.html")
        self.assertEqual(may_chu.find("/the-thao/?ve=cau-long")[1], ROOT / "the-thao" / "index.html")
        self.assertEqual(may_chu.find("/cau-long/?phong=ABCDE")[1], ROOT / "cau-long" / "index.html")
        self.assertEqual(may_chu.find("/the-thao?a=1"), ("to", "/the-thao/?a=1"))
        self.assertIsNotNone(may_chu.find("/cau-long/js/profile.js"))

    def test_hides_everything_else(self):
        for path in ("/cau-long/ranking.py", "/cau-long/data/players.db", "/cau-long/../mo_server.py", "/cau-long/%2e%2e/mo_server.py",
                     "/cau-long/..%5cmo_server.py", "/public/index.html", "/the-thao/choi-online.bat", "/CLAUDE.md", "/cau-long/js/", "/data/"):
            self.assertIsNone(may_chu.find(path), path)


class Online(unittest.TestCase):
    def test_room_and_account_through_shared_server(self):
        try:
            from aiohttp.test_utils import TestClient, TestServer
        except ImportError:
            self.skipTest("cần aiohttp")

        async def run(app):
            async with TestClient(TestServer(app)) as c:
                self.assertEqual((await c.get("/", allow_redirects=False)).status, 200)
                self.assertEqual((await c.get("/cau-long/ranking.py")).status, 404)
                self.assertEqual((await c.head("/cau-long/")).status, 200)
                res = await c.post("/api/dang-ky", json={"username": "thu.nghiem", "password": "matkhau1"})
                self.assertEqual(res.status, 200, await res.text())
                auth = {"Authorization": f"Bearer {(await res.json())['token']}"}
                mine = {"custom": {"outfit": OUTFIT}, "mon": {"bong-ro": {"level": "kho"}}}
                self.assertEqual((await c.post("/api/luu", json={"name": "Kiên", "settings": mine}, headers=auth)).status, 200)
                self.assertEqual((await (await c.get("/api/toi", headers=auth)).json())["user"]["settings"], mine)
                a, b = await c.ws_connect("/ws"), await c.ws_connect("/ws")
                await a.send_json({"t": "create", "name": "A", "rules": "nhanh", "look": {"number": "7", "outfit": OUTFIT}})
                code = (await a.receive_json(timeout=5))["code"]
                await b.send_json({"t": "join", "name": "B", "code": code, "look": {}})
                while (d := await b.receive_json(timeout=5))["t"] != "start":
                    pass
                self.assertEqual(d["looks"][0]["outfit"], OUTFIT)      # đủ cả kiểu tóc, kiểu áo sang máy bạn
                await a.close(); await b.close()

        with tempfile.TemporaryDirectory() as tmp:
            os.environ["CAU_LONG_DB"] = str(Path(tmp) / "thu.db")
            try:
                app = may_chu.make_app()
                self.assertIn(tmp, str(importlib.import_module("ranking").DB_FILE))
                asyncio.run(run(app))
                app["accounts"].store.close()
            finally:
                del os.environ["CAU_LONG_DB"]


if __name__ == "__main__":
    unittest.main()
