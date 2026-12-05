import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image

from server import crawl, library, media, xhs
from server.config import StudioError, write_json
from server.main import app


def notes(count):
    for number in range(count):
        yield str(number), lambda: ({"xhsNoteId": "fixture"}, [])


class CrawlTest(unittest.TestCase):
    def test_default_keyword_rotates_after_each_ten_notes(self):
        worker = crawl.Crawl(xhs.Auth())
        queries = []

        def discover(keyword, _auth, cancel):
            queries.append(keyword)
            if len(queries) == 6:
                cancel.set()
            for note_id, read_result in notes(11):
                yield f"{keyword}-{note_id}", read_result

        with patch.object(library, "known_note_ids", return_value=set()), \
             patch.object(crawl, "discover_notes", side_effect=discover), \
             patch.object(media, "ingest_note"), patch.object(worker, "_pause") as pause:
            worker._run(crawl.DEFAULT_KEYWORD, continuous=True)

        self.assertEqual(queries, [
            "美甲 本甲", "美甲 本甲 简约", "美甲 本甲 轻透", "美甲 本甲 秋冬", "美甲 本甲 猫眼", "美甲 本甲",
        ])
        self.assertEqual(worker.read()["added"], 50)
        self.assertEqual(sum(call.args == (60, True) for call in pause.call_args_list), 5)

    def test_rotation_waits_after_all_keywords_return_no_new_notes(self):
        worker = crawl.Crawl(xhs.Auth())
        with patch.object(library, "known_note_ids", return_value=set()), \
             patch.object(crawl, "discover_notes", side_effect=lambda *_: notes(0)) as discover, \
             patch.object(worker.cancel, "wait", side_effect=lambda _: worker.cancel.set()) as wait:
            worker._run(crawl.DEFAULT_KEYWORD, continuous=True)

        self.assertEqual(discover.call_count, 5)
        wait.assert_called_once_with(300)

    def test_explicit_stop_preserves_base_keyword_and_prevents_restart(self):
        worker = crawl.Crawl(xhs.Auth())
        with tempfile.TemporaryDirectory() as directory, \
             patch.object(crawl, "SETTINGS_FILE", Path(directory) / "crawl.json"), \
             patch.object(crawl, "Thread") as thread:
            worker.start(crawl.DEFAULT_KEYWORD, continuous=True, remember=True)
            worker._update(keyword="美甲 本甲 简约")
            worker.stop(remember=True)
            restarted = crawl.Crawl(xhs.Auth())
            restarted.restore("另一个关键词", enabled=True)
            thread.assert_called_once()
            self.assertEqual(restarted.read()["keyword"], crawl.DEFAULT_KEYWORD)
            self.assertFalse(restarted.read()["enabled"])

    def test_notes_are_sequential_with_a_minute_break_after_ten_attempts(self):
        worker = crawl.Crawl(xhs.Auth())
        with patch.object(library, "known_note_ids", return_value={"0"}), \
             patch.object(crawl, "discover_notes", return_value=notes(13)), \
             patch.object(media, "ingest_note") as archive, \
             patch.object(worker, "_pause") as pause, \
             patch.object(crawl, "uniform", return_value=1.75) as random_delay:
            worker._run("美甲")

        self.assertEqual(archive.call_count, 12)
        self.assertEqual([call.args for call in pause.call_args_list],
                         [(1.75, False)] * 9 + [(60, True)] + [(1.75, False)] * 2)
        self.assertTrue(all(call.args == (1, 3) for call in random_delay.call_args_list))
        self.assertEqual(worker.read()["added"], 12)
        self.assertEqual(worker.read()["skipped"], 1)

    def test_rate_limit_stops_the_run_at_the_first_rejected_request(self):
        worker = crawl.Crawl(xhs.Auth())
        with patch.object(library, "known_note_ids", return_value=set()), \
             patch.object(crawl, "discover_notes", return_value=notes(3)), \
             patch.object(media, "ingest_note", side_effect=StudioError("访问频率受限", code="rate_limit")) as archive:
            worker._run("美甲")
        archive.assert_called_once()
        self.assertEqual(worker.read()["state"], "error")
        self.assertEqual(worker.read()["failed"], 1)

    def test_search_results_prefer_a_signed_note_link(self):
        paths = [
            "https://www.xiaohongshu.com/user/profile/" + "a" * 24,
            "https://www.xiaohongshu.com/explore/" + "b" * 24,
            "https://www.xiaohongshu.com/explore/" + "b" * 24 + "?xsec_token=fixture%2Btoken",
            "https://www.xiaohongshu.com.example.invalid/explore/" + "c" * 24,
        ]
        self.assertEqual(crawl.search_note_links(paths), {"b" * 24: paths[2]})


class CompleteIngestionTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        patcher = patch.multiple(library, LOCAL=root / "local", NAILS_FILE=root / "nails.json",
                                 MEDIA=root / "media", REJECTED=root / "rejected.json")
        patcher.start()
        self.addCleanup(patcher.stop)
        write_json(library.NAILS_FILE, {"version": 1, "items": [], "updatedAt": None})
        self.client = TestClient(app, base_url="http://127.0.0.1:8765")
        identifier = "a" * 24
        self.source = f"{xhs.XHS}/explore/{identifier}"
        self.body = "猫眼第一张\n第二张 #美甲[话题]#"
        self.metadata, self.candidates = xhs.normalize({
            "noteId": identifier, "title": "猫眼美甲", "desc": self.body,
            "imageList": [{"url": f"https://img.xhscdn.com/{name}"} for name in ("one", "two")],
        }, self.source)
        picture = io.BytesIO()
        Image.new("RGB", (30, 46), "#dbb8b9").save(picture, "PNG")
        self.photo = picture.getvalue()

    def test_full_note_appears_in_library_and_wish_follows_reordered_image(self):
        def download(url, *args, **kwargs):
            self.assertEqual(library.library()["items"], [])
            return url, 200, self.photo

        with patch.object(xhs, "fetch_note", return_value=(self.metadata, self.candidates)), \
             patch.object(xhs, "request", side_effect=download) as request:
            nail = media.extract(self.source, xhs.Auth(), lambda _: None)
        self.assertEqual(request.call_count, 2)
        self.assertEqual(self.client.get("/api/nails").json()["library"]["items"], [nail])
        self.assertEqual((nail["title"], nail["noteText"], nail["sourceUrl"]), ("猫眼美甲", self.body, self.source))
        self.assertNotIn("colors", nail["taxonomy"])
        first, second = nail["images"]
        self.assertNotEqual(first["imageId"], second["imageId"])
        self.assertTrue(all(library.official_image(image["src"]).is_file() for image in nail["images"]))

        url = f"/api/nails/{nail['id']}"
        response = self.client.patch(f"{url}/wish", json={"imageId": second["imageId"], "wished": True})
        self.assertEqual([image["wishlisted"] for image in response.json()["images"]], [False, True])
        payload = {field: nail[field] for field in ("title", "noteText", "taxonomy", "palette", "customTags")}
        tags = [*payload["customTags"], "工作台标签"]
        edited = self.client.put(url, json={**payload, "images": [second["src"], first["src"]], "customTags": tags})
        self.assertEqual(edited.status_code, 200, edited.text)
        self.assertEqual(edited.json()["customTags"], tags)
        self.assertEqual(edited.json()["siteTags"], ["工作台标签"])
        images = edited.json()["images"]
        self.assertEqual([photo["imageId"] for photo in images], [second["imageId"], first["imageId"]])
        self.assertEqual([photo["wishlisted"] for photo in images], [True, False])

    def test_a_failed_photo_leaves_no_published_entry_or_media(self):
        first, second = (urls[0] for urls in self.candidates)
        with patch.object(xhs, "request", side_effect=[(first, 200, self.photo), (second, 200, b"invalid")]):
            with self.assertRaisesRegex(StudioError, "第 2/2 张图未通过校验"):
                media.ingest_note(self.metadata, self.candidates, lambda _: None)
        self.assertEqual(library.library()["items"], [])
        self.assertFalse(library.MEDIA.exists())
        self.assertEqual(list(library.LOCAL.iterdir()), [])

    def test_missing_body_metadata_or_gallery_slot_is_rejected_before_downloading(self):
        with patch.object(xhs, "request") as download:
            for data, candidates in (
                ({**self.metadata, "sourceTextLoaded": False}, self.candidates),
                (self.metadata, [self.candidates[0], []]),
            ):
                with self.assertRaises(StudioError) as error:
                    media.ingest_note(data, candidates, lambda _: None)
                self.assertEqual(error.exception.code, "incomplete_gallery")
        download.assert_not_called()
        self.assertEqual(library.library()["items"], [])


if __name__ == "__main__":
    unittest.main()
