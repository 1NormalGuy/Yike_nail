#!/usr/bin/env python3
"""Check a production Vite build in a fresh mobile Chromium context."""
import argparse
from urllib.parse import parse_qs, quote, urljoin, urlsplit

from playwright.sync_api import expect, sync_playwright


def wait_for_cache(page, cache_name, *, url=None, path=None, present=True):
    return page.evaluate(
        """async ({ cacheName, url, path, present }) => {
            const cache = await caches.open(cacheName);
            const deadline = performance.now() + 15_000;
            do {
                const hit = (await cache.keys()).find(request => url ? request.url === url : request.url.includes(path));
                if (Boolean(hit) === present) return hit?.url ?? null;
                await new Promise(resolve => setTimeout(resolve, 100));
            } while (performance.now() < deadline);
            throw new Error(`Cache entry did not ${present ? 'appear' : 'clear'}: ${url || path}`);
        }""",
        {"cacheName": cache_name, "url": url, "path": path, "present": present},
    )


def check_splash(browser, base):
    context = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
                                  service_workers="block")
    page = context.new_page()
    waiting = []
    released = False

    def hold_preview(route):
        if released:
            route.continue_()
        else:
            waiting.append(route)

    page.route("**/media/feed/**", hold_preview)
    with page.expect_request("**/media/feed/**"):
        page.goto(base, wait_until="domcontentloaded")
    splash = page.locator("#yike-startup")
    expect(splash).to_be_visible()
    page.wait_for_function("Boolean(document.querySelector('link[rel=preload][as=image][href*=\"/media/feed/\"]'))")
    released = True
    for route in waiting:
        route.continue_()
    expect(splash).to_have_count(0)
    expect(page.locator('.swipe-card[data-position="0"] .photo.loaded img')).to_be_visible()
    page.goto(urljoin(base, "?mode=gallery"), wait_until="domcontentloaded")
    expect(splash).to_be_hidden()
    context.close()


