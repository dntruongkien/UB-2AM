import asyncio
import gzip
import hashlib
import ipaddress
import json
import os
import socket
import sys
import threading
import time
import uuid
from collections import deque
from pathlib import Path
from aiohttp import web, WSMsgType

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.room_manager import RoomManager
from server.game_engine import GameEngine, load_config
from server.accounts import AccountStore, AccountError
from server.shop import SHOP_BY_ID, SHOP_CASES, SHOP_CASE_BY_ID, SHOP_ITEMS, SHOP_SLOTS
from server.taixiu import TaiXiuTable
from server.baccarat import BaccaratTable
from server.football import FootballTable
from server.fps_rooms import FpsRooms
from server.fruit_world import FruitWorld
from server.trade import INVITE_SECONDS, Side, TradeDesk, TradeError

PUBLIC_DIR = ROOT / "public"
SHARED_DIR = ROOT / "shared"

room_manager = RoomManager()

# Tài khoản người chơi lưu trong SQLite (mặc định data/accounts.db)
DB_PATH = os.environ.get("UB2AM_DB", str(ROOT / "data" / "accounts.db"))
accounts = AccountStore(DB_PATH)

# Tần số gửi snapshot cho client (Hz). Mô phỏng chạy theo map.tickRate trong
# shared/game_config.json; snapshot được gửi mỗi N tick sao cho gần SNAPSHOT_HZ nhất.
SNAPSHOT_HZ = int(os.environ.get("SNAPSHOT_HZ", 60))
# Thời gian giữ chỗ khi rớt mạng (giây)
GRACE_PLAYING = 60.0
GRACE_LOBBY = 15.0
# Nối lại bằng token mà kết nối cũ chưa đóng: chờ kết nối cũ trả lời bao lâu (giây)
PROBE_TIMEOUT = 1.5


class Conn:
    """Một kết nối WebSocket có hàng đợi gửi riêng.

    Tin điều khiển (room_state, chat...) xếp hàng theo thứ tự. Snapshot chỉ giữ
    bản MỚI NHẤT: client mạng chậm sẽ bị bỏ bớt snapshot cũ thay vì làm chậm
    vòng lặp game của cả phòng.
    """

    def __init__(self, ws: web.WebSocketResponse):
        self.ws = ws
        self.ctrl = []
        self.latest_state = None
        self.event = asyncio.Event()
        self.chat_times = deque(maxlen=CHAT_BURST)  # lúc gửi mấy tin chat gần nhất
        self.probe_id = None  # mã đang hỏi thăm, xoá khi client trả lời
        self.task = asyncio.create_task(self._writer())

    def send(self, payload: dict):
        self.ctrl.append(json.dumps(payload, separators=(",", ":")))
        self.event.set()

    def send_state(self, text: str):
        self.latest_state = text
        self.event.set()

    async def _writer(self):
        try:
            while not self.ws.closed:
                await self.event.wait()
                self.event.clear()
                while self.ctrl:
                    await self.ws.send_str(self.ctrl.pop(0))
                if self.latest_state is not None:
                    text, self.latest_state = self.latest_state, None
                    await self.ws.send_str(text)
        except (ConnectionResetError, RuntimeError, asyncio.CancelledError):
            pass
        except Exception as exc:
            print(f"[writer error] {exc}", flush=True)

    def close(self):
        self.task.cancel()


clients = {}  # player_id -> Conn
sessions = {}  # token -> player_id
player_tokens = {}  # player_id -> token
pending_leave = {}  # player_id -> asyncio.Task
player_accounts = {}  # player_id -> hồ sơ tài khoản đã đăng nhập (dict)
player_auth = {}  # player_id -> token đăng nhập mà kết nối đang dùng
SESSION_CHECK_SECONDS = 5.0
login_failures = {}  # ip -> [thời điểm đăng nhập sai gần đây]
LOGIN_FAIL_LIMIT = 8
CHAT_BURST, CHAT_WINDOW = 6, 8.0  # tối đa ngần này tin chat trong ngần này giây
tx_table = None  # bàn Tài Xỉu 7xbet dùng chung, tạo khi server khởi động
tx_viewers = set()  # player_id đang mở màn 7xbet
bac_table = None  # bàn Baccarat 7xbet dùng chung
bac_viewers = set()  # player_id đang ngồi bàn Baccarat
fb_table = None  # trận Bet Bóng 7xbet dùng chung
fb_viewers = set()  # player_id đang xem trận
fb_slips = {}  # player_id -> các cửa đang chọn trên phiếu xiên, để server báo giá theo từng giây
fps_rooms = None  # các phòng đấu Valorant (UB Tactical), tạo khi server khởi động
fruit_world = None  # thế giới chung của chế độ Trái Lạ
fruit_saving = None  # khóa: mỗi lúc chỉ một lượt ghi tiến trình, để bản cũ không đè bản mới
trade_desk = TradeDesk()  # lời mời và bàn trao đổi đồ ở sảnh
SERVER_START_BONUS = 1_000_000
LOGIN_FAIL_WINDOW = 300.0
# Chống tạo tài khoản hàng loạt. Cả nhóm bạn chung Wi-Fi (hoặc chung 4G) ra ngoài bằng một IP,
# nên mức này phải đủ cho hai đội 10 người cùng đăng ký trong một buổi.
REGISTER_LIMIT = 20
REGISTER_WINDOW = 24 * 3600.0
registrations = {}  # mạng -> [thời điểm tạo tài khoản trong 24 giờ qua]


async def send_json(conn, payload: dict):
    if conn:
        conn.send(payload)


def _chat_text(conn, data: dict) -> str:
    """Nội dung chat đã cắt gọn, hoặc rỗng nếu không có chữ hay người này đang gửi dồn dập."""
    text = str(data.get("text", "")).strip()[:120]
    if not text:
        return ""
    now = time.monotonic()
    if len(conn.chat_times) == CHAT_BURST and now - conn.chat_times[0] < CHAT_WINDOW:
        conn.send({"type": "chat_slow", "message": "Bạn nhắn nhanh quá, chờ vài giây rồi gửi lại."})
        return ""
    conn.chat_times.append(now)
    return text


async def broadcast_room(room):
    room_dict = room.to_dict()
    for p in room_dict["players"]:
        acc = player_accounts.get(p["id"])
        p["equipped"] = (acc.get("equipped") or {}) if acc else {}
    data = {"type": "room_state", "room": room_dict}
    for pid in list(room.players.keys()):
        conn = clients.get(pid)
        if conn:
            conn.send(data)


def _forget_player(player_id: str):
    tok = player_tokens.pop(player_id, None)
    if tok:
        sessions.pop(tok, None)
    player_accounts.pop(player_id, None)
    player_auth.pop(player_id, None)


def _player_name(player_id: str):
    """Tên trong game của tài khoản. None nếu chưa đăng nhập hoặc chưa đặt tên."""
    acc = player_accounts.get(player_id)
    return (acc.get("displayName") or None) if acc else None


NEED_LOGIN = "Bạn cần đăng nhập và đặt tên trong game trước khi chơi."


def _public_account(profile):
    if not profile:
        return None
    return {
        k: profile[k]
        for k in ("id", "username", "displayName", "stats", "heroStats", "settings", "walletBalance", "inventory", "equipped")
    }


async def _attach_account(player_id: str, auth_token: str):
    """Gắn tài khoản (theo token đăng nhập) vào người chơi đang kết nối."""
    profile = await asyncio.to_thread(accounts.user_for_token, auth_token) if auth_token else None
    if profile:
        player_accounts[player_id] = profile
        player_auth[player_id] = auth_token
        room = room_manager.get_room_by_player(player_id)
        if room and player_id in room.players and profile["displayName"]:
            room.players[player_id].name = profile["displayName"]
            if room.engine and player_id in room.engine.heroes:
                room.engine.heroes[player_id]["name"] = profile["displayName"]
            await broadcast_room(room)
    else:
        player_accounts.pop(player_id, None)
        player_auth.pop(player_id, None)
    return profile


def _sign_out(player_id: str):
    """Đăng xuất một kết nối đang mở: client quay về màn đăng nhập."""
    player_accounts.pop(player_id, None)
    player_auth.pop(player_id, None)
    _trade_leave(player_id)
    if fruit_world:
        fruit_world.leave(player_id)  # fruit_loop sẽ ghi tiến trình
    conn = clients.get(player_id)
    if conn:
        conn.send({"type": "account", "account": None})


def _kick_other_sessions(user_id: int, keep_token: str):
    """Đăng xuất ngay các kết nối đang mở của tài khoản, trừ kết nối dùng `keep_token`."""
    for pid, acc in list(player_accounts.items()):
        if acc["id"] == user_id and player_auth.get(pid) != keep_token:
            _sign_out(pid)


async def _sign_out_removed_sessions():
    gone = await asyncio.to_thread(accounts.sessions_removed_outside, set(player_auth.values()))
    for pid, token in list(player_auth.items()):
        if token in gone:
            _sign_out(pid)


