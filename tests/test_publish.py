import gzip
from io import BytesIO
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
