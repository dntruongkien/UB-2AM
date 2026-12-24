"""Giới hạn số tài khoản tạo mới từ một mạng, không chặn nhầm nhóm bạn chung Wi-Fi."""
import asyncio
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

WIFI = "113.160.1.2"


@unittest.skipIf(TestClient is None, "cần aiohttp")
class RegisterLimitTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        os.environ.setdefault("UB2AM_DB", ":memory:")
        from server import app as m
        self.m = m
        self.old, m.accounts = m.accounts, AccountStore(":memory:")
        m.registrations.clear()
        app = m.web.Application()
        app.router.add_post("/api/register", m.api_register)
        self.client = TestClient(TestServer(app))  # nối từ 127.0.0.1, giống cloudflared
        await self.client.start_server()
        self.n = 0

    async def asyncTearDown(self):
        await self.client.close()
        self.m.accounts._db.close()
        self.m.accounts = self.old
        self.m.registrations.clear()

    async def register(self, ip=WIFI, name=None, password="123456"):
        self.n += 1
        r = await self.client.post("/api/register", json={"username": name or f"nguoi{self.n}", "password": password},
                                   headers={"CF-Connecting-IP": ip} if ip else {})
        return r.status, await r.json()

    async def fill(self, ip=WIFI):
        for status, _ in await asyncio.gather(*[self.register(ip) for _ in range(self.m.REGISTER_LIMIT)]):
            self.assertEqual(status, 200)

    async def test_two_full_teams_on_one_wifi_then_blocked(self):
        self.assertGreaterEqual(self.m.REGISTER_LIMIT, 10)
        await self.fill()
        status, data = await self.register()
        self.assertEqual(status, 429)
        self.assertIn("24 giờ", data["error"])
        self.assertEqual((await self.register("14.1.2.3"))[0], 200, "mạng khác không bị ảnh hưởng")

    async def test_burst_cannot_exceed_limit(self):
        res = await asyncio.gather(*[self.register() for _ in range(self.m.REGISTER_LIMIT + 10)])
        self.assertEqual(sum(s == 200 for s, _ in res), self.m.REGISTER_LIMIT)

    async def test_failed_attempts_do_not_count(self):
        await self.register(name="trung")
        for _ in range(self.m.REGISTER_LIMIT):
            self.assertEqual((await self.register(name="trung"))[0], 400)
            self.assertEqual((await self.register(password="1"))[0], 400)
        self.assertEqual((await self.register())[0], 200)

    async def test_opens_again_after_a_day(self):
        await self.fill()
        later = self.m.time.time() + self.m.REGISTER_WINDOW + 1
        with mock.patch.object(self.m.time, "time", return_value=later):
            self.assertEqual((await self.register())[0], 200)
        self.assertEqual(len(self.m.registrations[WIFI]), 1)

    async def test_host_machine_is_not_limited(self):
        for _ in range(self.m.REGISTER_LIMIT + 2):
            self.assertEqual((await self.register(ip=None))[0], 200)

    async def test_ipv6_counts_by_home_network(self):
        net = self.m._register_network
        self.assertEqual(net("2402:800:1:2::5"), net("2402:800:1:2:abcd::9"))
        self.assertNotEqual(net("2402:800:1:2::5"), net("2402:800:1:3::5"))
        self.assertEqual(net("::ffff:113.160.1.2"), WIFI)
        self.assertIsNone(net("::1"))

    async def test_fake_header_from_internet_is_ignored(self):
        def ip(remote):
            return self.m._client_ip(mock.Mock(remote=remote, headers={"CF-Connecting-IP": "1.1.1.1"}))
        self.assertEqual(ip("8.8.4.4"), "8.8.4.4")
        self.assertEqual(ip("127.0.0.1"), "1.1.1.1")


if __name__ == "__main__":
    unittest.main()
