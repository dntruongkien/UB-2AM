"""Tài khoản người chơi, lưu trận online và Elo của Cầu Lông 2AM.

Dữ liệu nằm trong data/players.db (SQLite, đổi bằng biến môi trường CAU_LONG_DB). Tách hẳn với tài khoản
của UB-2AM. online_server.py chỉ gọi vào class Accounts ở cuối file.

Chạy thẳng file này (hoặc bấm đúp dat-lai-mat-khau.bat) để đặt lại mật khẩu cho người quên.
"""
import asyncio
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
from collections import defaultdict, deque
from pathlib import Path

from aiohttp import web

DB_FILE = Path(os.environ.get("CAU_LONG_DB") or Path(__file__).resolve().parent / "data" / "players.db")
USERNAME = re.compile(r"[A-Za-z0-9_.]{2,20}")
PASSWORD_MIN, PASSWORD_MAX = 6, 128
SESSION_DAYS = 60
SETTINGS_MAX = 8000            # ký tự JSON
BACKUPS = 14                   # mỗi ngày một bản, giữ 14 bản gần nhất

# Số Elo tự chọn
ELO_START = 1000
ELO_FLOOR = 100
K_NEW, K_OLD = 40, 24          # 10 trận đầu Elo đổi nhanh hơn để về đúng trình độ
NEW_MATCHES = 10
REPORT_WAIT = 5                # giây chờ máy còn lại báo kết quả
MODES = ("don", "doi")         # đánh đơn, đánh đôi: mỗi loại một Elo


class AccountError(Exception):
    """Lỗi hiện thẳng cho người chơi."""


def clean_name(value):
    return " ".join(str(value or "").split())[:12]


def hash_password(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=1 << 14, r=8, p=1, dklen=32)


def hash_token(token):
    return hashlib.sha256(str(token).encode()).hexdigest()


def check_password(password):
    if not isinstance(password, str) or not PASSWORD_MIN <= len(password) <= PASSWORD_MAX:
        raise AccountError(f"Mật khẩu cần từ {PASSWORD_MIN} đến {PASSWORD_MAX} ký tự.")


def elo_change(mine, other, won, matches):
    """Elo cộng hoặc trừ. mine, other: Elo của đội (đánh đôi là trung bình hai người)."""
    expected = 1 / (1 + 10 ** ((other - mine) / 400))
    k = K_NEW if matches < NEW_MATCHES else K_OLD
    return max(1, round(k * (1 - expected))) if won else -max(1, round(k * expected))