async def session_loop():
    """Chủ server đặt lại mật khẩu bằng dat_lai_mat_khau.py thì máy đang đăng nhập phải thoát ra."""
    while True:
        await asyncio.sleep(SESSION_CHECK_SECONDS)
        try:
            await _sign_out_removed_sessions()
        except Exception as exc:
            print(f"[session_loop error] {exc}", flush=True)


def _collect_match_results(room):
    """Kết quả trận vừa xong của những người chơi có tài khoản."""
    eng = room.engine
    results = []
    for pid, acc in list(player_accounts.items()):
        h = eng.heroes.get(pid)
        if not h or pid not in room.players:
            continue
        results.append((acc["id"], dict(
            hero_id=h["heroId"], team=h["team"], won=h["team"] == eng.winner,
            kills=h["kills"], deaths=h["deaths"], assists=h["assists"],
            level=h["level"], duration=eng.time,
        )))
    return results


async def _save_match_results(results):
    for user_id, res in results:
        try:
            await asyncio.to_thread(accounts.record_match, user_id, **res)
        except Exception as exc:
            print(f"[accounts] lưu kết quả trận lỗi: {exc}", flush=True)


async def _leave_after(player_id: str, delay: float):
    try:
        await asyncio.sleep(delay)
    except asyncio.CancelledError:
        return
    pending_leave.pop(player_id, None)
    if player_id in clients:
        return  # đã kết nối lại
    _forget_player(player_id)
    if fps_rooms and fps_rooms.room_of(player_id):
        _fps_leave(player_id, time.monotonic())
    room = room_manager.leave_room(player_id)
    if room:
        await broadcast_room(room)


async def _leave_now(player_id: str):
    """Người chơi bấm thoát: rời phòng ngay, huỷ mọi lượt giữ chỗ đang chờ."""
    task = pending_leave.pop(player_id, None)
    if task:
        task.cancel()
    room = room_manager.get_room_by_player(player_id)
    if not room:
        return
    if room.engine:
        room.engine.clear_input(player_id)
    room = room_manager.leave_room(player_id)
    if room:
        await broadcast_room(room)


async def _close_ws(ws):
    try:
        await ws.close()
    except Exception:
        pass


async def _probe_alive(conn: Conn) -> bool:
    """Kết nối cũ còn sống không? Hỏi một câu rồi chờ client trả lời đúng mã đó."""
    if conn.probe_id is None:
        conn.probe_id = uuid.uuid4().hex[:8]
        conn.send({"type": "probe", "n": conn.probe_id})
    end = time.monotonic() + PROBE_TIMEOUT
    while time.monotonic() < end:
        if conn.probe_id is None:
            return True
        if conn.ws.closed:
            return False
        await asyncio.sleep(0.05)
    return conn.probe_id is None


async def _resolve_identity(token: str):
    """Trả về (player_id, token, resumed)."""
    pid = sessions.get(token) if token else None
    old = clients.get(pid) if pid else None
    if old:
        # Đổi Wi-Fi sang 4G: client đã nối lại nhưng server chưa biết kết nối cũ đứt.
        # Còn sống thật (nhân đôi tab, tab mới mang theo token cũ) thì tab mới là người chơi khác.
        alive = await _probe_alive(old)
        if clients.get(pid) is old and not alive:
            clients.pop(pid)
            old.close()
            asyncio.create_task(_close_ws(old.ws))
        # Trong lúc chờ, kết nối cũ có thể đã tự đóng và hết hạn giữ chỗ
        pid = sessions.get(token)
    if pid and pid not in clients:
        task = pending_leave.pop(pid, None)
        if task:
            task.cancel()
        return pid, token, True
    pid = uuid.uuid4().hex[:8]
    token = uuid.uuid4().hex
    sessions[token] = pid
    player_tokens[pid] = token
    return pid, token, False


async def ws_handler(request: web.Request):
    ws = web.WebSocketResponse(heartbeat=10.0, compress=True)
    await ws.prepare(request)
    player_id, token, resumed = await _resolve_identity(request.query.get("token", ""))
    conn = Conn(ws)
    clients[player_id] = conn
    profile = await _attach_account(player_id, request.query.get("auth", ""))
    conn.send({
        "type": "welcome", "playerId": player_id, "token": token, "resumed": resumed,
        "account": _public_account(profile),
        "fpsRoom": bool(fps_rooms and fps_rooms.room_of(player_id)),
    })
    if fps_rooms and fps_rooms.room_of(player_id):
        conn.send({"type": "fps_joined", "id": player_id})
        _fps_set_online(player_id, True, time.monotonic())

    room = room_manager.get_room_by_player(player_id)
    if room and player_id in room.players:
        room.players[player_id].online = True
        await broadcast_room(room)

    try:
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                continue
            try:
                data = json.loads(msg.data)
            except json.JSONDecodeError:
                continue
            if not isinstance(data, dict):
                continue

            mtype = data.get("type")
            if mtype == "alive":
                if data.get("n") == conn.probe_id:
                    conn.probe_id = None
            elif mtype == "auth":
                # Đăng nhập / đăng xuất ngay trên kết nối hiện tại
                before = (player_accounts.get(player_id) or {}).get("id")
                profile = await _attach_account(player_id, str(data.get("token", "")))
                if (profile or {}).get("id") != before:
                    _trade_leave(player_id)  # đăng xuất hoặc đổi tài khoản
                    await _fruit_leave(player_id)
                await send_json(conn, {"type": "account", "account": _public_account(profile)})
            elif isinstance(mtype, str) and mtype.startswith("trade_"):
                await _handle_trade(player_id, conn, mtype, data)
            elif mtype == "lobby_boards":
                await _send_lobby_boards(player_id, conn)
            elif mtype in ("tx_join", "tx_leave", "tx_bet"):
                await _handle_taixiu(player_id, conn, mtype, data)
            elif mtype in ("bac_join", "bac_leave", "bac_bet"):
                await _handle_baccarat(player_id, conn, mtype, data)
            elif mtype in ("fb_join", "fb_leave", "fb_bet", "fb_slip", "fb_cash"):
                await _handle_football(player_id, conn, mtype, data)
            elif isinstance(mtype, str) and mtype.startswith("fps_"):
                await _handle_fps(player_id, conn, mtype, data)
            elif isinstance(mtype, str) and mtype.startswith("fr_"):
                await _handle_fruit(player_id, conn, mtype, data)
            elif mtype == "list_rooms":
                await send_json(conn, {"type": "room_list", "rooms": room_manager.list_rooms()})
            elif mtype == "create_room":
                name = _player_name(player_id)
                if not name:
                    await send_json(conn, {"type": "error", "message": NEED_LOGIN})
                    continue
                room = room_manager.create_room(player_id, name)
                await broadcast_room(room)
            elif mtype == "join_room":
                name = _player_name(player_id)
                if not name:
                    await send_json(conn, {"type": "error", "message": NEED_LOGIN})
                    continue
                ok, err = room_manager.join_room(data.get("code", ""), player_id, name)
                if not ok:
                    await send_json(conn, {"type": "error", "message": err})
                else:
                    room = room_manager.get_room_by_player(player_id)
                    if room:
                        await broadcast_room(room)
            elif mtype == "switch_team":
                room = room_manager.get_room_by_player(player_id)
                if room:
                    ok, err = room_manager.switch_team(room.code, player_id, data.get("team", ""))
                    if not ok:
                        await send_json(conn, {"type": "error", "message": err})
                    else:
                        await broadcast_room(room)
            elif mtype == "goto_select":
                room = room_manager.get_room_by_player(player_id)
                if room and room.host_id == player_id:
                    err = room.start_error()
                    if err:
                        await send_json(conn, {"type": "error", "message": err})
                        continue
                    room.state = "select"
                    for p in room.players.values():
                        p.ready = False
                    await broadcast_room(room)
            elif mtype == "select_hero":
                room = room_manager.set_hero(player_id, data.get("heroId", "kien"))
                if room:
                    await broadcast_room(room)
            elif mtype == "set_ready":
                room = room_manager.set_ready(player_id, bool(data.get("ready", True)))
                if room:
                    await broadcast_room(room)
            elif mtype == "start_match":
                room = room_manager.get_room_by_player(player_id)
                if room and room.host_id == player_id:
                    err = room.start_error()
                    if err:
                        await send_json(conn, {"type": "error", "message": err})
                        continue
                    specs = [
                        {"id": p.id, "name": p.name, "team": p.team, "hero_id": p.hero_id}
                        for p in room.players.values()
                    ]
                    room.engine = GameEngine(specs)
                    room.state = "playing"
                    room.surrender_return_at = 0.0
                    room.results_saved = False
                    await broadcast_room(room)
            elif mtype == "back_to_lobby":
                room = room_manager.get_room_by_player(player_id)
                surrender_ended = bool(room and room.engine and room.engine.end_reason == "surrender")
                if room and (room.host_id == player_id or surrender_ended):
                    room.engine = None
                    room.state = "lobby"
                    room.surrender_return_at = 0.0
                    for p in room.players.values():
                        p.ready = False
                    await broadcast_room(room)
            elif mtype == "surrender":
                room = room_manager.get_room_by_player(player_id)
                if room and room.state == "playing" and room.engine and player_id in room.players and not room.engine.winner:
                    losing_team = room.players[player_id].team
                    room.engine.winner = "red" if losing_team == "blue" else "blue"
                    room.engine.end_reason = "surrender"
                    room.engine.surrendered_team = losing_team
                    room.surrender_return_at = time.perf_counter() + 3.0
                else:
                    await send_json(conn, {"type": "error", "message": "Không thể đầu hàng lúc này."})
            elif mtype == "leave_room":
                # Thoát chủ động: rời hẳn phòng/trận, không giữ chỗ chờ kết nối lại
                await _leave_now(player_id)
                await send_json(conn, {"type": "left_room"})
            elif mtype == "input":
                room = room_manager.get_room_by_player(player_id)
                if room and room.state == "playing" and room.engine:
                    room.engine.set_input(player_id, data.get("input", {}))
            elif mtype == "upgrade_skill":
                room = room_manager.get_room_by_player(player_id)
                if room and room.state == "playing" and room.engine:
                    room.engine.upgrade_skill(player_id, str(data.get("key", "")).upper())
            elif mtype == "chat":
                room = room_manager.get_room_by_player(player_id)
                if room and player_id in room.players:
                    text = _chat_text(conn, data)
                    if text:
                        sender = room.players[player_id]
                        # Chỉ trong trận mới chat riêng với đội được
                        team_only = room.state == "playing" and data.get("to") == "team"
                        payload = {
                            "type": "chat",
                            "name": sender.name,
                            "team": sender.team,
                            "text": text,
                            "teamOnly": team_only,
                        }
                        for pid, p in list(room.players.items()):
                            if not team_only or p.team == sender.team:
                                await send_json(clients.get(pid), payload)
    finally:
        conn.close()
        # Kết nối mới đã thế chỗ thì kết nối cũ không được đụng vào trạng thái của người chơi nữa
        if clients.get(player_id) is conn:
            clients.pop(player_id, None)
            tx_viewers.discard(player_id)
            bac_viewers.discard(player_id)
            fb_viewers.discard(player_id)
            fb_slips.pop(player_id, None)
            _trade_leave(player_id, "Người kia đã mất kết nối.")
            await _fruit_leave(player_id)
            room = room_manager.get_room_by_player(player_id)
            fps_room = fps_rooms.room_of(player_id) if fps_rooms else None
            if room or fps_room:
                playing = "playing" in (room and room.state, fps_room and fps_room.state)
                grace = GRACE_PLAYING if playing else GRACE_LOBBY
                pending_leave[player_id] = asyncio.create_task(_leave_after(player_id, grace))
                if fps_room:
                    _fps_set_online(player_id, False, time.monotonic())
                if room and player_id in room.players:
                    room.players[player_id].online = False
                    if room.engine:
                        room.engine.clear_input(player_id)
                    await broadcast_room(room)
            else:
                _forget_player(player_id)

    return ws


