import os
from queue import SimpleQueue
from socketserver import StreamRequestHandler, ThreadingTCPServer
from threading import Thread
import unittest
from unittest.mock import Mock, patch

import httpx
from playwright.sync_api import Error, sync_playwright

from server import xhs
from server.config import StudioError


class ProxyHandler(StreamRequestHandler):
    def handle(self):
        self.server.requests.put(self.rfile.readline().decode("ascii", errors="replace").strip())
        while self.rfile.readline() not in {b"", b"\r\n"}:
            pass
        self.wfile.write(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")


class XhsDirectConnectionTest(unittest.TestCase):
    def test_unconfigured_clients_skip_system_proxy(self):
        client_class = httpx.Client
        transport = httpx.MockTransport(lambda _: httpx.Response(200, content=b"direct"))
        playwright = Mock()
        playwright.chromium.executable_path = __file__
        with patch.dict(os.environ, {
            "YIKE_XHS_PROXY": "",
            "HTTPS_PROXY": "http://127.0.0.1:7897",
        }), patch.object(xhs.httpx, "Client", side_effect=lambda **kwargs: client_class(
            transport=transport, **kwargs,
        )) as client:
            _, status, body = xhs.request(xhs.XHS + "/login", xhs.PAGE_HOSTS, limit=1024)
            xhs.start_chromium(playwright, headless=False)

        self.assertEqual((status, body), (200, b"direct"))
        self.assertIsNone(client.call_args.kwargs.get("proxy"))
        self.assertFalse(client.call_args.kwargs["trust_env"])
        options = playwright.chromium.launch.call_args.kwargs
        self.assertNotIn("proxy", options)
        self.assertIn("--no-proxy-server", options["args"])


class XhsProxyTest(unittest.TestCase):
    def setUp(self):
        proxy = ThreadingTCPServer(("127.0.0.1", 0), ProxyHandler)
        proxy.daemon_threads = True
        proxy.requests = SimpleQueue()
        Thread(target=proxy.serve_forever, daemon=True).start()
        self.addCleanup(proxy.server_close)
        self.addCleanup(proxy.shutdown)
        self.requests = proxy.requests
        bypass = "xiaohongshu.com,xhscdn.com"
        settings = patch.dict(os.environ, {
            "YIKE_XHS_PROXY": f"http://127.0.0.1:{proxy.server_address[1]}",
            "NO_PROXY": bypass,
            "no_proxy": bypass,
        })
        settings.start()
        self.addCleanup(settings.stop)

    def observed_connects(self):
        targets = set()
        while not self.requests.empty():
            request = self.requests.get().split()
            if len(request) > 1 and request[0] == "CONNECT":
                targets.add(request[1])
        return targets

    def test_note_and_cdn_http_requests_use_the_proxy_even_with_no_proxy_env(self):
        for url, domains in (
            ("https://www.xiaohongshu.com/explore/test", xhs.PAGE_HOSTS),
            ("https://img.xhscdn.com/test", xhs.MEDIA_HOSTS),
        ):
            with self.assertRaises(StudioError) as rejected:
                xhs.request(url, domains, limit=1024)
            self.assertEqual(rejected.exception.code, "network")
        self.assertEqual(self.observed_connects(), {"www.xiaohongshu.com:443", "img.xhscdn.com:443"})

    def test_chromium_search_uses_the_proxy_and_fails_if_the_tunnel_is_rejected(self):
        with sync_playwright() as playwright:
            try:
                browser = xhs.start_chromium(playwright, headless=True)
            except Error as error:
                self.skipTest(f"Chromium is unavailable: {error}")
            with browser:
                page = browser.new_page()
                with self.assertRaisesRegex(Error, "ERR_TUNNEL_CONNECTION_FAILED"):
                    page.goto(xhs.XHS + "/search_result?keyword=test", timeout=6000)
        self.assertIn("www.xiaohongshu.com:443", self.observed_connects())

    def test_other_proxy_urls_are_rejected(self):
        for invalid in ("http://192.0.2.1:7897", "http://127.0.0.1", "socks5://127.0.0.1:7897"):
            with patch.dict(os.environ, {"YIKE_XHS_PROXY": invalid}), self.assertRaises(StudioError):
                xhs.local_proxy()


if __name__ == "__main__":
    unittest.main()