def check_pwa(base):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        check_splash(browser, base)
        context = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        page = context.new_page()
        errors = []
        requests = []
        responses = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda request: requests.append(request.url))
        page.on("response", lambda response: responses.append((response.url, response.from_service_worker, response.status)))
        page.add_init_script("""(() => {
            if (sessionStorage.getItem('yike-test-delayed-worker')) return;
            sessionStorage.setItem('yike-test-delayed-worker', '1');
            const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
            const holdWorker = new Promise(resolve => { window.releaseWorker = resolve; });
            navigator.serviceWorker.register = (...args) => holdWorker.then(() => register(...args));
            const fetchOriginal = window.fetch.bind(window);
            const holdCatalog = new Promise(resolve => { window.releaseCatalog = resolve; });
            window.catalogRequests = new Set();
            const holdMeta = new Promise(resolve => { window.releaseMeta = resolve; });
            window.fetch = (input, options) => {
                const path = new URL(input instanceof Request ? input.url : input, location.href).pathname;
                const response = fetchOriginal(input, options);
                if (path.endsWith('/data/meta.json')) return response.then(result => holdMeta.then(() => result));
                if (!/\\/data\\/(nails-index|taxonomy|vision)\\.json$/.test(path)) return response;
                window.catalogRequests.add(path);
                return response.then(result => holdCatalog.then(() => result));
            };
        })();""")

        page.goto(base)
        page.wait_for_function("() => window.catalogRequests.size === 3")
        page.evaluate("window.releaseWorker()")
        page.wait_for_function("() => Boolean(navigator.serviceWorker.controller)")
        page.evaluate("window.releaseCatalog()")
        expect(page.get_by_role("main", name="随心选")).to_have_attribute("data-catalog-ready", "true")
        page.evaluate("window.releaseMeta()")
        card = page.locator('.swipe-card[data-position="0"]')
        photo = card.get_attribute("data-photo")
        preview_url = card.locator(".swipe-picture img").evaluate("image => image.src")
        assert "/media/feed/" in urlsplit(preview_url).path

        meta_response = context.request.get(urljoin(base, "data/meta.json"))
        meta = meta_response.json()
        revision = meta["revision"]
        assert revision and "updatedAt" in meta and len(meta_response.body()) < 100
        index_path = f"data/nails-index.json?v={revision}"
        library = context.request.get(urljoin(base, index_path)).json()
        index = library["items"]
        assert index and all(not {"sourceUrl", "noteText", "authorName"} & entry.keys() for entry in index)
        for name in ("nails-index", "taxonomy", "vision"):
            url = urljoin(base, f"data/{name}.json?v={revision}")
            assert url in requests, requests
            wait_for_cache(page, "yike-browse-data", url=url)
        assert not any("/data/nails.json" in url or "/data/notes-detail/" in url for url in requests), requests

        card.locator(".swipe-like").click()
        wish_key = page.wait_for_function("""photo => JSON.parse(localStorage.getItem('yike-photo-wishes-v2') || '[]')
            .map(JSON.parse).find(([, image]) => image === photo)""", arg=photo).json_value()
        note_id, _ = wish_key
        item = next(item for item in index if item["id"] == note_id)
        original = next(image for image in item["images"] if (image.get("imageId") or image["src"]) == photo)
        version = f"?v={quote(original['imageId'], safe='')}" if original.get("imageId") else ""
        image_url = urljoin(base, original["src"] + version)
        preview_path = original["src"].replace("media/nails/", f"media/feed/{library['feedPreviewVersion']}/", 1)
        assert preview_url == urljoin(base, preview_path + version)
        assert page.evaluate("async url => (await fetch(url)).ok", preview_url)
        wait_for_cache(page, "yike-feed-previews", url=preview_url)
        wait_for_cache(page, "yike-wishlist-media", url=image_url)
        shard_url = wait_for_cache(page, "yike-browse-data", path=f"/notes-detail/{revision}/")
        note = context.request.get(shard_url).json()[note_id]
        assert note["sourceUrl"].startswith("https://") and {"noteText", "authorName"}.issubset(note)

        page.get_by_role("button", name="想做", exact=True).click()
        wish = page.locator(".masonry-item").filter(has=page.locator('.card-heart[aria-pressed="true"]'))
        expect(wish).to_have_attribute("data-photo", photo)
        assert parse_qs(urlsplit(page.url).query).get("wish") == ["1"]

        context.set_offline(True)
        switch = len(responses)
        page.reload(wait_until="domcontentloaded")
        expect(wish).to_have_attribute("data-photo", photo)
        assert wish.locator(".card-visual img").evaluate("image => image.decode().then(() => image.naturalWidth)") > 0
        wish.locator(".card-open").click()
        detail = page.locator("dialog.detail-dialog")
        expect(detail).to_be_visible()
        selected = detail.locator('.zoom-frame[aria-hidden="false"] img')
        assert selected.evaluate("image => image.decode().then(() => image.naturalWidth)") > 0
        expect(detail.get_by_role("link", name="查看小红书原帖")).to_have_attribute("href", note["sourceUrl"])
        assert (image_url, True, 200) in responses[switch:], responses[switch:]

        context.set_offline(False)
        detail.get_by_role("button", name="关闭", exact=True).click()
        wish.locator(".card-heart").click()
        expect(wish).to_have_count(0)
        wait_for_cache(page, "yike-wishlist-media", url=image_url, present=False)

        page.goto(urljoin(base, "?mode=gallery&nail=deleted-invalid-id&photo=removed"))
        expect(page.get_by_text("该款式可能已下架或被移除")).to_be_visible()
        assert not {"nail", "photo"} & parse_qs(urlsplit(page.url).query).keys()
        expect(detail).to_have_count(0)
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="Base URL of a running production preview")
    args = parser.parse_args()
    check_pwa(args.url.rstrip("/") + "/")
    print("Production preview passed versioned data, offline wishlist and detail, cache cleanup, and invalid deep links.")
