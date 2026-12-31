"""Phòng bóng rổ online: ghép đội và chuyển tin. Trận chạy trên máy chủ phòng (js/net.js), server không biết luật.

the-thao/may_chu.py gọi setup(app). Mỗi phòng tối đa 2 người (1 vs 1) hoặc 6 người (3 vs 3), chỗ trống do máy đánh.
"""
import asyncio
import json
import secrets
import time

from aiohttp import WSMsgType, web

LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
KEEP_SEAT, MAX_ROOMS = 45, 100
rooms = {}


class Seat:
    def __init__(self, ident, name, look, team, ws):
        self.id, self.name, self.look, self.team, self.ws = ident, name, look, team, ws
        self.token, self.left_at = secrets.token_urlsafe(16), 0.0


class Room:
    def __init__(self, code, size, target, level):
        self.code, self.size, self.target, self.level = code, size, target, level
        self.seats, self.playing, self.next_id = [], False, 0


def clean_look(value):
    """Chỉ cho qua số áo và các mục quần áo dạng chữ ngắn hoặc bật tắt; máy khách còn lọc lại theo danh mục."""
    if not isinstance(value, dict):
        return None
    src = value.get("outfit")
    outfit = {k: v for k, v in list(src.items())[:20] if isinstance(k, str) and len(k) <= 16
              and (isinstance(v, bool) or isinstance(v, str) and len(v) <= 24)} if isinstance(src, dict) else {}
    return {"number": str(value.get("number") or "2")[:2], "outfit": outfit}


def pick(value, allowed, default):
    return value if isinstance(value, int) and not isinstance(value, bool) and value in allowed else default


async def send(ws, data):
    if ws is None or ws.closed:
        return
    try:
        await asyncio.wait_for(ws.send_str(data if isinstance(data, str) else json.dumps(data)), 4)
    except (ConnectionError, RuntimeError, asyncio.TimeoutError):
        pass


async def tell(app, room, kind="room", to=None):
    link = app["share_link"]().get("link", "") if "share_link" in app else ""
    host = room.seats[0]
    seats = [{"id": s.id, "name": s.name, "look": s.look, "team": s.team, "on": s.ws is not None} for s in room.seats]
    for s in [to] if to else list(room.seats):
        await send(s.ws, {"t": kind, "code": room.code, "token": s.token, "me": s.id, "host": s is host, "hostId": host.id, "link": link,
                          "size": room.size, "target": room.target, "level": room.level, "playing": room.playing, "seats": seats})


async def close(room, text, skip=None):
    rooms.pop(room.code, None)
    for s in room.seats:
        if s is not skip:
            await send(s.ws, {"t": "gone", "text": text})


async def handler(request):
    app, ws = request.app, web.WebSocketResponse(heartbeat=10, max_msg_size=32768, compress=False)
    await ws.prepare(request)
    room = seat = None
    left = False
    try:
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                continue
            if seat and seat.ws is not ws:
                break
            if room and seat is room.seats[0] and msg.data.startswith('{"t":"s"'):   # hình thế trận: chuyển thẳng cho cả phòng
                await asyncio.gather(*(send(s.ws, msg.data) for s in room.seats[1:]))
                continue
            try:
                d = json.loads(msg.data)
                kind = d.get("t")
            except (ValueError, AttributeError):
                continue
            if kind == "ping":
                await send(ws, {"t": "pong", "at": d.get("at")})
            elif kind == "i" and seat:
                if seat is not room.seats[0] and isinstance(d.get("d"), dict):
                    await send(room.seats[0].ws, {"t": "i", "from": seat.id, "d": d["d"]})
            elif kind in ("create", "join") and not seat:
                name = " ".join(str(d.get("name") or "").split())[:12] or "Bạn"
                if kind == "create":
                    if len(rooms) >= MAX_ROOMS:
                        await send(ws, {"t": "error", "text": "Server đang quá nhiều phòng, thử lại sau."})
                        continue
                    code = next(c for c in iter(lambda: "".join(secrets.choice(LETTERS) for _ in range(5)), None) if c not in rooms)
                    room = rooms[code] = Room(code, pick(d.get("size"), (1, 3), 1), pick(d.get("target"), (7, 11, 21), 11), pick(d.get("level"), (0, 1, 2), 1))
                else:
                    found = rooms.get(str(d.get("code") or "").strip().upper())
                    text = ("Không có phòng này. Kiểm tra lại mã, hoặc nhờ bạn tạo phòng mới." if not found else
                            "Phòng này đã đủ người." if len(found.seats) >= found.size * 2 else
                            "Phòng đang chơi. Đợi trận này xong rồi vào lại." if found.playing else None)
                    if text:
                        await send(ws, {"t": "error", "text": text})
                        continue
                    room = found
                teams = [sum(s.team == t for s in room.seats) for t in (0, 1)]
                names = {s.name for s in room.seats}
                while name in names:
                    name = f"{name[:9]} {secrets.randbelow(90) + 10}"
                seat = Seat(room.next_id, name, clean_look(d.get("look")), 0 if teams[0] <= teams[1] else 1, ws)
                room.next_id += 1
                room.seats.append(seat)
                await tell(app, room)
            elif kind == "resume" and not seat:
                found = rooms.get(str(d.get("code") or ""))
                mine = next((s for s in found.seats if secrets.compare_digest(s.token.encode(), str(d.get("token") or "").encode())), None) if found else None
                if not mine:
                    await send(ws, {"t": "gone", "text": "Phòng đã đóng."})
                    continue
                room, seat = found, mine
                old, seat.ws = seat.ws, ws
                if old and not old.closed:
                    asyncio.ensure_future(old.close())
                await tell(app, room)
            elif kind == "team" and seat and not room.playing:
                team = pick(d.get("team"), (0, 1), seat.team)
                if team != seat.team and sum(s.team == team for s in room.seats) < room.size:
                    seat.team = team
                    await tell(app, room)
            elif kind in ("start", "lobby") and seat and seat is room.seats[0]:
                gone = [s for s in room.seats if s.ws is None]
                room.seats = [s for s in room.seats if s not in gone]
                room.playing = kind == "start"
                await tell(app, room, "start" if room.playing else "room")
            elif kind == "leave" and seat:
                left = True
                break
    finally:
        if seat and seat.ws is ws:
            seat.ws, seat.left_at = None, time.monotonic()
            if room.code in rooms:
                if left and seat is room.seats[0]:
                    await close(room, "Chủ phòng đã đóng phòng.", skip=seat)
                else:
                    if not room.playing and seat is not room.seats[0]:
                        room.seats.remove(seat)
                    await tell(app, room)
        if not ws.closed:
            await ws.close()
    return ws


async def sweep(app):
    async def loop():
        while True:
            await asyncio.sleep(2)
            now = time.monotonic()
            for room in list(rooms.values()):
                if room.seats[0].ws is None and now - room.seats[0].left_at > KEEP_SEAT:
                    await close(room, "Chủ phòng mất kết nối, phòng đã đóng.")
    task = asyncio.create_task(loop())
    yield
    task.cancel()


def setup(app):
    app.router.add_get("/ws/bong-ro", handler)
    app.cleanup_ctx.append(sweep)
