"""Máy chủ của Thể Thao 2AM: gửi trang của sảnh và các môn, kèm phòng online và tài khoản của từng môn.

    python may_chu.py            chơi trên máy này (cổng 8090, chỉ máy này vào được), không cần cài thêm gì
    python may_chu.py --online   thêm phòng online, tài khoản, Elo (cổng 8091, cần aiohttp). choi_online.py gọi kiểu này
"""
import http.server
import importlib.util
import os
import sys
import webbrowser
from pathlib import Path
from urllib.parse import unquote, urlsplit

GAME = Path(__file__).resolve().parent.parent
MON = ("cau-long", "bong-ro")                        # thêm môn mới: thêm thư mục ở đây và một mục trong js/mon.js
FOLDERS = ("the-thao", *MON)
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
         ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png",
         ".jpg": "image/jpeg", ".webp": "image/webp", ".glb": "model/gltf-binary", ".mp3": "audio/mpeg", ".ogg": "audio/ogg",
         ".wav": "audio/wav"}                        # đuôi khác (.py, .db, .bat) không bao giờ gửi ra trình duyệt
PRIVATE = ("data", "__pycache__", "node_modules")
HEADERS = {"Cache-Control": "no-cache"}


def find(raw):
    """Đường dẫn trên web -> ("to", địa chỉ khác), ("file", Path) hoặc None."""
    url = urlsplit(raw)
    query = f"?{url.query}" if url.query else ""
    path = unquote(url.path)
    if path == "/":                                  # phải trả mã 200: mo_server.py nhìn mã này để biết link đã chạy
        return ("file", GAME / "the-thao" / "goc.html")
    parts = path.strip("/").split("/")
    if parts[0] not in FOLDERS or any(p in PRIVATE or p.startswith(".") or "\\" in p or ":" in p for p in parts):
        return None
    if len(parts) == 1 and not path.endswith("/"):
        return ("to", f"/{parts[0]}/{query}")
    if path.endswith("/"):
        parts.append("index.html")
    root = GAME / parts[0]
    file = root.joinpath(*parts[1:]).resolve()
    if file.suffix.lower() not in TYPES or not file.is_relative_to(root) or not file.is_file():
        return None
    return ("file", file)


# ---------- Một máy ----------
class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self, body=True):
        found = find(self.path)
        if not found:
            self.send_error(404)
            return
        kind, value = found
        if kind == "to":
            self.send_response(302)
            self.send_header("Location", value)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        data = value.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", TYPES[value.suffix.lower()])
        self.send_header("Content-Length", str(len(data)))
        for k, v in HEADERS.items():
            self.send_header(k, v)
        self.end_headers()
        if body:
            self.wfile.write(data)

    def do_HEAD(self):
        self.do_GET(body=False)

    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    # Trên Windows, SO_REUSEADDR cho phép hai chương trình chiếm chung một cổng; tắt đi để dò đúng cổng trống.
    allow_reuse_address = os.name != "nt"


def local():
    first = int(os.environ.get("PORT", 8090))
    for port in range(first, first + 20):
        if port == 8091 and first != 8091:           # cổng của bản online
            continue
        try:
            server = Server(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    else:
        sys.exit("Không tìm được cổng trống.")
    url = f"http://localhost:{port}"
    print(f"Thể Thao 2AM đang chạy ở {url}\nĐóng cửa sổ này để tắt.", flush=True)
    if port != first:
        print(f"Cổng {first} đang bận, có thể do cửa sổ game cũ còn mở. Đóng cửa sổ đó rồi mở lại\n"
              "thì mới thấy tên và quần áo đã lưu.", flush=True)
    if "--khong-mo" not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


# ---------- Online ----------
def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


def make_app():
    """Lấy nguyên server cầu lông (phòng /ws, tài khoản /api), thêm trang của sảnh và server riêng của môn khác."""
    from aiohttp import web
    sys.path.insert(0, str(GAME / "cau-long"))
    import online_server as badminton

    @web.middleware
    async def pages(request, handler):
        if request.path == "/ws" or request.path.startswith(("/ws/", "/api/")):
            return await handler(request)
        found = find(request.raw_path)
        if not found or request.method not in ("GET", "HEAD"):
            raise web.HTTPNotFound()
        kind, value = found
        if kind == "to":
            raise web.HTTPFound(value)
        return web.FileResponse(value, headers={**HEADERS, "Content-Type": TYPES[value.suffix.lower()]})

    app = badminton.make_app()
    app.middlewares.append(pages)
    app["share_link"] = badminton.share_link         # {"link": địa chỉ gửi bạn bè, "wifi": chỉ dùng chung Wi-Fi}
    app["accounts"] = badminton.accounts
    for name in MON[1:]:                             # môn khác có online.py với hàm setup(app) thì gắn vào
        file = GAME / name / "online.py"
        if file.is_file():
            try:
                load(f"online_{name.replace('-', '_')}", file).setup(app)
            except Exception as err:                 # một môn hỏng không được kéo theo cả server
                print(f"Phần online của {name} bị lỗi, tạm tắt: {err!r}", flush=True)
    return app


def online():
    from aiohttp import web
    port = int(os.environ.get("PORT", 8091))
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.winmm.timeBeginPeriod(1)
    print(f"Server Thể Thao 2AM online: http://localhost:{port}", flush=True)
    web.run_app(make_app(), host="0.0.0.0", port=port, print=None)


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")
    online() if "--online" in sys.argv else local()
