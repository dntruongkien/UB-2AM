"""Tài khoản người chơi: đăng ký, đăng nhập, lưu thông tin và thành tích.

Dữ liệu nằm trong một file SQLite (mặc định data/accounts.db, đổi bằng biến môi
trường UB2AM_DB). Chỉ dùng thư viện chuẩn của Python: mật khẩu được băm bằng
scrypt kèm muối ngẫu nhiên, phiên đăng nhập là token ngẫu nhiên (trong DB chỉ lưu
bản băm SHA-256 của token).
"""

import hashlib
import hmac
import json
import random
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
INITIAL_WALLET_BALANCE = 50_000_000
MAX_WALLET_BALANCE = 9_000_000_000_000_000
BACKUP_KEEP = 14  # số bản sao lưu gần nhất được giữ (mỗi ngày một bản)
BACKUP_RE = re.compile(r"^accounts-\d{4}-\d{2}-\d{2}\.db$")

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


def _load_dict(text) -> dict:
    try:
        data = json.loads(text or "{}")
    except ValueError:
        return {}
    return data if isinstance(data, dict) else {}


def _add_result(stats: dict, won: bool, kills: int, deaths: int, assists: int):
    """Cộng một trận vào bảng thành tích dạng {"matches", "wins", "kills", "deaths", "assists"}."""
    for key, n in (("matches", 1), ("wins", int(won)), ("kills", kills), ("deaths", deaths), ("assists", assists)):
        stats[key] = stats.get(key, 0) + n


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
                    settings TEXT NOT NULL DEFAULT '{}',
                    wallet_balance INTEGER NOT NULL DEFAULT 0,
                    inventory TEXT NOT NULL DEFAULT '[]',
                    equipped TEXT NOT NULL DEFAULT '{}',
                    fps_stats TEXT NOT NULL DEFAULT '{}'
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
                    duration REAL NOT NULL,
                    mode TEXT NOT NULL DEFAULT 'aram',
                    score TEXT NOT NULL DEFAULT '',
                    dmg INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS open_bets (
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    game TEXT NOT NULL,
                    amount INTEGER NOT NULL,
                    PRIMARY KEY (user_id, game)
                );
                CREATE TABLE IF NOT EXISTS trades (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    traded_at REAL NOT NULL,
                    user_a INTEGER NOT NULL,
                    items_a TEXT NOT NULL,
                    money_a INTEGER NOT NULL,
                    user_b INTEGER NOT NULL,
                    items_b TEXT NOT NULL,
                    money_b INTEGER NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_history_user ON match_history(user_id, played_at);
                """
            )
            # Existing accounts databases predate the virtual VNĐ wallet and shop inventory.
            user_columns = {row[1] for row in self._db.execute("PRAGMA table_info(users)").fetchall()}
            if "wallet_balance" not in user_columns:
                self._db.execute(
                    "ALTER TABLE users ADD COLUMN wallet_balance INTEGER NOT NULL DEFAULT 0"
                )
            if "inventory" not in user_columns:
                self._db.execute(
                    "ALTER TABLE users ADD COLUMN inventory TEXT NOT NULL DEFAULT '[]'"
                )
            if "equipped" not in user_columns:
                self._db.execute(
                    "ALTER TABLE users ADD COLUMN equipped TEXT NOT NULL DEFAULT '{}'"
                )
            # Trước 24/12/2026 chỉ lưu trận ARAM: các cột cũ của users vẫn là thành tích ARAM
            if "fps_stats" not in user_columns:
                self._db.execute("ALTER TABLE users ADD COLUMN fps_stats TEXT NOT NULL DEFAULT '{}'")
            match_columns = {row[1] for row in self._db.execute("PRAGMA table_info(match_history)").fetchall()}
            for name, kind in (("mode", "TEXT NOT NULL DEFAULT 'aram'"), ("score", "TEXT NOT NULL DEFAULT ''"),
                               ("dmg", "INTEGER NOT NULL DEFAULT 0")):
                if name not in match_columns:
                    self._db.execute(f"ALTER TABLE match_history ADD COLUMN {name} {kind}")
        self._data_version = self._db.execute("PRAGMA data_version").fetchone()[0]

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
        try:
            inventory = json.loads(row["inventory"] or "[]")
            if not isinstance(inventory, list):
                inventory = []
        except ValueError:
            inventory = []
        try:
            equipped = json.loads(row["equipped"] or "{}")
            if not isinstance(equipped, dict):
                equipped = {}
        except ValueError:
            equipped = {}
        fps = _load_dict(row["fps_stats"])
        return {
            "id": row["id"],
            "username": row["username"],
            "displayName": row["display_name"],
            "createdAt": row["created_at"],
            "stats": {k: row[k] for k in STAT_FIELDS},
            "heroStats": hero_stats,
            "fpsStats": {k: fps.get(k, 0) for k in STAT_FIELDS},
            "fpsHeroStats": fps.get("heroes", {}),
            "settings": settings,
            "walletBalance": row["wallet_balance"],
            "inventory": inventory,
            "equipped": equipped,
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
                    "INSERT INTO users (username, display_name, pw_salt, pw_hash, created_at, last_login, wallet_balance)"
                    " VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (username, "", salt, pw_hash, time.time(), time.time(), INITIAL_WALLET_BALANCE),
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

    def change_password(self, user_id: int, old_password: str, new_password: str, keep_token: str = ""):
        """Đổi mật khẩu và xóa mọi phiên đăng nhập của tài khoản, trừ phiên `keep_token`."""
        with self._lock:
            row = self._user_row(user_id)
        if row is None:
            raise AccountError("Tài khoản không tồn tại.")
        if not hmac.compare_digest(_hash_password(str(old_password or ""), row["pw_salt"]), row["pw_hash"]):
            raise AccountError("Mật khẩu cũ không đúng.")
        self.reset_password(user_id, new_password, keep_token)

    def reset_password(self, user_id: int, new_password: str, keep_token: str = ""):
        """Đặt mật khẩu mới mà không cần mật khẩu cũ. Chỉ dùng cho chủ server, không mở qua API."""
        new_password = str(new_password or "")
        if not (PASSWORD_MIN <= len(new_password) <= PASSWORD_MAX):
            raise AccountError(f"Mật khẩu mới phải dài từ {PASSWORD_MIN} đến {PASSWORD_MAX} ký tự.")
        salt = secrets.token_bytes(16)
        pw_hash = _hash_password(new_password, salt)
        with self._lock, self._db:
            cur = self._db.execute(
                "UPDATE users SET pw_salt = ?, pw_hash = ? WHERE id = ?", (salt, pw_hash, user_id)
            )
            if not cur.rowcount:
                raise AccountError("Tài khoản không tồn tại.")
            self._db.execute(
                "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
                (user_id, _hash_token(str(keep_token))),
            )

    def list_accounts(self) -> list:
        """Mọi tài khoản, ai vào gần đây nhất đứng đầu."""
        with self._lock:
            rows = self._db.execute(
                "SELECT id, username, display_name, last_login FROM users ORDER BY last_login DESC, id"
            ).fetchall()
        return [
            {"id": r["id"], "username": r["username"], "displayName": r["display_name"], "lastLogin": r["last_login"]}
            for r in rows
        ]

    def sessions_removed_outside(self, tokens) -> set:
        """Token nào trong `tokens` vừa mất phiên do chương trình khác sửa file dữ liệu.

        `data_version` chỉ đổi khi kết nối khác ghi vào file, nên lúc thường hàm này gần như
        không tốn gì, và phiên tự hết hạn giữa trận thì không bị tính.
        """
        with self._lock:
            version = self._db.execute("PRAGMA data_version").fetchone()[0]
            if version == self._data_version:
                return set()
            self._data_version = version
            return {
                t for t in tokens
                if not self._db.execute("SELECT 1 FROM sessions WHERE token_hash = ?", (_hash_token(t),)).fetchone()
            }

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
                # Tên đặt từ trước mà có hai ký tự này thì vẫn dùng tiếp được
                if re.search(r"[<>]", name) and name != row["display_name"]:
                    raise AccountError("Tên trong game không được có ký tự < hoặc >.")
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

    def credit_all_wallets(self, amount: int) -> int:
        """Cộng cùng một khoản vào mọi tài khoản trong một giao dịch."""
        if isinstance(amount, bool):
            raise AccountError("Số tiền cộng không hợp lệ.")
        try:
            amount = int(amount)
        except (TypeError, ValueError, OverflowError):
            raise AccountError("Số tiền cộng không hợp lệ.")
        if amount <= 0 or amount > MAX_WALLET_BALANCE:
            raise AccountError("Số tiền cộng nằm ngoài giới hạn cho phép.")
        with self._lock, self._db:
            rows = self._db.execute("SELECT id, wallet_balance FROM users").fetchall()
            if any(row["wallet_balance"] > MAX_WALLET_BALANCE - amount for row in rows):
                raise AccountError("Không thể cộng tiền vì số dư tài khoản vượt giới hạn.")
            self._db.executemany(
                "UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?",
                ((amount, row["id"]) for row in rows),
            )
            return len(rows)

    def adjust_wallet(self, user_id: int, delta: int, game: Optional[str] = None, hold: int = 0) -> dict:
        """Cộng/trừ ví một cách nguyên tử. Báo lỗi nếu số dư không đủ.

        game/hold: đổi luôn số tiền cược đang treo của ván đó (dương khi đặt, âm khi ván
        xong hoặc hoàn cược) trong cùng một giao dịch, để server tắt ngang lúc nào cũng
        biết còn nợ ai bao nhiêu.
        """
        delta = int(delta)
        with self._lock, self._db:
            row = self._user_row(user_id)
            if row is None:
                raise AccountError("Tài khoản không tồn tại.")
            new_balance = row["wallet_balance"] + delta
            if new_balance < 0:
                raise AccountError("Số dư VNĐ không đủ để đặt cược.")
            if new_balance > MAX_WALLET_BALANCE:
                raise AccountError("Số dư ví vượt giới hạn cho phép.")
            self._db.execute("UPDATE users SET wallet_balance = ? WHERE id = ?", (new_balance, user_id))
            if game and hold:
                self._db.execute(
                    "INSERT INTO open_bets (user_id, game, amount) VALUES (?, ?, ?)"
                    " ON CONFLICT (user_id, game) DO UPDATE SET amount = amount + excluded.amount",
                    (user_id, game, int(hold)),
                )
                self._db.execute("DELETE FROM open_bets WHERE amount <= 0")
            return self._profile(self._user_row(user_id))

    def refund_open_bets(self) -> list:
        """Lúc khởi động: trả lại tiền cược của các ván bị bỏ dở. Trả về [(user_id, game, số tiền)]."""
        done = []
        with self._lock, self._db:
            for row in self._db.execute("SELECT user_id, game, amount FROM open_bets").fetchall():
                self._db.execute(
                    "UPDATE users SET wallet_balance = MIN(?, wallet_balance + ?) WHERE id = ?",
                    (MAX_WALLET_BALANCE, row["amount"], row["user_id"]),
                )
                done.append((row["user_id"], row["game"], row["amount"]))
            self._db.execute("DELETE FROM open_bets")
        return done

    # ---------- sao lưu ----------
    def backup_daily(self, keep: int = BACKUP_KEEP) -> Optional[Path]:
        """Chép dữ liệu ra backups/accounts-<ngày>.db cạnh file gốc, mỗi ngày một bản.

        Trả về file vừa tạo, hoặc None nếu hôm nay đã có hoặc chưa có tài khoản nào.
        Dùng kết nối riêng nên người chơi vẫn đăng nhập, đặt cược được trong lúc chép.
        """
        if self.path == ":memory:":
            return None
        folder = Path(self.path).with_name("backups")
        target = folder / f"accounts-{time.strftime('%Y-%m-%d')}.db"
        if target.exists():
            return None
        src = sqlite3.connect(self.path)
        try:
            # Dữ liệu trống (lỡ xoá file gốc) thì không để bản trống đẩy dần các bản tốt ra ngoài
            if not src.execute("SELECT EXISTS (SELECT 1 FROM users)").fetchone()[0]:
                return None
            folder.mkdir(parents=True, exist_ok=True)
            tmp = target.with_suffix(".tmp")
            tmp.unlink(missing_ok=True)
            dst = sqlite3.connect(tmp)
            try:
                src.backup(dst)
                dst.execute("PRAGMA journal_mode=DELETE")  # gói gọn trong một file, không kèm -wal
                check = dst.execute("PRAGMA quick_check").fetchone()[0]
            finally:
                dst.close()
        finally:
            src.close()
        if check != "ok":
            tmp.unlink(missing_ok=True)
            raise RuntimeError(f"bản sao lưu bị hỏng: {check}")
        tmp.replace(target)
        backups = sorted(p for p in folder.iterdir() if BACKUP_RE.match(p.name))
        for old in backups[:-keep]:
            old.unlink()
        return target

    def buy_shop_item(self, user_id: int, item_id: str, catalog: dict) -> dict:
        """Mua vật phẩm trong SHOP bằng số dư VNĐ của tài khoản."""
        item_id = str(item_id or "").strip()
        item = catalog.get(item_id)
        if not item:
            raise AccountError("Vật phẩm không tồn tại trong cửa hàng.")
        if item.get("caseOnly"):
            raise AccountError("Skin này chỉ nhận được khi mở hòm súng.")
        price = int(item["price"])
        with self._lock, self._db:
            row = self._user_row(user_id)
            if row is None:
                raise AccountError("Tài khoản không tồn tại.")
            try:
                inventory = json.loads(row["inventory"] or "[]")
                if not isinstance(inventory, list):
                    inventory = []
            except ValueError:
                inventory = []
            try:
                equipped = json.loads(row["equipped"] or "{}")
                if not isinstance(equipped, dict):
                    equipped = {}
            except ValueError:
                equipped = {}
            if item_id in inventory:
                raise AccountError("Bạn đã sở hữu vật phẩm này rồi.")
            if row["wallet_balance"] < price:
                raise AccountError("Số dư VNĐ không đủ để mua vật phẩm này.")
            new_balance = row["wallet_balance"] - price
            inventory.append(item_id)
            slot = item.get("slot")
            if slot and slot not in equipped:
                equipped[slot] = item_id
            self._db.execute(
                "UPDATE users SET wallet_balance = ?, inventory = ?, equipped = ? WHERE id = ?",
                (
                    new_balance,
                    json.dumps(inventory, ensure_ascii=False, separators=(",", ":")),
                    json.dumps(equipped, ensure_ascii=False, separators=(",", ":")),
                    user_id,
                ),
            )
            return self._profile(self._user_row(user_id))

    def open_shop_case(self, user_id: int, case_id: str, cases: dict, catalog: dict) -> dict:
        """Mở hòm súng kiểu CS:GO: trừ tiền, quay ngẫu nhiên theo trọng số, hoàn 50% nếu trùng."""
        case = cases.get(case_id)
        if not case:
            raise AccountError("Hòm súng không tồn tại.")
        drops = case.get("drops") or []
        if not drops:
            raise AccountError("Hòm súng hiện chưa có vật phẩm.")
        price = int(case["price"])
        weights = [max(1, int(d.get("weight", 1))) for d in drops]
        picked = random.choices(drops, weights=weights, k=1)[0]
        won_id = str(picked["itemId"])
        won_item = catalog.get(won_id)
        if not won_item:
            raise AccountError("Vật phẩm trong hòm không hợp lệ.")

        with self._lock, self._db:
            row = self._user_row(user_id)
            if row is None:
                raise AccountError("Tài khoản không tồn tại.")
            if row["wallet_balance"] < price:
                raise AccountError("Số dư VNĐ không đủ để mở hòm này.")
            try:
                inventory = json.loads(row["inventory"] or "[]")
                if not isinstance(inventory, list):
                    inventory = []
            except ValueError:
                inventory = []
            try:
                equipped = json.loads(row["equipped"] or "{}")
                if not isinstance(equipped, dict):
                    equipped = {}
            except ValueError:
                equipped = {}

            duplicate = won_id in inventory
            refund = int(price * float(case.get("duplicateRefundRate", 0.5))) if duplicate else 0
            new_balance = row["wallet_balance"] - price + refund
            if not duplicate:
                inventory.append(won_id)
                slot = won_item.get("slot")
                if slot and slot not in equipped:
                    equipped[slot] = won_id

            self._db.execute(
                "UPDATE users SET wallet_balance = ?, inventory = ?, equipped = ? WHERE id = ?",
                (
                    new_balance,
                    json.dumps(inventory, ensure_ascii=False, separators=(",", ":")),
                    json.dumps(equipped, ensure_ascii=False, separators=(",", ":")),
                    user_id,
                ),
            )
            return {
                "profile": self._profile(self._user_row(user_id)),
                "wonItem": won_item,
                "duplicate": duplicate,
                "refund": refund,
                "case": case,
            }

    def equip_shop_item(self, user_id: int, slot: str, item_id: Optional[str], catalog: dict, valid_slots: tuple) -> dict:
        """Trang bị hoặc gỡ vật phẩm đã sở hữu theo từng vị trí (slot)."""
        slot = str(slot or "").strip()
        if slot not in valid_slots:
            raise AccountError("Vị trí trang bị không hợp lệ.")
        with self._lock, self._db:
            row = self._user_row(user_id)
            if row is None:
                raise AccountError("Tài khoản không tồn tại.")
            try:
                inventory = json.loads(row["inventory"] or "[]")
                if not isinstance(inventory, list):
                    inventory = []
            except ValueError:
                inventory = []
            try:
                equipped = json.loads(row["equipped"] or "{}")
                if not isinstance(equipped, dict):
                    equipped = {}
            except ValueError:
                equipped = {}
            if not item_id:
                equipped.pop(slot, None)
            else:
                item_id = str(item_id).strip()
                item = catalog.get(item_id)
                if not item or item.get("slot") != slot:
                    raise AccountError("Vật phẩm không khớp vị trí trang bị.")
                if item_id not in inventory:
                    raise AccountError("Bạn chưa sở hữu vật phẩm này.")
                equipped[slot] = item_id
            self._db.execute(
                "UPDATE users SET equipped = ? WHERE id = ?",
                (json.dumps(equipped, ensure_ascii=False, separators=(",", ":")), user_id),
            )
            return self._profile(self._user_row(user_id))

    def execute_trade(self, user_a: int, items_a: list, user_b: int, items_b: list) -> Tuple[dict, dict]:
        """Đổi đồ giữa hai tài khoản: được tất cả hoặc không đổi gì. Không đụng tới ví.

        Kiểm tra lại trên dữ liệu mới nhất, vì kho đồ có thể đã thay đổi từ lúc đặt lên bàn.
        """
        if user_a == user_b:
            raise AccountError("Trao đổi không hợp lệ.")
        with self._lock, self._db:
            sides = []
            for user_id, give, get in ((user_a, items_a, items_b), (user_b, items_b, items_a)):
                row = self._user_row(user_id)
                if row is None:
                    raise AccountError("Tài khoản không tồn tại.")
                prof = self._profile(row)
                name = prof["displayName"] or prof["username"]
                if len(set(give)) != len(give) or any(i not in prof["inventory"] for i in give):
                    raise AccountError(f"{name} không còn sở hữu vật phẩm đã đặt.")
                if any(i in prof["inventory"] for i in get):
                    raise AccountError(f"{name} đã có vật phẩm này rồi.")
                inventory = [i for i in prof["inventory"] if i not in give] + list(get)
                equipped = {slot: i for slot, i in prof["equipped"].items() if i not in give}
                sides.append((inventory, equipped, user_id))
            for inventory, equipped, user_id in sides:
                self._db.execute(
                    "UPDATE users SET inventory = ?, equipped = ? WHERE id = ?",
                    (json.dumps(inventory, separators=(",", ":")),
                     json.dumps(equipped, separators=(",", ":")), user_id),
                )
            # Hai cột money là của bản đầu còn cho đổi VNĐ; bảng đã có trên máy thật nên giữ nguyên, luôn ghi 0
            self._db.execute(
                "INSERT INTO trades (traded_at, user_a, items_a, money_a, user_b, items_b, money_b)"
                " VALUES (?, ?, ?, 0, ?, ?, 0)",
                (time.time(), user_a, json.dumps(items_a), user_b, json.dumps(items_b)),
            )
            return self._profile(self._user_row(user_a)), self._profile(self._user_row(user_b))

    def top_wallet_leaderboard(self, limit: int = 10) -> list:
        """Top tài khoản có số dư VNĐ cao nhất trong game."""
        limit = max(1, min(50, int(limit)))
        with self._lock:
            rows = self._db.execute(
                "SELECT id, username, display_name, wallet_balance"
                " FROM users ORDER BY wallet_balance DESC, id ASC LIMIT ?",
                (limit,),
            ).fetchall()
        return [
            {
                "rank": idx + 1,
                "id": r["id"],
                "name": r["display_name"] or r["username"],
                "username": r["username"],
                "balance": int(r["wallet_balance"]),
            }
            for idx, r in enumerate(rows)
        ]

    def recent_matches(self, user_id: int, limit: int = 10, mode: str = "aram") -> list:
        with self._lock:
            rows = self._db.execute(
                "SELECT played_at, hero_id, team, won, kills, deaths, assists, level, duration, mode, score, dmg"
                " FROM match_history WHERE user_id = ? AND mode = ? ORDER BY played_at DESC, id DESC LIMIT ?",
                (user_id, mode, limit),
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
                "mode": r["mode"],
                "score": r["score"],
                "dmg": r["dmg"],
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
            hero_stats = _load_dict(row["hero_stats"])
            _add_result(hero_stats.setdefault(str(hero_id), {}), won, kills, deaths, assists)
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

    def record_fps_match(self, user_id: int, hero_id: str, squad: int, won: bool, kills: int, deaths: int,
                         assists: int, dmg: int, score: str, duration: float):
        """Lưu một trận VALORANT. Thành tích để riêng trong `fps_stats`, không cộng vào thành tích ARAM."""
        with self._lock, self._db:
            row = self._user_row(user_id)
            if row is None:
                return
            stats = _load_dict(row["fps_stats"])
            _add_result(stats, won, kills, deaths, assists)
            stats["losses"] = stats["matches"] - stats["wins"]
            _add_result(stats.setdefault("heroes", {}).setdefault(str(hero_id), {}), won, kills, deaths, assists)
            self._db.execute("UPDATE users SET fps_stats = ? WHERE id = ?",
                             (json.dumps(stats, separators=(",", ":")), user_id))
            self._db.execute(
                "INSERT INTO match_history (user_id, played_at, hero_id, team, won, kills, deaths, assists,"
                " level, duration, mode, score, dmg) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'valorant', ?, ?)",
                (user_id, time.time(), str(hero_id), str(squad), int(won), kills, deaths, assists,
                 float(duration), score, int(dmg)),
            )
