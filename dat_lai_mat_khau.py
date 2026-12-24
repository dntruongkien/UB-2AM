"""Đặt lại mật khẩu cho người chơi quên mật khẩu.

Bấm đúp dat-lai-mat-khau.bat (hoặc chạy: python dat_lai_mat_khau.py) trên máy mở server.
Server đang chạy hay đã tắt đều được. Chỉ đổi mật khẩu; ví, đồ và thành tích giữ nguyên.
"""
import os
import secrets
import sqlite3
import sys
import time
import unicodedata
from pathlib import Path

from mo_server import copy_to_clipboard, say
from server.accounts import AccountError, AccountStore

ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("UB2AM_DB", ROOT / "data" / "accounts.db"))
LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"  # bỏ i, l, o, 0, 1 cho khỏi đọc nhầm
PASSWORD_LENGTH = 8


def new_password():
    return "".join(secrets.choice(LETTERS) for _ in range(PASSWORD_LENGTH))


def same(text):
    return unicodedata.normalize("NFC", text).strip().casefold()


def show(text):
    """Bỏ ký tự điều khiển, để tên lạ không phá được cửa sổ."""
    return "".join(c for c in text if c.isprintable())


def find(people, text):
    """Tên tài khoản là duy nhất nên được ưu tiên; tên trong game thì có thể trùng nhau."""
    want = same(text)
    return ([p for p in people if same(p["username"]) == want]
            or [p for p in people if same(p["displayName"]) == want])


def line(person):
    seen = time.strftime("%d/%m/%Y %H:%M", time.localtime(person["lastLogin"])) if person["lastLogin"] else "chưa rõ"
    return f"  {person['username']:<20}  {show(person['displayName']) or '(chưa đặt tên)':<16}  {seen}"


def choose(people):
    """Hỏi tới khi ra đúng một người. None nếu chủ server bỏ trống để thoát."""
    while True:
        text = input("\nTên tài khoản hoặc tên trong game (để trống là thoát): ")
        if not text.strip():
            return None
        found = find(people, text)
        if len(found) == 1:
            return found[0]
        if found:
            say("Có nhiều người cùng tên trong game này. Gõ tên tài khoản (cột đầu):")
            for person in found:
                say(line(person))
        else:
            say("Không thấy ai tên như vậy. Xem lại danh sách ở trên.")


def run():
    if not DB_PATH.exists():
        say(f"Không thấy file tài khoản: {DB_PATH}")
        return 1
    store = AccountStore(DB_PATH)
    people = store.list_accounts()
    if not people:
        say("Chưa có tài khoản nào.")
        return 1
    say(f"  {'TÀI KHOẢN':<20}  {'TÊN TRONG GAME':<16}  ĐĂNG NHẬP GẦN NHẤT")
    for person in people:
        say(line(person))

    person = choose(people)
    if person is None:
        say("Đã thoát, không đổi gì.")
        return 0
    name = person["username"]
    say(f"\nSẽ đặt mật khẩu mới cho {name} ({show(person['displayName']) or 'chưa đặt tên'}).")
    say("Mật khẩu cũ mất hiệu lực và mọi máy đang đăng nhập tài khoản này bị đăng xuất.")
    if same(input("Gõ C rồi Enter để đồng ý: ")) != "c":
        say("Đã thoát, không đổi gì.")
        return 0

    password = new_password()
    store.reset_password(person["id"], password)
    copied = copy_to_clipboard(f"Tai khoan: {name} - Mat khau moi: {password}")
    say("\n" + "=" * 56)
    say(f"  Tài khoản:     {name}")
    say(f"  Mật khẩu mới:  {password}")
    if copied:
        say("  (đã chép sẵn, chỉ cần dán gửi đi)")
    say("=" * 56)
    say("Đăng nhập xong thì bấm vào tên mình ở sảnh để đổi sang mật khẩu riêng.")
    say("Nếu game báo sai quá nhiều lần thì chờ 5 phút rồi thử lại.")
    return 0


def main():
    try:
        return run()
    except (EOFError, KeyboardInterrupt):
        say("\nĐã thoát, không đổi gì.")
        return 1
    except AccountError as exc:
        say(f"Không đổi được: {exc}")
        return 1
    except sqlite3.Error as exc:
        say(f"Không ghi được file tài khoản ({exc}). Mật khẩu chưa đổi, hãy thử lại.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