# ---------------- Bảng online và bảng đại gia (màn PLAY, 7xbet) ----------------
LOBBY_RICH_TTL = 5.0  # đọc lại bảng đại gia từ DB nhiều nhất 5 giây một lần, dù có bao nhiêu người xem
_lobby_rich = (float("-inf"), [])


def _activity(player_id: str) -> str:
    """Người chơi đang làm gì, để hiện ở bảng online."""
    room = room_manager.get_room_by_player(player_id)
    if room:
        return "aram_room" if room.state == "lobby" else "aram"
    fps_room = fps_rooms.room_of(player_id) if fps_rooms else None
    if fps_room:
        return "valorant" if fps_room.state == "playing" else "valorant_room"
    if player_id in tx_viewers or player_id in bac_viewers or player_id in fb_viewers:
        return "xbet"
    if fruit_world and player_id in fruit_world.players:
        return "fruit"
    return "trade" if trade_desk.trade_of(player_id) else "home"


def _online_players() -> list:
    """Mỗi tài khoản một dòng; mở nhiều tab thì lấy tab đang chơi."""
    people = {}
    for pid in list(clients):
        acc = player_accounts.get(pid)
        if not acc or not acc.get("displayName"):
            continue
        activity = _activity(pid)
        if acc["id"] in people and activity == "home":
            continue
        people[acc["id"]] = {"id": acc["id"], "name": acc["displayName"],
                             "equipped": acc.get("equipped") or {}, "activity": activity}
    return sorted(people.values(), key=lambda p: p["name"].lower())


async def _send_lobby_boards(player_id: str, conn):
    global _lobby_rich
    if not _player_name(player_id):
        return
    if time.monotonic() - _lobby_rich[0] > LOBBY_RICH_TTL:
        rich = await asyncio.to_thread(accounts.top_wallet_leaderboard, 10)
        _lobby_rich = (time.monotonic(), rich)
    conn.send({
        "type": "lobby_boards", "online": _online_players(),
        "rich": [{k: r[k] for k in ("rank", "id", "name", "balance")} for r in _lobby_rich[1]],
    })


# ---------------- Trao đổi ở sảnh ----------------
def _trade_busy(player_id: str) -> bool:
    """Đang chọn tướng, trong trận ARAM, trong phòng VALORANT hoặc đang chơi Trái Lạ thì không mời trao đổi."""
    room = room_manager.get_room_by_player(player_id)
    if room and room.state != "lobby":
        return True
    if fruit_world and player_id in fruit_world.players:
        return True
    return bool(fps_rooms and fps_rooms.room_of(player_id))


def _trade_send(player_id: str, payload: dict):
    conn = clients.get(player_id)
    if conn:
        conn.send(payload)


def _trade_push(trade):
    """Gửi trạng thái bàn cho hai người, mỗi người nhìn từ phía mình."""
    for pid, me in trade.sides.items():
        them = trade.other(pid)
        acc = player_accounts.get(them.player_id) or {}
        view = lambda s: {"name": s.name, "items": s.items, "locked": s.locked,
                          "confirmed": s.confirmed}
        _trade_send(pid, {
            "type": "trade_state", "rev": trade.rev, "me": {**view(me), "seq": me.seq},
            "them": {**view(them), "equipped": acc.get("equipped") or {}},
            "themOwned": acc.get("inventory") or [],
        })


def _trade_leave(player_id: str, reason: str = "Người kia đã hủy trao đổi."):
    """Bỏ lời mời đang gửi/nhận và rời bàn. Đồ chưa hề rời tài khoản nên không cần hoàn."""
    target = trade_desk.cancel_invite(player_id)
    if target:
        _trade_send(target, {"type": "trade_invite_gone", "from": player_id})
    for sender, (to, _) in list(trade_desk.invites.items()):
        if to == player_id:
            trade_desk.cancel_invite(sender)
            _trade_send(sender, {"type": "trade_invite_result", "message": "Người được mời đã rời đi."})
    trade = trade_desk.leave(player_id)
    if trade:
        _trade_send(player_id, {"type": "trade_closed", "message": ""})
        _trade_send(trade.other(player_id).player_id, {"type": "trade_closed", "message": reason})


async def _trade_execute(trade):
    a, b = trade.sides.values()
    try:
        prof_a, prof_b = await asyncio.to_thread(
            accounts.execute_trade, a.user_id, a.items, b.user_id, b.items
        )
    except Exception as exc:
        trade_desk.failed(trade)
        message = str(exc) if isinstance(exc, AccountError) else "Lỗi server, chưa đổi gì cả."
        if not isinstance(exc, AccountError):
            print(f"[trade] lỗi: {exc}", flush=True)
        for pid in trade.sides:
            _trade_send(pid, {"type": "trade_error", "message": message})
        # Một người rớt mạng đúng lúc đang ghi: bàn không còn đủ hai người
        gone = [pid for pid in trade.sides if pid not in clients]
        if gone:
            _trade_leave(gone[0], "Người kia đã mất kết nối.")
        else:
            _trade_push(trade)
        return
    trade_desk.close(trade)
    _push_account(a.user_id, prof_a)
    _push_account(b.user_id, prof_b)
    for me, them in ((a, b), (b, a)):
        _trade_send(me.player_id, {
            "type": "trade_done", "with": them.name,
            "gotItems": them.items, "gaveItems": me.items,
        })
        room = room_manager.get_room_by_player(me.player_id)
        if room:
            await broadcast_room(room)  # khung, bảng tên đang đeo có thể vừa đổi chủ


