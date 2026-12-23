"""Trao đổi vật phẩm và tiền VNĐ giữa hai người chơi ở sảnh.

File này chỉ giữ trạng thái bàn trao đổi (lời mời, món đang đặt, khóa, xác nhận).
Đồ và tiền vẫn nằm trong tài khoản cho tới khi cả hai xác nhận; lúc đó
AccountStore.execute_trade đổi tất cả trong một giao dịch SQLite. Vì vậy hủy hay
rớt mạng giữa chừng không làm mất gì.

Các bước: mời -> nhận lời -> đặt đồ -> cả hai KHÓA -> cả hai XÁC NHẬN. Ai đổi đồ
thì cả hai bị mở khóa, và mọi lệnh khóa/xác nhận phải kèm đúng số `rev` đang thấy,
nên không thể tráo đồ vào phút chót.
"""

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

INVITE_SECONDS = 30.0
DECLINE_COOLDOWN = 10.0  # bị từ chối thì chờ bấy nhiêu giây mới mời lại người đó
MAX_MONEY = 9_000_000_000_000_000


class TradeError(Exception):
    """Lỗi hiển thị được cho người chơi."""


@dataclass
class Side:
    player_id: str
    user_id: int
    name: str
    items: List[str] = field(default_factory=list)
    money: int = 0
    locked: bool = False
    confirmed: bool = False
    seq: int = 0  # số thứ tự lệnh đặt đồ gần nhất client gửi, trả lại để client biết đã tới nơi


@dataclass
class Trade:
    sides: Dict[str, Side]
    rev: int = 1
    executing: bool = False  # đang ghi vào DB: không nhận thêm lệnh nào
    task: object = None  # giữ tham chiếu tới tác vụ ghi DB

    def other(self, player_id: str) -> Side:
        return next(s for pid, s in self.sides.items() if pid != player_id)

    def unlock(self):
        for s in self.sides.values():
            s.locked = s.confirmed = False


