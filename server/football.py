"""7xbet Bet Bóng: một trận bóng đá ảo dùng chung cho mọi người, cược trước trận và trong lúc đá.

Trận đấu là một chuỗi Markov: mỗi giây bóng chuyển giữa các trạng thái (giữa sân, tấn công, vòng cấm,
dứt điểm, phạt đền...). Kết quả chỉ được bốc từng giây bằng bộ sinh ngẫu nhiên của hệ điều hành, không có
tỷ số nào định sẵn. Vì tỷ lệ cược tính trên đúng chuỗi đó (tỷ số, thời gian còn lại, bóng đang ở đâu,
thẻ đỏ) nên tỷ lệ luôn khớp với xác suất thật tại giây đó, trừ phần lời của nhà cái.
Lớp này không đụng tới mạng hay cơ sở dữ liệu: app.py lo ví tiền và phát tin.
"""
import math
import secrets

PRE_SECONDS = 45.0
HALF_STEPS = 90  # 1 hiệp = 90 giây, mỗi bước 1 giây
STEP_SECONDS = 1.0
HT_SECONDS = 10.0
FT_SECONDS = 14.0
TOTAL_STEPS = HALF_STEPS * 2
CLOSE_STEPS = 4  # khoá cược mấy giây cuối trận

MIN_BET = 1000
MAX_BET = 1_000_000_000_000
MAX_PAYOUT = 1_000_000_000_000
MAX_BETS_PER_MATCH = 40
SLIPPAGE = 0.95  # tỷ lệ tụt quá 5% so với lúc người chơi bấm thì hỏi lại

# Phần lời của nhà cái theo từng loại kèo
MARGIN = {"1x2": 0.05, "hcap": 0.04, "total": 0.04, "next": 0.06, "score": 0.12, "parlay": 0.08}
CASH_MARGIN = 0.05  # rút tiền sớm nhận 95% giá trị thật của phiếu lúc đó
PARLAY_MARKETS = ("1x2", "hcap", "total", "next")  # tỷ số chính xác đã quyết định luôn các kèo kia nên không cho xiên
MARKETS = {
    "1x2": ("home", "draw", "away"),
    "hcap": ("home", "away"),
    "total": ("over", "under"),
    "next": ("home", "none", "away"),
}
SCORE_MAX = 4  # bảng tỷ số chính xác 0-0 đến 4-4, còn lại là "other"
MARKETS["score"] = tuple(f"{h}-{a}" for h in range(SCORE_MAX + 1) for a in range(SCORE_MAX + 1)) + ("other",)

# id, tên, viết tắt, màu áo, màu phụ, hệ số tấn công, hệ số thủng lưới (nhỏ = thủ tốt)
TEAMS = [
    ("ubi", "Uông Bí FC", "UBI", "#d62f2f", "#ffffff", 1.28, 0.78),
    ("hlo", "Hạ Long United", "HLO", "#1f6fd1", "#ffffff", 1.32, 0.84),
    ("cph", "Cẩm Phả Thợ Mỏ", "CPH", "#23262d", "#f2b431", 1.10, 0.80),
    ("mca", "Móng Cái Biên Cương", "MCA", "#e8862a", "#1a1a1a", 1.06, 0.98),
    ("dtr", "Đông Triều Gốm Sứ", "DTR", "#f2f2ee", "#1c4f9c", 0.94, 0.96),
    ("qye", "Quảng Yên Bạch Đằng", "QYE", "#1c8a4c", "#ffffff", 0.98, 1.04),
    ("vdo", "Vân Đồn Sóng Biển", "VDO", "#18a6b0", "#0d2b3a", 1.02, 1.10),
    ("yen", "Yên Tử Rồng Thiêng", "YTU", "#7a3fb0", "#f5d76e", 1.18, 0.92),
    ("bch", "Bãi Cháy Rực Lửa", "BCH", "#f2c81e", "#a32020", 1.22, 1.16),
    ("cto", "Cô Tô Hải Đăng", "CTO", "#8fd0f0", "#17324d", 0.82, 1.08),
    ("tya", "Tiên Yên Gà Đồi", "TYA", "#8a5a2b", "#ffe9c4", 0.88, 1.18),
    ("dha", "Đầm Hà Thủy Triều", "DHA", "#d8508f", "#ffffff", 0.78, 1.22),
]
SURNAMES = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Đỗ", "Bùi", "Đặng", "Ngô", "Đinh", "Lương"]
GIVEN = ["Huy", "Nam", "Long", "Quân", "Sơn", "Tùng", "Phong", "Hải", "Khánh", "Việt", "Thắng", "Trung", "Duy",
         "Cường", "Tài", "Hiếu", "Lâm", "Bảo", "Toàn", "Kiệt"]

# ---------------------------------------------------------------- mô hình trận đấu
# Mỗi đội đi qua các tuyến liền nhau nên bóng không nhảy cóc: B triển khai từ sân nhà, M giữa sân, A sân đối
# phương, D quanh vòng cấm, S dứt điểm (A1, D1: giây đầu vừa sang tuyến mới, để bóng kịp tới). Bóng chết: H thủ môn ôm bóng, G phát bóng, C phạt góc, F bị phạm lỗi
# trong vòng cấm, P sút phạt đền, K ăn mừng rồi giao bóng.
KINDS = ("B", "M", "A1", "A", "D1", "D", "S", "H1", "H2", "G1", "G2", "C1", "C2", "C3", "F1", "F2", "P",
         "K1", "K2", "K3", "K4", "K5", "K6")