async def _handle_trade(player_id: str, conn, mtype: str, data: dict):
    acc = player_accounts.get(player_id)
    name = _player_name(player_id)
    if not name:
        conn.send({"type": "trade_error", "message": NEED_LOGIN})
        return
    now = time.monotonic()
    try:
        if mtype == "trade_list":
            seen, players = {acc["id"]}, []
            for pid in list(clients):
                other = player_accounts.get(pid)
                if not other or not other.get("displayName") or other["id"] in seen:
                    continue
                seen.add(other["id"])
                state = "busy" if _trade_busy(pid) else "trading" if trade_desk.trade_of(pid) else "free"
                players.append({"id": pid, "name": other["displayName"], "username": other["username"],
                                "equipped": other.get("equipped") or {}, "state": state})
            players.sort(key=lambda p: (p["state"] != "free", p["name"].lower()))
            conn.send({"type": "trade_players", "players": players})
        elif mtype == "trade_invite":
            target = str(data.get("to", ""))
            other = player_accounts.get(target)
            if target not in clients or not _player_name(target):
                raise TradeError("Người này không còn online.")
            if other["id"] == acc["id"]:
                raise TradeError("Không thể trao đổi với chính mình.")
            if _trade_busy(player_id):
                raise TradeError("Hãy rời trận trước khi trao đổi.")
            if _trade_busy(target):
                raise TradeError("Người này đang trong trận.")
            replaced = trade_desk.invite(player_id, target, now)
            if replaced:
                _trade_send(replaced, {"type": "trade_invite_gone", "from": player_id})
            _trade_send(target, {"type": "trade_invited", "from": player_id, "name": name,
                                 "username": acc["username"], "seconds": INVITE_SECONDS})
            conn.send({"type": "trade_invite_sent", "to": target, "seconds": INVITE_SECONDS})
        elif mtype == "trade_accept":
            sender = str(data.get("from", ""))
            other = player_accounts.get(sender)
            if sender not in clients or not _player_name(sender):
                raise TradeError("Người mời không còn online.")
            if _trade_busy(player_id) or _trade_busy(sender):
                raise TradeError("Một trong hai người đang trong trận.")
            trade = trade_desk.accept(Side(sender, other["id"], _player_name(sender)),
                                      Side(player_id, acc["id"], name), now)
            # Người nhận lời có thể đang mời người khác: rút lời mời đó
            old = trade_desk.cancel_invite(player_id)
            if old:
                _trade_send(old, {"type": "trade_invite_gone", "from": player_id})
            _trade_push(trade)
        elif mtype == "trade_decline":
            sender = str(data.get("from", ""))
            if trade_desk.decline(sender, player_id, now):
                _trade_send(sender, {"type": "trade_invite_result", "message": f"{name} đã từ chối trao đổi."})
        elif mtype == "trade_offer":
            trade = trade_desk.trade_of(player_id)
            partner = player_accounts.get(trade.other(player_id).player_id) if trade else None
            if trade and type(data.get("n")) is int:
                trade.sides[player_id].seq = data["n"]
            _trade_push(trade_desk.set_offer(player_id, data.get("items"),
                                             acc, partner or {"inventory": []}, SHOP_BY_ID))
        elif mtype == "trade_lock":
            _trade_push(trade_desk.lock(player_id, data.get("rev")))
        elif mtype == "trade_unlock":
            _trade_push(trade_desk.unlock(player_id))
        elif mtype == "trade_confirm":
            trade = trade_desk.trade_of(player_id)
            ready = trade_desk.confirm(player_id, data.get("rev"))
            _trade_push(trade)
            if ready:
                # Tác vụ riêng: người bấm có rớt mạng ngay lúc này thì vẫn ghi cho xong
                trade.task = asyncio.create_task(_trade_execute(trade))
        elif mtype == "trade_cancel":
            _trade_leave(player_id)
    except TradeError as exc:
        conn.send({"type": "trade_error", "message": str(exc)})
        trade = trade_desk.trade_of(player_id)
        if trade:
            _trade_push(trade)  # đưa giao diện về đúng trạng thái trên server


# ---------------- 7xbet Tài Xỉu ----------------
def _tx_state_for(player_id: str, now: float) -> dict:
    state = tx_table.public_state(now)
    state["type"] = "tx_state"
    state["myBet"] = tx_table.my_bet(player_id)
    return state


def _tx_broadcast(now: float):
    for pid in list(tx_viewers):
        conn = clients.get(pid)
        if conn:
            conn.send(_tx_state_for(pid, now))
        else:
            tx_viewers.discard(pid)


def _push_account(user_id: int, profile: dict):
    _refresh_live_profile(profile)
    for pid, acc in list(player_accounts.items()):
        if acc and acc.get("id") == user_id:
            conn = clients.get(pid)
            if conn:
                conn.send({"type": "account", "account": _public_account(acc)})


TX_LB_PUSH_SEC = 120.0  # chu kỳ server tự đẩy BXH Top 10 đại gia (giây)
_tx_lb_last = None  # BXH đã gửi gần nhất, để chỉ đẩy lại khi có thay đổi


async def _tx_broadcast_leaderboard(target_conn=None, only_if_changed=False):
    global _tx_lb_last
    if target_conn is None and not tx_viewers:
        return
    try:
        top10 = await asyncio.to_thread(accounts.top_wallet_leaderboard, 10)
    except Exception as exc:
        print(f"[taixiu] leaderboard lỗi: {exc}", flush=True)
        return
    if target_conn is None:
        if only_if_changed and top10 == _tx_lb_last:
            return
        _tx_lb_last = top10
    payload = {"type": "tx_leaderboard", "leaderboard": top10}
    if target_conn is not None:
        target_conn.send(payload)
        return
    for pid in list(tx_viewers):
        conn = clients.get(pid)
        if conn:
            conn.send(payload)
        else:
            tx_viewers.discard(pid)


# Tin kết quả -> tên ván trong bảng cược đang treo (Bet Bóng ghi riêng ra football_open.json)
HOLD_GAMES = {"tx_result": "taixiu", "bac_result": "baccarat"}


async def _tx_pay(results, msg_type="tx_result"):
    game = HOLD_GAMES.get(msg_type)
    for res in results:
        profile = None
        if res["payout"] > 0 or game:
            try:
                paid = await asyncio.to_thread(
                    accounts.adjust_wallet, res["userId"], res["payout"], game, -res["bet"] if game else 0
                )
                if res["payout"] > 0:
                    profile = paid
            except Exception as exc:
                print(f"[7xbet] trả thưởng lỗi: {exc}", flush=True)
        res["balance"] = profile["walletBalance"] if profile else None
        conn = clients.get(res["playerId"])
        if conn:
            conn.send({"type": msg_type, **{k: v for k, v in res.items() if k != "userId"}})
        if profile:
            _push_account(res["userId"], profile)
    # BXH không gửi ngay sau khi trả thưởng: server tự đẩy theo chu kỳ (TX_LB_PUSH_SEC)


async def _handle_taixiu(player_id: str, conn, mtype: str, data: dict):
    now = time.monotonic()
    if mtype == "tx_join":
        tx_viewers.add(player_id)
        conn.send(_tx_state_for(player_id, now))
        await _tx_broadcast_leaderboard(conn)
        return
    if mtype == "tx_leave":
        tx_viewers.discard(player_id)
        return
    acc = player_accounts.get(player_id)
    if not acc:
        conn.send({"type": "tx_error", "message": "Bạn cần đăng nhập để chơi 7xbet."})
        return
    user_id = acc["id"]
    try:
        side = data.get("side")
        amount = data.get("amount")
        err = tx_table.check_bet(player_id, side, amount)
        if err:
            conn.send({"type": "tx_error", "message": err})
            return
        session = tx_table.session
        profile = await asyncio.to_thread(accounts.adjust_wallet, user_id, -amount, "taixiu", amount)
        # Trong lúc trừ tiền, phiên có thể đã khoá cược: hoàn lại
        err = tx_table.check_bet(player_id, side, amount)
        if err or tx_table.session != session:
            profile = await asyncio.to_thread(accounts.adjust_wallet, user_id, amount, "taixiu", -amount)
            _push_account(user_id, profile)
            conn.send({"type": "tx_error", "message": err or "Phiên đã đổi, tiền cược đã được hoàn lại."})
            return
        tx_table.add_bet(player_id, user_id, side, amount)
        _push_account(user_id, profile)
        conn.send({"type": "tx_bet_ok", "side": side, "amount": amount, "myBet": tx_table.my_bet(player_id)})
        _tx_broadcast(time.monotonic())
    except AccountError as exc:
        conn.send({"type": "tx_error", "message": str(exc)})


async def taixiu_loop():
    last_push = 0.0
    last_lb = 0.0
    while True:
        await asyncio.sleep(0.1)
        try:
            now = time.monotonic()
            events = tx_table.tick(now)
            if "revealing" in events:
                results = tx_table.settle()
                if results:
                    asyncio.create_task(_tx_pay(results))
            if events or now - last_push >= 1.0:
                last_push = now
                _tx_broadcast(now)
            # BXH Top 10 đại gia: server tự đẩy cho mọi người đang xem 7xbet mỗi 2 phút
            if now - last_lb >= TX_LB_PUSH_SEC:
                last_lb = now
                asyncio.create_task(_tx_broadcast_leaderboard())
        except Exception as exc:
            print(f"[taixiu_loop error] {exc}", flush=True)


