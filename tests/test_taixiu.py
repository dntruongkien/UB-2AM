import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server import taixiu
from server.taixiu import TaiXiuTable, BET_SECONDS, SHAKE_SECONDS, REVEAL_SECONDS
from server.accounts import AccountStore, AccountError


class TestTaiXiuTable(unittest.TestCase):
    def test_round_cycle_and_hidden_dice(self):
        t = TaiXiuTable(now=100.0)
        s0 = t.session
        st = t.public_state(100.0)
        self.assertEqual(st["phase"], "betting")
        self.assertEqual(st["remainingMs"], int(BET_SECONDS * 1000))
        self.assertNotIn("dice", st)

        self.assertEqual(t.tick(100.0 + BET_SECONDS), ["shaking"])
        self.assertIsNotNone(t.dice)  # đã tung lúc khoá cược
        self.assertNotIn("dice", t.public_state(100.0 + BET_SECONDS))  # nhưng chưa lộ

        t1 = 100.0 + BET_SECONDS + SHAKE_SECONDS
        self.assertEqual(t.tick(t1), ["revealing"])
        st = t.public_state(t1)
        self.assertEqual(st["dice"], t.dice)
        self.assertEqual(t.history[-1]["session"], s0)

        t2 = t1 + REVEAL_SECONDS
        self.assertEqual(t.tick(t2), ["betting"])
        self.assertEqual(t.session, s0 + 1)
        self.assertEqual(t.public_state(t2)["remainingMs"], int(BET_SECONDS * 1000))

    def test_same_clock_for_everyone(self):
        t = TaiXiuTable(now=0.0)
        t.tick(5.0)
        a = t.public_state(5.0)
        b = t.public_state(5.0)
        self.assertEqual((a["session"], a["phase"], a["remainingMs"]), (b["session"], b["phase"], b["remainingMs"]))

    def test_catch_up_after_long_pause(self):
        t = TaiXiuTable(now=0.0)
        cycle = BET_SECONDS + SHAKE_SECONDS + REVEAL_SECONDS
        s0 = t.session
        t.tick(cycle * 3 + 1.0)
        self.assertEqual(t.session, s0 + 3)
        self.assertEqual(t.phase, "betting")

    def test_bet_rules_and_settle(self):
        t = TaiXiuTable(now=0.0)
        self.assertIsNone(t.check_bet("p1", "tai", 2_000_000))
        t.add_bet("p1", 1, "tai", 2_000_000)
        self.assertIsNotNone(t.check_bet("p1", "xiu", 1_000))  # một cửa mỗi phiên
        self.assertIsNotNone(t.check_bet("p2", "tai", 10))  # dưới mức tối thiểu
        self.assertIsNotNone(t.check_bet("p2", "tai", True))
        self.assertIsNotNone(t.check_bet("p2", "both", 5_000))
        t.add_bet("p2", 2, "xiu", 1_000_000)
        st = t.public_state(1.0)
        self.assertGreaterEqual(st["potTai"], 2_000_000)

        t.tick(BET_SECONDS)
        self.assertIsNotNone(t.check_bet("p3", "tai", 5_000))  # hết giờ cược
        t.dice = [6, 5, 4]  # 15 = TÀI
        t.tick(BET_SECONDS + SHAKE_SECONDS)
        res = {r["playerId"]: r for r in t.settle()}
        self.assertTrue(res["p1"]["won"])
        self.assertEqual(res["p1"]["payout"], 3_960_000)
        self.assertFalse(res["p2"]["won"])
        self.assertEqual(res["p2"]["payout"], 0)

    def test_dice_uniform(self):
        n = 60_000
        counts = [0] * 7
        for _ in range(n):
            counts[taixiu.roll_die()] += 1
        exp = n / 6
        chi2 = sum((c - exp) ** 2 / exp for c in counts[1:])
        self.assertLess(chi2, 20.52)


class TestWallet(unittest.TestCase):
    def test_adjust_wallet(self):
        with tempfile.TemporaryDirectory() as d:
            store = AccountStore(str(Path(d) / "a.db"))
            _, prof = store.register("kien01", "matkhau123")
            # Tài khoản mới có thể bắt đầu với 0 VNĐ: nạp trước để thử trừ tiền
            start = store.adjust_wallet(prof["id"], 5_000_000)["walletBalance"]
            p = store.adjust_wallet(prof["id"], -1_000_000)
            self.assertEqual(p["walletBalance"], start - 1_000_000)
            with self.assertRaises(AccountError):
                store.adjust_wallet(prof["id"], -(start + 1))
            p = store.adjust_wallet(prof["id"], 3_960_000)
            self.assertEqual(p["walletBalance"], start + 2_960_000)
            store._db.close()


if __name__ == "__main__":
    unittest.main()
