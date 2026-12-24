"""Game không được phụ thuộc trang ngoài: mọi thư viện phải nằm sẵn trong public/."""
import json
import re
import unittest
from pathlib import Path

PUBLIC = Path(__file__).resolve().parent.parent / "public"
# Chỉ lấy câu lệnh import ở đầu dòng, bỏ qua chữ trong chú thích và chuỗi
IMPORT_RE = re.compile(r"""^(?:import\b|export\b|\}).*?\bfrom\s*['"]([^'"\n]+)['"]|^import\s*['"]([^'"\n]+)['"]|\bimport\(\s*['"]([^'"\n]+)['"]""", re.M)


def import_map():
    html = (PUBLIC / "index.html").read_text(encoding="utf-8")
    return json.loads(re.search(r'<script type="importmap">(.*?)</script>', html, re.S).group(1))["imports"]


class VendorTest(unittest.TestCase):
    def resolve(self, spec, src, imports):
        if spec.startswith("."):
            return (src.parent / spec).resolve()
        if spec.startswith("/"):
            return PUBLIC / spec[1:]
        key = max((k for k in imports if spec == k or (k.endswith("/") and spec.startswith(k))), key=len, default=None)
        self.assertIsNotNone(key, f"{src.name}: không có '{spec}' trong importmap")
        return PUBLIC / (imports[key] + spec[len(key):]).lstrip("/")

    def test_import_map_is_local(self):
        for name, url in import_map().items():
            self.assertTrue(url.startswith("/") and not url.startswith("//"), f"{name} trỏ ra ngoài: {url}")

    def test_every_import_exists(self):
        imports, missing, seen = import_map(), [], 0
        for src in [*PUBLIC.glob("js/**/*.js"), *PUBLIC.glob("vendor/three/addons/**/*.js")]:
            for spec in map("".join, IMPORT_RE.findall(src.read_text(encoding="utf-8"))):
                seen += 1
                if not self.resolve(spec, src, imports).is_file():
                    missing.append(f"{src.name}: {spec}")
        self.assertGreater(seen, 30)
        self.assertEqual(missing, [], "chép file còn thiếu vào public/vendor/three/addons, xem docs/ban-giao/server.md")


if __name__ == "__main__":
    unittest.main()
