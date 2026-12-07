import gzip
import json
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
import unittest
from unittest.mock import patch

from server import publish
from server.jobs import Jobs


class PageResponse(BytesIO):
    def __init__(self, data, compressed=False):
        super().__init__(gzip.compress(data) if compressed else data)
        self.headers = {"Content-Encoding": "gzip"} if compressed else {}


class PublishTest(unittest.TestCase):
    def test_staging_includes_new_icons_manifest_and_tracked_icon_deletions(self):
        with TemporaryDirectory() as directory, patch.object(publish, "ROOT", Path(directory)), \
             patch.object(publish, "git") as git:
            git.return_value.stdout = ""
            icons = publish.ROOT / publish.ICONS_PATH
            icons.mkdir(parents=True)
            self.assertNotIn(publish.ICONS_PATH, publish.active_targets())

            icon = icons / "favicon-32.png"
            icon.write_bytes(b"icon")
            manifest = publish.ROOT / publish.MANIFEST_PATH
            manifest.write_text("{}")
            self.assertEqual(publish.active_targets(), [publish.MANIFEST_PATH, publish.ICONS_PATH])

            icon.unlink()
            git.return_value.stdout = f"{publish.ICONS_PATH}/{icon.name}\n"
            self.assertIn(publish.ICONS_PATH, publish.active_targets())

    def test_note_sync_status_uses_the_remote_version_and_its_images(self):
        def nail(key):
            return {"id": key, "title": key, "images": [{"src": f"media/nails/{key}/01.webp"}]}

        with TemporaryDirectory() as directory, patch.object(publish, "ROOT", Path(directory)):
            def git(*args):
                result = publish.git(*args)
                self.assertEqual(result.returncode, 0, result.stderr)
                return result.stdout.strip()

            def save_data(items):
                file = publish.ROOT / publish.DATA_PATH
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(json.dumps({"items": items}))

            def save_image(item, content):
                file = publish.ROOT / "web/public" / item["images"][0]["src"]
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(content)

            synced, edited, changed_image, missing_image, added = map(nail, (
                "synced", "edited", "changed_image", "missing_image", "added",
            ))
            git("init", "-q", "-b", "main")
            save_data([synced, edited, changed_image, missing_image])
            for item in (synced, edited, changed_image):
                save_image(item, b"original")
            git("add", ".")
            git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "baseline")
            self.assertEqual(publish.note_sync_states([synced]), {})
            git("update-ref", publish.REMOTE, "HEAD")
            self.assertEqual(publish.note_sync_states([synced, missing_image]), {
                "synced": "synced", "missing_image": "pending",
            })

            edited = {**edited, "title": "Edited locally"}
            local = [synced, edited, changed_image, missing_image, added]
            save_data(local)
            save_image(changed_image, b"updated image")
            save_image(missing_image, b"new image for old entry")
            save_image(added, b"new note image")
            git("add", ".")
            git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-qm", "local updates")
            self.assertEqual(publish.note_sync_states(local), {
                "synced": "synced", "edited": "pending", "changed_image": "pending",
                "missing_image": "pending", "added": "pending",
            })

            git("update-ref", publish.REMOTE, "HEAD")
            self.assertEqual(publish.note_sync_states(local), {item["id"]: "synced" for item in local})

    def test_confirmation_waits_for_the_pushed_dataset(self):
        expected = b'{"items":[{"id":"new"}]}'
        previous = PageResponse(b'{"items":[]}')
        deployed = PageResponse(expected, compressed=True)
        with patch.object(publish, "urlopen", side_effect=[previous, deployed]) as request, \
             patch.object(publish, "sleep") as pause:
            self.assertTrue(publish._confirm_pages("https://example.com/", "revision", expected))

        self.assertEqual(request.call_count, 2)
        pause.assert_called_once_with(8)

    def test_confirmation_stays_pending_while_pages_serves_older_data(self):
        with patch.object(publish, "urlopen", return_value=PageResponse(b"previous")), \
             patch.object(publish, "monotonic", side_effect=[0, 0, publish.PAGES_TIMEOUT]), \
             patch.object(publish, "sleep"):
            self.assertFalse(publish._confirm_pages("https://example.com/", "revision", b"current"))

    def test_clicking_publish_during_a_running_job_reuses_that_job(self):
        jobs = Jobs()
        started = Event()
        release = Event()

        def operation(update):
            update("等待 Pages 部署")
            started.set()
            release.wait(4)
            return {"deployed": True}

        try:
            first = jobs.start(operation, reuse_pending=True)
            self.assertTrue(started.wait(2))
            second = jobs.start(operation, reuse_pending=True)
            self.assertEqual(first["id"], second["id"])
            self.assertEqual(jobs.latest()["stage"], "等待 Pages 部署")
        finally:
            release.set()
            jobs.executor.shutdown()

        self.assertTrue(jobs.latest()["result"]["deployed"])


if __name__ == "__main__":
    unittest.main()
