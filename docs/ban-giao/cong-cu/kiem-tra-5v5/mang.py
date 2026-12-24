"""Kiểm tra 5v5 qua mạng: bật server thật với DB tạm, cho 10 kết nối WebSocket chơi ARAM và VALORANT.

    python docs/ban-giao/cong-cu/kiem-tra-5v5/mang.py                    # hai trận cùng lúc, 20 người, hơn 1 phút
    python docs/ban-giao/cong-cu/kiem-tra-5v5/mang.py --che-do aram      # chỉ một chế độ (aram | valorant)
    ... --giay 120       # đánh ARAM bao nhiêu giây (mặc định 60)
    ... --gio-that       # giữ giờ mua đồ, giờ bom thật của VALORANT (lâu khoảng 6 phút)

Kiểm tra luật phòng, nhịp gửi, rớt mạng rồi vào lại, lưu kết quả. Không thay cho người thật: không đo hình,
FPS hay cảm giác chơi.
"""
import argparse
import asyncio
import json
import math
import os
import random
import socket
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import aiohttp

ROOT = Path(__file__).resolve().parents[4]
HEROES = list(json.loads((ROOT / "shared/game_config.json").read_text(encoding="utf-8"))["heroes"])
with socket.socket() as _s:  # cổng trống bất kỳ, để chạy nhiều lần song song được
    _s.bind(("127.0.0.1", 0))
    PORT = _s.getsockname()[1]
BASE = f"http://127.0.0.1:{PORT}"
# Mặc định rút ngắn các quãng chờ của VALORANT; luật và thứ tự hiệp giữ nguyên
SHORT = {"BUY_TIME": 2.0, "BOMB_TIME": 9.0, "END_TIME": 1.0, "GAMEOVER_TIME": 3.0}
SERVER = """
import sys
sys.path.insert(0, sys.argv[1])
from aiohttp import web
from server import app, fps_match
for k, v in %r.items():
    setattr(fps_match, k, v)
web.run_app(app.create_app(), host="127.0.0.1", port=int(sys.argv[2]), print=None)
"""
FAILED = []


def check(name, cond, info=""):
    print(("OK   " if cond else "SAI  ") + name + (f"  [{info}]" if info != "" else ""), flush=True)
    if not cond:
        FAILED.append(name)


async def until(cond, timeout, what):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if cond():
            return
        await asyncio.sleep(0.02)
    raise TimeoutError(f"chờ quá {timeout}s: {what}")


class Client:
    def __init__(self, http, name):
        self.http, self.name = http, name
        self.auth = self.token = self.id = self.ws = self.reader = None
        self.room = self.state = self.fps_room = self.fps = None
        self.errors, self.events, self.gaps, self.sizes = [], [], [], []
        self.last = None
        self.resumed = False
        self.bad = set()

    async def register(self):
        async with self.http.post(BASE + "/api/register", json={"username": self.name.lower(), "password": "secret123"}) as r:
            data = await r.json()
        assert data["ok"], data
        self.auth = data["token"]
        async with self.http.post(BASE + "/api/profile", json={"displayName": self.name}, headers=self.headers()) as r:
            assert (await r.json())["ok"]

    def headers(self):
        return {"Authorization": f"Bearer {self.auth}"}

    async def connect(self):
        url = f"{BASE}/ws?auth={self.auth}&token={self.token or ''}"
        self.ws = await self.http.ws_connect(url, compress=15, max_msg_size=0)
        self.last = None
        hello = {}
        while hello.get("type") != "welcome":  # vào lại giữa trận thì trạng thái trận có thể tới trước welcome
            hello = json.loads((await self.ws.receive()).data)
        self.id, self.token, self.resumed = hello["playerId"], hello["token"], hello["resumed"]
        self.reader = asyncio.create_task(self._read())

    async def drop(self):
        self.reader.cancel()
        await self.ws.close()

    async def send(self, mtype, **data):
        await self.ws.send_str(json.dumps({"type": mtype, **data}))

    async def _read(self):
        async for msg in self.ws:
            if msg.type != aiohttp.WSMsgType.TEXT:
                continue
            d = json.loads(msg.data)
            t = d["type"]
            if t in ("state", "fps_state"):
                now = time.perf_counter()
                if self.last:
                    self.gaps.append(now - self.last)
                self.last = now
                self.sizes.append(len(msg.data))
                if t == "state":
                    self.state = d["state"]
                    self._inspect(self.state)
                else:
                    self.fps = d
            elif t == "room_state":
                self.room = d["room"]
            elif t == "fps_room":
                self.fps_room = d["room"]
            elif t == "fps_events":
                self.events += d["events"]
            elif t in ("error", "fps_error"):
                self.errors.append(d["message"])

    def _inspect(self, s):
        for h in s["heroes"]:
            if not (0 <= h["hp"] <= h["maxHp"] + 0.1 and math.isfinite(h["x"]) and math.isfinite(h["y"])):
                self.bad.add(f"{h['heroId']}: máu/vị trí lạ")
            if h["alive"] and h["prisonId"] is None and not (0 <= h["x"] <= 3600 and 0 <= h["y"] <= 2800):
                self.bad.add(f"{h['heroId']}: ra ngoài map")
        if s["heroes"] and len(s["heroes"]) > 10:
            self.bad.add("quá 10 tướng")

    def me(self):
        return next((h for h in self.state["heroes"] if h["id"] == self.id), None) if self.state else None


