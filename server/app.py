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

PUBLIC_DIR = ROOT / "public"
SHARED_DIR = ROOT / "shared"

room_manager = RoomManager()
clients = {}  # player_id -> web.WebSocketResponse


async def send_json(ws: web.WebSocketResponse, payload: dict):
    try:
        if not ws.closed:
            await ws.send_str(json.dumps(payload, separators=(",", ":")))
    except Exception:
        pass


async def broadcast_room(room):
    data = {"type": "room_state", "room": room.to_dict()}
    for pid in list(room.players.keys()):
        ws = clients.get(pid)
        if ws:
            await send_json(ws, data)


async def ws_handler(request: web.Request):
    ws = web.WebSocketResponse()
    await ws.prepare(request)
    player_id = str(uuid.uuid4())[:8]
    clients[player_id] = ws
    await send_json(ws, {"type": "welcome", "playerId": player_id})

    try:
        async for msg in ws:
            if msg.type != WSMsgType.TEXT:
                continue
            try:
                data = json.loads(msg.data)
            except json.JSONDecodeError:
                continue

            mtype = data.get("type")
            if mtype == "create_room":
                room = room_manager.create_room(player_id, data.get("name", "Player"))
                await broadcast_room(room)
            elif mtype == "join_room":
                ok, err = room_manager.join_room(
                    data.get("code", ""), player_id, data.get("name", "Player")
                )
                if not ok:
                    await send_json(ws, {"type": "error", "message": err})
                else:
                    room = room_manager.get_room_by_player(player_id)
                    if room:
                        await broadcast_room(room)
            elif mtype == "switch_team":
                room = room_manager.get_room_by_player(player_id)
                if room:
                    ok, err = room_manager.switch_team(room.code, player_id, data.get("team", ""))
                    if not ok:
                        await send_json(ws, {"type": "error", "message": err})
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
                    await broadcast_room(room)
            elif mtype == "back_to_lobby":
                room = room_manager.get_room_by_player(player_id)
                if room and room.host_id == player_id:
                    room.engine = None
                    room.state = "lobby"
                    for p in room.players.values():
                        p.ready = False
                    await broadcast_room(room)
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
                            cws = clients.get(pid)
                            if cws:
                                await send_json(cws, payload)
    finally:
        clients.pop(player_id, None)
        room = room_manager.leave_room(player_id)
        if room:
            await broadcast_room(room)

    return ws


async def game_loop():
    cfg = load_config()
    tick_rate = cfg["map"].get("tickRate", 60)
    dt = 1.0 / tick_rate
    next_tick = time.perf_counter()

    while True:
        now = time.perf_counter()
        if now < next_tick:
            await asyncio.sleep(next_tick - now)
        next_tick += dt
        if time.perf_counter() - next_tick > 0.2:
            next_tick = time.perf_counter() + dt

        for room in list(room_manager.rooms.values()):
            try:
                if room.state == "playing" and room.engine:
                    room.engine.step(dt)
                    snap_blue = room.engine.get_snapshot_for_team("blue")
                    snap_red = room.engine.get_snapshot_for_team("red")
                    for pid, slot in list(room.players.items()):
                        ws = clients.get(pid)
                        if ws and not ws.closed:
                            snap = snap_blue if slot.team == "blue" else snap_red
                            await send_json(ws, {"type": "state", "state": snap})
            except Exception as exc:
                print(f"[game_loop error] {exc}", flush=True)


async def on_startup(app: web.Application):
    app["game_loop_task"] = asyncio.create_task(game_loop())


async def on_cleanup(app: web.Application):
    app["game_loop_task"].cancel()


async def index_handler(request: web.Request):
    return web.FileResponse(PUBLIC_DIR / "index.html")


def create_app() -> web.Application:
    app = web.Application()
    app.on_startup.append(on_startup)
    app.on_cleanup.append(on_cleanup)
    app.router.add_get("/", index_handler)
    app.router.add_get("/ws", ws_handler)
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
    print(f"UB-2AM Server (60Hz) running at:")
    print(f"  Local: http://localhost:{port}")
    print(f"  LAN:   http://{lan_ip}:{port}")
    web.run_app(create_app(), host="0.0.0.0", port=port, print=None)
