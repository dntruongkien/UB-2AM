"""Tài khoản, lưu trận và Elo của Cầu Lông 2AM, chạy qua server thật với DB tạm."""
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from aiohttp.test_utils import AioHTTPTestCase

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "cau-long"))
import online_server  # noqa: E402
import ranking  # noqa: E402


class Base(AioHTTPTestCase):
    async def get_application(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        real = ranking.Accounts
        with mock.patch.object(online_server, "Accounts", lambda send: real(Path(self.tmp.name) / "p.db", send)):
            app = online_server.make_app()
        self.addCleanup(online_server.accounts.store.close)
        online_server.rooms.clear()
        return app

    async def post(self, path, body, token="", status=200):
        r = await self.client.post(f"/api/{path}", json=body, headers={"Authorization": f"Bearer {token}"})
        data = await r.json()
        self.assertEqual(r.status, status, data)
        return data

    async def user(self, name):
        return (await self.post("dang-ky", {"username": name, "password": "matkhau1", "name": name.title()}))["token"]

    async def me(self, token):
        return (await (await self.client.get("/api/toi", headers={"Authorization": f"Bearer {token}"})).json())["user"]

    async def until(self, ws, kind):
        while True:
            d = await ws.receive_json(timeout=3)
            if d["t"] == kind:
                return d

    async def match(self, a, b):
        one, two = await self.client.ws_connect("/ws"), await self.client.ws_connect("/ws")
        await one.send_json({"t": "create", "name": "A", "rules": "nhanh", "auth": a})
        code = (await self.until(one, "room"))["code"]
        await two.send_json({"t": "join", "name": "B", "code": code, "auth": b})
        self.start = await self.until(one, "start")
        await self.until(two, "start")
        return one, two

    @staticmethod
    def result(w, s=(7, 3)):
        return {"t": "result", "w": w, "s": list(s), "g": [int(w == 0), int(w == 1)], "st": {"smashes": 5, "topSmash": 210}}


class AccountTest(Base):
    async def test_dang_ky_dang_nhap(self):
        await self.user("kien")
        await self.post("dang-ky", {"username": "KIEN", "password": "matkhau1"}, status=400)
        await self.post("dang-ky", {"username": "a b", "password": "matkhau1"}, status=400)
        await self.post("dang-ky", {"username": "ngan", "password": "123"}, status=400)
        await self.post("dang-nhap", {"username": "kien", "password": "sai"}, status=400)
        token = (await self.post("dang-nhap", {"username": "Kien", "password": "matkhau1"}))["token"]
        await self.post("luu", {"name": "Kiên", "settings": {"keys": {"x": 1}}}, token)
        me = await self.me(token)
        self.assertEqual((me["name"], me["settings"]), ("Kiên", {"keys": {"x": 1}}))
        await self.post("luu", {"settings": {"x": "y" * 9000}}, token, status=400)
        await self.post("dang-xuat", {}, token)
        await self.post("luu", {}, token, status=401)

    async def test_doi_mat_khau_dang_xuat_may_khac(self):
        old = await self.user("kien")
        new = (await self.post("dang-nhap", {"username": "kien", "password": "matkhau1"}))["token"]
        await self.post("doi-mat-khau", {"old": "sai", "password": "matkhau2"}, new, status=400)
        await self.post("doi-mat-khau", {"old": "matkhau1", "password": "matkhau2"}, new)
        await self.post("luu", {}, old, status=401)
        await self.post("luu", {}, new)

    async def test_do_mat_khau_bi_chan(self):
        await self.user("kien")
        for _ in range(8):
            await self.post("dang-nhap", {"username": "kien", "password": "sai"}, status=400)
        d = await self.post("dang-nhap", {"username": "kien", "password": "matkhau1"}, status=400)
        self.assertIn("10 phút", d["error"])

    async def test_khong_tai_duoc_file_du_lieu(self):
        for path in ("/data/players.db", "/js/..%2fdata%2fplayers.db", "/ranking.py"):
            self.assertEqual((await self.client.get(path)).status, 404)


class MatchTest(Base):
    async def test_tinh_elo_va_xep_hang(self):
        a, b = await self.user("an"), await self.user("binh")
        one, two = await self.match(a, b)
        self.assertTrue(self.start["acc"]["ranked"])
        await one.send_json(self.result(0))
        await two.send_json(self.result(0))
        got = await self.until(one, "elo")
        self.assertEqual((got["before"], got["after"]), (1000, 1020))
        self.assertEqual((await self.until(two, "elo"))["after"], 980)
        await two.send_json(self.result(1))                       # báo lại sau khi đã chốt: bỏ qua
        board = await (await self.client.get("/api/bang-xep-hang")).json()
        self.assertEqual([(r["rank"], r["username"], r["elo"]) for r in board["rows"]], [(1, "an", 1020), (2, "binh", 980)])
        me = await self.me(a)
        self.assertEqual((me["total"]["wins"], me["total"]["topSmash"]), (1, 210))
        self.assertEqual((me["recent"][0]["vs"], me["recent"][0]["score"], me["recent"][0]["elo"]), ("Binh", [7, 3], 20))
        await one.send_json({"t": "again"})                       # đấu lại là trận mới
        await two.send_json({"t": "again"})
        self.assertEqual((await self.until(one, "start"))["acc"]["elos"], [1020, 980])

    async def test_khach_thi_khong_tinh_elo_nhung_van_luu(self):
        a = await self.user("an")
        one, two = await self.match(a, "")
        self.assertFalse(self.start["acc"]["ranked"])
        await one.send_json(self.result(1, (3, 7)))
        await two.send_json(self.result(1, (3, 7)))
        self.assertNotIn("after", await self.until(one, "elo"))
        me = await self.me(a)
        self.assertEqual((me["total"]["matches"], me["ratings"]["don"]["matches"], me["recent"][0]["vs"]), (1, 0, "B"))

    async def test_mot_tai_khoan_hai_may(self):
        a = await self.user("an")
        one, two = await self.match(a, a)
        await one.send_json(self.result(0))
        await two.send_json(self.result(0))
        await one.send_json({"t": "ping"})
        await self.until(one, "pong")
        self.assertEqual((await self.me(a))["total"]["matches"], 0)

    async def test_bao_khac_nhau_thi_khong_luu(self):
        a, b = await self.user("an"), await self.user("binh")
        one, two = await self.match(a, b)
        await one.send_json(self.result(0))
        await two.send_json(self.result(1))
        self.assertIn("khác nhau", (await self.until(one, "elo"))["text"])
        self.assertEqual((await self.me(a))["total"]["matches"], 0)

    async def test_chi_ben_thang_bao(self):
        a, b = await self.user("an"), await self.user("binh")
        with mock.patch.object(ranking, "REPORT_WAIT", 0.05):
            one, two = await self.match(a, b)
            await one.send_json(self.result(0))
            self.assertNotIn("after", await self.until(one, "elo"))
            one, two = await self.match(a, b)
            await two.send_json(self.result(0))                   # bên thua tự nhận thì tin
            self.assertEqual((await self.until(one, "elo"))["after"], 1020)

    async def test_roi_phong_giua_tran_la_thua(self):
        a, b = await self.user("an"), await self.user("binh")
        one, two = await self.match(a, b)
        await two.send_json({"t": "leave"})                       # chưa có điểm nào: không tính
        await self.until(one, "gone")
        self.assertEqual((await self.me(b))["total"]["matches"], 0)
        one, two = await self.match(a, b)
        await two.send_json({"t": "score", "s": [1, 4], "g": [0, 0]})
        await two.send_json({"t": "leave"})
        self.assertEqual((await self.until(one, "elo"))["after"], 1020)
        await self.until(one, "gone")
        self.assertTrue((await self.me(b))["recent"][0]["forfeit"])

    async def test_rot_mang_chi_thua_khi_dang_bi_dan(self):
        a, b = await self.user("an"), await self.user("binh")
        for score, matches in (((1, 4), 0), ((4, 1), 1)):
            with mock.patch.object(online_server, "KEEP_SEAT", 0.1):
                one, two = await self.match(a, b)
                await one.send_json({"t": "score", "s": score, "g": [0, 0]})
                await one.send_json({"t": "ping"})
                await self.until(one, "pong")
                await two.close()
                await self.until(one, "gone")
            self.assertEqual((await self.me(b))["ratings"]["don"]["matches"], matches)


class DoublesTest(Base):
    async def play(self, tokens, leaver=None):
        """Phòng 2vs2 giả: online_server bản này chưa có đánh đôi, ranking.py thì đã sẵn."""
        acc, sent = online_server.accounts, []

        async def send(ws, d):
            sent.append((ws, d))
        acc.send = send
        seats = [SimpleNamespace(name=f"N{i}", slot=i, user=acc.store.user_id(t), ws=SimpleNamespace(closed=False, i=i))
                 for i, t in enumerate(tokens)]
        room = SimpleNamespace(seats=seats, rules="nhanh", doubles=True)
        info = await acc.begin(room)
        acc.on_score(room, {"s": [3, 2], "g": [0, 0]})
        if leaver is not None:
            seats[leaver].ws = None
            await acc.on_leave(room, seats[leaver])
            room.seats = [s for s in seats if s.ws]
        for s in list(room.seats):
            await acc.on_result(room, s, self.result(1, (5, 7)))
        if room.track.timer:
            await acc.settle(room, room.track)
        return info, sent

    async def test_danh_doi(self):
        tokens = [await self.user(n) for n in ("an", "binh", "chi", "dung")]
        info, sent = await self.play(tokens)
        self.assertTrue(info["ranked"])
        self.assertEqual([d["after"] for _, d in sent], [980, 1020, 980, 1020])
        info, sent = await self.play(tokens, leaver=0)            # người bỏ giữa trận vẫn chịu kết quả của đội
        ratings = [(await self.me(t))["ratings"] for t in tokens]
        self.assertEqual([r["doi"]["matches"] for r in ratings], [2, 2, 2, 2])
        self.assertEqual(ratings[0]["don"]["matches"], 0)
        board = await (await self.client.get("/api/bang-xep-hang?loai=doi")).json()
        self.assertTrue(board["doubles"])
        self.assertEqual(board["rows"][0]["rank"], board["rows"][1]["rank"])

    async def test_co_may_thi_khong_tinh_elo(self):
        tokens = [await self.user(n) for n in ("an", "binh")]
        info, _ = await self.play(tokens)
        self.assertFalse(info["ranked"])
        self.assertEqual((await self.me(tokens[1]))["total"]["wins"], 1)


class EloTest(unittest.TestCase):
    def test_thang_nguoi_manh_duoc_nhieu_hon(self):
        self.assertGreater(ranking.elo_change(1000, 1200, True, 20), ranking.elo_change(1200, 1000, True, 20))
        self.assertEqual(ranking.elo_change(1000, 1000, True, 20), 12)
        self.assertEqual(ranking.elo_change(2000, 100, True, 20), 1)

    def test_sao_luu(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = ranking.Store(Path(tmp) / "p.db")
            store.register("kien", "matkhau1")
            store.backup()
            copy = ranking.Store(next((Path(tmp) / "sao-luu").glob("*.db")))
            self.assertEqual([u["username"] for u in copy.users()], ["kien"])
            copy.close()
            store.close()


if __name__ == "__main__":
    unittest.main()