OPEN_PLAY = ("B", "M", "A1", "A", "D1", "D")
STATES = [(side, kind) for side in (0, 1) for kind in KINDS]
IDX = {s: i for i, s in enumerate(STATES)}
SHOOTING = {IDX[(s, k)] for s in (0, 1) for k in ("S", "F1", "F2", "P")}
SUSPEND = SHOOTING | {IDX[(s, k)] for s in (0, 1) for k in ("K1", "K2")}
KICKOFF = (IDX[(0, "M")], IDX[(1, "M")])  # đội nhà giao bóng hiệp 1, đội khách hiệp 2
PENALTY_GOAL = 0.78
GMAX = 7  # số bàn thêm tối đa mỗi đội trong bảng phân phối (dồn phần vượt vào ô cuối)
GN = GMAX + 1


def _chain(goal_p, share):
    """Bảng chuyển trạng thái: chain[s] = [(trạng thái sau, xác suất, bàn thắng: 0 không, 1 nhà, 2 khách)]."""
    out = [None] * len(STATES)
    for side in (0, 1):
        opp, s, g = 1 - side, share[side], goal_p[side]
        me = lambda k: IDX[(side, k)]
        them = lambda k: IDX[(opp, k)]

        def row(kind, *moves):
            """Phần xác suất còn lại là giữ nguyên trạng thái."""
            stay = 1 - sum(p for _, p, _ in moves)
            out[me(kind)] = list(moves) + ([(me(kind), stay, 0)] if stay > 1e-12 else [])

        row("B", (me("M"), 0.42, 0), (them("A"), 0.012, 0))
        row("M", (me("A1"), 0.20 + 0.15 * s, 0), (them("M"), 0.10 - 0.05 * s, 0), (me("B"), 0.02, 0))
        row("A", (me("D1"), 0.26 + 0.16 * s, 0), (them("B"), 0.085, 0), (me("M"), 0.03, 0))
        row("A1", (me("A"), 0.94, 0), (them("B"), 0.06, 0))
        row("D1", (me("D"), 0.92, 0), (them("B"), 0.08, 0))
        row("D", (me("S"), 0.42, 0), (them("B"), 0.10, 0), (me("A"), 0.04, 0), (me("C1"), 0.03, 0), (me("F1"), 0.007, 0))
        # sút: vào, thủ môn ôm gọn, ra ngoài, đẩy ra phạt góc, dội cột
        miss = 1 - g
        row("S", (me("K1"), g, side + 1), (them("H1"), 0.40 * miss, 0), (them("G1"), 0.34 * miss, 0),
            (me("C1"), 0.20 * miss, 0), (them("B"), 0.06 * miss, 0))
        row("C3", (me("D"), 0.42, 0), (me("S"), 0.22, 0), (them("B"), 0.36, 0))
        row("P", (me("K1"), PENALTY_GOAL, side + 1), (them("H1"), 1 - PENALTY_GOAL, 0))
        for kind, nxt in (("H1", "H2"), ("H2", "B"), ("G1", "G2"), ("G2", "B"), ("C1", "C2"), ("C2", "C3"),
                          ("F1", "F2"), ("F2", "P"), ("K1", "K2"), ("K2", "K3"), ("K3", "K4"), ("K4", "K5"), ("K5", "K6")):
            row(kind, (me(nxt), 1.0, 0))
        row("K6", (them("M"), 1.0, 0))
    return out


def _without(chain, kinds):
    """Sắp hết hiệp: không mở ra tình huống không kịp đá xong, bóng ở lại quanh vòng cấm."""
    out = []
    for i, row in enumerate(chain):
        keep = OPEN_PLAY + ("C3",)
        out.append([(IDX[(STATES[n][0], "D")] if STATES[n][1] in kinds and STATES[i][1] in keep else n, p, g)
                    for n, p, g in row])
    return out


class Chain:
    """Bảng chuyển trạng thái theo từng giây của hiệp."""

    def __init__(self, goal_p, share):
        self.normal = _chain(goal_p, share)
        self.late = _without(self.normal, ("F1",))
        self.last = _without(self.normal, ("F1", "S", "C1"))

    def rows(self, t):
        left = HALF_STEPS - 1 - t % HALF_STEPS  # số giây còn lại của hiệp sau bước này
        return self.last if left == 0 else self.late if left < 4 else self.normal


def _mean_goals(chain):
    """Số bàn trung bình mỗi đội trong cả trận."""
    n = len(STATES)
    v = [(0.0, 0.0)] * n
    for t in range(TOTAL_STEPS - 1, -1, -1):
        if t == HALF_STEPS - 1:
            v = [v[KICKOFF[1]]] * n
        nv = []
        for row in chain.rows(t):
            h = a = 0.0
            for s2, p, g in row:
                vh, va = v[s2]
                h += p * (vh + (g == 1))
                a += p * (va + (g == 2))
            nv.append((h, a))
        v = nv
    return v[KICKOFF[0]]


