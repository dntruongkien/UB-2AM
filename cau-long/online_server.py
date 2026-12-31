"""Phòng chơi cầu lông online: gửi file game và chuyển tin giữa hai người trong phòng.

Luật chơi chạy ở trình duyệt hai bên (js/sim.js, js/net.js). Server chỉ ghép cặp, giữ chỗ khi rớt mạng
và chuyển tin, nên không cần biết gì về cầu lông.
"""
import asyncio
import json
import os
import secrets
import socket
import sys
import time
from pathlib import Path

from aiohttp import WSMsgType, web

from ranking import Accounts

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT", 8091))
LINK_FILE = os.environ.get("CAU_LONG_LINK_FILE")   # mo_online.py ghi link Cloudflare vào đây
LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"        # bỏ các chữ dễ nhìn nhầm
KEEP_SEAT = float(os.environ.get("KEEP_SEAT", 60))  # giây giữ chỗ khi rớt mạng
MAX_ROOMS = 200
FOLDERS = ("js", "css", "fonts", "vendor")
RULES = ("nhanh", "bwf15", "bwf21")
TYPES = {".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2"}

rooms = {}
accounts = None                                     # tài khoản và Elo (ranking.py), mở trong main()


class Seat:
    def __init__(self, name, look=None):
        self.name = name
        self.user = None                            # id tài khoản, None là khách
        self.look = look
        self.token = secrets.token_urlsafe(16)
        self.ws = None
        self.again = False
        self.left_at = time.monotonic()


class Room:
    def __init__(self, code, rules):
        self.code = code
        self.rules = rules
        self.seats = []
        self.playing = False


def clean_name(value):
    name = " ".join(str(value or "").split())[:12]
    return name or "Bạn"


def clean_look(value):
    """Kiểm tra sơ bộ dữ liệu ngoại hình để chuyển sang máy đối thủ."""
    if not isinstance(value, dict):
        return None
    out = {}
    if isinstance(value.get("number"), (str, int)):
        out["number"] = str(value["number"])[:2]
    for group in ("outfit", "racket"):
        src = value.get(group)
        if isinstance(src, dict):
            clean = {}
            for k, v in list(src.items())[:12]:
                if isinstance(k, str) and len(k) <= 16:
                    if isinstance(v, bool):
                        clean[k] = v
                    elif isinstance(v, str) and len(v) <= 24:
                        clean[k] = v
            out[group] = clean
    return out or None


def share_link():
    """Link gửi bạn bè: link Cloudflare nếu có, không thì địa chỉ trong mạng Wi-Fi."""
    if LINK_FILE:
        try:
            link = Path(LINK_FILE).read_text(encoding="ascii").strip()
            if link:
                return {"link": link, "wifi": False}
        except OSError:
            pass
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))            # UDP: chỉ hỏi hệ điều hành dùng card mạng nào, không gửi gì
            return {"link": f"http://{s.getsockname()[0]}:{PORT}", "wifi": True}
        except OSError:
            return {"link": f"http://localhost:{PORT}", "wifi": True}


async def send(ws, data):
    if ws is None or ws.closed:
        return
    try:
        await asyncio.wait_for(ws.send_str(data if isinstance(data, str) else json.dumps(data)), 5)
    except (ConnectionError, RuntimeError, asyncio.TimeoutError):
        pass


async def start(room):
    acc = await accounts.begin(room)
    room.playing = True
    first = secrets.randbelow(2)
    for i, seat in enumerate(room.seats):
        seat.again = False
        await send(seat.ws, {"t": "start", "me": i, "first": first, "rules": room.rules,
                             "names": [s.name for s in room.seats],
                             "looks": [s.look for s in room.seats], "acc": acc})