# ---------------- 7xbet Baccarat ----------------
def _bac_state_for(player_id: str, state: dict) -> dict:
    return {**state, "type": "bac_state", "myBets": bac_table.my_bets(player_id), "viewers": len(bac_viewers)}


def _bac_broadcast(now: float):
    if not bac_viewers:
        return
    state = bac_table.public_state(now)
    for pid in list(bac_viewers):
        conn = clients.get(pid)
        if conn:
            conn.send(_bac_state_for(pid, state))
        else:
            bac_viewers.discard(pid)


async def _handle_baccarat(player_id: str, conn, mtype: str, data: dict):
    if mtype == "bac_join":
        bac_viewers.add(player_id)
        conn.send(_bac_state_for(player_id, bac_table.public_state(time.monotonic())))
        return
    if mtype == "bac_leave":
        bac_viewers.discard(player_id)
        return
    acc = player_accounts.get(player_id)
    if not acc:
        conn.send({"type": "bac_error", "message": "Bạn cần đăng nhập để chơi 7xbet."})
        return
    user_id = acc["id"]
    bets = data.get("bets")
    try:
        err = bac_table.check_bet(player_id, bets)
        if err:
            conn.send({"type": "bac_error", "message": err})
            return
        total = sum(bets.values())
        round_no = bac_table.round
        profile = await asyncio.to_thread(accounts.adjust_wallet, user_id, -total, "baccarat", total)
        # Trong lúc trừ tiền, ván có thể đã khoá cược: hoàn lại
        err = bac_table.check_bet(player_id, bets)
        if err or bac_table.round != round_no:
            profile = await asyncio.to_thread(accounts.adjust_wallet, user_id, total, "baccarat", -total)
            _push_account(user_id, profile)
            conn.send({"type": "bac_error", "message": err or "Ván đã đổi, tiền cược đã được hoàn lại."})
            return
        bac_table.add_bet(player_id, user_id, acc.get("displayName") or "Người chơi", bets)
        _push_account(user_id, profile)
        conn.send({"type": "bac_bet_ok", "amount": total, "myBets": bac_table.my_bets(player_id)})
        _bac_broadcast(time.monotonic())
    except AccountError as exc:
        conn.send({"type": "bac_error", "message": str(exc)})


async def baccarat_loop():
    last_push = 0.0
    while True:
        await asyncio.sleep(0.1)
        try:
            now = time.monotonic()
            events = bac_table.tick(now)
            if "result" in events:
                results = bac_table.settle()
                if results:
                    asyncio.create_task(_tx_pay(results, "bac_result"))
            if events or now - last_push >= 1.0:
                last_push = now
                _bac_broadcast(now)
        except Exception as exc:
            print(f"[baccarat_loop error] {exc}", flush=True)


# ---------------- 7xbet Bet Bóng ----------------
def _fb_state_for(player_id: str, state: dict) -> dict:
    acc = player_accounts.get(player_id)
    mine = fb_table.my_bets(acc["id"]) if acc else []
    slip = None
    if player_id in fb_slips:
        legs = fb_slips[player_id]
        odds, why = fb_table.price_parlay(legs)
        slip = {"legs": legs, "odds": odds, "why": why}
    return {**state, "type": "fb_state", "myBets": mine, "slip": slip, "viewers": len(fb_viewers)}


def _fb_broadcast(now: float):
    if not fb_viewers:
        return
    state = fb_table.public_state(now)
    for pid in list(fb_viewers):
        conn = clients.get(pid)
        if conn:
            conn.send(_fb_state_for(pid, state))
        else:
            fb_viewers.discard(pid)


# Trận bóng dài gần 3 phút nên cược đang treo được ghi ra đĩa: server tắt giữa trận (kể cả đóng ngang
# cửa sổ) thì lần khởi động sau sẽ hoàn lại tiền.
FB_OPEN_PATH = Path(DB_PATH).with_name("football_open.json")
_fb_file_lock = threading.Lock()


async def _fb_save_open():
    def write():
        with _fb_file_lock:
            tmp = FB_OPEN_PATH.with_suffix(".tmp")
            tmp.write_text(json.dumps(fb_table.open_stakes()), encoding="utf-8")
            tmp.replace(FB_OPEN_PATH)
    try:
        await asyncio.to_thread(write)
    except OSError as exc:  # không ghi được thì trận vẫn chạy bình thường, chỉ mất phần dự phòng
        print(f"[7xbet] không ghi được cược bóng đang treo: {exc}", flush=True)


def _fb_refund_open():
    if not FB_OPEN_PATH.exists():
        return
    stakes = json.loads(FB_OPEN_PATH.read_text(encoding="utf-8"))
    FB_OPEN_PATH.unlink()  # xoá trước khi trả để không bao giờ hoàn hai lần
    for user_id, amount in stakes.items():
        accounts.adjust_wallet(int(user_id), amount)
        print(f"[7xbet] hoàn {amount:,} VND cược bóng đang treo cho tài khoản {user_id}.", flush=True)


async def _handle_football(player_id: str, conn, mtype: str, data: dict):
    if mtype == "fb_join":
        fb_viewers.add(player_id)
        conn.send(_fb_state_for(player_id, fb_table.public_state(time.monotonic())))
        return
    if mtype == "fb_leave":
        fb_viewers.discard(player_id)
        fb_slips.pop(player_id, None)
        return
    if mtype == "fb_slip":
        legs = data.get("legs")
        if isinstance(legs, list) and 2 <= len(legs) <= 4 and all(isinstance(x, dict) for x in legs):
            fb_slips[player_id] = [{k: x.get(k) for k in ("market", "sel", "line")} for x in legs]
        else:
            fb_slips.pop(player_id, None)
        conn.send(_fb_state_for(player_id, fb_table.public_state(time.monotonic())))
        return
    acc = player_accounts.get(player_id)
    if not acc:
        conn.send({"type": "fb_error", "message": "Bạn cần đăng nhập để chơi 7xbet."})
        return
    user_id = acc["id"]
    if mtype == "fb_cash":
        err = fb_table.cash_out(user_id, data)  # football_loop trả tiền ngay ở nhịp kế tiếp
        conn.send({"type": "fb_error", "message": err} if err else _fb_state_for(player_id, fb_table.public_state(time.monotonic())))
        return
    try:
        _, err = fb_table.quote(user_id, data)
        if err:
            conn.send({"type": "fb_error", "message": err})
            return
        amount = data["amount"]
        profile = await asyncio.to_thread(accounts.adjust_wallet, user_id, -amount)
        # Trong lúc trừ tiền, trận có thể đã sang giây khác: báo giá lại, không còn hợp lệ thì hoàn tiền
        odds, err = fb_table.quote(user_id, data)
        if err:
            profile = await asyncio.to_thread(accounts.adjust_wallet, user_id, amount)
            _push_account(user_id, profile)
            conn.send({"type": "fb_error", "message": err})
            return
        bet = fb_table.add_bet(player_id, user_id, acc.get("displayName") or "Người chơi", data, odds)
        await _fb_save_open()
        _push_account(user_id, profile)
        conn.send({"type": "fb_bet_ok", "label": bet["label"], "stake": amount, "odds": odds})
        _fb_broadcast(time.monotonic())
    except AccountError as exc:
        conn.send({"type": "fb_error", "message": str(exc)})


async def football_loop():
    last_push = 0.0
    while True:
        await asyncio.sleep(0.05)
        try:
            # Bảng xác suất của trận mới (hoặc sau thẻ đỏ) dựng ở luồng phụ để không làm khựng trận MOBA
            match = fb_table.pending()
            if match:
                await asyncio.to_thread(fb_table.build, match, lambda: time.sleep(0.0005))
            now = time.monotonic()
            changed = fb_table.tick(now)
            if changed or now - last_push >= 1.0:
                last_push = now
                _fb_broadcast(now)
            results = fb_table.pop_results()
            if results:
                await _fb_save_open()
                asyncio.create_task(_tx_pay(results, "fb_result"))
        except Exception as exc:
            print(f"[football_loop error] {exc}", flush=True)


async def game_loop():
    cfg = load_config()
    tick_rate = cfg["map"].get("tickRate", 60)
    dt = 1.0 / tick_rate
    next_tick = time.perf_counter()
    tick = 0
    every_n = max(1, round(tick_rate / max(1, SNAPSHOT_HZ)))

    while True:
        now = time.perf_counter()
        if now < next_tick:
            await asyncio.sleep(next_tick - now)
        next_tick += dt
        if time.perf_counter() - next_tick > 0.2:
            next_tick = time.perf_counter() + dt
        tick += 1
        send_now = tick % every_n == 0

        for room in list(room_manager.rooms.values()):
            try:
                if room.state == "playing" and room.engine:
                    room.engine.step(dt)
                    if room.surrender_return_at and time.perf_counter() >= room.surrender_return_at:
                        room.engine = None
                        room.state = "lobby"
                        room.surrender_return_at = 0.0
                        for slot in room.players.values():
                            slot.ready = False
                        await broadcast_room(room)
                        continue
                    if room.engine.winner and not room.results_saved:
                        room.results_saved = True
                        results = _collect_match_results(room)
                        if results:
                            asyncio.create_task(_save_match_results(results))
                    if not send_now:
                        continue
                    # Mã hoá JSON 1 lần cho mỗi phe, không phải mỗi người
                    team_json = {}
                    for pid, slot in list(room.players.items()):
                        conn = clients.get(pid)
                        if not conn:
                            continue
                        if slot.team not in team_json:
                            team_json[slot.team] = json.dumps(
                                room.engine.get_snapshot_for_team(slot.team), separators=(",", ":")
                            )
                        ack = room.engine.input_acks.get(pid, 0)
                        conn.send_state('{"type":"state","ack":%d,"state":%s}' % (ack, team_json[slot.team]))
            except Exception as exc:
                print(f"[game_loop error] {exc}", flush=True)