def report_rate(cs, want_hz, seconds):
    gaps = [g for c in cs for g in c.gaps]
    hz = statistics.mean(len(c.gaps) for c in cs) / seconds
    p99 = statistics.quantiles(gaps, n=100)[98] * 1000
    raw = statistics.mean(len(c.sizes) and sum(c.sizes) for c in cs) / seconds / 1024
    check("Nhịp gửi trạng thái đủ", hz > want_hz * 0.9,
          f"{hz:.0f}/{want_hz} lần/giây, 99% cách nhau dưới {p99:.0f} ms, lâu nhất {max(gaps) * 1000:.0f} ms, "
          f"{raw:.0f} KB/giây mỗi người trước khi nén")


# ---------------------------------------------------------------- ARAM
async def aram_bot(c, stop, used):
    rng = random.Random(c.id)
    while not stop.is_set():
        await asyncio.sleep(1 / 30)
        me = c.me()
        if not me or c.ws.closed:
            continue
        if me["skillPoints"]:
            await c.send("upgrade_skill", key=rng.choice("QER"))
        foes = [h for h in c.state["heroes"] if h["team"] != me["team"] and h["alive"]]
        foes += [m for m in c.state["minions"] if m["team"] != me["team"]]
        goal = min(foes, key=lambda h: math.dist((h["x"], h["y"]), (me["x"], me["y"])), default={"x": 1800, "y": 1400})
        dx, dy = goal["x"] - me["x"], goal["y"] - me["y"]
        inp = {"aimAngle": math.atan2(dy, dx), "aimX": goal["x"], "aimY": goal["y"]}
        d = math.hypot(dx, dy)
        if d > 90:
            inp.update(right=dx > 30, left=dx < -30, down=dy > 30, up=dy < -30)
        if d < 450:
            inp["attack"] = True
            if rng.random() < 0.15:
                key = rng.choice("QER")
                inp["skill" + key] = True
        for k in "QER":
            if me["cd" + k] > 0:
                used.add((me["heroId"], k))
        try:
            await c.send("input", input=inp)
        except aiohttp.ClientConnectionResetError:
            pass  # đang giả rớt mạng


