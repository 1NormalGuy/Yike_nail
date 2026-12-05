import json
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlencode

import httpx

from server import xhs


SHORT = "https://xhslink.cn/o/DryRunCN"
NOTE_ID = "0123456789abcdef01234567"
TARGET = f"https://www.xiaohongshu.com/discovery/item/{NOTE_ID}?xsec_token=fixture%2Btoken&xsec_source=app_share"


class ShareLinksTest(unittest.TestCase):
    def test_pasted_cn_share_is_recognized_with_other_note_links(self):
        old = "https://xhslink.com/o/LegacyLink"
        direct = f"https://www.xiaohongshu.com/explore/{NOTE_ID}?xsec_token=a%2Bb&xsec_source=pc_share"
        text = f"Mark一些美甲~{SHORT} 留住口令，去【小红书】瞅瞅笔记~\n（{old}）\n{direct}"
        self.assertEqual(xhs.links(text), [SHORT, old, direct])
        self.assertEqual(xhs.links("https://xhslink.cn.example.invalid/o/Fake"), [])

    def test_search_page_is_not_a_note_but_rednote_result_links_are(self):
        search = "https://www.rednote.com/search_result?keyword=%25E7%25BE%258E%25E7%2594%25B2&type=51"
        original_search = f"{xhs.XHS}/search_result/?keyword=nail"
        rednote = f"https://www.rednote.com/search_result/{NOTE_ID}?xsec_token=fixture%2Btoken&xsec_source=pc_search"
        raw = f"{search}\n{rednote}\n{original_search}\n{SHORT}"
        self.assertEqual(xhs.links(raw), [rednote, SHORT])
        note = {"noteId": NOTE_ID, "title": "美甲", "desc": "正文", "imageList": ["https://img.xhscdn.com/fixture"]}
        with patch.object(xhs, "request", return_value=(rednote, 200, b"")), \
             patch.object(xhs, "pick_note", return_value=note):
            captured, _ = xhs.fetch_note(rednote, xhs.Auth())
        self.assertEqual(captured["sourceUrl"], rednote)

    def test_rednote_login_does_not_mark_the_xiaohongshu_session_needed(self):
        rednote = f"https://www.rednote.com/explore/{NOTE_ID}"
        auth = Mock(spec=xhs.Auth)
        with patch.object(xhs, "request", return_value=(rednote, 401, b"")), \
             patch.object(xhs, "browser_note") as browser, \
             self.assertRaisesRegex(xhs.StudioError, "Rednote 要求登录"):
            xhs.fetch_note(rednote, auth)
        auth.mark_needed.assert_not_called()
        browser.assert_not_called()

    def test_public_rednote_page_loads_without_the_xiaohongshu_session(self):
        rednote = f"https://www.rednote.com/explore/{NOTE_ID}"
        auth = Mock(spec=xhs.Auth)
        note = {"noteId": NOTE_ID, "desc": "正文", "imageList": ["https://img.xhscdn.com/fixture"]}
        with patch.object(xhs, "request", return_value=(rednote, 200, b"")), \
             patch.object(xhs, "browser_note", return_value=(note, rednote)) as browser:
            captured, _ = xhs.fetch_note(rednote, auth)
        browser.assert_called_once_with(rednote, None)
        auth.state.assert_not_called()
        self.assertEqual(captured["sourceUrl"], rednote)

    def test_cn_short_link_fetches_the_signed_note(self):
        note_state = {
            "note": {"noteDetailMap": {NOTE_ID: {"note": {
                "noteId": NOTE_ID,
                "title": "示例美甲",
                "desc": "正文\n#美甲[话题]#",
                "imageList": [{"urlDefault": "https://img.xhscdn.com/fixture"}],
            }}}},
        }
        received = []

        def respond(request):
            received.append(str(request.url))
            if request.url.host == "xhslink.cn":
                return httpx.Response(302, headers={"location": TARGET})
            return httpx.Response(200, text=f"<script>window.__INITIAL_STATE__ = {json.dumps(note_state)};</script>")

        client_class = httpx.Client

        def mock_client(**kwargs):
            self.assertEqual(kwargs.pop("proxy"), xhs.local_proxy())
            self.assertFalse(kwargs["trust_env"])
            return client_class(transport=httpx.MockTransport(respond), **kwargs)

        with patch.object(xhs.httpx, "Client", side_effect=mock_client):
            note, images = xhs.fetch_note(SHORT, xhs.Auth())
        self.assertEqual(received, [SHORT, TARGET])
        self.assertEqual(note["title"], "示例美甲")
        self.assertEqual(note["noteText"], "正文\n#美甲[话题]#")
        self.assertIn("xsec_token=fixture%2Btoken", note["sourceUrl"])
        self.assertEqual(images, [["https://img.xhscdn.com/fixture"]])

    def test_saved_login_opens_the_signed_target_after_the_login_redirect(self):
        path = TARGET.removeprefix("https://www.xiaohongshu.com")
        login_url = f"{xhs.XHS}/login?" + urlencode({"redirectPath": path})
        note = {"noteId": NOTE_ID, "title": "示例美甲", "imageList": [{"url": "https://img.xhscdn.com/fixture"}]}
        redirected = f"{xhs.XHS}/explore/{NOTE_ID}"
        auth_state = {"cookies": []}
        auth = Mock(spec=xhs.Auth)
        auth.state.return_value = auth_state
        auth.has_session.return_value = True
        with patch.object(xhs, "request", return_value=(login_url, 200, b"")), \
             patch.object(xhs, "browser_note", return_value=(note, redirected)) as browser:
            captured, _ = xhs.fetch_note(SHORT, auth)
        browser.assert_called_once_with(TARGET, auth_state)
        self.assertIn("xsec_token=fixture%2Btoken", captured["sourceUrl"])


if __name__ == "__main__":
    unittest.main()
