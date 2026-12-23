"""Mở server game và link Cloudflare cho bạn bè trong một cửa sổ.

Bấm đúp mo-server.bat (hoặc chạy: python mo_server.py). Trong cửa sổ:
  R + Enter  chạy lại server để nhận code mới, link giữ nguyên
  K + Enter  kiểm tra ngay xem link đã vào được chưa
  L + Enter  mở link mới (chỉ khi link cũ hỏng)
  Q + Enter  tắt tất cả
"""
import http.client
import json
import os
import re
import shutil
import socket
import ssl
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
CHECK_EVERY = 10.0  # giây giữa hai lần tự kiểm tra link
REPORT_EVERY = 60.0  # chưa vào được thì mỗi chừng này giây báo một lần
DNS_SERVERS = (("1.1.1.1", "/dns-query"), ("8.8.8.8", "/resolve"))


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


def lookup(host):
    """Địa chỉ IP của link, None nếu link chưa có trên mạng.

    Hỏi thẳng Cloudflare/Google thay vì hỏi Windows: hỏi Windows lúc link chưa có thì máy
    sẽ nhớ câu trả lời "không có" thêm một lúc, link chạy rồi mà vẫn không vào được.
    """
    for server, path in DNS_SERVERS:
        conn = http.client.HTTPSConnection(server, timeout=6)
        try:
            conn.request("GET", f"{path}?name={host}&type=A", headers={"Accept": "application/dns-json"})
            answers = json.loads(conn.getresponse().read()).get("Answer") or []
            return next((a["data"] for a in answers if a.get("type") == 1), None)
        except (OSError, ValueError, http.client.HTTPException):
            continue
        finally:
            conn.close()
    # Mạng chặn cả hai máy chủ trên: đành hỏi Windows
    try:
        return socket.getaddrinfo(host, 443, socket.AF_INET)[0][4][0]
    except socket.gaierror:
        return None


def fetch_status(host, ip):
    """Mở trang chủ qua link như một người chơi ở ngoài, trả về mã HTTP."""
    conn = http.client.HTTPSConnection(host, timeout=10)
    raw = socket.create_connection((ip, 443), timeout=10)
    try:
        conn.sock = ssl.create_default_context().wrap_socket(raw, server_hostname=host)
        conn.request("GET", "/", headers={"User-Agent": "Mozilla/5.0"})
        return conn.getresponse().status
    finally:
        conn.close()
        raw.close()


def check_link(link):
    """(vào được chưa, lời giải thích)."""
    host = link.split("//", 1)[1]
    try:
        ip = lookup(host)
        if not ip:
            return False, "link chưa lên mạng, chờ thêm"
        status = fetch_status(host, ip)
    except (OSError, http.client.HTTPException) as exc:
        return False, f"chưa kết nối được ({exc})"
    if status == 200:
        return True, "link đã vào được"
    if status == 502:
        return False, "link chạy rồi nhưng server game đang tắt"
    if status == 530:
        return False, "Cloudflare chưa nối tới máy này, chờ thêm"
    return False, f"Cloudflare trả về lỗi {status}"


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
                threading.Thread(target=self.wait_for_link, args=(self.link,), daemon=True).start()
        if not self.closing and self.tunnel is proc:
            say("\n[!] cloudflared đã tắt. Gõ L rồi Enter để mở link mới. Dòng cuối của nó:")
            say("\n".join("      " + t for t in tail))

    def show_link(self):
        copied = copy_to_clipboard(self.link)
        say("\n" + "=" * 64)
        say(f"  LINK CHO BẠN BÈ:  {self.link}")
        if copied:
            say("  (đã chép sẵn, chỉ cần dán gửi đi)")
        say("  Link mới có thể mất 5 đến 20 phút mới vào được. Cứ để yên cửa sổ này,")
        say("  vào được là ở đây báo ngay.")
        say("=" * 64)
        self.show_help()

    def wait_for_link(self, link):
        """Tự kiểm tra tới khi link vào được, rồi báo một lần kèm tiếng bíp."""
        began = reported = time.monotonic()
        while not self.closing and self.link == link:
            ok, why = check_link(link)
            if self.closing or self.link != link:
                return  # đã xin link khác trong lúc chờ
            now = time.monotonic()
            if ok:
                say(f"\a\n[OK] LINK ĐÃ VÀO ĐƯỢC, gửi bạn bè được rồi: {link}")
                return
            if now - reported >= REPORT_EVERY:
                reported = now
                say(f"  ... đã chờ {round((now - began) / 60)} phút: {why}.")
            time.sleep(CHECK_EVERY)

    def check_now(self):
        link = self.link
        if not link:
            say("Chưa có link để kiểm tra.")
            return
        say("Đang kiểm tra link...")
        ok, why = check_link(link)
        say(f"{'[OK]' if ok else '[CHƯA]'} {why[0].upper() + why[1:]}: {link}")

    @staticmethod
    def show_help():
        say("  K = kiểm tra link   R = chạy lại server (giữ link)   L = link mới   Q = tắt   (gõ chữ rồi Enter)")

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
            elif cmd == "k":
                self.check_now()
            elif cmd == "l":
                old, self.tunnel, self.link = self.tunnel, None, None
                stop(old)
                self.start_tunnel()
            elif cmd == "q":
                return
            elif cmd:
                self.show_help()


if __name__ == "__main__":
    sys.exit(Launcher().run())