async def aram(cs, extra, seconds):
    host = cs[0]
    await host.send("create_room")
    await until(lambda: host.room, 5, "tạo phòng ARAM")
    code = host.room["code"]
    for c in cs[1:]:
        await c.send("join_room", code=code.lower())
    await until(lambda: len(host.room["players"]) == 10, 5, "đủ 10 người")
    teams = [p["team"] for p in host.room["players"]]
    check("ARAM: phòng 10 người chia đều 5v5", teams.count("blue") == teams.count("red") == 5)
    await extra.send("join_room", code=code)
    await until(lambda: extra.errors, 5, "từ chối người thứ 11")
    check("ARAM: người thứ 11 bị từ chối", "10/10" in extra.errors[-1], extra.errors[-1])
    await cs[1].send("switch_team", team="blue")
    await until(lambda: cs[1].errors, 5, "từ chối đổi sang phe đầy")
    check("ARAM: không đổi được sang phe đã đủ 5", "đủ 5" in cs[1].errors[-1])

    await host.send("goto_select")
    for c, hero in zip(cs, HEROES):  # mỗi tướng một người, đủ 10 tướng
        await c.send("select_hero", heroId=hero)
        await c.send("set_ready", ready=True)
    await until(lambda: all(p["ready"] for p in host.room["players"]), 5, "10 người sẵn sàng")
    await host.send("start_match")
    await until(lambda: all(c.state for c in cs), 5, "vào trận")
    for c in cs:
        c.gaps.clear()
        c.sizes.clear()
    stop, used = asyncio.Event(), set()
    bots = [asyncio.create_task(aram_bot(c, stop, used)) for c in cs]
    t0, g0 = time.perf_counter(), host.state["t"]
    await asyncio.sleep(seconds)
    wall, game = time.perf_counter() - t0, host.state["t"] - g0
    check("ARAM: đồng hồ trận chạy đúng thời gian thực", abs(game / wall - 1) < 0.02, f"{game:.1f}s trong trận / {wall:.1f}s thật")
    report_rate(cs, 60, wall)
    check("ARAM: chỉ số tướng luôn hợp lệ", not any(c.bad for c in cs), "; ".join(set().union(*(c.bad for c in cs))))
    score = {h["heroId"]: f"{h['kills']}/{h['deaths']}/{h['assists']}" for c in cs for h in [c.me()]}
    check("ARAM: có giao tranh", any(c.me()["kills"] for c in cs), json.dumps(score))
    print("     chiêu đã dùng:", " ".join(sorted(f"{h}:{k}" for h, k in used)), flush=True)

    # Rớt mạng giữa trận rồi vào lại
    p = cs[3]
    before = p.id
    await p.drop()
    await until(lambda: not next(x for x in host.room["players"] if x["id"] == before)["online"], 5, "báo rớt mạng")
    await asyncio.sleep(2)
    p.state = None
    await p.connect()
    await until(lambda: p.state, 5, "nhận lại trận")
    check("ARAM: rớt mạng 2 giây vào lại đúng tướng của mình", p.resumed and p.id == before and bool(p.me()))

    await cs[1].send("surrender")
    await until(lambda: host.state["winner"], 5, "đầu hàng")
    check("ARAM: phe đỏ đầu hàng thì phe xanh thắng", host.state["winner"] == "blue")
    stop.set()
    await asyncio.gather(*bots)
    await until(lambda: host.room["state"] == "lobby", 8, "về sảnh")
    saved = []
    for c in cs:
        async with c.http.get(BASE + "/api/me", headers=c.headers()) as r:
            saved.append(len((await r.json())["history"]))
    check("ARAM: kết quả lưu vào đủ 10 tài khoản, mỗi người một trận", saved == [1] * 10, saved)
    for c in cs:
        await c.send("leave_room")