class Model:
    """Phân phối số bàn còn lại từ mọi giây và mọi trạng thái, tính một lần cho mỗi trận."""

    def __init__(self, lam_home, lam_away, pause=None):
        lam = (lam_home, lam_away)
        share = (lam_home / sum(lam), lam_away / sum(lam))
        goal_p = [0.2, 0.2]
        for _ in range(9):  # chỉnh tỷ lệ sút thành bàn để số bàn trung bình đúng như sức hai đội
            got = _mean_goals(Chain(goal_p, share))
            goal_p = [min(0.62, max(0.02, goal_p[i] * lam[i] / max(1e-6, got[i]))) for i in (0, 1)]
        self.lam = lam
        self.goal_p = goal_p
        self.chain = Chain(goal_p, share)
        self.rows = self.chain.rows
        self._build(pause)

    def _build(self, pause):
        n, size = len(STATES), GN * GN
        done = [0.0] * size
        done[0] = 1.0
        dist = [None] * (TOTAL_STEPS + 1)
        nxt = [None] * (TOTAL_STEPS + 1)
        dist[TOTAL_STEPS] = [done] * n
        nxt[TOTAL_STEPS] = [(0.0, 0.0)] * n
        # như dist nhưng chỉ tính các diễn biến mà đội nhà ghi bàn kế tiếp; cần cho cược xiên có kèo "next"
        first = [None] * (TOTAL_STEPS + 1)
        first[TOTAL_STEPS] = [[0.0] * size] * n
        for t in range(TOTAL_STEPS - 1, -1, -1):
            d2, n2, f2 = dist[t + 1], nxt[t + 1], first[t + 1]
            if t == HALF_STEPS - 1:  # hết hiệp 1: hiệp sau giao bóng lại từ giữa sân
                d2, n2, f2 = [d2[KICKOFF[1]]] * n, [n2[KICKOFF[1]]] * n, [f2[KICKOFF[1]]] * n
            shifted = {}
            d1, n1, f1 = [], [], []
            for row in self.rows(t):
                acc, facc, nh, na = None, [0.0] * size, 0.0, 0.0
                for s2, p, g in row:
                    if p <= 0:
                        continue
                    src, fsrc = d2[s2], f2[s2]
                    if g:
                        key = (s2, g)
                        if key not in shifted:
                            shifted[key] = _shift(src, g)
                        src = shifted[key]
                        fsrc = src if g == 1 else None
                        nh += p * (g == 1)
                        na += p * (g == 2)
                    else:
                        nh += p * n2[s2][0]
                        na += p * n2[s2][1]
                    acc = [p * x for x in src] if acc is None else [y + p * x for x, y in zip(src, acc)]
                    if fsrc:
                        facc = [y + p * x for x, y in zip(fsrc, facc)]
                d1.append(acc)
                n1.append((nh, na))
                f1.append(facc)
            dist[t], nxt[t], first[t] = d1, n1, f1
            if pause:
                pause()  # nhường CPU cho vòng lặp game khi chạy ở luồng phụ
        self.dist, self.next, self.first = dist, nxt, first


def _shift(src, g):
    out = [0.0] * (GN * GN)
    for h in range(GN):
        for a in range(GN):
            h2, a2 = (min(GMAX, h + 1), a) if g == 1 else (h, min(GMAX, a + 1))
            out[h2 * GN + a2] += src[h * GN + a]
    return out


# ---------------------------------------------------------------- tỷ lệ cược
def _round_odds(x):
    """Luôn làm tròn xuống để không bao giờ trả cao hơn tỷ lệ công bằng."""
    step = 0.01 if x < 10 else 0.1 if x < 30 else 1
    return round(math.floor(x / step + 1e-9) * step, 2)


def _price(win, push, market, cap=60.0):
    lose = 1 - win - push
    if win < 0.004 or lose <= 1e-9:
        return None
    odds = _round_odds(min(cap, (win + lose) / win / (1 + MARGIN[market])))
    return odds if odds >= 1.02 else None


def _hcap_probs(final, line):
    win = push = 0.0
    for (h, a), p in final.items():
        d = h - a + line
        if d > 1e-9:
            win += p
        elif d > -1e-9:
            push += p
    return win, push


def _outcome(market, sel, line, home, away, last_side=None):
    """Kết quả một cửa khi đã biết tỷ số cuối: 'win' | 'push' | 'lose'."""
    if market == "1x2":
        ok = sel == ("home" if home > away else "away" if away > home else "draw")
    elif market == "total":
        d = home + away - line
        if abs(d) < 1e-9:
            return "push"
        ok = (d > 0) == (sel == "over")
    elif market == "hcap":
        d = home - away + line
        if abs(d) < 1e-9:
            return "push"
        ok = (d > 0) == (sel == "home")
    elif market == "score":
        inside = home <= SCORE_MAX and away <= SCORE_MAX
        ok = sel == (f"{home}-{away}" if inside else "other")
    else:
        ok = sel == (last_side or "none")
    return "win" if ok else "lose"


def _combine(results):
    """Kết quả một phiếu từ các cửa của nó: trượt một cửa là thua, hòa kèo một cửa là hoàn tiền cả phiếu."""
    for status in ("lose", "open", "push"):
        if status in results:
            return status
    return "win"


