import random
import time
import unittest

from server import football as fb
from server.football import FootballTable, Match, Model, TEAMS


def table(seed=1):
    t = FootballTable(0.0, random.Random(seed))
    FootballTable.build(t.match)
    t.tick(0.01)
    return t


def bet(t, market, sel, amount=10_000, odds=None):
    book = t.market[market]
    return {"no": t.match.no, "market": market, "sel": sel, "line": book.get("line"), "amount": amount,
            "odds": odds or book[sel]}


def play(t, now, until):
    """Chạy từng giây tới khi until() đúng, dựng lại mô hình ngay khi cần (thẻ đỏ, trận mới)."""
    for _ in range(400):
        if until():
            return now
        now += 1.0
        t.tick(now)
        while t.pending():
            FootballTable.build(t.pending())
        t.tick(now)
    raise AssertionError("không tới được trạng thái cần")


class ModelTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = Model(1.7, 1.0)

    def test_distribution_is_consistent(self):
        for t in (0, 30, fb.HALF_STEPS - 1, fb.HALF_STEPS, fb.TOTAL_STEPS - 1, fb.TOTAL_STEPS):
            for d in self.model.dist[t]:
                self.assertAlmostEqual(sum(d), 1.0, places=9)
        d = self.model.dist[0][fb.KICKOFF[0]]
        self.assertAlmostEqual(sum(p * (i // fb.GN) for i, p in enumerate(d)), 1.7, delta=0.03)
        self.assertAlmostEqual(sum(p * (i % fb.GN) for i, p in enumerate(d)), 1.0, delta=0.03)

    def test_transitions_sum_to_one(self):
        for rows in (self.model.chain.normal, self.model.chain.late, self.model.chain.last):
            for row in rows:
                self.assertAlmostEqual(sum(p for _, p, _ in row), 1.0, places=9)
                self.assertTrue(all(p >= 0 for _, p, _ in row))

    def test_ball_moves_line_by_line(self):
        """Đang bóng sống thì chỉ sang tuyến kề bên, để trận đấu nhìn liền mạch."""
        near = {"B": "BM", "M": "BMA", "A": "MAD", "D": "ADS"}
        flip = {"B": "A", "M": "M", "A": "B", "D": "B"}
        for i, row in enumerate(self.model.chain.normal):
            side, kind = fb.STATES[i]
            for n, _, _ in row:
                nside, nkind = fb.STATES[n]
                if kind in fb.OPEN_PLAY and nkind in fb.OPEN_PLAY:
                    self.assertIn(nkind[0], near[kind[0]] if nside == side else flip[kind[0]], (kind, nkind))

    def test_live_odds_match_simulated_results(self):
        """Đá thử nhiều trận bằng đúng luật bốc của server: cược ở bất kỳ phút nào cũng lãi/lỗ đúng phần lời nhà cái."""
        rng = random.Random(7)
        back = {k: [0.0, 0.0] for k in ("1x2", "hcap", "total", "next")}
        for _ in range(1600):
            m = Match(1, TEAMS[0], TEAMS[1], rng)
            m.lam, m.model = [1.7, 1.0], self.model
            marks = {0, rng.randrange(1, 172), rng.randrange(1, 172)}
            open_bets, after = [], []
            while m.t < fb.TOTAL_STEPS:
                if m.t == fb.HALF_STEPS:
                    m.state = fb.KICKOFF[1]
                if m.t in marks:
                    o = m.odds()
                    for market in back:
                        for sel in fb.MARKETS[market]:
                            if o[market][sel]:
                                open_bets.append((market, sel, o[market].get("line"), o[market][sel]))
                r = rng.random()
                for n, p, g in self.model.rows(m.t)[m.state]:
                    r -= p
                    if r < 0:
                        break
                m.t += 1
                m.state = n
                if g:
                    m.score[g - 1] += 1
                    after.append("home" if g == 1 else "away")
            for market, sel, line, odds in open_bets:
                nth = after[line - 1] if market == "next" and len(after) >= line else None
                res = fb._outcome(market, sel, line, *m.score, nth)
                # cược đều theo xác suất (1/odds) để vài cửa tỷ lệ cao không làm nhiễu
                back[market][0] += 1 / odds
                back[market][1] += {"win": 1, "push": 1 / odds, "lose": 0}[res]
        for market, (staked, got) in back.items():
            self.assertAlmostEqual(got / staked, 1 / (1 + fb.MARGIN[market]), delta=0.02, msg=market)

    def test_build_is_fast_enough(self):
        t0 = time.perf_counter()
        Model(1.4, 1.2)
        self.assertLess(time.perf_counter() - t0, 3)


class OddsTest(unittest.TestCase):
    def test_house_always_has_an_edge_and_no_arbitrage(self):
        t = table()
        now = 0.0
        for _ in range(235):
            now += 1.0
            t.tick(now)
            while t.pending():
                FootballTable.build(t.pending())
            if t.phase == "ft":
                break
            if t.suspended or not t.market:
                continue
            for market, book in t.market.items():
                prices = [book[s] for s in fb.MARKETS[market]]
                if all(prices):
                    self.assertGreater(sum(1 / p for p in prices), 1.0, market)

    def test_odds_react_to_goal_pressure_time_and_red_card(self):
        m = table().match
        m.score, m.t = [0, 0], 40
        m.state = fb.IDX[(0, "M")]
        calm = m.odds()
        p_calm = m.prob[0]
        m.state = fb.IDX[(0, "D")]
        press = m.odds()
        self.assertLess(press["1x2"]["home"], calm["1x2"]["home"])
        self.assertLess(press["next"]["home"], calm["next"]["home"])
        m.state, m.score = fb.IDX[(0, "M")], [1, 0]
        lead = m.odds()
        self.assertGreater(m.prob[0], p_calm)
        m.t = 150
        late = m.odds()
        self.assertGreater(late["1x2"]["draw"], lead["1x2"]["draw"])
        self.assertIsNone(late["score"]["0-0"])  # đã có bàn thì 0-0 bị khoá
        before = m.prob[0]
        m.t = 90
        m.odds()
        before = m.prob[0]
        m.lam[0] *= 0.62
        m.lam[1] *= 1.42
        FootballTable.build(m)
        m.odds()
        self.assertLess(m.prob[0], before)


class BettingTest(unittest.TestCase):
    def test_timeline(self):
        t = table()
        self.assertEqual(t.phase, "pre")
        now = play(t, 0.0, lambda: t.phase == "h1")
        self.assertEqual(now, 45.0)
        self.assertEqual(play(t, now, lambda: t.phase == "ht"), 135.0)
        self.assertEqual(play(t, 135.0, lambda: t.phase == "h2"), 145.0)
        self.assertEqual(play(t, 145.0, lambda: t.phase == "ft"), 235.0)
        no = t.match.no
        self.assertEqual(play(t, 235.0, lambda: t.phase == "pre"), 249.0)
        self.assertEqual(t.match.no, no + 1)

    def test_quote_rejects_bad_input(self):
        t = table()
        good = bet(t, "1x2", "home")
        self.assertIsNone(t.quote(1, good)[1])
        for change in ({"market": "x"}, {"market": ["1x2"]}, {"sel": "x"}, {"amount": 5}, {"amount": True}, {"amount": 1e9},
                       {"no": 1}, {"odds": None}, {"odds": good["odds"] * 1.2}, {"amount": 10**12}):
            self.assertIsNotNone(t.quote(1, {**good, **change})[1], change)
        self.assertIsNotNone(t.quote(1, {**bet(t, "total", "over"), "line": 9.5})[1])
        # tỷ lệ tốt lên thì khách được giá mới
        self.assertEqual(t.quote(1, {**good, "odds": 1.01})[0], good["odds"])

    def test_locked_when_shooting_and_at_the_end(self):
        t = table()
        now = play(t, 0.0, lambda: t.match.state in fb.SHOOTING)
        self.assertTrue(t.suspended)
        self.assertIsNotNone(t.quote(1, bet(t, "1x2", "home", odds=1.01))[1])
        play(t, now, lambda: t.match.t >= fb.TOTAL_STEPS - fb.CLOSE_STEPS)
        self.assertTrue(t.suspended)

    def test_every_bet_is_paid_once_and_exactly(self):
        for seed in range(6):
            t = table(seed)
            placed = []
            for user, (market, sel) in enumerate([("1x2", "home"), ("1x2", "draw"), ("1x2", "away"), ("hcap", "home"),
                                                  ("hcap", "away"), ("total", "over"), ("total", "under"),
                                                  ("next", "home"), ("next", "none"), ("next", "away")]):
                b = bet(t, market, sel)
                odds, err = t.quote(user, b)
                self.assertIsNone(err)
                placed.append(t.add_bet(f"p{user}", user, "A", b, odds))
            play(t, 0.0, lambda: t.phase == "ft")
            res = {r["userId"]: r for r in t.pop_results()}
            self.assertEqual(len(res), len(placed))
            self.assertEqual(sum(b["status"] == "win" for b in placed[:3]), 1)
            self.assertEqual(sum(b["status"] == "win" for b in placed[7:]), 1)
            for b in placed:
                want = {"win": int(round(10_000 * b["odds"])), "push": 10_000, "lose": 0}[b["status"]]
                self.assertEqual(b["payout"], want)
                self.assertEqual(res[b["userId"]]["net"], want - 10_000)
            play(t, 235.0, lambda: t.phase == "pre")
            self.assertEqual(t.pop_results(), [])

    def test_next_goal_pays_right_after_the_goal(self):
        for seed in range(30):
            t = table(seed)
            b = bet(t, "next", "home")
            t.add_bet("p", 1, "A", b, b["odds"])
            play(t, 0.0, lambda: t.match.goals or t.phase == "ft")
            if t.match.goals:
                self.assertEqual(t.bets[0]["status"], "win" if t.match.goals[0]["side"] == 0 else "lose")
                self.assertTrue(t.pop_results()[0]["live"])
                return
        self.fail("không trận nào có bàn")

    def test_outcomes(self):
        f = fb._outcome
        self.assertEqual(f("hcap", "home", -1, 2, 1), "push")
        self.assertEqual(f("hcap", "home", -1, 3, 1), "win")
        self.assertEqual(f("hcap", "away", -1, 1, 1), "win")
        self.assertEqual(f("hcap", "away", 0.5, 1, 1), "lose")
        self.assertEqual(f("total", "over", 2.5, 2, 1), "win")
        self.assertEqual(f("score", "2-1", None, 2, 1), "win")
        self.assertEqual(f("score", "other", None, 5, 1), "win")

    def test_open_stakes_follow_settlement(self):
        t = table()
        for amount in (50_000, 20_000):
            b = bet(t, "1x2", "home", amount)
            t.add_bet("p", 1, "A", b, b["odds"])
        self.assertEqual(t.open_stakes(), {1: 70_000})
        play(t, 0.0, lambda: t.phase == "ft")
        self.assertEqual(t.open_stakes(), {})

    def test_long_stall_still_settles(self):
        t = table()
        b = bet(t, "1x2", "home")
        t.add_bet("p", 1, "A", b, b["odds"])
        t.tick(600.0)
        self.assertEqual(sum(len(r["bets"]) for r in t.pop_results()), 1)


def parlay(t, *picks, amount=10_000, odds=None):
    legs = [{"market": m, "sel": s, "line": t.market[m].get("line")} for m, s in picks]
    return {"no": t.match.no, "legs": legs, "amount": amount, "odds": odds or t.price_parlay(legs)[0]}


class ParlayTest(unittest.TestCase):
    def test_same_match_legs_are_not_multiplied(self):
        """Nhà thắng và nhà chấp gần như là một kèo: tỷ lệ xiên phải theo xác suất chung, không phải tích hai tỷ lệ."""
        t = table()
        m = t.match
        m.lines["hcap"] = -0.5
        legs = [{"market": "1x2", "sel": "home", "line": None, "status": "open"},
                {"market": "hcap", "sel": "home", "line": -0.5, "status": "open"}]
        self.assertAlmostEqual(m.ticket_probs(legs)[0], m.ticket_probs(legs[:1])[0], places=9)
        legs[1]["sel"] = "away"
        self.assertEqual(m.ticket_probs(legs), (0, 0))

    def test_rejects_bad_slips(self):
        t = table()
        good = parlay(t, ("1x2", "home"), ("total", "over"))
        self.assertIsNone(t.quote(1, good)[1])
        a, b = good["legs"]
        for legs in (None, "x", [], [a], [a, a], [a, {**a, "sel": "away"}], [a, 5], [a, {"market": ["total"]}],
                     [a, {"market": "score", "sel": "1-0"}], [a, {**b, "line": 9.5}], [a, {**b, "sel": []}], [a, b] * 3):
            self.assertIsNotNone(t.quote(1, {**good, "legs": legs})[1], legs)
        self.assertIsNotNone(t.quote(1, {**good, "odds": good["odds"] * 1.2})[1])

    def test_tickets_pay_exactly_once(self):
        seen = set()
        for seed in range(25):
            t = table(seed)
            for user, picks in enumerate(((("1x2", "home"), ("total", "over")), (("1x2", "away"), ("total", "under")),
                                          (("next", "home"), ("total", "over")), (("next", "away"), ("hcap", "home")))):
                data = parlay(t, *picks)
                odds, err = t.quote(user, data)
                if not err:
                    t.add_bet("p", user, "A", data, odds)
            bets = list(t.bets)
            play(t, 0.0, lambda: t.phase == "ft")
            self.assertEqual(sum(len(r["bets"]) for r in t.pop_results()), len(bets))
            h, a = t.match.score
            first = ("home", "away")[t.match.goals[0]["side"]] if t.match.goals else None
            for b in bets:
                res = [fb._outcome(g["market"], g["sel"], g["line"], h, a, first) for g in b["legs"]]
                want = "lose" if "lose" in res else "push" if "push" in res else "win"
                self.assertEqual(b["status"], want)
                self.assertEqual(b["payout"], {"win": round(10_000 * b["odds"]), "push": 10_000, "lose": 0}[want])
                seen.add(want)
        self.assertLessEqual({"win", "lose"}, seen)

    def test_combine(self):
        self.assertEqual(fb._combine(["win", "push", "lose"]), "lose")
        self.assertEqual(fb._combine(["win", "open"]), "open")
        self.assertEqual(fb._combine(["win", "push"]), "push")
        self.assertEqual(fb._combine(["win", "win"]), "win")

    def test_prices_and_cash_values_match_simulated_results(self):
        """Xiên lãi/lỗ đúng phần lời nhà cái; giá rút sớm giữa trận bằng 95% số tiền trung bình nếu giữ phiếu."""
        rng = random.Random(11)
        t = table()
        model = Model(1.7, 1.0)
        combos = ((("1x2", "home"), ("total", "over")), (("1x2", "away"), ("total", "under")),
                  (("next", "home"), ("1x2", "home")), (("next", "away"), ("hcap", "home"), ("total", "over")))
        staked = got = kept = cashed = 0.0
        for _ in range(1200):
            m = Match(1, TEAMS[0], TEAMS[1], rng)
            m.lam, m.model, m.shooter = [1.7, 1.0], model, "A"
            t._start_match(m, 0.0)
            t.results = []
            for picks in combos:
                data = parlay(t, *picks)
                if data["odds"]:
                    # cược theo 1/odds để cửa tỷ lệ cao không làm nhiễu
                    t.add_bet("p", 1, "A", {**data, "amount": int(1_000_000 / data["odds"])}, data["odds"])
            stop, offers = rng.randrange(20, 170), []
            t.phase = "h1"
            while m.t < fb.TOTAL_STEPS:
                if m.t == fb.HALF_STEPS:
                    m.state = fb.KICKOFF[1]
                t._step()
                m.lam = [1.7, 1.0]  # bỏ qua thẻ đỏ để khỏi dựng lại mô hình
                if m.t == stop:
                    t._reprice()
                    offers = [(b, t.cash_value(b)) for b in t.bets if t.cash_value(b)]
            t._settle(fb.MARKETS)
            for b in t.bets:
                staked, got = staked + b["stake"], got + b["payout"]
            for b, value in offers:
                kept, cashed = kept + b["payout"], cashed + value
        self.assertAlmostEqual(got / staked, 1 / 1.08, delta=0.05)
        self.assertAlmostEqual(cashed / kept, 0.95, delta=0.05)


class CashOutTest(unittest.TestCase):
    def test_cash_out_pays_once(self):
        t = table()
        b = bet(t, "1x2", "home", 100_000)
        ticket = t.add_bet("p", 1, "A", b, b["odds"])
        value = t.my_bets(1)[0]["cash"]
        self.assertTrue(0 < value < 100_000)  # đặt rồi rút ngay luôn lỗ
        ask = {"id": ticket["id"], "value": value}
        self.assertIsNotNone(t.cash_out(2, ask))  # phiếu của người khác
        for bad in (None, True, "x", value * 1.2):
            self.assertIsNotNone(t.cash_out(1, {**ask, "value": bad}))
        self.assertIsNone(t.cash_out(1, ask))
        self.assertIsNotNone(t.cash_out(1, ask))
        self.assertEqual([r["payout"] for r in t.pop_results()], [value])
        self.assertEqual(t.open_stakes(), {})
        play(t, 0.0, lambda: t.phase == "ft")
        self.assertEqual(t.pop_results(), [])

    def test_locked_while_shooting(self):
        t = table()
        b = bet(t, "1x2", "home")
        ticket = t.add_bet("p", 1, "A", b, b["odds"])
        play(t, 0.0, lambda: t.match.state in fb.SHOOTING)
        self.assertIsNone(t.my_bets(1)[0]["cash"])
        self.assertIsNotNone(t.cash_out(1, {"id": ticket["id"], "value": 1}))


if __name__ == "__main__":
    unittest.main()