# ---------------------------------------------------------------- VALORANT
async def valorant(cs, extra):
    host = cs[0]
    await host.send("fps_room_create")
    await until(lambda: host.fps_room, 5, "tạo phòng VALORANT")
    code = host.fps_room["code"]
    for c in cs[1:]:
        await c.send("fps_room_join", code=code)
    await until(lambda: len(host.fps_room["members"]) == 10, 5, "đủ 10 người")
    squads = {m["id"]: m["squad"] for m in host.fps_room["members"]}
    check("VALORANT: phòng 10 người chia đều 5v5", sorted(squads.values()) == [1] * 5 + [2] * 5)
    extra.errors.clear()
    await extra.send("fps_room_join", code=code)
    await until(lambda: extra.errors, 5, "từ chối người thứ 11")
    check("VALORANT: người thứ 11 bị từ chối", "10 người" in extra.errors[-1], extra.errors[-1])

    team = {s: [c for c in cs if squads[c.id] == s] for s in (1, 2)}
    await host.send("fps_room_start")
    await until(lambda: host.fps_room["state"] == "select", 5, "chọn nhân vật")
    for s in (1, 2):
        for c, hero in zip(team[s], HEROES):
            await c.send("fps_room_pick", hero=hero)
    await asyncio.sleep(0.3)
    a, b = team[1][:2]
    b.errors.clear()
    await b.send("fps_room_pick", hero=HEROES[0])
    await until(lambda: b.errors, 5, "từ chối trùng nhân vật")
    check("VALORANT: đồng đội không chọn trùng", "Đồng đội" in b.errors[-1])
    for c in cs:
        await c.send("fps_room_lock")
    await until(lambda: all(c.fps for c in cs), 5, "vào trận")
    for c in cs:
        c.gaps.clear()
        c.sizes.clear()
    t0 = time.perf_counter()

    async def move(c, x, z):
        await c.send("fps_input", x=x, y=0, z=z, yaw=0, pitch=0, weapon="ranger")

    async def kill_all(shooters, victims):
        """Cả đội cùng bắn: mỗi người nhắm một địch, có kiểm tra khoảng cách của server."""
        while host.fps["phase"] in ("live", "planted"):
            pos = {p["id"]: p for p in host.fps["players"]}
            alive = [v for v in victims if pos[v.id]["alive"]]
            for i, s in enumerate(shooters):
                if not alive or not pos[s.id]["alive"]:
                    continue
                v, m = pos[alive[i % len(alive)].id], pos[s.id]
                real = math.dist((m["x"], 1.62, m["z"]), (v["x"], 1.1, v["z"]))
                await s.send("fps_shot", weapon="ranger", ends=[[v["x"], 1.1, v["z"]]],
                             hits=[{"target": v["id"], "zone": "body", "dist": real}])
            await asyncio.sleep(0.2)

    reasons, sides, plan = [], {}, ["elim", "defuse", "bomb"]
    while host.fps["phase"] != "gameover":
        rnd = host.fps["round"]
        await until(lambda: host.fps["phase"] == "live", 20, f"bắt đầu hiệp {rnd}")
        atk, dfn = team[host.fps["atkSquad"]], team[3 - host.fps["atkSquad"]]
        sides[rnd] = host.fps["atkSquad"]
        for i, c in enumerate(atk):
            await move(c, 10 + i, 5)
        for i, c in enumerate(dfn):
            await move(c, 10 + i, 15)
        await asyncio.sleep(0.2)
        kind = plan.pop(0) if plan else "elim"
        if kind == "elim":
            win = team[1 if rnd % 2 else 2]  # hai đội thay nhau thắng để đi hết gần đủ số hiệp
            await kill_all(win, team[1] if win is team[2] else team[2])
        else:
            holder = next(c for c in cs if c.id == host.fps["bomb"]["carrier"])
            x, z, _ = host.fps["sites"]["A"]
            await move(holder, x, z)
            await asyncio.sleep(0.5)
            await holder.send("fps_action", act="plant", on=True)
            await until(lambda: host.fps["phase"] == "planted", 7, "đặt bom")
            if kind == "defuse":
                await move(dfn[0], x + 1, z)
                await asyncio.sleep(0.5)
                await dfn[0].send("fps_action", act="defuse", on=True)
            await until(lambda: host.fps["phase"] not in ("live", "planted"), 45, kind)
        await until(lambda: host.fps["phase"] not in ("live", "planted"), 5, "hết hiệp")
        reasons.append(host.fps["winner"]["reason"])
        await until(lambda: host.fps["phase"] == "gameover" or host.fps["round"] > rnd, 10, "sang hiệp mới")
    wall = time.perf_counter() - t0
    score = host.fps["score"]
    check("VALORANT: chơi hết trận, đội thắng đủ 8 hiệp", max(score.values()) == 8, f"{score['1']}-{score['2']}, {wall:.0f}s")
    check("VALORANT: hạ hết, gỡ bom, bom nổ đều kết thúc hiệp đúng", reasons[:3] == ["elim", "defuse", "bomb"], reasons[:3])
    check("VALORANT: đổi phe sau hiệp 7", sides[7] == 1 and sides[8] == 2)
    check("VALORANT: 10 máy thấy cùng tỷ số", all(c.fps["score"] == score for c in cs))
    report_rate(cs, 20, wall)
    await until(lambda: host.fps_room["state"] == "lobby", 15, "về phòng sau trận")
    check("VALORANT: hết trận về phòng, còn đủ 10 người và có bảng kết quả",
          len(host.fps_room["members"]) == 10 and len(host.fps_room["lastResult"]["players"]) == 10)
    saved = []
    for c in cs:
        async with c.http.get(BASE + "/api/me", headers=c.headers()) as r:
            acc = (await r.json())["account"]
            saved.append((acc["fpsStats"]["matches"], acc["fpsStats"]["wins"], acc["stats"]["matches"]))
    check("VALORANT: kết quả lưu vào đủ 10 tài khoản, đúng đội thắng, không lẫn sang ARAM",
          sorted(saved) == [(1, 0, 0)] * 5 + [(1, 1, 0)] * 5, saved)