class TradeDesk:
    def __init__(self):
        self.trades: Dict[str, Trade] = {}  # player_id -> bàn đang ngồi
        self.invites: Dict[str, Tuple[str, float]] = {}  # người mời -> (người được mời, hết hạn)
        self.cooldowns: Dict[Tuple[str, str], float] = {}

    def trade_of(self, player_id: str) -> Optional[Trade]:
        return self.trades.get(player_id)

    # ---------- lời mời ----------
    def invite(self, sender: str, target: str, now: float) -> Optional[str]:
        """Gửi lời mời. Trả về người đang được mời trước đó (nếu lời mời cũ bị thay)."""
        if sender == target:
            raise TradeError("Không thể trao đổi với chính mình.")
        if sender in self.trades:
            raise TradeError("Bạn đang trong một cuộc trao đổi.")
        if target in self.trades:
            raise TradeError("Người này đang trao đổi với người khác.")
        self.cooldowns = {k: t for k, t in self.cooldowns.items() if t > now}
        if (sender, target) in self.cooldowns:
            raise TradeError("Người này vừa từ chối, hãy chờ vài giây rồi mời lại.")
        old = self.invites.get(sender)
        self.invites[sender] = (target, now + INVITE_SECONDS)
        return old[0] if old and old[0] != target else None

    def has_invite(self, sender: str, target: str, now: float) -> bool:
        inv = self.invites.get(sender)
        return bool(inv and inv[0] == target and inv[1] > now)

    def cancel_invite(self, sender: str) -> Optional[str]:
        inv = self.invites.pop(sender, None)
        return inv[0] if inv else None

    def decline(self, sender: str, target: str, now: float) -> bool:
        inv = self.invites.get(sender)
        if not inv or inv[0] != target:
            return False
        self.invites.pop(sender)
        self.cooldowns[(sender, target)] = now + DECLINE_COOLDOWN
        return True

    def accept(self, sender: Side, target: Side, now: float) -> Trade:
        if not self.has_invite(sender.player_id, target.player_id, now):
            raise TradeError("Lời mời đã hết hạn.")
        if sender.player_id in self.trades or target.player_id in self.trades:
            raise TradeError("Một trong hai người đang trao đổi với người khác.")
        if sender.user_id == target.user_id:
            raise TradeError("Không thể trao đổi với chính mình.")
        self.invites.pop(sender.player_id, None)
        trade = Trade({sender.player_id: sender, target.player_id: target})
        self.trades[sender.player_id] = self.trades[target.player_id] = trade
        return trade

    # ---------- trên bàn ----------
    def _open_trade(self, player_id: str) -> Trade:
        trade = self.trades.get(player_id)
        if not trade:
            raise TradeError("Cuộc trao đổi đã kết thúc.")
        if trade.executing:
            raise TradeError("Đang hoàn tất trao đổi.")
        return trade

    def set_offer(self, player_id: str, items, money, account: dict, partner: dict, catalog: dict) -> Trade:
        """Đặt lại toàn bộ phần của mình. `account`, `partner` là hồ sơ hiện tại của hai bên."""
        trade = self._open_trade(player_id)
        side = trade.sides[player_id]
        if side.locked:
            raise TradeError("Hãy mở khóa trước khi đổi đồ.")
        if not isinstance(items, list) or len(items) > len(catalog):
            raise TradeError("Danh sách vật phẩm không hợp lệ.")
        clean = []
        for item_id in items:
            if not isinstance(item_id, str) or item_id not in catalog or item_id in clean:
                raise TradeError("Danh sách vật phẩm không hợp lệ.")
            if item_id not in account["inventory"]:
                raise TradeError("Bạn không còn sở hữu vật phẩm này.")
            if item_id in partner["inventory"]:
                raise TradeError("Người kia đã có vật phẩm này rồi.")
            clean.append(item_id)
        if isinstance(money, bool) or not isinstance(money, int) or not 0 <= money <= MAX_MONEY:
            raise TradeError("Số tiền không hợp lệ.")
        if money > account["walletBalance"]:
            raise TradeError("Số dư VNĐ không đủ.")
        if clean != side.items or money != side.money:
            side.items, side.money = clean, money
            trade.rev += 1
            trade.unlock()
        return trade

    def _check_rev(self, trade: Trade, rev):
        if rev != trade.rev:
            raise TradeError("Người kia vừa đổi đồ, hãy xem lại.")

    def lock(self, player_id: str, rev) -> Trade:
        trade = self._open_trade(player_id)
        self._check_rev(trade, rev)
        if not any(s.items or s.money for s in trade.sides.values()):
            raise TradeError("Chưa có món nào trên bàn.")
        trade.sides[player_id].locked = True
        return trade

    def unlock(self, player_id: str) -> Trade:
        trade = self._open_trade(player_id)
        trade.unlock()
        return trade

    def confirm(self, player_id: str, rev) -> bool:
        """Trả về True khi cả hai đã xác nhận: bên gọi phải thực hiện trao đổi ngay."""
        trade = self._open_trade(player_id)
        self._check_rev(trade, rev)
        if not all(s.locked for s in trade.sides.values()):
            raise TradeError("Cả hai phải khóa trước khi xác nhận.")
        trade.sides[player_id].confirmed = True
        trade.executing = all(s.confirmed for s in trade.sides.values())
        return trade.executing

    def failed(self, trade: Trade):
        """Ghi DB không được: mở khóa để hai bên xem lại."""
        trade.executing = False
        trade.rev += 1
        trade.unlock()

    def close(self, trade: Trade):
        for pid in trade.sides:
            if self.trades.get(pid) is trade:
                self.trades.pop(pid)

    def leave(self, player_id: str) -> Optional[Trade]:
        """Rời bàn hoặc rớt mạng. Đang ghi DB thì để ghi xong, không hủy được nữa."""
        trade = self.trades.get(player_id)
        if not trade or trade.executing:
            return None
        self.close(trade)
        return trade
