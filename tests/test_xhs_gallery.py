import json
import unittest
from threading import Event
from unittest.mock import Mock

from playwright.sync_api import Error, sync_playwright

from server import crawl, xhs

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

    def test_automatic_capture_reads_the_gallery_after_opening_a_search_result(self):
        page = self.browser.new_page()
        self.addCleanup(page.close)
        search_url = f"{xhs.XHS}/search_result?keyword=test"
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
        page.route("**/*", lambda route: route.fulfill(content_type="text/html; charset=utf-8", body=search_html))
        page.goto(search_url)
        note, candidates = crawl._read_result(page, Mock(spec=xhs.Auth), NOTE_ID, NOTE_URL, Event())
        self.assertEqual(note["xhsNoteId"], NOTE_ID)
        self.assertEqual(len(candidates), 2)
        self.assertEqual(page.url, search_url)


if __name__ == "__main__":
    unittest.main()
