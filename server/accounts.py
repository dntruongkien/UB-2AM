"""Tài khoản người chơi: đăng ký, đăng nhập, lưu thông tin và thành tích.

Dữ liệu nằm trong một file SQLite (mặc định data/accounts.db, đổi bằng biến môi
trường UB2AM_DB). Chỉ dùng thư viện chuẩn của Python: mật khẩu được băm bằng
scrypt kèm muối ngẫu nhiên, phiên đăng nhập là token ngẫu nhiên (trong DB chỉ lưu
bản băm SHA-256 của token).
"""

import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import threading
import time
from pathlib import Path
from typing import Optional, Tuple

USERNAME_RE = re.compile(r"^[A-Za-z0-9_.]{3,20}$")
PASSWORD_MIN = 6
PASSWORD_MAX = 128
DISPLAY_MAX = 16
SESSION_DAYS = 30

# scrypt: n=2^14, r=8, p=1 (~16MB RAM, ~50ms) - đủ chậm để chống dò mật khẩu
SCRYPT_N = 1 << 14
SCRYPT_R = 8
SCRYPT_P = 1

STAT_FIELDS = ("matches", "wins", "losses", "kills", "deaths", "assists")


class AccountError(Exception):
    """Lỗi hiển thị được cho người chơi (thông báo tiếng Việt)."""


def _hash_password(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=SCRYPT_N, r=SCRYPT_R, p=SCRYPT_P, dklen=32
    )


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def clean_display_name(name: str, fallback: str = "Player") -> str:
    name = re.sub(r"\s+", " ", str(name or "")).strip()[:DISPLAY_MAX]
    return name or fallback