async def ws_handler(request):
    # compress=False: tin trong trận rất nhỏ, nén chỉ thêm trễ và tốn CPU.
    ws = web.WebSocketResponse(heartbeat=10, max_msg_size=8192, compress=False)
    await ws.prepare(request)
    room = seat = None

    async def fail(text):
        await send(ws, {"t": "error", "text": text})

    try:
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                continue
            # Đường tắt cho tin trong trận (~30 tin/giây): chuyển thẳng, không cần giải mã JSON.
            if seat and msg.data.startswith('{"t":"g"'):
                other = next((s for s in room.seats if s is not seat), None)
                if other and seat.ws is ws:
                    await send(other.ws, msg.data)
                continue
            try:
                d = json.loads(msg.data)
                kind = d.get("t")
            except (ValueError, AttributeError):
                continue
            # Hỏi trước, vì trong lúc chờ có thể có người khác vào phòng
            user = await accounts.who(d.get("auth")) if kind in ("create", "join") and not seat else None
            if kind == "ping":
                await send(ws, {"t": "pong"})
            elif kind == "g" and seat:
                other = next((s for s in room.seats if s is not seat), None)
                if other and seat.ws is ws:
                    await send(other.ws, msg.data)
            elif kind == "create" and not seat:
                if len(rooms) >= MAX_ROOMS:
                    await fail("Server đang quá nhiều phòng, thử lại sau.")
                    continue
                code = next(c for c in iter(lambda: "".join(secrets.choice(LETTERS) for _ in range(5)), None) if c not in rooms)
                room = rooms[code] = Room(code, d.get("rules") if d.get("rules") in RULES else "nhanh")
                seat = Seat(clean_name(d.get("name")), clean_look(d.get("look")))
                seat.ws, seat.user = ws, user
                room.seats.append(seat)
                await send(ws, {"t": "room", "code": code, "token": seat.token, **share_link()})
            elif kind == "link" and seat:
                await send(ws, {"t": "link", **share_link()})
            elif kind == "join" and not seat:
                found = rooms.get(str(d.get("code") or "").strip().upper())
                if not found:
                    await fail("Không có phòng này. Kiểm tra lại mã, hoặc nhờ bạn tạo phòng mới.")
                elif len(found.seats) >= 2:
                    await fail("Phòng này đã đủ hai người.")
                else:
                    room, seat = found, Seat(clean_name(d.get("name")), clean_look(d.get("look")))
                    seat.ws, seat.user = ws, user
                    if room.seats[0].name == seat.name:
                        seat.name = seat.name[:10] + " 2"
                    room.seats.append(seat)
                    await send(ws, {"t": "room", "code": room.code, "token": seat.token})
                    await start(room)
            elif kind == "resume" and not seat:
                found = rooms.get(str(d.get("code") or ""))
                mine = next((s for s in found.seats if secrets.compare_digest(s.token, str(d.get("token") or ""))), None) if found else None
                if not mine:
                    await send(ws, {"t": "gone", "text": "Phòng đã đóng."})
                    continue
                room, seat = found, mine
                old, seat.ws = seat.ws, ws
                if old and not old.closed:
                    asyncio.ensure_future(old.close())
                i = room.seats.index(seat)
                other = room.seats[1 - i] if len(room.seats) > 1 else None
                online = bool(other and other.ws and not other.ws.closed)
                await send(ws, {"t": "resumed", "me": i, "playing": room.playing, "peer": online, "rules": room.rules,
                                "names": [s.name for s in room.seats], "looks": [s.look for s in room.seats],
                                "code": room.code, "acc": accounts.info(room), **share_link()})
                if online:
                    await send(other.ws, {"t": "back"})
            elif kind == "score" and seat:
                accounts.on_score(room, d)
            elif kind == "result" and seat:
                await accounts.on_result(room, seat, d)
            elif kind == "again" and seat:
                seat.again = True
                other = next((s for s in room.seats if s is not seat), None)
                if other and other.again and other.ws and not other.ws.closed:
                    await start(room)
                elif other:
                    await send(other.ws, {"t": "again"})
            elif kind == "leave" and seat:
                break
    finally:
        if seat and seat.ws is ws:
            seat.ws = None
            seat.left_at = time.monotonic()
            other = next((s for s in room.seats if s is not seat), None)
            if "kind" in locals() and kind == "leave":
                rooms.pop(room.code, None)
                await accounts.on_leave(room, seat)
                if other:
                    await send(other.ws, {"t": "gone", "text": f"{seat.name} đã rời phòng."})
            elif other:
                await send(other.ws, {"t": "drop", "keep": KEEP_SEAT})
        if not ws.closed:
            await ws.close()
    return ws


async def sweep(app):
    """Hết thời gian giữ chỗ thì đóng phòng."""
    async def loop():
        while True:
            await asyncio.sleep(1)
            now = time.monotonic()
            for room in list(rooms.values()):
                if any(s.ws is None and now - s.left_at > KEEP_SEAT for s in room.seats):
                    rooms.pop(room.code, None)
                    for s in room.seats:
                        if s.ws is None:
                            await accounts.on_leave(room, s, dropped=True)
                    for s in room.seats:
                        await send(s.ws, {"t": "gone", "text": "Bạn kia không quay lại, phòng đã đóng."})
    task = asyncio.create_task(loop())
    yield
    task.cancel()


async def index(request):
    return web.FileResponse(ROOT / "index.html", headers={"Cache-Control": "no-cache"})


async def static(request):
    folder, name = request.match_info["folder"], request.match_info["name"]
    path = (ROOT / folder / name).resolve()
    if folder not in FOLDERS or path.parent != ROOT / folder or not path.is_file():
        raise web.HTTPNotFound()
    headers = {"Cache-Control": "no-cache"}
    if path.suffix in TYPES:
        headers["Content-Type"] = TYPES[path.suffix]
    return web.FileResponse(path, headers=headers)


def make_app():
    global accounts
    accounts = Accounts(send=send)
    accounts.store.backup()
    app = web.Application(client_max_size=64 * 1024)
    app.cleanup_ctx.append(sweep)
    accounts.routes(app)
    app.router.add_get("/", index)
    app.router.add_get("/ws", ws_handler)
    app.router.add_get("/{folder}/{name}", static)
    return app


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")   # cửa sổ không nhận chữ Việt thì cũng đừng chết server
    app = make_app()
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.winmm.timeBeginPeriod(1)
    print(f"Server cầu lông online: http://localhost:{PORT}", flush=True)
    web.run_app(app, host="0.0.0.0", port=PORT, print=None)


if __name__ == "__main__":
    main()
