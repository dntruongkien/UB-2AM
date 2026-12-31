"""Mở server online và link Cloudflare cho bạn bè. Dùng lại cau-long/mo_online.py, chỉ đổi server được chạy.

Phím trong cửa sổ: K kiểm tra link, R chạy lại server, L link mới, Q tắt.
"""
import os
import subprocess
import sys
import threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "cau-long"))
import mo_online


class Launcher(mo_online.Launcher):
    def start_server(self):
        env = {**os.environ, "PORT": str(mo_online.mo_server.PORT), "CAU_LONG_LINK_FILE": str(mo_online.LINK_FILE)}
        self.server = subprocess.Popen([sys.executable, str(HERE / "may_chu.py"), "--online"], cwd=HERE, env=env)
        return self.server


if __name__ == "__main__":
    if "--khong-mo" not in sys.argv and not mo_online.mo_server.port_open():
        threading.Thread(target=mo_online.open_browser, daemon=True).start()
    try:
        code = Launcher().run()
    finally:
        mo_online.LINK_FILE.unlink(missing_ok=True)
    sys.exit(code)
