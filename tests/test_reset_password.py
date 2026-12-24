"""Chủ server đặt lại mật khẩu cho người chơi, kể cả khi server đang mở cùng file dữ liệu."""
import contextlib
import io
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import dat_lai_mat_khau as tool
from server.accounts import AccountError, AccountStore


class ResetPasswordTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "accounts.db"
        self.server = AccountStore(self.path)  # đóng vai server đang chạy
        self.addCleanup(self.server._db.close)
        self.tokens = {}
        for user, name in (("binh_01", "Bình"), ("an_2", "Trùng"), ("an_3", "Trùng")):
            self.tokens[user], prof = self.server.register(user, "matkhaucu")
            self.server.update_profile(prof["id"], display_name=name)

    def run_tool(self, *answers):
        stores = []

        def open_store(path):
            stores.append(AccountStore(path))
            return stores[-1]

        out = io.StringIO()
        with mock.patch.object(tool, "DB_PATH", self.path), mock.patch.object(tool, "AccountStore", open_store), \
                mock.patch.object(tool, "copy_to_clipboard", return_value=False), \
                mock.patch("builtins.input", side_effect=[*answers, EOFError]), contextlib.redirect_stdout(out):
            code = tool.main()
        for s in stores:
            s._db.close()
        found = re.search(r"Mật khẩu mới:\s+(\S+)", out.getvalue())
        return code, out.getvalue(), found and found.group(1)

    def test_reset_while_server_has_file_open(self):
        before = self.server.user_for_token(self.tokens["binh_01"])
        code, _, password = self.run_tool(" bình ", "c")
        self.assertEqual(code, 0)
        gone = self.server.sessions_removed_outside(set(self.tokens.values()))
        self.assertEqual(gone, {self.tokens["binh_01"]})
        self.assertEqual(self.server.sessions_removed_outside(gone), set(), "chỉ báo một lần")
        with self.assertRaises(AccountError):
            self.server.login("binh_01", "matkhaucu")
        self.assertEqual(self.server.login("binh_01", password)[1], before, "ví, đồ, thành tích giữ nguyên")
        self.server.login("an_2", "matkhaucu")

    def test_same_ingame_name_needs_username(self):
        _, out, password = self.run_tool("Trùng", "AN_3", "C")
        self.assertIn("nhiều người cùng tên", out)
        self.server.login("an_3", password)
        self.server.login("an_2", "matkhaucu")

    def test_backing_out_changes_nothing(self):
        for answers in ([""], ["binh_01", ""], ["binh_01", "không"], ["ai đó", ""], ["binh_01"]):
            with self.subTest(answers):
                self.assertIsNone(self.run_tool(*answers)[2])
                self.server.login("binh_01", "matkhaucu")

    def test_missing_file_is_not_created(self):
        self.path = self.path.with_name("khac.db")
        code, _, _ = self.run_tool("binh_01", "c")
        self.assertEqual(code, 1)
        self.assertFalse(self.path.exists())

    def test_own_writes_do_not_look_like_outside_ones(self):
        self.server.logout(self.tokens["binh_01"])
        self.assertEqual(self.server.sessions_removed_outside(set(self.tokens.values())), set())


if __name__ == "__main__":
    unittest.main()
