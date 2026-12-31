"""Mở game cầu lông: chạy web server nhỏ chỉ trong máy này rồi mở trình duyệt."""
import functools
import http.server
import os
import sys
import webbrowser
from pathlib import Path


class Handler(http.server.SimpleHTTPRequestHandler):
    # Registry của Windows đôi khi gán .js thành text/plain, khi đó trình duyệt không chịu chạy.
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2"}

    def send_head(self):
        # Không đưa file tài khoản (data/players.db) ra trình duyệt
        if (Path(self.directory).resolve() / "data") in [p := Path(self.translate_path(self.path)).resolve(), *p.parents]:
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def main():
    root = Path(__file__).resolve().parent
    first = int(os.environ.get("PORT", 8090))
    for port in range(first, first + 20):
        try:
            server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=str(root)))
            break
        except OSError:
            continue
    else:
        sys.exit("Không tìm được cổng trống.")
    url = f"http://localhost:{port}"
    print(f"Cầu Lông 2AM đang chạy ở {url}\nĐóng cửa sổ này để tắt.", flush=True)
    if "--khong-mo" not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


# Trên Windows, SO_REUSEADDR cho phép hai chương trình chiếm chung một cổng; tắt đi để dò đúng cổng trống.
http.server.ThreadingHTTPServer.allow_reuse_address = os.name != "nt"

if __name__ == "__main__":
    main()
