import asyncio
import json
import os
import socket
import sys
import time
import uuid
from pathlib import Path
from aiohttp import web, WSMsgType

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from server.room_manager import RoomManager
from server.game_engine import GameEngine, load_config
from server.accounts import AccountStore, AccountError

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
login_failures = {}  # ip -> [thời điểm đăng nhập sai gần đây]
LOGIN_FAIL_LIMIT = 8
LOGIN_FAIL_WINDOW = 300.0


async def send_json(conn, payload: dict):
    if conn:
        conn.send(payload)


async def broadcast_room(room):
    data = {"type": "room_state", "room": room.to_dict()}
    for pid in list(room.players.keys()):
        conn = clients.get(pid)
        if conn:
            conn.send(data)


def _forget_player(player_id: str):
    tok = player_tokens.pop(player_id, None)
    if tok:
        sessions.pop(tok, None)
    player_accounts.pop(player_id, None)


def _player_name(player_id: str):
    """Tên trong game của tài khoản. None nếu chưa đăng nhập hoặc chưa đặt tên."""
    acc = player_accounts.get(player_id)
    return (acc.get("displayName") or None) if acc else None


NEED_LOGIN = "Bạn cần đăng nhập và đặt tên trong game trước khi chơi."


def _public_account(profile):
    if not profile:
        return None
    return {k: profile[k] for k in ("id", "username", "displayName", "stats", "heroStats", "settings")}


async def _attach_account(player_id: str, auth_token: str):
    """Gắn tài khoản (theo token đăng nhập) vào người chơi đang kết nối."""
    profile = await asyncio.to_thread(accounts.user_for_token, auth_token) if auth_token else None
    if profile:
        player_accounts[player_id] = profile
        room = room_manager.get_room_by_player(player_id)
        if room and player_id in room.players and profile["displayName"]:
            room.players[player_id].name = profile["displayName"]
            if room.engine and player_id in room.engine.heroes:
                room.engine.heroes[player_id]["name"] = profile["displayName"]
            await broadcast_room(room)
    else:
        player_accounts.pop(player_id, None)
    return profile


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


def _resolve_identity(token: str):
    """Trả về (player_id, token, resumed)."""
    pid = sessions.get(token) if token else None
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
    player_id, token, resumed = _resolve_identity(request.query.get("token", ""))
    conn = Conn(ws)
    clients[player_id] = conn
    profile = await _attach_account(player_id, request.query.get("auth", ""))
    conn.send({
        "type": "welcome", "playerId": player_id, "token": token, "resumed": resumed,
        "account": _public_account(profile),
    })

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
            if mtype == "auth":
                # Đăng nhập / đăng xuất ngay trên kết nối hiện tại
                profile = await _attach_account(player_id, str(data.get("token", "")))
                await send_json(conn, {"type": "account", "account": _public_account(profile)})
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
                    specs = [
                        {"id": p.id, "name": p.name, "team": p.team, "hero_id": p.hero_id}
                        for p in room.players.values()
                    ]
                    room.engine = GameEngine(specs)
                    room.state = "playing"
                    room.results_saved = False
                    await broadcast_room(room)
            elif mtype == "back_to_lobby":
                room = room_manager.get_room_by_player(player_id)
                if room and room.host_id == player_id:
                    room.engine = None
                    room.state = "lobby"
                    for p in room.players.values():
                        p.ready = False
                    await broadcast_room(room)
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
                    text = str(data.get("text", "")).strip()[:120]
                    if text:
                        sender = room.players[player_id]
                        payload = {
                            "type": "chat",
                            "name": sender.name,
                            "team": sender.team,
                            "text": text,
                        }
                        for pid in list(room.players.keys()):
                            await send_json(clients.get(pid), payload)
    finally:
        conn.close()
        if clients.get(player_id) is conn:
            clients.pop(player_id, None)
            room = room_manager.get_room_by_player(player_id)
            if room and player_id in room.players:
                room.players[player_id].online = False
                if room.engine:
                    room.engine.clear_input(player_id)
                grace = GRACE_PLAYING if room.state == "playing" else GRACE_LOBBY
                pending_leave[player_id] = asyncio.create_task(_leave_after(player_id, grace))
                await broadcast_room(room)
            else:
                _forget_player(player_id)

    return ws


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


async def on_startup(app: web.Application):
    _enable_high_res_timer()
    app["game_loop_task"] = asyncio.create_task(game_loop())


async def on_cleanup(app: web.Application):
    app["game_loop_task"].cancel()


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
    # Qua cloudflared: IP thật nằm trong CF-Connecting-IP
    return request.headers.get("CF-Connecting-IP") or request.remote or "?"


def _too_many_failures(ip: str) -> bool:
    now = time.time()
    recent = [t for t in login_failures.get(ip, []) if now - t < LOGIN_FAIL_WINDOW]
    if recent:
        login_failures[ip] = recent
    else:
        login_failures.pop(ip, None)
    return len(recent) >= LOGIN_FAIL_LIMIT


async def api_register(request: web.Request):
    data = await _read_json(request)
    try:
        token, profile = await asyncio.to_thread(
            accounts.register, data.get("username", ""), data.get("password", "")
        )
    except AccountError as exc:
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
    try:
        await asyncio.to_thread(
            accounts.change_password, profile["id"], data.get("oldPassword", ""), data.get("newPassword", "")
        )
    except AccountError as exc:
        return _err(str(exc))
    return web.json_response({"ok": True})


def create_app() -> web.Application:
    app = web.Application()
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