async def run(args):
    async with aiohttp.ClientSession(connector=aiohttp.TCPConnector(limit=0)) as http:
        async def ready():
            for _ in range(100):
                try:
                    async with http.get(BASE + "/shared/game_config.json") as r:
                        return r.status
                except aiohttp.ClientConnectorError:
                    await asyncio.sleep(0.1)
            raise TimeoutError("server không khởi động")
        await ready()
        cs = [Client(http, f"Nguoi{i}") for i in range(22)]
        await asyncio.gather(*(c.register() for c in cs))
        await asyncio.gather(*(c.connect() for c in cs))
        extra, extra2 = cs.pop(), cs.pop()
        jobs = []
        if args.che_do != "valorant":
            jobs.append(aram(cs[:10], extra, args.giay))
        if args.che_do != "aram":
            jobs.append(valorant(cs[10:], extra2))
        await asyncio.gather(*jobs)
        for c in cs + [extra, extra2]:
            await c.drop()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--giay", type=float, default=60)
    ap.add_argument("--che-do", choices=("cung-luc", "aram", "valorant"), default="cung-luc")
    ap.add_argument("--gio-that", action="store_true")
    args = ap.parse_args()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        log_path = Path(tmp) / "server.log"
        env = {**os.environ, "PORT": str(PORT), "UB2AM_DB": str(Path(tmp) / "t.db"), "PYTHONIOENCODING": "utf-8"}
        with open(log_path, "w", encoding="utf-8") as log:
            srv = subprocess.Popen([sys.executable, "-c", SERVER % ({} if args.gio_that else SHORT), str(ROOT), str(PORT)], env=env, stdout=log, stderr=log)
            t0 = time.time()
            try:
                asyncio.run(run(args))
                stat = Path(f"/proc/{srv.pid}/stat")
                if stat.exists():  # chỉ có trên Linux
                    f = stat.read_text().rsplit(")", 1)[1].split()
                    cpu = (int(f[11]) + int(f[12])) / os.sysconf("SC_CLK_TCK")
                    print(f"     server dùng trung bình {100 * cpu / (time.time() - t0):.0f}% một nhân CPU")
            finally:
                srv.terminate()
                srv.wait()
        errors = [x for x in log_path.read_text(encoding="utf-8").splitlines() if "error" in x.lower() or "lỗi" in x or "Traceback" in x]
        check("Server không ghi lỗi nào", not errors, "; ".join(errors[:5]))
    print("\nĐẠT HẾT" if not FAILED else f"\n{len(FAILED)} MỤC SAI: " + ", ".join(FAILED))
    sys.exit(bool(FAILED))


if __name__ == "__main__":
    main()
