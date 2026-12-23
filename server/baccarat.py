"""Bàn Baccarat 7xbet dùng chung cho cả server (tiền ảo, chỉ để giải trí).

Server giữ hộp bài 8 bộ, đồng hồ ván, luật rút lá thứ 3 và tính tiền, nên mọi
người chơi thấy cùng một ván và cùng kết quả. Bài được chia từng bước theo lịch
cố định; client chỉ nhận mặt những lá đã lật tới lúc đó.

Xáo bài bằng `secrets` (CSPRNG của hệ điều hành).
"""
import secrets
from typing import Dict, List, Optional

BET_SECONDS = 20.0
RESULT_SECONDS = 8.0
MIN_BET = 1_000
MAX_BET = 1_000_000_000_000  # tối đa mỗi người mỗi ván, cộng mọi cửa
DECKS = 8
CUT_CARDS = 60  # hộp còn ít hơn từng này lá thì xáo lại trước ván sau
HISTORY_KEEP = 120
SEED_ROUNDS = 24

RANKS = "A23456789TJQK"
SUITS = "SHDC"  # bích, cơ, rô, chuồn
SIDES = ("player", "banker", "tie", "ppair", "bpair")
SIDE_NAMES = {"player": "CON", "banker": "CÁI", "tie": "HÒA", "ppair": "ĐÔI CON", "bpair": "ĐÔI CÁI"}
# Tiền nhận lại khi thắng, tính theo phần trăm tiền cược (gồm cả vốn). Cái trừ 5% hoa hồng.
RETURN_PCT = {"player": 200, "banker": 195, "tie": 900, "ppair": 1200, "bpair": 1200}

_rng = secrets.SystemRandom()


def new_shoe() -> List[str]:
    shoe = [r + s for r in RANKS for s in SUITS] * DECKS
    _rng.shuffle(shoe)
    return shoe


def card_value(card: str) -> int:
    i = RANKS.index(card[0])
    return i + 1 if i < 9 else 0


def points(cards: List[str]) -> int:
    return sum(card_value(c) for c in cards) % 10


def banker_draws(total: int, player_third: Optional[str]) -> bool:
    """Luật rút lá thứ 3 của Cái (khi không bên nào có 8, 9 tự nhiên)."""
    if player_third is None:
        return total <= 5
    v = card_value(player_third)
    if total <= 2:
        return True
    if total == 3:
        return v != 8
    if total == 4:
        return 2 <= v <= 7
    if total == 5:
        return 4 <= v <= 7
    if total == 6:
        return v in (6, 7)
    return False


def deal(shoe: List[str]) -> dict:
    """Chia trọn một ván từ hộp bài: Con, Cái, Con, Cái rồi tới lá thứ 3 nếu có."""
    player, banker = [], []
    for hand in (player, banker, player, banker):
        hand.append(shoe.pop())
    if points(player) < 8 and points(banker) < 8:
        third = None
        if points(player) <= 5:
            third = shoe.pop()
            player.append(third)
        if banker_draws(points(banker), third):
            banker.append(shoe.pop())
    return {"player": player, "banker": banker}


def judge(hands: dict) -> dict:
    ps, bs = points(hands["player"]), points(hands["banker"])
    return {
        "winner": "player" if ps > bs else "banker" if bs > ps else "tie",
        "ps": ps, "bs": bs,
        "pp": hands["player"][0][0] == hands["player"][1][0],
        "bp": hands["banker"][0][0] == hands["banker"][1][0],
    }


def payout(side: str, amount: int, res: dict) -> int:
    """Số tiền trả về cho một cửa (gồm vốn); 0 là thua."""
    if side in ("ppair", "bpair"):
        won = res["pp"] if side == "ppair" else res["bp"]
    else:
        won = side == res["winner"]
        if not won and res["winner"] == "tie":
            return amount  # hòa: hoàn tiền cửa Con và Cái
    return amount * RETURN_PCT[side] // 100 if won else 0


def schedule(hands: dict) -> tuple:
    """Lịch chia bài: [(giây tính từ lúc khoá cược, bước)] và tổng thời gian chia."""
    steps = [(1.0, "p1"), (1.9, "b1"), (2.8, "p2"), (3.7, "b2"), (5.2, "flip_player"), (6.8, "flip_banker")]
    t = 6.8
    if len(hands["player"]) == 3:
        t += 2.4
        steps.append((t, "p3"))
    if len(hands["banker"]) == 3:
        t += 2.4
        steps.append((t, "b3"))
    return steps, t + 1.9


