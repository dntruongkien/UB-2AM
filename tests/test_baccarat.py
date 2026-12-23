import sys
import unittest
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server import baccarat as bac  # noqa: E402
from server.baccarat import BaccaratTable, BET_SECONDS, RESULT_SECONDS  # noqa: E402


def shoe_for(*cards):
    """Hộp bài chia đúng thứ tự đã cho (pop từ cuối)."""
    return list(reversed(cards))


def rig(table, *cards):
    table.shoe = ["2S"] * 100 + shoe_for(*cards)


class TestRules(unittest.TestCase):
    def test_shoe_and_points(self):
        shoe = bac.new_shoe()
        self.assertEqual(len(shoe), 416)
        self.assertTrue(all(n == 8 for n in Counter(shoe).values()))
        self.assertEqual(bac.points(["7S", "8H"]), 5)
        self.assertEqual(bac.points(["TS", "KH"]), 0)
        self.assertEqual(bac.points(["AS", "9H", "9D"]), 9)

    def test_banker_third_card_table(self):
        # Bảng chuẩn: tổng của Cái -> các giá trị lá thứ 3 của Con khiến Cái rút
        table = {0: range(10), 1: range(10), 2: range(10), 3: [0, 1, 2, 3, 4, 5, 6, 7, 9],
                 4: range(2, 8), 5: range(4, 8), 6: [6, 7], 7: []}
        card = {0: "KS", 1: "AS", **{v: f"{v}S" for v in range(2, 10)}}
        for total, draws in table.items():
            for v in range(10):
                self.assertEqual(bac.banker_draws(total, card[v]), v in draws, (total, v))
            self.assertEqual(bac.banker_draws(total, None), total <= 5)

    def test_deal_natural_and_draws(self):
        h = bac.deal(shoe_for("9S", "2H", "KS", "3H", "5D"))  # Con 9 tự nhiên: dừng
        self.assertEqual((len(h["player"]), len(h["banker"])), (2, 2))
        h = bac.deal(shoe_for("2S", "KH", "3S", "7H", "4D", "5D"))  # Con 5 rút, Cái 7 đứng
        self.assertEqual((h["player"], h["banker"]), (["2S", "3S", "4D"], ["KH", "7H"]))
        h = bac.deal(shoe_for("KS", "2H", "6S", "3H", "4D"))  # Con 6 đứng, Cái 5 rút
        self.assertEqual((h["player"], h["banker"]), (["KS", "6S"], ["2H", "3H", "4D"]))

    def test_payouts(self):
        win = {"winner": "banker", "pp": True, "bp": False}
        self.assertEqual(bac.payout("banker", 100_000, win), 195_000)
        self.assertEqual(bac.payout("player", 100_000, win), 0)
        self.assertEqual(bac.payout("tie", 100_000, win), 0)
        self.assertEqual(bac.payout("ppair", 100_000, win), 1_200_000)
        self.assertEqual(bac.payout("bpair", 100_000, win), 0)
        tie = {"winner": "tie", "pp": False, "bp": False}
        self.assertEqual([bac.payout(s, 1000, tie) for s in ("player", "banker", "tie")], [1000, 1000, 9000])
        self.assertEqual(bac.payout("player", 1000, {"winner": "player", "pp": False, "bp": False}), 2000)

    def test_long_run_matches_known_odds(self):
        n, wins, shoe = 60_000, Counter(), []
        for _ in range(n):
            if len(shoe) < bac.CUT_CARDS:
                shoe = bac.new_shoe()
            wins[bac.judge(bac.deal(shoe))["winner"]] += 1
        for side, p in (("banker", 0.4586), ("player", 0.4462), ("tie", 0.0952)):
            self.assertAlmostEqual(wins[side] / n, p, delta=0.011, msg=side)