class Store:
    """Phần đọc ghi SQLite. Hàm nào cũng gọi được từ nhiều luồng."""

    def __init__(self, path=DB_FILE):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.db = sqlite3.connect(self.path, check_same_thread=False, timeout=10)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
                salt BLOB NOT NULL, hash BLOB NOT NULL, created REAL NOT NULL, seen REAL NOT NULL,
                settings TEXT NOT NULL DEFAULT '{}');
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires REAL NOT NULL);
            CREATE TABLE IF NOT EXISTS ratings (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, mode TEXT NOT NULL,
                elo INTEGER NOT NULL, peak INTEGER NOT NULL, matches INTEGER NOT NULL, wins INTEGER NOT NULL,
                PRIMARY KEY (user_id, mode));
            CREATE TABLE IF NOT EXISTS matches (
                id INTEGER PRIMARY KEY, played REAL NOT NULL, mode TEXT NOT NULL, rules TEXT NOT NULL,
                winner INTEGER NOT NULL, score TEXT NOT NULL, games TEXT NOT NULL, forfeit INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS match_players (
                match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
                user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, name TEXT NOT NULL, team INTEGER NOT NULL,
                elo_before INTEGER, elo_after INTEGER,
                winners INTEGER NOT NULL, errors INTEGER NOT NULL, smashes INTEGER NOT NULL,
                top_smash INTEGER NOT NULL, longest INTEGER NOT NULL);
            CREATE INDEX IF NOT EXISTS by_user ON match_players(user_id, match_id);
            CREATE INDEX IF NOT EXISTS by_match ON match_players(match_id);
        """)

    def close(self):
        with self.lock:
            self.db.close()

    def backup(self):
        folder = self.path.parent / "sao-luu"
        folder.mkdir(exist_ok=True)
        target = folder / f"players-{time.strftime('%Y-%m-%d')}.db"
        if not target.exists():
            part = target.with_suffix(".tmp")
            part.unlink(missing_ok=True)
            copy = sqlite3.connect(part)
            try:
                with self.lock:
                    self.db.backup(copy)
            finally:
                copy.close()
            part.replace(target)
        for old in sorted(folder.glob("players-????-??-??.db"))[:-BACKUPS]:
            old.unlink()

    # ---------- tài khoản ----------
    def _session(self, user_id):
        token, now = secrets.token_urlsafe(32), time.time()
        self.db.execute("DELETE FROM sessions WHERE expires < ?", (now,))
        self.db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (hash_token(token), user_id, now + SESSION_DAYS * 86400))
        self.db.execute("UPDATE users SET seen = ? WHERE id = ?", (now, user_id))
        return token

    def register(self, username, password, name=""):
        username = str(username or "").strip()
        if not USERNAME.fullmatch(username):
            raise AccountError("Tên đăng nhập dài 2 đến 20 ký tự, chỉ gồm chữ không dấu, số, dấu chấm hoặc gạch dưới.")
        check_password(password)
        salt = secrets.token_bytes(16)
        hashed = hash_password(password, salt)
        now = time.time()
        with self.lock, self.db:
            try:
                user_id = self.db.execute(
                    "INSERT INTO users (username, name, salt, hash, created, seen) VALUES (?, ?, ?, ?, ?, ?)",
                    (username, clean_name(name) or username[:12], salt, hashed, now, now)).lastrowid
            except sqlite3.IntegrityError:
                raise AccountError("Tên đăng nhập này đã có người dùng.") from None
            return self._session(user_id), user_id

    def login(self, username, password):
        password = password if isinstance(password, str) else ""
        with self.lock:
            row = self.db.execute("SELECT id, salt, hash FROM users WHERE username = ?", (str(username or "").strip(),)).fetchone()
        # Không có tài khoản vẫn băm, để thời gian trả lời không lộ tên nào có thật
        hashed = hash_password(password[:PASSWORD_MAX], row["salt"] if row else b"0" * 16)
        if not row or not hmac.compare_digest(hashed, row["hash"]):
            raise AccountError("Sai tên đăng nhập hoặc mật khẩu.")
        with self.lock, self.db:
            return self._session(row["id"]), row["id"]

    def user_id(self, token):
        if not isinstance(token, str) or not token:
            return None
        with self.lock:
            row = self.db.execute("SELECT user_id FROM sessions WHERE token = ? AND expires > ?",
                                  (hash_token(token), time.time())).fetchone()
        return row["user_id"] if row else None

    def logout(self, token):
        with self.lock, self.db:
            self.db.execute("DELETE FROM sessions WHERE token = ?", (hash_token(token),))

    def set_password(self, user_id, password, keep_token=""):
        """Đổi mật khẩu và đăng xuất mọi máy khác."""
        check_password(password)
        salt = secrets.token_bytes(16)
        hashed = hash_password(password, salt)
        with self.lock, self.db:
            self.db.execute("UPDATE users SET salt = ?, hash = ? WHERE id = ?", (salt, hashed, user_id))
            self.db.execute("DELETE FROM sessions WHERE user_id = ? AND token != ?", (user_id, hash_token(keep_token)))

    def change_password(self, user_id, old, new, keep_token):
        with self.lock:
            row = self.db.execute("SELECT salt, hash FROM users WHERE id = ?", (user_id,)).fetchone()
        if not isinstance(old, str) or not hmac.compare_digest(hash_password(old[:PASSWORD_MAX], row["salt"]), row["hash"]):
            raise AccountError("Mật khẩu cũ không đúng.")
        self.set_password(user_id, new, keep_token)

    def save_settings(self, user_id, name, settings):
        text = json.dumps(settings, ensure_ascii=False) if isinstance(settings, dict) else "{}"
        if len(text) > SETTINGS_MAX:
            raise AccountError("Dữ liệu cài đặt quá lớn.")
        with self.lock, self.db:
            self.db.execute("UPDATE users SET settings = ?, name = COALESCE(NULLIF(?, ''), name) WHERE id = ?",
                            (text, clean_name(name), user_id))

    def users(self):
        with self.lock:
            return self.db.execute("SELECT id, username, name FROM users ORDER BY username").fetchall()

    # ---------- hồ sơ, bảng xếp hạng ----------
    def rating(self, user_id, mode):
        row = self.db.execute("SELECT elo, peak, matches, wins FROM ratings WHERE user_id = ? AND mode = ?", (user_id, mode)).fetchone()
        return dict(row) if row else {"elo": ELO_START, "peak": ELO_START, "matches": 0, "wins": 0}

    def profile(self, user_id):
        with self.lock:
            user = self.db.execute("SELECT username, name, created, settings FROM users WHERE id = ?", (user_id,)).fetchone()
            total = self.db.execute(
                """SELECT COUNT(*) matches, COALESCE(SUM(m.winner = p.team), 0) wins, COALESCE(SUM(p.winners), 0) winners,
                          COALESCE(SUM(p.errors), 0) errors, COALESCE(SUM(p.smashes), 0) smashes,
                          COALESCE(MAX(p.top_smash), 0) topSmash, COALESCE(MAX(p.longest), 0) longest
                   FROM match_players p JOIN matches m ON m.id = p.match_id WHERE p.user_id = ?""", (user_id,)).fetchone()
            recent = []
            for m in self.db.execute(
                    """SELECT m.*, p.team, p.elo_before, p.elo_after FROM match_players p JOIN matches m ON m.id = p.match_id
                       WHERE p.user_id = ? ORDER BY m.id DESC LIMIT 8""", (user_id,)).fetchall():
                team = m["team"]
                rivals = self.db.execute(
                    """SELECT COALESCE(u.name, p.name) name FROM match_players p LEFT JOIN users u ON u.id = p.user_id
                       WHERE p.match_id = ? AND p.team != ?""", (m["id"], team)).fetchall()
                score, games = json.loads(m["score"]), json.loads(m["games"])
                shown = games if m["rules"] != "nhanh" and sum(games) else score
                recent.append({"played": m["played"], "won": m["winner"] == team, "forfeit": bool(m["forfeit"]),
                               "vs": " / ".join(r["name"] for r in rivals), "score": [shown[team], shown[1 - team]],
                               "elo": None if m["elo_after"] is None else m["elo_after"] - m["elo_before"]})
            return {"username": user["username"], "name": user["name"], "created": user["created"],
                    "settings": json.loads(user["settings"]), "ratings": {mode: self.rating(user_id, mode) for mode in MODES},
                    "total": dict(total), "recent": recent}

    def leaderboard(self, mode, limit=100):
        with self.lock:
            rows = self.db.execute(
                """SELECT u.username, u.name, r.elo, r.matches, r.wins FROM ratings r JOIN users u ON u.id = r.user_id
                   WHERE r.mode = ? ORDER BY r.elo DESC, r.wins DESC, r.matches, u.id LIMIT ?""", (mode, limit)).fetchall()
            doubles = self.db.execute("SELECT 1 FROM ratings WHERE mode = 'doi' LIMIT 1").fetchone()
        out = []
        for i, r in enumerate(rows):
            rank = out[-1]["rank"] if i and rows[i - 1]["elo"] == r["elo"] else i + 1   # bằng Elo thì đồng hạng
            out.append({"rank": rank, **dict(r)})
        return {"rows": out, "doubles": bool(doubles)}

    # ---------- lưu trận ----------
    def record(self, mode, rules, winner, score, games, forfeit, players, ranked):
        """players: [{user, name, team, stats}]. Trả về [(Elo cũ, Elo mới) hoặc None] theo thứ tự người chơi."""
        with self.lock, self.db:
            match_id = self.db.execute(
                "INSERT INTO matches (played, mode, rules, winner, score, games, forfeit) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (time.time(), mode, rules, winner, json.dumps(score), json.dumps(games), int(forfeit))).lastrowid
            changes = [None] * len(players)
            if ranked:
                now = [self.rating(p["user"], mode) for p in players]
                team = [sum(r["elo"] for r, p in zip(now, players) if p["team"] == t) / sum(p["team"] == t for p in players)
                        for t in (0, 1)]
                for i, (p, r) in enumerate(zip(players, now)):
                    won = p["team"] == winner
                    after = max(ELO_FLOOR, r["elo"] + elo_change(team[p["team"]], team[1 - p["team"]], won, r["matches"]))
                    changes[i] = (r["elo"], after)
                    self.db.execute(
                        "INSERT OR REPLACE INTO ratings (user_id, mode, elo, peak, matches, wins) VALUES (?, ?, ?, ?, ?, ?)",
                        (p["user"], mode, after, max(r["peak"], after), r["matches"] + 1, r["wins"] + won))
            for p, c in zip(players, changes):
                s = p["stats"]
                self.db.execute("INSERT INTO match_players VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                                (match_id, p["user"], p["name"], p["team"], *(c or (None, None)),
                                 s["winners"], s["errors"], s["smashes"], s["topSmash"], s["longest"]))
        return changes


def pair(value):
    """[a, b] nguyên không âm, sai thì None."""
    ok = isinstance(value, list) and len(value) == 2 and all(type(v) is int and 0 <= v <= 99 for v in value)
    return value if ok else None


def clean_stats(value):
    value = value if isinstance(value, dict) else {}
    out = {}
    for key, top in (("winners", 200), ("errors", 200), ("smashes", 2000), ("topSmash", 600), ("longest", 5000)):
        v = value.get(key)
        out[key] = min(top, max(0, int(v))) if type(v) in (int, float) and v == v and abs(v) < 1e9 else 0
    return out


class Track:
    """Một trận online đang theo dõi, từ lúc bắt đầu tới lúc lưu xong.

    seats là danh sách chỗ ngồi lúc bắt đầu, cùng thứ tự với players: đánh đôi có người bỏ giữa chừng thì máy
    đánh thay, trận vẫn tính cho người đó theo kết quả của đội.
    """

    def __init__(self, seats, players, doubles, ranked, info):
        self.seats, self.players, self.doubles, self.ranked, self.info = seats, players, doubles, ranked, info
        self.score, self.games = [0, 0], [0, 0]
        self.reports = {}
        self.done = False
        self.timer = None


class Limit:
    """Không quá `count` lần trong `seconds` giây cho mỗi khóa."""

    def __init__(self, count, seconds):
        self.count, self.seconds, self.hits = count, seconds, defaultdict(deque)

    def full(self, key):
        now = time.monotonic()
        if len(self.hits) > 5000:
            self.hits = defaultdict(deque, {k: q for k, q in self.hits.items() if q and now - q[-1] < self.seconds})
        q = self.hits[key]
        while q and now - q[0] > self.seconds:
            q.popleft()
        return len(q) >= self.count

    def add(self, key):
        self.hits[key].append(time.monotonic())


class Accounts:
    """Những gì online_server.py gọi tới. Việc với SQLite và băm mật khẩu chạy ở luồng riêng để không khựng trận."""

    def __init__(self, path=DB_FILE, send=None):
        self.store = Store(path)
        self.send = send
        self.hashing = asyncio.Semaphore(2)
        self.bad_login = Limit(8, 600)
        self.bad_ip = Limit(40, 600)
        self.new_users = Limit(20, 86400)

    # ---------- trận online ----------
    async def who(self, token):
        return await asyncio.to_thread(self.store.user_id, token)

    @staticmethod
    def team(room, seat):
        """Đội theo số chỗ: 0, 2 là đội 0; 1, 3 là đội 1."""
        slot = getattr(seat, "slot", None)
        return (room.seats.index(seat) if slot is None else slot) % 2

    async def begin(self, room):
        """Đủ người, trận bắt đầu. Trả về phần thêm vào tin "start"."""
        old = getattr(room, "track", None)
        if old and not old.done and old.reports:
            await self.settle(room, old)
        seats = list(room.seats)
        players = [{"user": s.user, "name": s.name, "team": self.team(room, s)} for s in seats]
        users = [p["user"] for p in players]
        doubles = bool(getattr(room, "doubles", False))
        mode = "doi" if doubles else "don"
        why = ("Không tính Elo: có máy trong trận" if len(players) < (4 if doubles else 2)
               else "Không tính Elo: cần mọi người đăng nhập" if None in users
               else "Không tính Elo: trùng tài khoản" if len(set(users)) < len(users) else "")
        ranked = not why

        def elos():
            with self.store.lock:
                return [self.store.rating(u, mode)["elo"] if u else None for u in users]
        info = {"ranked": ranked, "why": why, "elos": await asyncio.to_thread(elos)}
        room.track = Track(seats, players, doubles, ranked, info)
        return info

    @staticmethod
    def info(room):
        track = getattr(room, "track", None)
        return track.info if track else None

    def on_score(self, room, d):
        track = getattr(room, "track", None)
        score, games = pair(d.get("s")), pair(d.get("g"))
        if track and not track.done and score and games:
            track.score, track.games = score, games

    async def on_result(self, room, seat, d):
        track = getattr(room, "track", None)
        if not track or track.done or seat not in track.seats or type(d.get("w")) is not int or d["w"] not in (0, 1):
            return
        self.on_score(room, d)
        i = track.seats.index(seat)
        track.reports[i] = d["w"]
        track.players[i]["stats"] = clean_stats(d.get("st"))
        if len(track.reports) == len(track.players):
            await self.settle(room, track)
        elif not track.timer:
            async def later():
                await asyncio.sleep(REPORT_WAIT)
                await self.settle(room, track)
            track.timer = asyncio.create_task(later())

    async def settle(self, room, track):
        """Chốt trận từ các báo cáo. Hai bên báo khác nhau thì không lưu."""
        if track.done:
            return
        said = set(track.reports.values())
        missing = [i for i in range(len(track.players)) if i not in track.reports]
        winner = said.pop() if len(said) == 1 else None
        # Chỉ bên thắng tự báo mà bên kia vẫn đang ở trong phòng: chưa đủ tin
        conceded = any(track.players[i]["team"] != winner for i in track.reports)
        if winner is None or not (conceded or all(self.away(track.seats[i]) for i in missing)):
            track.done = True
            for seat in track.seats:
                await self.send(seat.ws, {"t": "elo", "text": "Hai máy báo kết quả khác nhau nên trận này không được lưu."})
            return
        await self.save(room, track, winner, False)

    @staticmethod
    def away(seat):
        return seat.ws is None or seat.ws.closed

    async def on_leave(self, room, seat, dropped=False):
        """Có người bỏ giữa trận. Gọi trước khi báo "gone" để người ở lại còn nhận được Elo."""
        track = getattr(room, "track", None)
        if not track or track.done or seat not in track.seats:
            return
        if track.reports:
            await self.settle(room, track)
            return
        if not sum(track.score) + sum(track.games):
            return                                                  # chưa ai có điểm: coi như chưa đánh
        team = track.players[track.seats.index(seat)]["team"]
        if any(not self.away(s) for s, p in zip(track.seats, track.players) if s is not seat and p["team"] == team):
            return                                                  # đánh đôi, đồng đội vẫn còn: trận chạy tiếp
        if dropped:
            # Rớt mạng hẳn: chỉ xử thua khi đang bị dẫn, để người đang thắng không mất Elo vì mạng
            mine, other = ((track.games[t], track.score[t]) for t in (team, 1 - team))
            if mine >= other or all(self.away(s) for s, p in zip(track.seats, track.players) if p["team"] != team):
                track.done = True
                return
        await self.save(room, track, 1 - team, True)

    async def save(self, room, track, winner, forfeit):
        track.done = True
        if track.timer and track.timer is not asyncio.current_task():
            track.timer.cancel()
        for p in track.players:
            p.setdefault("stats", clean_stats(None))
        users = [p["user"] for p in track.players if p["user"]]
        if not users or len(set(users)) != len(users):
            for seat, p in zip(track.seats, track.players):        # không lưu gì, nhưng màn kết quả đang chờ câu trả lời
                await self.send(seat.ws, {"t": "elo", "text": track.info["why"], "forfeit": forfeit, "won": p["team"] == winner})
            return
        try:
            changes = await asyncio.to_thread(self.store.record, "doi" if track.doubles else "don", room.rules, winner,
                                              track.score, track.games, forfeit, track.players, track.ranked)
        except sqlite3.Error as e:
            print(f"[!] Không lưu được trận: {e}", flush=True)
            changes = None
        for seat, p, change in zip(track.seats, track.players, changes or [None] * len(track.players)):
            if changes is None:
                text = "Server không lưu được trận này."
            elif change:
                text = ""
            else:
                text = "Đã lưu vào hồ sơ. " + track.info["why"] if p["user"] else track.info["why"]
            await self.send(seat.ws, {"t": "elo", "text": text, "forfeit": forfeit, "won": p["team"] == winner,
                                      **({"before": change[0], "after": change[1]} if change else {})})

    # ---------- HTTP ----------
    def routes(self, app):
        app.router.add_post("/api/dang-ky", self.api(self.register))
        app.router.add_post("/api/dang-nhap", self.api(self.login))
        app.router.add_post("/api/dang-xuat", self.api(self.logout))
        app.router.add_post("/api/luu", self.api(self.save_settings))
        app.router.add_post("/api/doi-mat-khau", self.api(self.change_password))
        app.router.add_get("/api/toi", self.api(self.me))
        app.router.add_get("/api/bang-xep-hang", self.api(self.leaderboard))

    def api(self, work):
        async def handler(request):
            try:
                body = await request.json() if request.method == "POST" else {}
                if not isinstance(body, dict):
                    raise ValueError
                data, status = await work(request, body), 200
            except AccountError as e:
                data, status = {"error": str(e)}, 400
            except PermissionError:
                data, status = {"error": "Bạn cần đăng nhập lại."}, 401
            except ValueError:
                data, status = {"error": "Dữ liệu gửi lên không đọc được."}, 400
            return web.json_response(data, status=status, headers={"Cache-Control": "no-store"})
        return handler

    @staticmethod
    def ip(request):
        # Qua link Cloudflare thì mọi người đều đến từ máy này, IP thật nằm trong header
        if request.remote in ("127.0.0.1", "::1"):
            return request.headers.get("CF-Connecting-IP", request.remote)
        return request.remote

    @staticmethod
    def token(request):
        return request.headers.get("Authorization", "").removeprefix("Bearer ")

    async def need_user(self, request):
        user = await self.who(self.token(request))
        if not user:
            raise PermissionError
        return user

    async def entered(self, result):
        token, user = result
        return {"token": token, "user": await asyncio.to_thread(self.store.profile, user)}

    async def register(self, request, d):
        ip = self.ip(request)
        if self.new_users.full(ip):
            raise AccountError("Mạng này đã tạo nhiều tài khoản hôm nay, mai thử lại nhé.")
        async with self.hashing:
            result = await asyncio.to_thread(self.store.register, d.get("username"), d.get("password"), d.get("name"))
        self.new_users.add(ip)
        return await self.entered(result)

    async def login(self, request, d):
        ip = self.ip(request)
        key = (ip, str(d.get("username") or "").strip().lower()[:40])
        if self.bad_login.full(key) or self.bad_ip.full(ip):
            raise AccountError("Sai quá nhiều lần, đợi 10 phút rồi thử lại.")
        try:
            async with self.hashing:
                result = await asyncio.to_thread(self.store.login, d.get("username"), d.get("password"))
        except AccountError:
            self.bad_login.add(key)
            self.bad_ip.add(ip)
            raise
        return await self.entered(result)

    async def logout(self, request, d):
        await asyncio.to_thread(self.store.logout, self.token(request))
        return {}

    async def me(self, request, d):
        return {"user": await asyncio.to_thread(self.store.profile, await self.need_user(request))}

    async def save_settings(self, request, d):
        user = await self.need_user(request)
        await asyncio.to_thread(self.store.save_settings, user, d.get("name"), d.get("settings"))
        return {}

    async def change_password(self, request, d):
        user = await self.need_user(request)
        key = ("đổi", user)
        if self.bad_login.full(key):
            raise AccountError("Sai quá nhiều lần, đợi 10 phút rồi thử lại.")
        try:
            async with self.hashing:
                await asyncio.to_thread(self.store.change_password, user, d.get("old"), d.get("password"), self.token(request))
        except AccountError:
            self.bad_login.add(key)
            raise
        return {}

    async def leaderboard(self, request, d):
        mode = request.query.get("loai")
        return await asyncio.to_thread(self.store.leaderboard, mode if mode in MODES else "don")


def main():
    """Đặt lại mật khẩu cho người quên."""
    for stream in (sys.stdout, sys.stdin):
        stream.reconfigure(encoding="utf-8", errors="replace")
    if not DB_FILE.exists():
        sys.exit("Chưa có tài khoản nào. Tài khoản được tạo khi chơi qua choi-online.bat.")
    store = Store()
    users = store.users()
    print("Các tài khoản đang có:")
    for u in users:
        print(f"  {u['username']}  ({u['name']})")
    name = input("\nGõ tên đăng nhập cần đặt lại mật khẩu (Enter để thoát): ").strip().lower()
    user = next((u for u in users if u["username"].lower() == name), None)
    if not user:
        sys.exit("Không đổi gì." if not name else "Không có tài khoản này.")
    password = "".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(8))
    store.set_password(user["id"], password)
    print(f"\nMật khẩu mới của {user['username']}: {password}\nNhắn cho bạn ấy, đăng nhập xong thì đổi lại trong mục Tài khoản.")


if __name__ == "__main__":
    main()
