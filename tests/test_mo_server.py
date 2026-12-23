"""Kiểm tra link Cloudflare trong mo_server.py (không dùng mạng thật)."""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import mo_server as ms

LINK = "https://meo-con.trycloudflare.com"


class CheckLinkTest(unittest.TestCase):
    def check(self, ip="1.2.3.4", status=200):
        with mock.patch.object(ms, "lookup", side_effect=[ip]), \
                mock.patch.object(ms, "fetch_status", side_effect=[status]) as fetch:
            return ms.check_link(LINK), fetch

    def test_results(self):
        self.assertTrue(self.check()[0][0])
        for status, word in ((502, "server game đang tắt"), (530, "chưa nối"), (404, "404")):
            ok, why = self.check(status=status)[0]
            self.assertFalse(ok)
            self.assertIn(word, why)

    def test_link_not_on_dns_is_not_opened(self):
        (ok, why), fetch = self.check(ip=None)
        self.assertFalse(ok)
        self.assertIn("chưa lên mạng", why)
        fetch.assert_not_called()

    def test_network_error_is_reported(self):
        self.assertFalse(self.check(ip=OSError("mất mạng"))[0][0])
        self.assertFalse(self.check(status=TimeoutError("chậm"))[0][0])

    def wait(self, results):
        app, out = ms.Launcher(), []
        app.link = LINK
        with mock.patch.object(ms, "check_link", side_effect=results) as chk, \
                mock.patch.object(ms, "say", out.append), \
                mock.patch.object(ms, "REPORT_EVERY", 0), mock.patch.object(ms.time, "sleep"):
            app.wait_for_link(LINK)
        return "\n".join(out), chk.call_count

    def test_waits_until_live_then_reports_once(self):
        out, n = self.wait([(False, "chờ"), (False, "chờ"), (True, "được")])
        self.assertEqual(n, 3)
        self.assertEqual(out.count("LINK ĐÃ VÀO ĐƯỢC"), 1)

    def test_stops_when_link_changes(self):
        app = ms.Launcher()
        app.link = "https://khac.trycloudflare.com"
        with mock.patch.object(ms, "check_link") as chk:
            app.wait_for_link(LINK)
        chk.assert_not_called()


if __name__ == "__main__":
    unittest.main()