def _enable_high_res_timer():
    """Windows mặc định chỉ hẹn giờ chính xác ~15.6ms, khiến asyncio.sleep của vòng
    lặp game bị lệch nhịp (tick dồn cục -> giật). Bật độ phân giải 1ms."""
    if sys.platform == "win32":
        try:
            import ctypes
            ctypes.WinDLL("winmm").timeBeginPeriod(1)
        except Exception as exc:
            print(f"[timer] không bật được timer 1ms: {exc}", flush=True)


# ===================== UB Tactical (Valorant) — phòng đấu 2 đội =====================
def _fps_send(pids, payload: dict):
    for pid in list(pids):
        conn = clients.get(pid)
        if conn:
            conn.send(payload)


def _fps_room_broadcast(room, now: float):
    state = fps_rooms.room_state(room, now)
    _fps_send(room.members.keys(), {"type": "fps_room", "room": state})


def _fps_match_broadcast(room, now: float):
    if not room.match:
        return
    base = room.match.public_state(now)
    for pid in list(room.members.keys()):
        conn = clients.get(pid)
        if conn:
            conn.send({**base, "type": "fps_state", "you": room.match.private_state(pid)})


def _fps_emit(room, events):
    if events and room:
        _fps_send(room.members.keys(), {"type": "fps_events", "events": events})


def _fps_leave(player_id: str, now: float):
    room, events = fps_rooms.leave(player_id, now)
    if room:
        _fps_emit(room, events)
        _fps_room_broadcast(room, now)


def _fps_set_online(player_id: str, online: bool, now: float):
    """Rớt mạng / vào lại: giữ nguyên chỗ trong phòng, báo cho mọi người."""
    room, events = fps_rooms.set_online(player_id, online, now)
    if room:
        _fps_emit(room, events)
        _fps_room_broadcast(room, now)
        _fps_match_broadcast(room, now)


def _owned_skin(player_id: str, weapon, skin):
    """Skin súng client báo đang cầm. None nếu không phải của súng này hoặc tài khoản chưa sở hữu."""
    item = SHOP_BY_ID.get(skin) if isinstance(skin, str) else None
    if not item or item.get("weapon") != weapon:
        return None
    acc = player_accounts.get(player_id)
    return skin if acc and skin in (acc.get("inventory") or []) else None


async def _handle_fps(player_id: str, conn, mtype: str, data: dict):
    now = time.monotonic()
    if mtype == "fps_room_list":
        conn.send({"type": "fps_room_list", "rooms": fps_rooms.list_rooms()})
        return
    if mtype in ("fps_room_create", "fps_room_join"):
        name = _player_name(player_id)
        if not name:
            conn.send({"type": "fps_error", "message": NEED_LOGIN})
            return
        try:
            if mtype == "fps_room_create":
                room = fps_rooms.create(player_id, name)
            else:
                room = fps_rooms.join(player_id, name, str(data.get("code", "")))
        except ValueError as exc:
            conn.send({"type": "fps_error", "message": str(exc)})
            return
        conn.send({"type": "fps_joined", "id": player_id})
        _fps_room_broadcast(room, now)
        return
    room = fps_rooms.room_of(player_id)
    if not room:
        if mtype != "fps_room_leave":
            conn.send({"type": "fps_room", "room": None})
        return
    if mtype == "fps_room_leave":
        _fps_leave(player_id, now)
        conn.send({"type": "fps_room", "room": None})
        return
    if mtype == "fps_chat":
        text = _chat_text(conn, data)
        if text:
            me = room.members[player_id]
            team_only = room.state == "playing" and data.get("to") == "team"
            _fps_send(
                [pid for pid, m in room.members.items() if not team_only or m["squad"] == me["squad"]],
                {"type": "fps_chat", "name": me["name"], "squad": me["squad"], "text": text, "teamOnly": team_only},
            )
        return
    err = None
    events = []
    if mtype == "fps_room_team":
        err = fps_rooms.set_team(player_id, int(data.get("squad") or 0))
    elif mtype == "fps_room_start":
        err = fps_rooms.start(player_id, now)
    elif mtype == "fps_room_pick":
        err = fps_rooms.pick(player_id, str(data.get("hero", "")))
    elif mtype == "fps_room_lock":
        err, events = fps_rooms.lock(player_id, now)
    elif room.match and player_id in room.match.players:
        m = room.match
        if mtype == "fps_input":
            data["skin"] = _owned_skin(player_id, data.get("weapon"), data.get("skin"))
            m.input(player_id, data, now)
            return
        if mtype == "fps_shot":
            _fps_emit(room, m.shot(player_id, data, now))
        elif mtype == "fps_throw":
            _fps_emit(room, m.throw(player_id, data, now))
        elif mtype == "fps_detonate":
            _fps_emit(room, m.detonate(player_id, data, now))
        elif mtype in ("fps_buy", "fps_refund"):
            e = (m.buy if mtype == "fps_buy" else m.refund)(player_id, str(data.get("item", "")))
            if e:
                conn.send({"type": "fps_error", "message": e})
            conn.send({**m.public_state(now), "type": "fps_state", "you": m.private_state(player_id)})
        elif mtype == "fps_action":
            e = m.action(player_id, str(data.get("act", "")), bool(data.get("on")), now)
            if e:
                conn.send({"type": "fps_error", "message": e})
        return
    else:
        return
    if err:
        conn.send({"type": "fps_error", "message": err})
    _fps_emit(room, events)
    _fps_room_broadcast(room, now)
    if room.match:
        _fps_match_broadcast(room, now)


async def fps_loop():
    last_push = 0.0
    last_room_push = 0.0
    prev = time.monotonic()
    while True:
        # Nhịp này phải chia hết khoảng gửi 0,05 giây bên dưới: 1/30 làm trạng thái chỉ đi 15 lần/giây thay vì 20
        await asyncio.sleep(1.0 / 40)
        try:
            now = time.monotonic()
            dt = min(0.2, now - prev)
            prev = now
            for room, events, changed in fps_rooms.tick(now, dt):
                _fps_emit(room, events)
                if changed:
                    _fps_room_broadcast(room, now)
            if now - last_push >= 0.05:
                last_push = now
                for room in list(fps_rooms.rooms.values()):
                    _fps_match_broadcast(room, now)
            # Đồng hồ chọn nhân vật
            if now - last_room_push >= 1.0:
                last_room_push = now
                for room in list(fps_rooms.rooms.values()):
                    if room.state == "select":
                        _fps_room_broadcast(room, now)
        except Exception as exc:
            print(f"[fps_loop error] {exc}", flush=True)


# ===================== Trái Lạ — thế giới chung trên map trường =====================
FRUIT_DT = 0.05  # mô phỏng và gửi trạng thái 20 lần mỗi giây
FRUIT_SAVE_SECONDS = 20.0


def _fruit_flush():
    """Gửi các sự kiện thế giới vừa sinh ra. Mỗi người nhận một gói, đúng thứ tự."""
    events, fruit_world.events = fruit_world.events, []
    out = {}
    for to, ev in events:
        for pid in (fruit_world.players if to is None else to):
            out.setdefault(pid, []).append(ev)
    for pid, evs in out.items():
        conn = clients.get(pid)
        if conn:
            conn.send({"type": "fr_ev", "l": evs})


async def _fruit_leave(player_id: str):
    if fruit_world and player_id in fruit_world.players:
        fruit_world.leave(player_id)
        _fruit_flush()
        await _fruit_save()


async def _fruit_save():
    async with fruit_saving:
        dirty, fruit_world.dirty = fruit_world.dirty, set()
        rows = {uid: json.dumps(fruit_world.saves[uid], separators=(",", ":")) for uid in dirty}
        if not rows:
            return
        try:
            await asyncio.to_thread(accounts.save_fruit_progress, rows)
        except Exception as exc:
            fruit_world.dirty |= dirty  # lần sau ghi lại
            print(f"[fruit] lưu tiến trình lỗi: {exc}", flush=True)


