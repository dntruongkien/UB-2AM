"""Gửi file giao diện: nén, hỏi lại bằng ETag, không lộ file ngoài public/ và shared/."""
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

try:
    from aiohttp.test_utils import TestClient, TestServer
except ImportError:
    TestClient = None


@unittest.skipIf(TestClient is None, "cần aiohttp")
class StaticTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        os.environ.setdefault("UB2AM_DB", ":memory:")
        from server import app as m
        self.m = m
        app = m.create_app()
        app.on_startup.clear()  # chỉ thử phần gửi file, không chạy vòng lặp game
        app.on_cleanup.clear()
        self.client = TestClient(TestServer(app), auto_decompress=False)
        await self.client.start_server()
        self.gz = {"Accept-Encoding": "gzip, br"}

    async def asyncTearDown(self):
        await self.client.close()

    async def test_text_files_are_compressed_and_correct(self):
        import gzip
        for url, path, kind in (("/", "public/index.html", "text/html"), ("/js/main.js", "public/js/main.js", "text/javascript"),
                                ("/shared/game_config.json", "shared/game_config.json", "application/json")):
            r = await self.client.get(url, headers=self.gz)
            body = await r.read()
            self.assertEqual((r.status, r.headers["Content-Encoding"], r.content_type), (200, "gzip", kind))
            self.assertEqual(gzip.decompress(body), (self.m.ROOT / path).read_bytes())

    async def test_unchanged_file_is_304_and_edit_is_seen(self):
        old = self.m.PUBLIC_DIR
        with tempfile.TemporaryDirectory() as d:
            self.m.PUBLIC_DIR = Path(d)
            try:
                f = Path(d) / "a.js"
                f.write_text("let a = 1;")
                r = await self.client.get("/a.js", headers=self.gz)
                again = {**self.gz, "If-None-Match": r.headers["ETag"]}
                self.assertEqual((await self.client.get("/a.js", headers=again)).status, 304)
                f.write_text("let a = 22;")
                self.assertEqual((await self.client.get("/a.js", headers=again)).status, 200)
            finally:
                self.m.PUBLIC_DIR = old

    async def test_other_requests_still_work(self):
        r = await self.client.get("/js/main.js", headers={"Accept-Encoding": "identity"})
        self.assertEqual((r.status, r.headers.get("Content-Encoding")), (200, None))
        self.assertEqual((await self.client.get("/models/sh2022.glb", headers=self.gz)).status, 200)
        self.assertEqual((await self.client.get("/khong-co.js", headers=self.gz)).status, 404)
        self.assertEqual((await self.client.get("/api/shop/catalog", headers=self.gz)).status, 200)

    async def test_cannot_escape_public(self):
        for url in ("/..%2fshared%2fgame_config.json", "/shared/..%2f..%2fpublic%2fjs%2fmain.js"):
            r = await self.client.get(url, headers=self.gz)
            self.assertIn(r.status, (403, 404), url)


if __name__ == "__main__":
    unittest.main()