# ---------------------------------------------------------------- một trận
class Match:
    def __init__(self, no, home, away, rng):
        self.no, self.rng = no, rng
        self.teams = (home, away)
        lam_h = 1.45 * home[5] * away[6]
        lam_a = 1.18 * away[5] * home[6]
        self.lam = [min(3.3, max(0.35, lam_h)), min(3.3, max(0.35, lam_a))]
        self.model = None  # app.py dựng ở luồng phụ qua FootballTable.build_pending()
        self.score = [0, 0]
        self.t = 0  # số giây đã đá, 0..180
        self.state = KICKOFF[0]
        self.stats = {k: [0, 0] for k in ("poss", "shots", "target", "corners", "yellow", "red")}
        self.goals = []
        self.lines = {"hcap": None, "total": None}
        self.names = tuple(self._squad(team) for team in self.teams)

    def _squad(self, team):
        base = sum(ord(c) for c in team[0])
        return [f"{SURNAMES[(base + i * 5) % len(SURNAMES)]} {GIVEN[(base * 3 + i * 7) % len(GIVEN)]}" for i in range(11)]

    def striker(self, side):
        return self.names[side][self.rng.choice((10, 10, 9, 9, 8, 7, 6, 5))]

    # ---- tỷ lệ ----
    def final_dist(self, scorer=None):
        """Phân phối tỷ số cuối. scorer: chỉ tính các diễn biến mà bàn kế tiếp là của "home", "away" hoặc "none"."""
        d = self.model.dist[self.t][self.state]
        if scorer:
            none = [d[0]] + [0.0] * (len(d) - 1)
            home = self.model.first[self.t][self.state]
            d = {"none": none, "home": home}.get(scorer) or [max(0.0, x - y - z) for x, y, z in zip(d, home, none)]
        h0, a0 = self.score
        return {(h0 + i // GN, a0 + i % GN): p for i, p in enumerate(d) if p > 0}

    def ticket_probs(self, legs):
        """Xác suất (thắng, hoàn tiền) của cả phiếu tại giây này. Các cửa cùng một trận phụ thuộc nhau nên phải
        cộng trên từng tỷ số cuối, không được nhân tỷ lệ từng cửa."""
        live = [g for g in legs if g["status"] == "open"]
        scorer = next((g["sel"] for g in live if g["market"] == "next"), None)
        rest = [g for g in live if g["market"] != "next"]
        win = push = 0.0
        for (h, a), p in self.final_dist(scorer).items():
            status = _combine([_outcome(g["market"], g["sel"], g["line"], h, a) for g in rest])
            if status == "win":
                win += p
            elif status == "push":
                push += p
        return min(1.0, win), push

    def _pick_line(self, market, candidates, probs, bump):
        """Mốc kèo cân nhất, giữ nguyên mốc cũ chừng nào hai cửa chưa lệch quá để kèo không nhảy liên tục."""
        def lean(line):
            w, push = probs(line)
            return abs(w / max(1e-9, 1 - push) - 0.5)
        cur = self.lines[market]
        best = min(candidates, key=lean)
        if cur is None or cur not in candidates or (lean(cur) > bump and lean(best) < lean(cur) - 0.03):
            cur = best
        self.lines[market] = cur
        return cur

    def odds(self):
        """Tất cả kèo tại giây này. None = cửa đó đang khoá (chắc chắn xảy ra hoặc gần như không thể)."""
        final = self.final_dist()
        home = sum(p for (h, a), p in final.items() if h > a)
        draw = sum(p for (h, a), p in final.items() if h == a)
        away = max(0.0, 1 - home - draw)
        out = {"1x2": {"home": _price(home, 0, "1x2"), "draw": _price(draw, 0, "1x2"), "away": _price(away, 0, "1x2")}}

        lead = self.score[0] - self.score[1]
        line = self._pick_line("hcap", [x / 2 for x in range(-2 * lead - 9, -2 * lead + 10)],
                               lambda x: _hcap_probs(final, x), 0.17)
        w, push = _hcap_probs(final, line)
        out["hcap"] = {"line": line, "home": _price(w, push, "hcap"), "away": _price(1 - w - push, push, "hcap")}

        total = sum(self.score)
        over = lambda x: (sum(p for (h, a), p in final.items() if h + a > x), 0.0)
        line = self._pick_line("total", [total + 0.5 + i for i in range(7)], over, 0.17)
        w = over(line)[0]
        out["total"] = {"line": line, "over": _price(w, 0, "total"), "under": _price(1 - w, 0, "total")}

        nh, na = self.model.next[self.t][self.state]
        out["next"] = {"line": total + 1, "home": _price(nh, 0, "next"), "none": _price(max(0.0, 1 - nh - na), 0, "next"),
                       "away": _price(na, 0, "next")}

        grid, inside = {}, 0.0
        for h in range(SCORE_MAX + 1):
            for a in range(SCORE_MAX + 1):
                p = final.get((h, a), 0.0)
                inside += p
                grid[f"{h}-{a}"] = _price(p, 0, "score", 150.0)
        grid["other"] = _price(max(0.0, 1 - inside), 0, "score", 150.0)
        out["score"] = grid
        self.prob = [round(home, 4), round(draw, 4), round(away, 4)]
        return out


# ---------------------------------------------------------------- bàn cược dùng chung
class FootballTable:
    def __init__(self, now: float, rng=None):
        self.rng = rng or secrets.SystemRandom()
        self.no = 1000 + self.rng.randrange(9000)
        self.form = {t[0]: [] for t in TEAMS}
        self.history = []
        self._seed_form()
        self.results = []  # kết quả chờ app.py trả tiền
        self.next_match = None
        self._start_match(self._draw_match(), now)

    # ---- lịch đấu ----
    def _seed_form(self):
        """Phong độ 5 trận trước khi server mở: mô phỏng nhanh theo sức từng đội."""
        def poisson(lam):
            limit, k, p = math.exp(-lam), 0, self.rng.random()
            while p > limit:
                k += 1
                p *= self.rng.random()
            return k
        for team in TEAMS:
            for _ in range(5):
                opp = self.rng.choice([x for x in TEAMS if x is not team])
                f, a = poisson(1.3 * team[5] * opp[6]), poisson(1.3 * opp[5] * team[6])
                self.form[team[0]].append("T" if f > a else "H" if f == a else "B")

    def _draw_match(self):
        busy = set(x[0] for x in self.match.teams) if getattr(self, "match", None) else set()
        home, away = self.rng.sample([t for t in TEAMS if t[0] not in busy], 2)
        self.no += 1
        return Match(self.no, home, away, self.rng)

    def _start_match(self, match, now):
        self.match = match
        self.next_match = None
        self.phase = "pre"
        self.phase_end = now + PRE_SECONDS
        self.bets = []
        self.feed = []
        self.feed_no = 0
        self.fx = None
        self.ball = [0.0, 0.0]
        self.market = None
        self.suspended = True
        self._say("info", None, f"{match.teams[0][1]} gặp {match.teams[1][1]}. Mời đặt cược!")
        self._reprice()

    def pending(self):
        """Trận cần dựng (lại) bảng xác suất, để app.py làm ở luồng phụ."""
        for m in (self.match, self.next_match):
            if m and (m.model is None or m.model.lam != tuple(m.lam)):
                return m
        return None

    @staticmethod
    def build(match, pause=None):
        match.model = Model(*match.lam, pause=pause)

    # ---- đồng hồ ----
    def tick(self, now: float) -> bool:
        """Chạy tới thời điểm now. Trả về True nếu có gì thay đổi cần phát cho người xem."""
        changed = False
        while now >= self.phase_end:
            changed = True
            if self.phase == "pre":
                if self.match.model is None:  # chưa dựng xong: chờ thêm, chưa cho bóng lăn
                    self.phase_end = now + 0.5
                    break
                self.phase = "h1"
                self.phase_end += STEP_SECONDS
                self._say("whistle", None, "Bóng lăn! Hiệp 1 bắt đầu.")
            elif self.phase in ("h1", "h2"):
                self._step()
                if self.match.t == HALF_STEPS and self.phase == "h1":
                    self.phase = "ht"
                    self.phase_end += HT_SECONDS
                    self.match.state = KICKOFF[1]
                    self.ball = [0.0, 0.0]
                    self._say("whistle", None, f"Hết hiệp 1. Tỷ số {self.match.score[0]} - {self.match.score[1]}.")
                elif self.match.t == TOTAL_STEPS:
                    self.phase = "ft"
                    self.phase_end += FT_SECONDS
                    self._finish()
                else:
                    self.phase_end += STEP_SECONDS
            elif self.phase == "ht":
                self.phase = "h2"
                self.phase_end += STEP_SECONDS
                self._say("whistle", None, "Hiệp 2 bắt đầu.")
            else:
                self._start_match(self.next_match or self._draw_match(), max(self.phase_end, now - 1))
        if changed:
            self._reprice()
        elif self.market is None and self.match.model is not None and self.phase != "ft":
            self._reprice()
            changed = True
        return changed

    def _reprice(self):
        m = self.match
        self._probs = {}  # xác suất phiếu đã tính trong giây này
        stale = m.model is None or m.model.lam != tuple(m.lam)
        self.suspended = (stale or self.phase == "ft" or m.state in SUSPEND or m.t >= TOTAL_STEPS - CLOSE_STEPS)
        if m.model is None or stale:
            self.market = None
        elif self.phase != "ft":
            self.market = m.odds()

    # ---- một giây bóng lăn ----
    def _step(self):
        m, rng = self.match, self.rng
        side, kind = STATES[m.state]
        r = rng.random()
        rows = m.model.rows(m.t)[m.state]
        for nxt, p, goal in rows:
            r -= p
            if r < 0:
                break
        m.t += 1
        self.fx = None
        nside, nkind = STATES[nxt]
        m.stats["poss"][nside] += 1
        team = m.teams[side][1]
        if goal:
            self._goal(goal - 1, kind == "P")
        elif kind in ("S", "P"):
            m.stats["shots"][side] += 1
            m.stats["target"][side] += nkind in ("H1", "C1")
            who = m.shooter
            if kind == "P":
                self._shot("save", side, f"Thủ môn cản được quả phạt đền của {who}!")
            elif nkind == "C1":
                self._shot("corner", side, f"{who} dứt điểm, thủ môn đẩy bóng ra! Phạt góc cho {team}.")
            elif nkind == "H1":
                self._shot("save", side, f"{who} sút trúng đích nhưng thủ môn bắt gọn.")
            elif nkind == "G1":
                self._shot("off", side, f"{who} sút ra ngoài.")
            else:
                self._shot("post", side, f"CỘT DỌC! {who} suýt ghi bàn cho {team}.")
        if nkind == "C1":
            m.stats["corners"][side] += 1
            if kind == "D":
                self._say("corner", side, f"Hậu vệ phá bóng chịu phạt góc. {team} được đá phạt góc.")
        elif nkind == "S" and kind != "S":
            m.shooter = m.striker(nside)
        elif nkind == "F1":
            m.shooter = m.striker(nside)
            self._say("pen", nside, f"PHẠT ĐỀN cho {m.teams[nside][1]}!")
        elif nside != side and kind in OPEN_PLAY and nkind in OPEN_PLAY:
            self._foul(side)
        self.ball = self._spot(nside, nkind)
        m.state = nxt

    def _shot(self, kind, side, text):
        self.fx = {"type": kind, "side": side}
        self._say("shot", side, text)

    def _goal(self, side, penalty):
        m = self.match
        m.score[side] += 1
        m.stats["shots"][side] += 1
        m.stats["target"][side] += 1
        minute = self.minute()
        m.goals.append({"side": side, "name": m.shooter, "minute": minute, "pen": penalty})
        self.fx = {"type": "goal", "side": side}
        self._say("goal", side, f"VÀO! {m.shooter} ({m.teams[side][1]}){' trên chấm phạt đền' if penalty else ''}. "
                                f"Tỷ số {m.score[0]} - {m.score[1]}.")
        self._settle(("next",), "home" if side == 0 else "away")

    def _foul(self, side):
        """Đội vừa mất bóng phạm lỗi: thẻ vàng, hiếm khi thẻ đỏ. Thẻ đỏ làm đội đó yếu hẳn đi."""
        m, r = self.match, self.rng.random()
        name = m.names[side][1 + self.rng.randrange(10)]
        if r < 0.004 and not m.stats["red"][side]:
            m.stats["red"][side] += 1
            m.lam[side] = max(0.2, m.lam[side] * 0.62)
            m.lam[1 - side] = min(3.9, m.lam[1 - side] * 1.42)
            self._say("red", side, f"THẺ ĐỎ! {name} ({m.teams[side][1]}) rời sân, đội chỉ còn 10 người.")
        elif r < 0.09:
            m.stats["yellow"][side] += 1
            self._say("yellow", side, f"Thẻ vàng cho {name} ({m.teams[side][1]}).")

    def _spot(self, side, kind):
        """Nơi đội cầm bóng đang muốn đưa bóng tới: x từ -1 (khung thành đội nhà) đến 1, y từ -1 đến 1.
        Đội nhà tấn công về x = 1. Đường bóng cụ thể do trình duyệt diễn để luôn liền mạch."""
        u = self.rng.uniform
        kind = kind[0]
        if kind in "FP":
            x, y = 0.79, 0.0
        elif kind == "C":
            x, y = 0.99, 0.98 if self.ball[1] >= 0 else -0.98
        elif kind in "GH":
            x, y = -0.9, 0.0
        elif kind == "K":
            return [0.0, 0.0]
        else:
            lo, hi, wide = {"B": (-0.72, -0.42, 0.75), "M": (-0.22, 0.2, 0.75), "A": (0.36, 0.6, 0.8),
                            "D": (0.72, 0.84, 0.5), "S": (0.74, 0.84, 0.3)}[kind]
            x, y = u(lo, hi), u(-wide, wide)
            was = STATES[self.match.state]
            if was[0] == side and was[1][0] == kind:  # vẫn giữ bóng ở tuyến này: đổi hướng từ từ
                x, y = 0.7 * abs(self.ball[0]) * (1 if self.ball[0] * (1 - 2 * side) >= 0 else -1) + 0.3 * x, 0.7 * self.ball[1] + 0.3 * y
        return [round(x if side == 0 else -x, 3), round(y, 3)]

    def _finish(self):
        m = self.match
        h, a = m.score
        winner = m.teams[0][1] if h > a else m.teams[1][1] if a > h else None
        self._say("whistle", None, f"Hết trận! {m.teams[0][1]} {h} - {a} {m.teams[1][1]}. "
                                   f"{winner + ' thắng.' if winner else 'Hai đội hòa nhau.'}")
        self.form[m.teams[0][0]].append("T" if h > a else "H" if h == a else "B")
        self.form[m.teams[1][0]].append("T" if a > h else "H" if h == a else "B")
        for t in m.teams:
            self.form[t[0]] = self.form[t[0]][-5:]
        self.history.insert(0, {"no": m.no, "home": m.teams[0][1], "away": m.teams[1][1], "score": [h, a]})
        del self.history[12:]
        self._settle(MARKETS)
        self.next_match = self._draw_match()

    def minute(self):
        """Phút hiển thị: mỗi hiệp 90 giây ứng với 45 phút."""
        return min(90, max(1, math.ceil(self.match.t * 45 / HALF_STEPS)))

    def _say(self, kind, side, text):
        self.feed_no += 1
        minute = self.minute() if self.phase in ("h1", "h2") and self.match.t else None
        self.feed.append({"id": self.feed_no, "type": kind, "side": side, "min": minute, "text": text})
        # chỉ giữ vài dòng cược gần nhất để không đẩy mất diễn biến trận đấu
        bets = [f for f in self.feed if f["type"] == "bet"]
        if len(bets) > 5:
            self.feed.remove(bets[0])
        del self.feed[:-16]

    # ---- cược ----
    def label(self, market, sel, line):
        home, away = self.match.teams[0][1], self.match.teams[1][1]
        team = {"home": home, "away": away}
        if market == "1x2":
            return "Hòa" if sel == "draw" else f"{team[sel]} thắng"
        if market == "hcap":
            x = (line if sel == "home" else -line) or 0  # tránh hiện "-0"
            return f"{team[sel]} {'+' if x > 0 else ''}{x:g}"
        if market == "total":
            return f"{'Tài' if sel == 'over' else 'Xỉu'} {line:g}"
        if market == "next":
            return f"Không có bàn thứ {line:g}" if sel == "none" else f"Bàn thứ {line:g}: {team[sel]}"
        return "Tỷ số khác" if sel == "other" else f"Tỷ số {sel.replace('-', ' - ')}"

    def _legs(self, picks):
        """Kiểm tra các cửa khách gửi lên theo bảng kèo hiện tại: (danh sách cửa, None) hoặc (None, lý do từ chối)."""
        legs = []
        for pick in picks:
            market, sel = pick.get("market"), pick.get("sel")
            if not isinstance(market, str) or sel not in MARKETS.get(market, ()):
                return None, "Cửa cược không hợp lệ."
            if self.suspended or self.market is None:
                return None, "Kèo đang tạm khoá, đợi tình huống này qua đã nhé."
            book = self.market[market]
            line = book.get("line")
            if market in ("hcap", "total", "next") and pick.get("line") != line:
                return None, "Kèo vừa đổi mốc, bạn chọn lại nhé."
            if book[sel] is None:
                return None, "Cửa này đang khoá."
            legs.append({"market": market, "sel": sel, "line": line, "label": self.label(market, sel, line),
                         "odds": book[sel], "status": "open"})
        return legs, None

    def _ticket_probs(self, legs):
        key = tuple((g["market"], g["sel"], g["line"]) for g in legs if g["status"] == "open")
        if key not in self._probs:
            self._probs[key] = self.match.ticket_probs(legs)
        return self._probs[key]

    def price_parlay(self, picks):
        """Tỷ lệ của phiếu xiên tại giây này: (tỷ lệ, None) hoặc (None, lý do từ chối)."""
        if not isinstance(picks, list) or not 2 <= len(picks) <= len(PARLAY_MARKETS) or not all(isinstance(x, dict) for x in picks):
            return None, f"Cược xiên cần từ 2 đến {len(PARLAY_MARKETS)} cửa."
        markets = [x.get("market") for x in picks]
        if any(x not in PARLAY_MARKETS for x in markets) or any(markets.count(x) > 1 for x in markets):
            return None, "Mỗi loại kèo chỉ xiên được một cửa, không xiên tỷ số chính xác."
        legs, err = self._legs(picks)
        if err:
            return None, err
        odds = _price(*self._ticket_probs(legs), "parlay", 150.0)
        if odds is None:
            return None, "Các cửa này gần như không thể cùng thắng."
        if odds <= max(g["odds"] for g in legs):
            return None, "Các cửa này gần như là một, cược đơn lợi hơn."
        return odds, None

    def quote(self, user_id, data):
        """Báo giá một phiếu (đơn, hoặc xiên khi có "legs") tại giây này: (tỷ lệ, None) hoặc (None, lý do từ chối)."""
        amount, seen = data.get("amount"), data.get("odds")
        if isinstance(amount, bool) or not isinstance(amount, int) or not MIN_BET <= amount <= MAX_BET:
            return None, f"Tiền cược phải từ {MIN_BET:,} VNĐ."
        if data.get("no") != self.match.no:
            return None, "Trận này đã kết thúc, mời bạn cược trận mới."
        if self.phase == "ft" or self.match.t >= TOTAL_STEPS - CLOSE_STEPS:
            return None, "Trận đã khoá cược."
        if "legs" in data:
            odds, err = self.price_parlay(data["legs"])
        else:
            legs, err = self._legs([data])
            odds = legs[0]["odds"] if legs else None
        if err:
            return None, err
        if isinstance(seen, bool) or not isinstance(seen, (int, float)) or odds < seen * SLIPPAGE:
            return None, f"Tỷ lệ vừa đổi thành {odds:g}. Bấm đặt lại nếu bạn đồng ý."
        if amount * odds > MAX_PAYOUT:
            return None, "Tiền thắng vượt giới hạn, bạn giảm tiền cược nhé."
        if sum(b["userId"] == user_id for b in self.bets) >= MAX_BETS_PER_MATCH:
            return None, f"Mỗi trận chỉ đặt tối đa {MAX_BETS_PER_MATCH} lần."
        return odds, None

    def add_bet(self, player_id, user_id, name, data, odds):
        legs, _ = self._legs(data.get("legs") or [data])
        one = legs[0] if len(legs) == 1 else {"market": "parlay", "sel": None, "line": None,
                                              "label": f"Xiên {len(legs)}: " + " + ".join(g["label"] for g in legs)}
        bet = {
            "id": secrets.token_hex(4), "playerId": player_id, "userId": user_id, "name": name,
            "market": one["market"], "sel": one["sel"], "line": one["line"], "label": one["label"], "legs": legs,
            "stake": data["amount"], "odds": odds, "status": "open", "payout": 0,
            "at": self.minute() if self.match.t else None, "score": list(self.match.score),
        }
        self.bets.append(bet)
        self._say("bet", None, f"{name} cược {_short(bet['stake'])} vào {bet['label']} @{odds:g}")
        return bet

    def _settle(self, markets, last_side=None):
        """Chốt các cửa thuộc những loại kèo này; phiếu nào đã rõ kết quả thì gom theo người chơi vào self.results."""
        m, groups = self.match, {}
        for b in self.bets:
            if b["status"] != "open":
                continue
            for g in b["legs"]:
                if g["status"] == "open" and g["market"] in markets:
                    g["status"] = _outcome(g["market"], g["sel"], g["line"], m.score[0], m.score[1], last_side)
            b["status"] = _combine([g["status"] for g in b["legs"]])
            if b["status"] == "open":
                continue
            b["payout"] = _win_amount(b) if b["status"] == "win" else b["stake"] if b["status"] == "push" else 0
            groups.setdefault(b["userId"], []).append(b)
        self._queue(groups, self.phase != "ft")

    # ---- rút tiền sớm ----
    def cash_value(self, b):
        """Tiền nhận nếu rút phiếu này ngay bây giờ, None khi đang khoá hoặc phiếu không còn giá trị."""
        if b["status"] != "open" or self.suspended or self.market is None:
            return None
        win, push = self._ticket_probs(b["legs"])
        return math.floor((win * _win_amount(b) + push * b["stake"]) * (1 - CASH_MARGIN)) or None

    def cash_out(self, user_id, data):
        """Rút sớm một phiếu. Trả về lý do từ chối, hoặc None khi xong (tiền đi qua self.results như lúc trả thưởng)."""
        b = next((x for x in self.bets if x["id"] == data.get("id") and x["userId"] == user_id), None)
        if b is None or b["status"] != "open":
            return "Phiếu này đã chốt rồi."
        value, seen = self.cash_value(b), data.get("value")
        if value is None:
            return "Đang tạm khoá, chưa rút được lúc này."
        if isinstance(seen, bool) or not isinstance(seen, (int, float)) or value < seen * SLIPPAGE:
            return f"Tiền rút vừa đổi thành {value:,} VNĐ. Bấm lại nếu bạn đồng ý."
        b["status"], b["payout"] = "cash", value
        self._queue({user_id: [b]}, True)
        return None

    def open_stakes(self):
        """Tiền đang treo của từng người, để app.py ghi ra đĩa phòng khi server tắt giữa trận."""
        out = {}
        for b in self.bets:
            if b["status"] == "open":
                out[b["userId"]] = out.get(b["userId"], 0) + b["stake"]
        return out

    def _queue(self, groups, live):
        m = self.match
        for user_id, bets in groups.items():
            stake, payout = sum(b["stake"] for b in bets), sum(b["payout"] for b in bets)
            self.results.append({
                "userId": user_id, "playerId": bets[-1]["playerId"], "no": m.no, "live": live, "score": list(m.score),
                "home": m.teams[0][1], "away": m.teams[1][1],
                "stake": stake, "payout": payout, "net": payout - stake,
                "bets": [_public_bet(b) for b in bets],
            })

    def pop_results(self):
        out, self.results = self.results, []
        return out

    def my_bets(self, user_id):
        return [{**_public_bet(b), "cash": self.cash_value(b)} for b in self.bets if b["userId"] == user_id]

    # ---- trạng thái gửi cho người xem ----
    def public_state(self, now: float) -> dict:
        m = self.match
        side, kind = STATES[m.state]
        teams = [{"id": t[0], "name": t[1], "short": t[2], "color": t[3], "trim": t[4], "form": self.form[t[0]]} for t in m.teams]
        poss = m.stats["poss"]
        share = round(100 * poss[0] / max(1, sum(poss))) if sum(poss) else 50
        return {
            "no": m.no, "phase": self.phase, "remainingMs": max(0, int((self.phase_end - now) * 1000)),
            "t": m.t, "minute": self.minute() if m.t else 0, "score": list(m.score), "teams": teams, "goals": m.goals,
            "play": {"side": side, "kind": kind[0] if kind in OPEN_PLAY else kind, "ball": self.ball, "fx": self.fx},
            "stats": {**{k: v for k, v in m.stats.items() if k != "poss"}, "poss": [share, 100 - share]},
            "suspended": self.suspended, "odds": self.market, "prob": getattr(m, "prob", None),
            "feed": self.feed, "history": self.history, "closed": m.t >= TOTAL_STEPS - CLOSE_STEPS or self.phase == "ft",
        }


def _win_amount(b):
    return b["stake"] * round(b["odds"] * 100) // 100


def _public_bet(b):
    out = {k: b[k] for k in ("id", "market", "sel", "line", "label", "stake", "odds", "status", "payout", "at", "score")}
    if len(b["legs"]) > 1:
        out["legs"] = [{"label": g["label"], "status": g["status"]} for g in b["legs"]]
    return out


def _short(n):
    for v, u in ((10**9, "B"), (10**6, "M"), (10**3, "K")):
        if n >= v:
            return f"{math.floor(n * 10 / v) / 10:g}{u}"
    return str(n)