class TestTable(unittest.TestCase):
    def test_cycle_hides_cards_until_flipped(self):
        t = BaccaratTable(now=0.0)
        rig(t, "2S", "KH", "3S", "7H", "4D")
        no = t.round
        self.assertEqual(t.tick(BET_SECONDS), ["dealing"])
        seen, now = [], BET_SECONDS
        while t.phase == "dealing":
            now += 0.05
            t.tick(now)
            st = t.public_state(now)
            if not seen or seen[-1] != (st["player"], st["banker"]):
                seen.append((st["player"], st["banker"]))
            if t.phase == "dealing":
                self.assertIsNone(st["result"])
                self.assertNotEqual(st["history"][-1]["round"], no)
        self.assertEqual(seen, [
            ([], []), ([None], []), ([None], [None]), ([None, None], [None]), ([None, None], [None, None]),
            (["2S", "3S"], [None, None]), (["2S", "3S"], ["KH", "7H"]), (["2S", "3S", "4D"], ["KH", "7H"])])
        self.assertEqual((t.result["winner"], t.result["ps"], t.result["bs"]), ("player", 9, 7))
        self.assertEqual(t.history[-1]["round"], no)
        self.assertEqual(t.tick(now + RESULT_SECONDS), ["betting"])
        self.assertEqual(t.round, no + 1)
        self.assertEqual(t.public_state(now)["player"], [])

    def test_catch_up_after_long_pause(self):
        t = BaccaratTable(now=0.0)
        no = t.round
        t.tick(500.0)
        self.assertGreater(t.round, no + 8)

    def test_bet_rules_and_settle(self):
        t = BaccaratTable(now=0.0)
        self.assertIsNone(t.check_bet("a", {"player": 50_000, "tie": 1_000, "bpair": 1_000}))
        t.add_bet("a", 1, "A", {"player": 50_000, "tie": 1_000, "bpair": 1_000})
        for bad in ({"banker": 1_000}, {}, None, [], {"xx": 1_000}, {"tie": 10}, {"tie": -5_000}, {"tie": True},
                    {"tie": 1_000.5}, {"tie": "1000"}, {"tie": bac.MAX_BET}):
            self.assertIsNotNone(t.check_bet("a", bad), bad)
        self.assertIsNotNone(t.check_bet("b", {"player": 1_000, "banker": 1_000}))
        t.add_bet("a", 1, "A", {"player": 50_000})
        t.add_bet("b", 2, "B", {"banker": 10_000})
        self.assertEqual(t.public_state(1.0)["pots"]["player"], 100_000)
        rig(t, "9S", "5H", "KS", "5D")  # Con 9, Cái 0 có đôi 5
        t.tick(BET_SECONDS + 0.1)
        self.assertIsNotNone(t.check_bet("a", {"player": 1_000}))
        while t.phase != "result":
            t.tick(t.phase_end)
        a, b = t.settle()
        self.assertEqual((a["wins"], a["bet"], a["payout"], a["net"]),
                         ({"player": 200_000, "tie": 0, "bpair": 12_000}, 102_000, 212_000, 110_000))
        self.assertEqual((b["payout"], b["net"]), (0, -10_000))
        self.assertEqual(t.settle(), [])  # không trả thưởng hai lần

    def test_results_survive_a_server_stall(self):
        t = BaccaratTable(now=0.0)
        t.add_bet("a", 1, "A", {"tie": 1_000})
        t.tick(300.0)  # máy khựng lâu, đã qua nhiều ván
        self.assertEqual([r["bet"] for r in t.settle()], [1_000])

    def test_reshuffle_clears_road(self):
        t = BaccaratTable(now=0.0)
        t.shoe = t.shoe[:bac.CUT_CARDS + 2]
        while t.phase != "result":
            t.tick(t.phase_end)
        t.tick(t.phase_end)
        self.assertTrue(t.public_state(0)["shuffled"])
        self.assertEqual((len(t.shoe), t.history), (416, []))


if __name__ == "__main__":
    unittest.main()
