"""Mở server game và link Cloudflare cho bạn bè trong một cửa sổ.

Bấm đúp mo-server.bat (hoặc chạy: python mo_server.py). Trong cửa sổ:
  R + Enter  chạy lại server để nhận code mới, link giữ nguyên
  L + Enter  mở link mới (chỉ khi link cũ hỏng)
  Q + Enter  tắt tất cả
"""
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PORT = int(os.environ.get("PORT", 8080))
LINK_RE = re.compile(r"https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com")
QUICK_CRASH = 10.0  # server tắt trước chừng này giây thì coi là lỗi ngay lúc mở
MAX_QUICK_CRASHES = 3


def say(text=""):
    print(text, flush=True)


def port_open():
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", PORT)) == 0


def ensure_packages():
    try:
        import aiohttp  # noqa: F401
        return True
    except ImportError:
        say("Lần đầu mở: đang cài thư viện cần thiết...")
        return subprocess.call([sys.executable, "-m", "pip", "install", "-r", str(ROOT / "requirements.txt")]) == 0


def find_cloudflared():
    found = shutil.which("cloudflared")
    if found:
        return found
    for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles")):
        exe = Path(base or "", "cloudflared", "cloudflared.exe")
        if base and exe.exists():
            return str(exe)
    return None


def copy_to_clipboard(text):
    if sys.platform != "win32":
        return False
    try:
        return subprocess.run(["clip"], input=text.encode("ascii"), timeout=5).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def keep_awake(on):
    """Không cho máy tự Sleep khi đang mở server (màn hình vẫn tắt bình thường)."""
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.kernel32.SetThreadExecutionState(0x80000001 if on else 0x80000000)


def stop(proc):
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(10)
        except subprocess.TimeoutExpired:
            proc.kill()


class Launcher:
    def __init__(self):
        self.lock = threading.RLock()
        self.server = None
        self.tunnel = None
        self.link = None
        self.closing = False
        self.gave_up = False  # server lỗi liên tục, đang chờ người dùng gõ R

    # ---------- server game ----------
    def start_server(self):
        self.server = subprocess.Popen([sys.executable, str(ROOT / "server" / "app.py")], cwd=ROOT)
        return self.server

    def watch_server(self):
        """Server tự tắt vì lỗi thì mở lại. Lỗi liên tục ngay lúc mở thì dừng để còn đọc lỗi."""
        crashes = 0
        while not self.closing:
            with self.lock:  # chờ R chạy xong, để không bắt gặp lúc đang đổi server
                proc, began = self.server, time.monotonic()
            proc.wait()
            with self.lock:
                if self.closing or self.server is not proc:
                    crashes = 0
                    continue  # tắt có chủ ý (R hoặc Q)
                crashes = crashes + 1 if time.monotonic() - began < QUICK_CRASH else 1
                if crashes < MAX_QUICK_CRASHES:
                    say("\n[!] Server vừa tắt vì lỗi, đang mở lại...")
                    time.sleep(1)
                    self.start_server()
                    continue
            self.gave_up = True
            say("\n[!] Server lỗi liên tục, đã dừng. Xem lỗi ở trên, sửa xong thì gõ R rồi Enter.")
            while not self.closing and self.server is proc:
                time.sleep(0.2)
            crashes = 0
            self.gave_up = False

    def restart_server(self):
        with self.lock:
            old, self.server = self.server, None
            stop(old)
            self.start_server()
        say("Đã chạy lại server. Link giữ nguyên, người chơi tải lại trang (F5) là thấy bản mới.")

    # ---------- link cho bạn bè ----------
    def start_tunnel(self):
        exe = find_cloudflared()
        if not exe:
            say("\n[!] Chưa có cloudflared nên chưa tạo được link cho bạn bè. Cài bằng lệnh:")
            say("      winget install Cloudflare.cloudflared")
            say("    rồi đóng cửa sổ này và mở lại. Bạn vẫn chơi được trên máy này và trong cùng mạng Wi-Fi.")
            return
        self.link = None
        say("\nĐang xin link Cloudflare...")
        # http2: đường mặc định (quic) hay bị nhà mạng chặn
        self.tunnel = subprocess.Popen(
            [exe, "tunnel", "--protocol", "http2", "--url", f"http://localhost:{PORT}"],
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            encoding="utf-8", errors="replace")
        threading.Thread(target=self.read_tunnel, args=(self.tunnel,), daemon=True).start()

    def read_tunnel(self, proc):
        tail = []
        for line in proc.stdout:  # phải đọc liên tục, nếu không cloudflared bị nghẽn
            tail = (tail + [line.rstrip()])[-6:]
            found = LINK_RE.search(line)
            if found and not self.link:
                self.link = found.group()
                self.show_link()
        if not self.closing and self.tunnel is proc:
            say("\n[!] cloudflared đã tắt. Gõ L rồi Enter để mở link mới. Dòng cuối của nó:")
            say("\n".join("      " + t for t in tail))

    def show_link(self):
        copied = copy_to_clipboard(self.link)
        say("\n" + "=" * 64)
        say(f"  LINK CHO BẠN BÈ:  {self.link}")
        if copied:
            say("  (đã chép sẵn, chỉ cần dán gửi đi)")
        say("  Link mới có thể mất 5 đến 20 phút mới vào được. Cứ để yên cửa sổ này.")
        say("=" * 64)
        self.show_help()

    @staticmethod
    def show_help():
        say("  R = chạy lại server (giữ link)   L = link mới   Q = tắt      (gõ chữ rồi Enter)")

    # ---------- chạy ----------
    def run(self):
        if port_open():
            say(f"[!] Cổng {PORT} đang được dùng, có thể server đã mở ở cửa sổ khác. Hãy đóng cửa sổ đó rồi mở lại.")
            return 1
        if not ensure_packages():
            say("[!] Không cài được thư viện. Kiểm tra mạng rồi mở lại.")
            return 1
        keep_awake(True)
        try:
            self.start_server()
            threading.Thread(target=self.watch_server, daemon=True).start()
            for _ in range(60):
                if self.gave_up or port_open():
                    break
                time.sleep(0.5)
            else:
                say("[!] Server chưa mở được sau 30 giây, xem lỗi ở trên.")
            if not self.gave_up:
                say(f"\nChơi trên máy này: http://localhost:{PORT}")
            self.start_tunnel()
            self.show_help()
            self.commands()
        except KeyboardInterrupt:
            pass
        finally:
            say("\nĐang tắt...")
            self.closing = True
            stop(self.tunnel)
            stop(self.server)
            keep_awake(False)
        return 0

    def commands(self):
        while True:
            try:
                cmd = input().strip().lower()
            except EOFError:
                return
            if cmd == "r":
                self.restart_server()
            elif cmd == "l":
                old, self.tunnel = self.tunnel, None
                stop(old)
                self.start_tunnel()
            elif cmd == "q":
                return
            elif cmd:
                self.show_help()


if __name__ == "__main__":
    sys.exit(Launcher().run())
