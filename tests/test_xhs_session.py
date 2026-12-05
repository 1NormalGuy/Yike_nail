import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import MagicMock, Mock, patch

from server import crawl, xhs
from server.config import StudioError


NOTE_ID = "0123456789abcdef01234567"


class SessionTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        secrets = patch.object(xhs, "SECRETS", Path(temporary.name))
        secrets.start()
        self.addCleanup(secrets.stop)
        self.auth = xhs.Auth()
        self.saved = {"cookies": [{"name": "web_session", "value": "fixture", "expires": -1}]}
        self.auth.save(self.saved)

    def search(self, path, status, session=None):
        page = Mock(url=xhs.XHS + path)
        page.get_by_text.return_value.first.is_visible.return_value = False
        with self.assertRaises(StudioError) as blocked:
            crawl._check_search(page, Mock(status=status), self.auth, session or self.auth.state())
        return blocked.exception

    def test_search_verification_preserves_saved_session(self):
        for path, status, expected, reason in (
            ("/website-login/error", 200, "verification", "登录错误页"),
            ("/search_result", 403, "verification", "HTTP 403"),
            ("/search_result", 461, "verification", "HTTP 461"),
            ("/search_result", 471, "verification", "HTTP 471"),
            ("/search_result", 429, "rate_limit", "限制访问频率"),
        ):
            with self.subTest(path=path, status=status):
                error = self.search(path, status)
                self.assertEqual(error.code, expected)
                self.assertIn(reason, str(error))
                self.assertEqual(self.auth.info()["state"], "saved")
                self.assertEqual(self.auth.state(), self.saved)

    def test_public_note_success_does_not_clear_explicit_login_requirement(self):
        self.assertEqual(self.search("/login", 200).code, "login")
        self.assertEqual(self.auth.info()["state"], "required")
        note_url = f"{xhs.XHS}/explore/{NOTE_ID}"
        detail = {
            "note": {"noteDetailMap": {NOTE_ID: {"note": {
                "noteId": NOTE_ID, "title": "图集", "desc": "公开内容",
                "imageList": [{"url": "https://img.xhscdn.com/fixture"}],
            }}}},
        }
        body = f"<script>window.__INITIAL_STATE__ = {json.dumps(detail)};</script>".encode()
        with patch.object(xhs, "request", return_value=(note_url, 200, body)):
            note, _ = xhs.fetch_note(note_url, self.auth)

        self.assertEqual(note["noteText"], "公开内容")
        self.assertEqual(self.auth.info()["state"], "required")

    def test_stale_browser_cannot_mark_a_new_session_as_signed_out(self):
        current = {"cookies": [{"name": "web_session", "value": "new-fixture"}]}
        self.auth.save(current)
        self.assertEqual(self.search("/login", 200, self.saved).code, "login")
        self.assertEqual(self.auth.info()["state"], "saved")
        self.assertEqual(self.auth.state(), current)

    def test_qr_login_does_not_save_a_session_while_still_on_the_login_page(self):
        browser = Mock()
        context = browser.new_context.return_value
        page = context.new_page.return_value
        page.url = xhs.XHS + "/login"
        page.is_closed.return_value = False
        page.get_by_text.return_value.first.is_visible.return_value = False
        browser.is_connected.return_value = True
        context.cookies.return_value = [{"name": "web_session", "value": "anonymous"}]
        with patch.object(xhs, "sync_playwright", return_value=MagicMock()), \
             patch.object(xhs, "start_chromium", return_value=browser), \
             patch.object(xhs, "monotonic", side_effect=[0, 1, 182]), \
             patch.object(xhs, "sleep"), patch.object(self.auth, "save") as save:
            self.auth._login()

        save.assert_not_called()
        self.assertEqual(self.auth.login_status()["state"], "timeout")


if __name__ == "__main__":
    unittest.main()
