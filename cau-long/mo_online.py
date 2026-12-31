"""Mở phòng cầu lông online và link Cloudflare cho bạn bè. Dùng lại mo_server.py của UB-2AM.

Phím trong cửa sổ giống mo-server.bat: K kiểm tra link, R chạy lại server, L link mới, Q tắt.
"""
import os
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
try:
    import mo_server
except ImportError:
    sys.exit("Thiếu file mo_server.py ở thư mục cha. Giữ thư mục cau-long nằm trong D:\\DTK\\Game.")

mo_server.PORT = int(os.environ.get("PORT", 8091))
LINK_FILE = Path(tempfile.gettempdir()) / f"cau-long-link-{mo_server.PORT}.txt"


class Launcher(mo_server.Launcher):
    def start_server(self):
        env = {**os.environ, "PORT": str(mo_server.PORT), "CAU_LONG_LINK_FILE": str(LINK_FILE)}
        self.server = subprocess.Popen([sys.executable, str(HERE / "online_server.py")], cwd=HERE, env=env)
        return self.server

    def start_tunnel(self):
        LINK_FILE.unlink(missing_ok=True)
        super().start_tunnel()

    def show_link(self):
        LINK_FILE.write_text(self.link, encoding="ascii")   # để nút "Chép link" trong game lấy đúng link này
        super().show_link()


def open_browser():
    for _ in range(60):
        if mo_server.port_open():
            webbrowser.open(f"http://localhost:{mo_server.PORT}")
            return
        time.sleep(0.5)


if __name__ == "__main__":
    if "--khong-mo" not in sys.argv and not mo_server.port_open():
        threading.Thread(target=open_browser, daemon=True).start()
    try:
        code = Launcher().run()
    finally:
        LINK_FILE.unlink(missing_ok=True)
    sys.exit(code)