class BaccaratTable:
    def __init__(self, now: float, start_round: int = 1):
        self.round = start_round
        self.shoe = new_shoe()
        self.history: List[dict] = []
        self._results: List[dict] = []  # ván đã xong, chờ trả thưởng
        # Vài ván mở hàng chia thật từ hộp bài để bảng cầu không trống
        for _ in range(SEED_ROUNDS):
            self._record(judge(deal(self.shoe)))
            self.round += 1
        self._start_round(now)

    def _record(self, res: dict):
        self.history.append({"round": self.round, **res})
        self.history = self.history[-HISTORY_KEEP:]

    # ---------- vòng ván ----------
    def _start_round(self, now: float):
        self.shuffled = len(self.shoe) < CUT_CARDS
        if self.shuffled:
            self.shoe = new_shoe()
            self.history = []
        self.phase = "betting"
        self.phase_end = now + BET_SECONDS
        self.bets: Dict[str, dict] = {}  # player_id -> {userId, name, sides: {side: amount}}
        self.hands: Optional[dict] = None
        self.result: Optional[dict] = None
        self.shown = {"player": [], "banker": []}  # None = lá đang úp
        self._steps: list = []

    def tick(self, now: float) -> List[str]:
        """Tiến đồng hồ. Trả về sự kiện: 'dealing', 'step', 'result', 'betting'."""
        events = []
        while True:
            if self.phase == "dealing" and self._steps and now >= self._steps[0][0]:
                self._apply_step(self._steps.pop(0)[1])
                events.append("step")
                continue
            if now < self.phase_end:
                return events
            if self.phase == "betting":
                # Khoá cược rồi mới rút bài: kết quả cố định từ đây
                self.phase = "dealing"
                self.hands = deal(self.shoe)
                steps, length = schedule(self.hands)
                self._steps = [(self.phase_end + t, name) for t, name in steps]
                self.phase_end += length
                events.append("dealing")
            elif self.phase == "dealing":
                self.phase = "result"
                self.result = judge(self.hands)
                self._record(self.result)
                self._results += self._settle_round()
                self.phase_end += RESULT_SECONDS
                events.append("result")
            else:
                self.round += 1
                self._start_round(self.phase_end)
                events.append("betting")

    def _apply_step(self, name: str):
        if name.startswith("flip_"):
            side = name[5:]
            self.shown[side] = self.hands[side][:2]
            return
        side = "player" if name[0] == "p" else "banker"
        # 4 lá đầu chia úp, lá thứ 3 lật luôn
        self.shown[side] = self.shown[side] + [self.hands[side][2] if name[1] == "3" else None]

    # ---------- đặt cược ----------
    def check_bet(self, player_id: str, bets) -> Optional[str]:
        """bets: {cửa: số tiền đặt thêm}. Trả về thông báo lỗi, hoặc None nếu hợp lệ."""
        if self.phase != "betting":
            return "Đã hết thời gian đặt cược, chờ ván sau nhé!"
        if not isinstance(bets, dict) or not bets:
            return "Cửa cược không hợp lệ."
        for side, amount in bets.items():
            if side not in SIDES:
                return "Cửa cược không hợp lệ."
            if isinstance(amount, bool) or not isinstance(amount, int):
                return "Số tiền cược không hợp lệ."
            if amount < MIN_BET:
                return f"Mỗi cửa cược tối thiểu {MIN_BET:,} VNĐ."
        cur = self.bets.get(player_id, {}).get("sides", {})
        if all(side in bets or side in cur for side in ("player", "banker")):
            return "Mỗi ván chỉ được đặt một trong hai cửa CON hoặc CÁI."
        if sum(bets.values()) + sum(cur.values()) > MAX_BET:
            return "Vượt mức cược tối đa của một ván."
        return None

    def add_bet(self, player_id: str, user_id: int, name: str, bets: Dict[str, int]):
        cur = self.bets.setdefault(player_id, {"userId": user_id, "name": name, "sides": {}})
        for side, amount in bets.items():
            cur["sides"][side] = cur["sides"].get(side, 0) + amount

    def settle(self) -> List[dict]:
        """Lấy ra các kết quả chưa trả thưởng (mỗi kết quả chỉ trả về một lần)."""
        out, self._results = self._results, []
        return out

    def _settle_round(self) -> List[dict]:
        out = []
        for pid, bet in self.bets.items():
            wins = {side: payout(side, amount, self.result) for side, amount in bet["sides"].items()}
            total = sum(bet["sides"].values())
            out.append({
                "playerId": pid, "userId": bet["userId"], "round": self.round,
                "sides": dict(bet["sides"]), "wins": wins, "bet": total,
                "payout": sum(wins.values()), "net": sum(wins.values()) - total, **self.result,
            })
        return out

    # ---------- trạng thái gửi client ----------
    def public_state(self, now: float) -> dict:
        pots = {s: 0 for s in SIDES}
        counts = {s: 0 for s in SIDES}
        for bet in self.bets.values():
            for side, amount in bet["sides"].items():
                pots[side] += amount
                counts[side] += 1
        return {
            "round": self.round,
            "phase": self.phase,
            "remainingMs": max(0, int((self.phase_end - now) * 1000)),
            "player": self.shown["player"],
            "banker": self.shown["banker"],
            "result": self.result,
            "pots": pots,
            "counts": counts,
            "bettors": [{"name": b["name"], "sides": b["sides"]} for b in list(self.bets.values())[:12]],
            "history": self.history,
            "shoeLeft": len(self.shoe) if self.phase != "dealing" else None,
            "shuffled": self.shuffled,
        }

    def my_bets(self, player_id: str) -> dict:
        return dict(self.bets.get(player_id, {}).get("sides", {}))