async def _handle_fruit(player_id: str, conn, mtype: str, data: dict):
    now = time.monotonic()
    if mtype == "fr_join":
        acc, name = player_accounts.get(player_id), _player_name(player_id)
        if not acc or not name:
            conn.send({"type": "fr_error", "message": NEED_LOGIN})
            return
        room = room_manager.get_room_by_player(player_id)
        if room or fps_rooms.room_of(player_id):
            conn.send({"type": "fr_error", "message": "Bạn đang ở trong phòng khác, thoát phòng đó trước."})
            return
        if player_id not in fruit_world.players:
            uid = acc["id"]
            raw = None if uid in fruit_world.saves else await asyncio.to_thread(accounts.fruit_progress, uid)
            if clients.get(player_id) is not conn or (player_accounts.get(player_id) or {}).get("id") != uid:
                return  # rời đi trong lúc đọc DB
            other = fruit_world.pid_of(uid)
            if other and other != player_id:  # một tài khoản chỉ có một nhân vật: tab mới thế chỗ tab cũ
                fruit_world.leave(other)
                _fps_send([other], {"type": "fr_error", "message": "Tài khoản này vừa vào Trái Lạ ở nơi khác."})
            if player_id not in fruit_world.players:
                _trade_leave(player_id)
                fruit_world.now = max(fruit_world.now, now)
                fruit_world.join(player_id, uid, name, raw)
        p = fruit_world.players[player_id]
        conn.send({"type": "fr_joined", "id": player_id, "x": p["x"], "y": p["y"], "z": p["z"], "yaw": p["yaw"],
                   "fix": p["fix"], "me": fruit_world.me(player_id),
                   "roster": [fruit_world.card(q) for q in fruit_world.players.values()]})
        fruit_world._send_fruits([player_id])
        _fruit_flush()
    elif mtype == "fr_leave":
        await _fruit_leave(player_id)
    elif player_id not in fruit_world.players:
        return
    elif mtype == "fr_chat":
        text = _chat_text(conn, data)
        if text:
            _fps_send(fruit_world.players, {"type": "fr_chat", "name": fruit_world.players[player_id]["name"], "text": text})
    else:
        fruit_world.handle(player_id, mtype[3:], data, now)
        _fruit_flush()


async def fruit_loop():
    prev = saved = time.monotonic()
    due = prev
    while True:
        due = max(due + FRUIT_DT, time.monotonic())
        await asyncio.sleep(due - time.monotonic())
        try:
            now = time.monotonic()
            dt, prev = min(0.2, now - prev), now
            if fruit_world.players:  # không ai chơi thì thế giới đứng yên
                fruit_world.step(now, dt)
                _fruit_flush()
                text = json.dumps(fruit_world.state(), separators=(",", ":"))
                for pid in fruit_world.players:
                    conn = clients.get(pid)
                    if conn:
                        you = json.dumps(fruit_world.private(pid), separators=(",", ":"))
                        conn.send_state('{"type":"fr_state","s":%s,"you":%s}' % (text, you))
            if now - saved > FRUIT_SAVE_SECONDS:
                saved = now
                if fruit_world.dirty:
                    asyncio.create_task(_fruit_save())
        except Exception as exc:
            print(f"[fruit_loop error] {exc}", flush=True)


async def backup_loop():
    """Mỗi ngày một bản sao lưu tài khoản. Kiểm tra mỗi giờ để server mở nhiều ngày vẫn có bản mới."""
    while True:
        await asyncio.sleep(3600)
        await _backup_accounts()


async def _backup_accounts():
    try:
        path = await asyncio.to_thread(accounts.backup_daily)
        if path:
            print(f"[accounts] đã sao lưu tài khoản vào {path}", flush=True)
    except Exception as exc:  # không sao lưu được (hết đĩa...) thì game vẫn phải chạy
        print(f"[accounts] sao lưu lỗi: {exc}", flush=True)


async def on_startup(app: web.Application):
    _enable_high_res_timer()
    await _backup_accounts()
    app["backup_task"] = asyncio.create_task(backup_loop())
    app["session_task"] = asyncio.create_task(session_loop())
    for user_id, game, amount in await asyncio.to_thread(accounts.refund_open_bets):
        print(f"[7xbet] hoàn {amount:,} VND cược {game} đang treo cho tài khoản {user_id}.", flush=True)
    credited_accounts = await asyncio.to_thread(accounts.credit_all_wallets, SERVER_START_BONUS)
    print(
        f"[accounts] Added {SERVER_START_BONUS:,} VND to {credited_accounts} accounts at server startup.",
        flush=True,
    )
    app["game_loop_task"] = asyncio.create_task(game_loop())
    global tx_table
    tx_table = TaiXiuTable(time.monotonic())
    app["taixiu_task"] = asyncio.create_task(taixiu_loop())
    global bac_table
    bac_table = BaccaratTable(time.monotonic())
    app["baccarat_task"] = asyncio.create_task(baccarat_loop())
    global fb_table
    try:
        await asyncio.to_thread(_fb_refund_open)
    except Exception as exc:
        print(f"[7xbet] hoàn cược bóng lỗi: {exc}", flush=True)
    fb_table = FootballTable(time.monotonic())
    app["football_task"] = asyncio.create_task(football_loop())
    global fps_rooms
    fps_rooms = FpsRooms(list(load_config()["heroes"].keys()))
    app["fps_task"] = asyncio.create_task(fps_loop())
    global fruit_world, fruit_saving
    fruit_world = FruitWorld(time.monotonic(), load_config()["heroes"].keys())
    fruit_saving = asyncio.Lock()
    app["fruit_task"] = asyncio.create_task(fruit_loop())


async def on_cleanup(app: web.Application):
    app["backup_task"].cancel()
    app["session_task"].cancel()
    app["game_loop_task"].cancel()
    app["taixiu_task"].cancel()
    app["baccarat_task"].cancel()
    app["football_task"].cancel()
    app["fps_task"].cancel()
    app["fruit_task"].cancel()
    await _fruit_save()


# File chữ được nén khi gửi: cả game từ 1,7 MB còn khoảng 0,5 MB. Ghi rõ kiểu nội dung vì
# Windows có máy đăng ký .js thành text/plain, trình duyệt sẽ từ chối chạy module.
TEXT_TYPES = {
    ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".json": "application/json", ".svg": "image/svg+xml",
}
_gzip_cache = {}  # đường dẫn -> (mtime_ns, size, body đã nén, etag)


def _static_file(url_path: str):
    """File chữ ứng với URL, hoặc None để aiohttp tự xử lý (ảnh, âm thanh, API, 404...)."""
    if url_path == "/":
        return PUBLIC_DIR / "index.html"
    if Path(url_path).suffix not in TEXT_TYPES:
        return None
    base, rel = (SHARED_DIR, url_path[8:]) if url_path.startswith("/shared/") else (PUBLIC_DIR, url_path[1:])
    try:
        path = (base / rel).resolve()
        return path if path.is_relative_to(base.resolve()) and path.is_file() else None
    except (OSError, ValueError):
        return None


def _gzip_file(path: Path):
    st = path.stat()
    hit = _gzip_cache.get(path)
    if hit and hit[:2] == (st.st_mtime_ns, st.st_size):
        return hit
    raw = path.read_bytes()
    hit = (st.st_mtime_ns, st.st_size, gzip.compress(raw, 6, mtime=0), hashlib.sha256(raw).hexdigest()[:20])
    _gzip_cache[path] = hit
    return hit


async def _gzip_response(request: web.Request):
    if request.method != "GET" or "gzip" not in request.headers.get("Accept-Encoding", ""):
        return None
    # Đọc đĩa và nén ở luồng phụ để không làm khựng trận đang chơi; mỗi file chỉ nén lại khi có sửa
    path = await asyncio.to_thread(_static_file, request.path)
    if not path:
        return None
    _, _, body, etag = await asyncio.to_thread(_gzip_file, path)
    # no-cache: trình duyệt được giữ bản cũ nhưng lần nào cũng phải hỏi lại, nên sửa code là thấy ngay
    headers = {"Cache-Control": "no-cache", "ETag": f'W/"{etag}"', "Vary": "Accept-Encoding"}
    if etag in request.headers.get("If-None-Match", ""):
        return web.Response(status=304, headers=headers)
    headers["Content-Encoding"] = "gzip"
    return web.Response(body=body, content_type=TEXT_TYPES[path.suffix], charset="utf-8", headers=headers)


@web.middleware
async def static_middleware(request: web.Request, handler):
    resp = await _gzip_response(request)
    if resp is not None:
        return resp
    resp = await handler(request)
    path = request.path
    if path == "/" or path.endswith((".html", ".js", ".css", ".json")):
        resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
    return resp


async def index_handler(request: web.Request):
    return web.FileResponse(PUBLIC_DIR / "index.html")


# ---------- API tài khoản ----------
def _bearer(request: web.Request) -> str:
    auth = request.headers.get("Authorization", "")
    return auth[7:].strip() if auth.lower().startswith("bearer ") else ""


async def _read_json(request: web.Request) -> dict:
    try:
        data = await request.json()
    except Exception:
        return {}
    return data if isinstance(data, dict) else {}


def _err(message: str, status: int = 400):
    return web.json_response({"ok": False, "error": message}, status=status)


