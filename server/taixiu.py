"""Bàn Tài Xỉu 7xbet dùng chung cho cả server.

Server giữ đồng hồ phiên, tung xúc xắc và tính tiền, nên mọi người chơi
thấy cùng một phiên, cùng giây đếm ngược và cùng kết quả. Vòng phiên chạy
liên tục kể cả khi không có ai đang xem.

Xúc xắc lấy từ `secrets` (CSPRNG của hệ điều hành), mỗi viên đúng 1/6.
"""
import secrets
from typing import Dict, List, Optional, Tuple

BET_SECONDS = 15.0
SHAKE_SECONDS = 2.0
REVEAL_SECONDS = 8.0
PAYOUT_RATE = 1.98  # thắng nhận lại 1.98 lần tiền cược (phế 2%)
MIN_BET = 1_000
MAX_BET = 1_000_000_000_000
HISTORY_KEEP = 24
SIDES = ("tai", "xiu")


def roll_die() -> int:
    return 1 + secrets.randbelow(6)


def roll_three() -> List[int]:
    return [roll_die(), roll_die(), roll_die()]


def judge(dice: List[int]) -> Tuple[int, str, bool]:
    total = sum(dice)
    return total, ("tai" if total >= 11 else "xiu"), dice[0] == dice[1] == dice[2]


class TaiXiuTable:
    def __init__(self, now: float, start_session: int = 934042):
        self.session = start_session
        self.history: List[dict] = []
        for i in range(14):
            d = roll_three()
            total, result, _ = judge(d)
            self.history.append({"session": start_session - 14 + i, "dice": d, "sum": total, "result": result})
        self.bets: Dict[str, dict] = {}  # player_id -> {side, amount, userId}
        self.dice: Optional[List[int]] = None
        self._start_round(now)

    # ---------- vòng phiên ----------
    def _start_round(self, now: float):
        self.phase = "betting"
        self.phase_end = now + BET_SECONDS
        self.bets = {}
        self.dice = None
        # Đám đông ảo cho bàn sống động; server sinh nên ai cũng thấy giống nhau
        self.crowd_pot = {"tai": (25 + secrets.randbelow(45)) * 1_000_000,
                          "xiu": (25 + secrets.randbelow(45)) * 1_000_000}
        self.crowd_players = {"tai": 180 + secrets.randbelow(420), "xiu": 180 + secrets.randbelow(420)}
        self._next_crowd = now + 1.0

    def tick(self, now: float) -> List[str]:
        """Tiến đồng hồ. Trả về danh sách sự kiện đã xảy ra: 'shaking', 'revealing', 'betting'."""
        events = []
        if self.phase == "betting" and now < self.phase_end:
            while now >= self._next_crowd:
                self._next_crowd += 1.0
                for side in SIDES:
                    self.crowd_pot[side] += (4 + secrets.randbelow(18)) * 500_000
                    self.crowd_players[side] += secrets.randbelow(28)
        while now >= self.phase_end:
            if self.phase == "betting":
                # Hết giờ cược: tung ngay, kết quả cố định từ đây
                self.phase = "shaking"
                self.dice = roll_three()
                self.phase_end += SHAKE_SECONDS
                events.append("shaking")
            elif self.phase == "shaking":
                self.phase = "revealing"
                total, result, _ = judge(self.dice)
                self.history.append({"session": self.session, "dice": list(self.dice), "sum": total, "result": result})
                self.history = self.history[-HISTORY_KEEP:]
                self.phase_end += REVEAL_SECONDS
                events.append("revealing")
            else:
                end = self.phase_end
                self.session += 1
                self._start_round(end)
                events.append("betting")
        return events

    # ---------- đặt cược ----------
    def check_bet(self, player_id: str, side: str, amount) -> Optional[str]:
        """Trả về thông báo lỗi, hoặc None nếu cược hợp lệ."""
        if self.phase != "betting":
            return "Đã hết thời gian đặt cược, chờ phiên sau nhé!"
        if side not in SIDES:
            return "Cửa cược không hợp lệ."
        if isinstance(amount, bool) or not isinstance(amount, int):
            return "Số tiền cược không hợp lệ."
        if amount < MIN_BET:
            return f"Cược tối thiểu {MIN_BET:,} VNĐ."
        cur = self.bets.get(player_id)
        if cur and cur["side"] != side:
            return f"Phiên này bạn đã đặt cửa {'TÀI' if cur['side'] == 'tai' else 'XỈU'} rồi!"
        if (cur["amount"] if cur else 0) + amount > MAX_BET:
            return "Vượt mức cược tối đa của một phiên."
        return None

    def add_bet(self, player_id: str, user_id: int, side: str, amount: int):
        cur = self.bets.setdefault(player_id, {"side": side, "amount": 0, "userId": user_id})
        cur["amount"] += amount

    def settle(self) -> List[dict]:
        """Kết quả cho từng người có cược. Gọi đúng 1 lần khi vào 'revealing'."""
        total, result, _ = judge(self.dice)
        out = []
        for pid, bet in self.bets.items():
            won = bet["side"] == result
            out.append({
                "playerId": pid, "userId": bet["userId"], "side": bet["side"], "bet": bet["amount"],
                "won": won, "payout": int(bet["amount"] * PAYOUT_RATE) if won else 0,
                "sum": total, "result": result, "dice": list(self.dice), "session": self.session,
            })
        return out

    # ---------- trạng thái gửi client ----------
    def public_state(self, now: float) -> dict:
        real_pot = {s: 0 for s in SIDES}
        real_players = {s: 0 for s in SIDES}
        for bet in self.bets.values():
            real_pot[bet["side"]] += bet["amount"]
            real_players[bet["side"]] += 1
        state = {
            "session": self.session,
            "phase": self.phase,
            "remainingMs": max(0, int((self.phase_end - now) * 1000)),
            "potTai": self.crowd_pot["tai"] + real_pot["tai"],
            "potXiu": self.crowd_pot["xiu"] + real_pot["xiu"],
            "playersTai": self.crowd_players["tai"] + real_players["tai"],
            "playersXiu": self.crowd_players["xiu"] + real_players["xiu"],
            "history": self.history[-HISTORY_KEEP:],
        }
        # Không lộ xúc xắc trước khi mở bát
        if self.phase == "revealing":
            state["dice"] = list(self.dice)
            # Phiên vừa mở đã nằm cuối lịch sử; client tự thêm khi nặn xong
            state["history"] = self.history[-HISTORY_KEEP:-1]
        return state

    def my_bet(self, player_id: str) -> dict:
        bet = self.bets.get(player_id)
        return {"side": bet["side"], "amount": bet["amount"]} if bet else {"side": None, "amount": 0}
