from contextlib import nullcontext
import json
import unittest
from unittest.mock import Mock, patch

from playwright.sync_api import Error, sync_playwright

from server import crawl, library, media, xhs

NOTE_ID = "0123456789abcdef01234567"
NOTE_URL = f"{xhs.XHS}/explore/{NOTE_ID}"


def note_state(images, *, loaded=False):
    photos = [{"urlDefault": f"https://img.xhscdn.com/{name}"} for name in images]
    entry = {"comments": [], "note": {"noteId": NOTE_ID, "type": "normal", "title": "图集示例", "imageList": photos}}
    if loaded:
        entry["currentTime"] = 1_700_000_000
        entry["note"]["desc"] = ""
    return {"note": {"firstNoteId": NOTE_ID, "noteDetailMap": {NOTE_ID: entry}}}


class BrowserGalleryTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        playwright = sync_playwright().start()
        cls.addClassCleanup(playwright.stop)
        try:
            cls.browser = xhs.start_chromium(playwright, headless=True)
        except Error as error:
            raise unittest.SkipTest("本机需要 Chromium 才能运行图集浏览器测试。") from error
        cls.addClassCleanup(cls.browser.close)

    def test_search_cover_waits_for_the_full_ordered_gallery(self):
        page = self.browser.new_page()
        self.addCleanup(page.close)
        preview = note_state(["cover"])
        preview["note"]["noteDetailMap"][NOTE_ID]["note"]["imageList"][0]["fileId"] = "cover"
        page.set_content(f"<script>window.__INITIAL_STATE__ = {json.dumps(preview)}</script>")
        page.evaluate(
            "(details) => { setTimeout(() => { window.__INITIAL_STATE__ = details }, 300); }",
            note_state(["cover", "detail1", "detail2"], loaded=True),
        )
        note = xhs.read_browser_note(page, NOTE_ID)
        _, candidates = xhs.normalize(note, NOTE_URL)
        self.assertEqual(candidates, [[f"https://img.xhscdn.com/{name}"] for name in ("cover", "detail1", "detail2")])

    def test_a_complete_single_photo_note_remains_single(self):
        page = self.browser.new_page()
        self.addCleanup(page.close)
        page.set_content(f"<script>window.__INITIAL_STATE__ = {json.dumps(note_state(['only'], loaded=True))}</script>")
        note = xhs.read_browser_note(page, NOTE_ID)
        _, candidates = xhs.normalize(note, NOTE_URL)
        self.assertEqual(candidates, [["https://img.xhscdn.com/only"]])

    def test_automatic_capture_uses_saved_session_and_reads_the_full_gallery(self):
        session = {"cookies": [{
            "name": "web_session", "value": "fixture", "domain": ".xiaohongshu.com", "path": "/",
            "expires": -1, "httpOnly": True, "secure": True, "sameSite": "Lax",
        }], "origins": []}
        received_cookies = []
        preview = json.dumps(note_state(["cover"]))
        detail = json.dumps(note_state(["cover", "detail"], loaded=True))
        search_html = f"""<a href="/explore/{NOTE_ID}">图集示例</a><script>
          document.querySelector('a').onclick = (event) => {{
            event.preventDefault();
            history.pushState(null, '', event.currentTarget.href);
            document.body.insertAdjacentHTML('beforeend', '<div id="noteContainer">笔记内容</div>');
            window.__INITIAL_STATE__ = {preview};
            setTimeout(() => {{ window.__INITIAL_STATE__ = {detail}; }}, 300);
          }};
        </script>"""
        def respond(route):
            if "/search_result?" in route.request.url:
                received_cookies.append(route.request.all_headers().get("cookie"))
            route.fulfill(content_type="text/html; charset=utf-8", body=search_html)

        def make_context(**kwargs):
            context = self.browser.new_context(**kwargs)
            self.addCleanup(context.close)
            context.route("**/*", respond)
            return context

        auth = Mock(spec=xhs.Auth)
        auth.state.return_value = session
        browser = Mock()
        browser.new_context.side_effect = make_context
        worker = crawl.Crawl(auth)
        with patch.object(crawl, "sync_playwright", return_value=nullcontext()), \
             patch.object(xhs, "start_chromium", return_value=nullcontext(browser)), \
             patch.object(library, "known_note_ids", return_value=set()), \
             patch.object(worker, "_pause"), patch.object(media, "ingest_note") as ingest:
            self.assertEqual(worker._scan("美甲", limit=1), 1)

        note, candidates, _ = ingest.call_args.args
        self.assertIn("web_session=fixture", received_cookies)
        self.assertEqual(worker.read()["added"], 1)
        self.assertEqual(note["xhsNoteId"], NOTE_ID)
        self.assertEqual(len(candidates), 2)


if __name__ == "__main__":
    unittest.main()