def _client_ip(request: web.Request) -> str:
    # Qua cloudflared: IP thật nằm trong CF-Connecting-IP. Chỉ tin khi yêu cầu đến từ chính máy này
    # hoặc mạng nội bộ; ai nối thẳng từ Internet thì tự ghi header giả được.
    remote = request.remote or "?"
    try:
        trusted = ipaddress.ip_address(remote).is_private
    except ValueError:
        trusted = False
    return (trusted and request.headers.get("CF-Connecting-IP")) or remote


def _too_many_failures(ip: str) -> bool:
    now = time.time()
    recent = [t for t in login_failures.get(ip, []) if now - t < LOGIN_FAIL_WINDOW]
    if recent:
        login_failures[ip] = recent
    else:
        login_failures.pop(ip, None)
    return len(recent) >= LOGIN_FAIL_LIMIT


def _register_network(ip: str):
    """Khoá để đếm số tài khoản mới. None là chính máy chủ: không giới hạn."""
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    addr = getattr(addr, "ipv4_mapped", None) or addr
    if addr.is_loopback:
        return None
    if addr.version == 6:  # một nhà được cấp cả dải /64, đổi địa chỉ trong dải thì vẫn là một mạng
        return str(ipaddress.ip_network((addr, 64), strict=False))
    return str(addr)


def _register_wait(network) -> float:
    """Còn phải chờ bao nhiêu giây mới được tạo thêm tài khoản, 0 là tạo được ngay."""
    now = time.time()
    for key, times in list(registrations.items()):
        times[:] = [t for t in times if now - t < REGISTER_WINDOW]
        if not times:
            del registrations[key]
    times = registrations.get(network, [])
    return times[-REGISTER_LIMIT] + REGISTER_WINDOW - now if len(times) >= REGISTER_LIMIT else 0.0


async def api_register(request: web.Request):
    data = await _read_json(request)
    network = _register_network(_client_ip(request))
    wait = _register_wait(network)
    if wait > 0:
        hours = max(1, round(wait / 3600))
        return _err(f"Mạng này đã tạo {REGISTER_LIMIT} tài khoản trong 24 giờ qua. "
                    f"Hãy thử lại sau khoảng {hours} giờ, hoặc đăng ký bằng mạng khác.", 429)
    # Giữ chỗ trước khi băm mật khẩu, để gửi dồn nhiều yêu cầu cùng lúc cũng không vượt mức
    stamp = time.time()
    if network:
        registrations.setdefault(network, []).append(stamp)
    try:
        token, profile = await asyncio.to_thread(
            accounts.register, data.get("username", ""), data.get("password", "")
        )
    except AccountError as exc:
        if stamp in registrations.get(network, []):
            registrations[network].remove(stamp)  # trùng tên, mật khẩu ngắn...: không tính
        return _err(str(exc))
    return web.json_response({"ok": True, "token": token, "account": _public_account(profile)})


async def api_login(request: web.Request):
    ip = _client_ip(request)
    if _too_many_failures(ip):
        return _err("Đăng nhập sai quá nhiều lần, hãy thử lại sau vài phút.", 429)
    data = await _read_json(request)
    try:
        token, profile = await asyncio.to_thread(
            accounts.login, data.get("username", ""), data.get("password", "")
        )
    except AccountError as exc:
        login_failures.setdefault(ip, []).append(time.time())
        return _err(str(exc), 401)
    login_failures.pop(ip, None)
    return web.json_response({"ok": True, "token": token, "account": _public_account(profile)})


async def api_logout(request: web.Request):
    await asyncio.to_thread(accounts.logout, _bearer(request))
    return web.json_response({"ok": True})


async def _require_user(request: web.Request):
    return await asyncio.to_thread(accounts.user_for_token, _bearer(request))


async def api_me(request: web.Request):
    profile = await _require_user(request)
    if not profile:
        return _err("Phiên đăng nhập đã hết hạn.", 401)
    history = await asyncio.to_thread(accounts.recent_matches, profile["id"], 10)
    return web.json_response({"ok": True, "account": _public_account(profile), "history": history})


def _refresh_live_profile(profile: dict):
    """Cập nhật tên mới cho các kết nối đang dùng tài khoản này."""
    for pid, acc in list(player_accounts.items()):
        if acc["id"] == profile["id"]:
            player_accounts[pid] = profile


async def api_profile(request: web.Request):
    profile = await _require_user(request)
    if not profile:
        return _err("Phiên đăng nhập đã hết hạn.", 401)
    data = await _read_json(request)
    try:
        profile = await asyncio.to_thread(
            accounts.update_profile, profile["id"], data.get("displayName"), data.get("settings")
        )
    except AccountError as exc:
        return _err(str(exc))
    _refresh_live_profile(profile)
    return web.json_response({"ok": True, "account": _public_account(profile)})


async def api_password(request: web.Request):
    profile = await _require_user(request)
    if not profile:
        return _err("Phiên đăng nhập đã hết hạn.", 401)
    data = await _read_json(request)
    token = _bearer(request)
    try:
        await asyncio.to_thread(
            accounts.change_password, profile["id"], data.get("oldPassword", ""), data.get("newPassword", ""), token
        )
    except AccountError as exc:
        return _err(str(exc))
    _kick_other_sessions(profile["id"], token)
    return web.json_response({"ok": True})


async def api_shop_catalog(request: web.Request):
    return web.json_response({"ok": True, "items": SHOP_ITEMS, "cases": SHOP_CASES})


async def api_shop_buy(request: web.Request):
    profile = await _require_user(request)
    if not profile:
        return _err("Phiên đăng nhập đã hết hạn.", 401)
    data = await _read_json(request)
    item_id = str(data.get("itemId", "")).strip()
    try:
        updated = await asyncio.to_thread(accounts.buy_shop_item, profile["id"], item_id, SHOP_BY_ID)
    except AccountError as exc:
        return _err(str(exc))
    _refresh_live_profile(updated)
    return web.json_response({"ok": True, "account": _public_account(updated), "item": SHOP_BY_ID.get(item_id)})


async def api_shop_open_case(request: web.Request):
    profile = await _require_user(request)
    if not profile:
        return _err("Phiên đăng nhập đã hết hạn.", 401)
    data = await _read_json(request)
    case_id = str(data.get("caseId", "")).strip()
    try:
        res = await asyncio.to_thread(
            accounts.open_shop_case, profile["id"], case_id, SHOP_CASE_BY_ID, SHOP_BY_ID
        )
    except AccountError as exc:
        return _err(str(exc))
    _refresh_live_profile(res["profile"])
    return web.json_response({
        "ok": True,
        "account": _public_account(res["profile"]),
        "case": res["case"],
        "wonItem": res["wonItem"],
        "duplicate": res["duplicate"],
        "refund": res["refund"],
    })


async def api_shop_equip(request: web.Request):
    profile = await _require_user(request)
    if not profile:
        return _err("Phiên đăng nhập đã hết hạn.", 401)
    data = await _read_json(request)
    slot = str(data.get("slot", "")).strip()
    item_id = data.get("itemId")
    try:
        updated = await asyncio.to_thread(
            accounts.equip_shop_item, profile["id"], slot, item_id, SHOP_BY_ID, SHOP_SLOTS
        )
    except AccountError as exc:
        return _err(str(exc))
    _refresh_live_profile(updated)
    return web.json_response({"ok": True, "account": _public_account(updated)})


async def api_wallet_leaderboard(request: web.Request):
    top10 = await asyncio.to_thread(accounts.top_wallet_leaderboard, 10)
    return web.json_response({"ok": True, "leaderboard": top10})


def create_app() -> web.Application:
    app = web.Application(middlewares=[static_middleware])
    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)
    app.router.add_get("/", index_handler)
    app.router.add_get("/ws", ws_handler)
    app.router.add_post("/api/register", api_register)
    app.router.add_post("/api/login", api_login)
    app.router.add_post("/api/logout", api_logout)
    app.router.add_get("/api/me", api_me)
    app.router.add_post("/api/profile", api_profile)
    app.router.add_post("/api/password", api_password)
    app.router.add_get("/api/shop/catalog", api_shop_catalog)
    app.router.add_post("/api/shop/buy", api_shop_buy)
    app.router.add_post("/api/shop/open-case", api_shop_open_case)
    app.router.add_post("/api/shop/equip", api_shop_equip)
    app.router.add_get("/api/leaderboard/wallet", api_wallet_leaderboard)
    app.router.add_static("/shared/", SHARED_DIR)
    app.router.add_static("/", PUBLIC_DIR)
    return app


def _get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8080))
    lan_ip = _get_lan_ip()
    tick_rate = load_config()["map"].get("tickRate", 60)
    print(f"UB-2AM Server (tick {tick_rate}Hz, snapshot {SNAPSHOT_HZ}Hz) running at:")
    print(f"  Local: http://localhost:{port}")
    print(f"  LAN:   http://{lan_ip}:{port}")
    web.run_app(create_app(), host="0.0.0.0", port=port, print=None)
