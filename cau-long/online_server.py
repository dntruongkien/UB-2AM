"""Phòng chơi cầu lông online: gửi file game và chuyển tin giữa những người trong phòng.

Luật chơi chạy ở trình duyệt từng người (js/sim.js, js/net.js). Server ghép phòng, giữ chỗ khi rớt mạng, chuyển tin
và chốt thứ tự: mỗi lần chạm cầu và mỗi điểm chỉ tính tin tới trước, để cả phòng luôn thấy cùng một kết quả.

Chỗ đánh số 0..3, đội = số chỗ % 2. Đánh đơn dùng chỗ 0 và 1. Đánh đôi thiếu người thì máy đánh thay.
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
LEVELS = ("de", "vua", "kho")
TYPES = {".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2"}

rooms = {}
accounts = None                                     # tài khoản và Elo (ranking.py), mở trong main()


class Seat:
    def __init__(self, name, look=None):
        self.name = name
        self.user = None                            # id tài khoản, None là khách
        self.look = look
        self.slot = 0
        self.token = secrets.token_urlsafe(16)
        self.ws = None
        self.again = False
        self.left_at = time.monotonic()

    @property
    def team(self):
        return self.slot % 2

    @property
    def live(self):
        return self.ws is not None and not self.ws.closed


class Room:
    def __init__(self, code, rules, doubles=False, level="vua"):
        self.code = code
        self.rules = rules
        self.doubles = doubles
        self.level = level            # độ khó của những chỗ do máy đánh
        self.size = 4 if doubles else 2
        self.seats = []               # chỉ người thật, theo thứ tự vào phòng; người đầu tiên là chủ phòng
        self.playing = False
        self.names = []
        self.looks = []
        self.owners = []              # owners[i]: số chỗ của người có máy đang điều khiển chỗ i
        self.reset_rally(0)

    # ---------- Chỗ ngồi ----------
    def at(self, slot):
        return next((s for s in self.seats if s.slot == slot), None)

    def free_slot(self):
        return next((i for i in range(self.size) if not self.at(i)), None)

    def assign_owners(self):
        """Chỗ của người thật do máy người đó quyết, chỗ do máy đánh thì máy chủ phòng quyết."""
        host = next((s for s in self.seats if s.live), self.seats[0])
        self.owners = [i if self.at(i) else host.slot for i in range(self.size)]
        bots = iter("ABC")
        self.names = [self.at(i).name if self.at(i) else f"Máy {next(bots)}" for i in range(self.size)]
        self.looks = [self.at(i).look if self.at(i) else None for i in range(self.size)]

    # ---------- Trọng tài ----------
    def reset_rally(self, epoch):
        self.epoch = epoch
        self.last = (0, None)         # (lần chạm cầu thứ mấy, ai chạm)
        self.votes = {}

    def judge(self, seat, d):
        """Tin chạm cầu ("hit") hoặc cầu chạm đất ("pt"). Trả về "ok" (gửi người khác), "all" (gửi cả phòng) hoặc None."""
        k, e, v = d.get("k"), d.get("e"), d.get("d")
        if not self.playing or e != self.epoch or not isinstance(v, dict):
            return None
        n, hitter = self.last
        if k == "hit":
            i = v.get("i")
            if i not in range(self.size) or self.owners[i] != seat.slot or v.get("n") != n + 1 or v.get("prev") != hitter:
                return None
            self.last, self.votes = (n + 1, i), {}
            return "ok"
        if n == 0 or v.get("rally") != n or v.get("h") != hitter or v.get("w") not in (0, 1):
            return None
        side = 0 if isinstance(v.get("z"), (int, float)) and v["z"] >= 0 else 1
        judges = {self.owners[i] for i in range(self.size) if i % 2 == side}
        if seat.slot not in judges:
            return None
        self.votes[seat.slot] = v
        if judges - self.votes.keys():
            return None               # còn chờ máy của đồng đội báo cũng không đỡ được
        self.last, self.votes = (0, None), {}
        self.on_point(v)
        return "all" if len(judges) > 1 else "ok"

    def on_point(self, d):
        """Một điểm vừa được chốt. d["w"]: đội ăn điểm."""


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


async def tell(room, data, skip=None):
    """Gửi cho cả phòng, mỗi người một luồng để một máy nghẽn không giữ chân người khác."""
    data = data if isinstance(data, str) else json.dumps(data)
    await asyncio.gather(*(send(s.ws, data) for s in list(room.seats) if s is not skip))


async def lobby(room):
    """Phòng chờ 2vs2: ai đang ngồi chỗ nào."""
    names = [room.at(i).name if room.at(i) else None for i in range(room.size)]
    for s in list(room.seats):
        await send(s.ws, {"t": "lobby", "code": room.code, "me": s.slot, "host": s is room.seats[0], "names": names,
                          "rules": room.rules, "level": room.level})


async def start(room):
    room.playing = True               # đặt trước khi chờ, để không ai vào hay đổi chỗ giữa chừng
    room.assign_owners()
    room.reset_rally(0)
    acc = await accounts.begin(room)
    first = secrets.randbelow(2)
    for seat in list(room.seats):
        seat.again = False
        await send(seat.ws, {"t": "start", "me": seat.slot, "first": first, "rules": room.rules,
                             "doubles": room.doubles, "level": room.level, "owners": room.owners,
                             "names": room.names, "looks": room.looks, "acc": acc})


async def carry_on(room, back=None):
    """Đủ mặt thì nhờ một người đang có sẵn trận gửi lại tỉ số cho mọi người rồi đánh tiếp."""
    away = next((s for s in room.seats if not s.live), None)
    if away:
        await tell(room, {"t": "drop", "name": away.name})
        return
    host = next((s for s in room.seats if s is not back), None)
    if host:
        await send(host.ws, {"t": "back"})


async def remove(room, seat, text, dropped=False):
    """Một người đi hẳn. Đánh đơn thì đóng phòng, đánh đôi thì máy vào thay."""
    if seat not in room.seats:
        return
    room.seats.remove(seat)
    await accounts.on_leave(room, seat, dropped=dropped)
    if not room.seats or not room.doubles:
        rooms.pop(room.code, None)
        await tell(room, {"t": "gone", "text": text})
        return
    if not room.playing:
        await lobby(room)
        return
    room.assign_owners()
    await tell(room, {"t": "owners", "owners": room.owners, "names": room.names, "looks": room.looks, "left": seat.name})
    await carry_on(room)
    if all(s.again for s in room.seats):
        await start(room)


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
            # Đường tắt cho tin trong trận (~30 tin/giây): chuyển thẳng, chỉ giải mã tin cần chốt thứ tự.
            if seat and msg.data.startswith('{"t":"g"'):
                if seat.ws is not ws:
                    continue
                if not msg.data.startswith(('{"t":"g","k":"hit"', '{"t":"g","k":"pt"', '{"t":"g","k":"sync"')):
                    await tell(room, msg.data, skip=seat)
                    continue
                try:
                    d = json.loads(msg.data)
                    verdict = "ok"
                    if d["k"] == "sync":
                        room.reset_rally(int(d["e"]))
                    else:
                        verdict = room.judge(seat, d)
                except (ValueError, KeyError, TypeError):
                    continue
                if verdict:
                    await tell(room, msg.data, skip=seat if verdict == "ok" else None)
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
            elif kind == "create" and not seat:
                if len(rooms) >= MAX_ROOMS:
                    await fail("Server đang quá nhiều phòng, thử lại sau.")
                    continue
                code = next(c for c in iter(lambda: "".join(secrets.choice(LETTERS) for _ in range(5)), None) if c not in rooms)
                room = rooms[code] = Room(
                    code, d.get("rules") if d.get("rules") in RULES else "nhanh",
                    d.get("doubles") is True, d.get("level") if d.get("level") in LEVELS else "vua")
                seat = Seat(clean_name(d.get("name")), clean_look(d.get("look")))
                seat.ws, seat.user = ws, user
                room.seats.append(seat)
                await send(ws, {"t": "room", "code": code, "token": seat.token, "doubles": room.doubles, **share_link()})
                if room.doubles:
                    await lobby(room)
            elif kind == "link" and seat:
                await send(ws, {"t": "link", **share_link()})
            elif kind == "join" and not seat:
                found = rooms.get(str(d.get("code") or "").strip().upper())
                if not found:
                    await fail("Không có phòng này. Kiểm tra lại mã, hoặc nhờ bạn tạo phòng mới.")
                elif found.doubles and found.playing:
                    await fail("Phòng này đang đấu dở. Đợi hết trận hoặc nhờ bạn tạo phòng mới.")
                elif found.free_slot() is None:
                    await fail("Phòng này đã đủ người.")
                else:
                    room, seat = found, Seat(clean_name(d.get("name")), clean_look(d.get("look")))
                    seat.ws, seat.user = ws, user
                    seat.slot = room.free_slot()
                    taken, base = {s.name for s in room.seats}, seat.name[:10]
                    for k in range(2, 5):
                        if seat.name in taken:
                            seat.name = f"{base} {k}"
                    room.seats.append(seat)
                    await send(ws, {"t": "room", "code": room.code, "token": seat.token, "doubles": room.doubles,
                                    **(share_link() if room.doubles else {})})
                    await (lobby(room) if room.doubles else start(room))
            elif kind == "slot" and seat and room.doubles and not room.playing:
                if d.get("i") in range(room.size) and not room.at(d["i"]):
                    seat.slot = d["i"]
                    await lobby(room)
            elif kind == "begin" and seat and room.doubles and not room.playing and seat is room.seats[0]:
                for s in [s for s in room.seats if not s.live]:
                    room.seats.remove(s)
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
                if room.doubles and not room.playing:
                    await send(ws, {"t": "room", "code": room.code, "token": seat.token, "doubles": True, **share_link()})
                    await lobby(room)
                    continue
                others = [s for s in room.seats if s is not seat]
                away = next((s for s in others if not s.live), None)
                await send(ws, {"t": "resumed", "me": seat.slot, "playing": room.playing, "peer": bool(others) and not away,
                                "away": away.name if away else "", "alone": not others, "rules": room.rules,
                                "doubles": room.doubles, "level": room.level, "owners": room.owners,
                                "names": room.names or [seat.name], "looks": room.looks, "code": room.code, "acc": accounts.info(room), **share_link()})
                if room.playing and not away:
                    await (carry_on(room, seat) if others else send(ws, {"t": "back"}))
            elif kind == "score" and seat:
                accounts.on_score(room, d)
            elif kind == "result" and seat:
                await accounts.on_result(room, seat, d)
            elif kind == "again" and seat:
                seat.again = True
                if all(s.again and s.live for s in room.seats) and (room.doubles or len(room.seats) == 2):
                    await start(room)
                else:
                    await tell(room, {"t": "again", "name": seat.name}, skip=seat)
            elif kind == "leave" and seat:
                break
    finally:
        if seat and seat.ws is ws:
            seat.ws = None
            seat.left_at = time.monotonic()
            if "kind" in locals() and kind == "leave":
                await remove(room, seat, f"{seat.name} đã rời phòng.")
            elif room.playing:
                await tell(room, {"t": "drop", "name": seat.name})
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
                for seat in [s for s in room.seats if s.ws is None and now - s.left_at > KEEP_SEAT]:
                    await remove(room, seat, "Bạn kia không quay lại, phòng đã đóng.", dropped=True)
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