class AccountStore:
    def __init__(self, path):
        self.path = str(path)
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        self._db = sqlite3.connect(self.path, check_same_thread=False)
        self._db.row_factory = sqlite3.Row
        with self._lock, self._db:
            self._db.execute("PRAGMA foreign_keys=ON")
            if self.path != ":memory:":
                self._db.execute("PRAGMA journal_mode=WAL")
            self._db.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    display_name TEXT NOT NULL,
                    pw_salt BLOB NOT NULL,
                    pw_hash BLOB NOT NULL,
                    created_at REAL NOT NULL,
                    last_login REAL,
                    matches INTEGER NOT NULL DEFAULT 0,
                    wins INTEGER NOT NULL DEFAULT 0,
                    losses INTEGER NOT NULL DEFAULT 0,
                    kills INTEGER NOT NULL DEFAULT 0,
                    deaths INTEGER NOT NULL DEFAULT 0,
                    assists INTEGER NOT NULL DEFAULT 0,
                    hero_stats TEXT NOT NULL DEFAULT '{}',
                    settings TEXT NOT NULL DEFAULT '{}'
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    expires_at REAL NOT NULL
                );
                CREATE TABLE IF NOT EXISTS match_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    played_at REAL NOT NULL,
                    hero_id TEXT,
                    team TEXT,
                    won INTEGER NOT NULL,
                    kills INTEGER NOT NULL,
                    deaths INTEGER NOT NULL,
                    assists INTEGER NOT NULL,
                    level INTEGER NOT NULL,
                    duration REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_history_user ON match_history(user_id, played_at);
                """
            )

    # ---------- tiện ích ----------
    def _profile(self, row: sqlite3.Row) -> dict:
        try:
            hero_stats = json.loads(row["hero_stats"] or "{}")
        except ValueError:
            hero_stats = {}
        try:
            settings = json.loads(row["settings"] or "{}")
        except ValueError:
            settings = {}
        return {
            "id": row["id"],
            "username": row["username"],
            "displayName": row["display_name"],
            "createdAt": row["created_at"],
            "stats": {k: row[k] for k in STAT_FIELDS},
            "heroStats": hero_stats,
            "settings": settings,
        }

    def _user_row(self, user_id: int) -> Optional[sqlite3.Row]:
        return self._db.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()

    def _new_session(self, user_id: int) -> str:
        token = secrets.token_urlsafe(32)
        now = time.time()
        self._db.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (_hash_token(token), user_id, now + SESSION_DAYS * 86400),
        )
        self._db.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
        return token

    # ---------- đăng ký / đăng nhập ----------
    def register(self, username: str, password: str) -> Tuple[str, dict]:
        """Tạo tài khoản. Tên trong game để trống, người chơi chọn ngay sau khi tạo xong."""
        username = str(username or "").strip()
        password = str(password or "")
        if not USERNAME_RE.match(username):
            raise AccountError("Tên tài khoản 3-20 ký tự, chỉ gồm chữ không dấu, số, dấu _ hoặc dấu chấm.")
        if not (PASSWORD_MIN <= len(password) <= PASSWORD_MAX):
            raise AccountError(f"Mật khẩu phải dài từ {PASSWORD_MIN} ký tự trở lên.")
        salt = secrets.token_bytes(16)
        pw_hash = _hash_password(password, salt)
        with self._lock, self._db:
            try:
                cur = self._db.execute(
                    "INSERT INTO users (username, display_name, pw_salt, pw_hash, created_at, last_login)"
                    " VALUES (?, ?, ?, ?, ?, ?)",
                    (username, "", salt, pw_hash, time.time(), time.time()),
                )
            except sqlite3.IntegrityError:
                raise AccountError("Tên tài khoản này đã có người dùng.")
            user_id = cur.lastrowid
            token = self._new_session(user_id)
            return token, self._profile(self._user_row(user_id))

    def login(self, username: str, password: str) -> Tuple[str, dict]:
        username = str(username or "").strip()
        password = str(password or "")
        with self._lock:
            row = self._db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
        if row is None:
            # Vẫn băm để thời gian phản hồi giống trường hợp sai mật khẩu
            _hash_password(password, b"0" * 16)
            raise AccountError("Sai tên tài khoản hoặc mật khẩu.")
        if not hmac.compare_digest(_hash_password(password, row["pw_salt"]), row["pw_hash"]):
            raise AccountError("Sai tên tài khoản hoặc mật khẩu.")
        with self._lock, self._db:
            self._db.execute("UPDATE users SET last_login = ? WHERE id = ?", (time.time(), row["id"]))
            token = self._new_session(row["id"])
            return token, self._profile(self._user_row(row["id"]))

    def user_for_token(self, token: str) -> Optional[dict]:
        if not token:
            return None
        with self._lock:
            row = self._db.execute(
                "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id"
                " WHERE s.token_hash = ? AND s.expires_at > ?",
                (_hash_token(str(token)), time.time()),
            ).fetchone()
            return self._profile(row) if row else None

    def logout(self, token: str):
        if not token:
            return
        with self._lock, self._db:
            self._db.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash_token(str(token)),))

    def change_password(self, user_id: int, old_password: str, new_password: str):
        new_password = str(new_password or "")
        if not (PASSWORD_MIN <= len(new_password) <= PASSWORD_MAX):
            raise AccountError(f"Mật khẩu mới phải dài từ {PASSWORD_MIN} ký tự trở lên.")
        with self._lock:
            row = self._user_row(user_id)
        if row is None:
            raise AccountError("Tài khoản không tồn tại.")
        if not hmac.compare_digest(_hash_password(str(old_password or ""), row["pw_salt"]), row["pw_hash"]):
            raise AccountError("Mật khẩu cũ không đúng.")
        salt = secrets.token_bytes(16)
        pw_hash = _hash_password(new_password, salt)
        with self._lock, self._db:
            self._db.execute(
                "UPDATE users SET pw_salt = ?, pw_hash = ? WHERE id = ?", (salt, pw_hash, user_id)
            )

    # ---------- hồ sơ ----------
    def update_profile(self, user_id: int, display_name=None, settings=None) -> dict:
        with self._lock, self._db:
            row = self._user_row(user_id)
            if row is None:
                raise AccountError("Tài khoản không tồn tại.")
            if display_name is not None:
                name = clean_display_name(display_name, fallback="")
                if len(name) < 2:
                    raise AccountError("Tên trong game cần ít nhất 2 ký tự.")
                self._db.execute("UPDATE users SET display_name = ? WHERE id = ?", (name, user_id))
            if settings is not None:
                if not isinstance(settings, dict):
                    raise AccountError("Cài đặt không hợp lệ.")
                try:
                    merged = json.loads(row["settings"] or "{}")
                except ValueError:
                    merged = {}
                merged.update(settings)
                text = json.dumps(merged, ensure_ascii=False, separators=(",", ":"))
                if len(text) > 4000:
                    raise AccountError("Cài đặt quá lớn.")
                self._db.execute("UPDATE users SET settings = ? WHERE id = ?", (text, user_id))
            return self._profile(self._user_row(user_id))

    def recent_matches(self, user_id: int, limit: int = 10) -> list:
        with self._lock:
            rows = self._db.execute(
                "SELECT played_at, hero_id, team, won, kills, deaths, assists, level, duration"
                " FROM match_history WHERE user_id = ? ORDER BY played_at DESC, id DESC LIMIT ?",
                (user_id, limit),
            ).fetchall()
        return [
            {
                "playedAt": r["played_at"],
                "heroId": r["hero_id"],
                "team": r["team"],
                "won": bool(r["won"]),
                "kills": r["kills"],
                "deaths": r["deaths"],
                "assists": r["assists"],
                "level": r["level"],
                "duration": r["duration"],
            }
            for r in rows
        ]

    # ---------- thành tích ----------
    def record_match(self, user_id: int, hero_id: str, team: str, won: bool,
                     kills: int, deaths: int, assists: int, level: int, duration: float):
        kills, deaths, assists, level = int(kills), int(deaths), int(assists), int(level)
        with self._lock, self._db:
            row = self._user_row(user_id)
            if row is None:
                return
            try:
                hero_stats = json.loads(row["hero_stats"] or "{}")
            except ValueError:
                hero_stats = {}
            hs = hero_stats.setdefault(str(hero_id), {"matches": 0, "wins": 0, "kills": 0, "deaths": 0, "assists": 0})
            hs["matches"] += 1
            hs["wins"] += 1 if won else 0
            hs["kills"] += kills
            hs["deaths"] += deaths
            hs["assists"] += assists
            self._db.execute(
                "UPDATE users SET matches = matches + 1, wins = wins + ?, losses = losses + ?,"
                " kills = kills + ?, deaths = deaths + ?, assists = assists + ?, hero_stats = ?"
                " WHERE id = ?",
                (1 if won else 0, 0 if won else 1, kills, deaths, assists,
                 json.dumps(hero_stats, separators=(",", ":")), user_id),
            )
            self._db.execute(
                "INSERT INTO match_history (user_id, played_at, hero_id, team, won, kills, deaths, assists, level, duration)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (user_id, time.time(), str(hero_id), str(team), 1 if won else 0,
                 kills, deaths, assists, level, float(duration)),
            )
