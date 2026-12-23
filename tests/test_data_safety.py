"""Bảo vệ dữ liệu: hoàn cược khi server tắt ngang và sao lưu tài khoản mỗi ngày."""
import os
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from server.accounts import AccountError, AccountStore

try:
    import aiohttp
except ImportError:
    aiohttp = None


class DataSafetyTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.path = Path(self.dir.name) / "accounts.db"
        self.stores = []
        self.s = self.open()
        self.uid = self.s.register("kien", "123456")[1]["id"]
        self.start = self.balance(self.s)

    def tearDown(self):
        for s in self.stores:
            s._db.close()
        self.dir.cleanup()

    def open(self):
        s = AccountStore(self.path)
        self.stores.append(s)
        return s

    def balance(self, s):
        return s.adjust_wallet(self.uid, 0)["walletBalance"]

    def test_unfinished_bets_are_refunded_once(self):
        self.s.adjust_wallet(self.uid, -1000, "taixiu", 1000)
        self.s.adjust_wallet(self.uid, -500, "taixiu", 500)
        self.s.adjust_wallet(self.uid, -2000, "baccarat", 2000)
        again = self.open()  # server mở lại
        self.assertEqual(self.balance(again), self.start - 3500)
        self.assertEqual(sorted(again.refund_open_bets()),
                         [(self.uid, "baccarat", 2000), (self.uid, "taixiu", 1500)])
        self.assertEqual(self.balance(again), self.start)
        self.assertEqual(again.refund_open_bets(), [])

    def test_finished_bet_is_not_refunded(self):
        self.s.adjust_wallet(self.uid, -1000, "taixiu", 1000)
        self.s.adjust_wallet(self.uid, 1980, "taixiu", -1000)  # thắng
        self.s.adjust_wallet(self.uid, -1000, "taixiu", 1000)
        self.s.adjust_wallet(self.uid, 0, "taixiu", -1000)  # thua
        self.assertEqual(self.s.refund_open_bets(), [])
        self.assertEqual(self.balance(self.s), self.start - 20)

    def test_rejected_bet_leaves_no_hold(self):
        with self.assertRaises(AccountError):
            self.s.adjust_wallet(self.uid, -self.start - 1, "taixiu", self.start + 1)
        self.assertEqual(self.s.refund_open_bets(), [])

    def test_backup_once_a_day_and_readable(self):
        self.s.adjust_wallet(self.uid, 777)
        path = self.s.backup_daily()
        self.assertTrue(path.exists())
        self.assertIsNone(self.s.backup_daily(), "mỗi ngày một bản")
        db = sqlite3.connect(path)
        self.assertEqual(db.execute("SELECT wallet_balance FROM users").fetchone()[0], self.start + 777)
        db.close()
        self.assertEqual([p.name for p in path.parent.iterdir()], [path.name], "không để lại file tạm")

    def test_backup_keeps_newest_and_ignores_other_files(self):
        folder = self.path.with_name("backups")
        folder.mkdir()
        for d in range(1, 6):
            (folder / f"accounts-2020-01-0{d}.db").write_text("x")
        (folder / "cua-toi.db").write_text("x")
        new = self.s.backup_daily(keep=3)
        self.assertEqual(sorted(p.name for p in folder.iterdir()),
                         ["accounts-2020-01-04.db", "accounts-2020-01-05.db", new.name, "cua-toi.db"])

    def test_empty_database_is_not_backed_up(self):
        empty = AccountStore(Path(self.dir.name) / "khac" / "accounts.db")
        self.stores.append(empty)
        self.assertIsNone(empty.backup_daily())


@unittest.skipIf(aiohttp is None, "cần aiohttp")
class PayTest(unittest.IsolatedAsyncioTestCase):
    async def test_pay_clears_hold_for_winner_and_loser(self):
        os.environ.setdefault("UB2AM_DB", ":memory:")
        from server import app as m
        old, m.accounts = m.accounts, AccountStore(":memory:")
        try:
            ids = [m.accounts.register(n, "123456")[1]["id"] for n in ("thang", "thua")]
            for game, msg in (("taixiu", "tx_result"), ("baccarat", "bac_result")):
                for uid in ids:
                    m.accounts.adjust_wallet(uid, -1000, game, 1000)
                await m._tx_pay([
                    {"playerId": "x", "userId": ids[0], "bet": 1000, "payout": 1980},
                    {"playerId": "y", "userId": ids[1], "bet": 1000, "payout": 0},
                ], msg)
            self.assertEqual(m.accounts.refund_open_bets(), [])
            bal = [m.accounts.adjust_wallet(uid, 0)["walletBalance"] for uid in ids]
            self.assertEqual(bal[0] - bal[1], 2 * 1980)
        finally:
            m.accounts._db.close()
            m.accounts = old


if __name__ == "__main__":
    unittest.main()
