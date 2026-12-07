#!/usr/bin/env python3
"""Check the running Vite site in isolated desktop and touch browser contexts."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

TOP = '.swipe-card[data-position="0"]'
NEXT = '.swipe-card[data-position="1"]'
FEEDBACK = "() => JSON.parse(localStorage.getItem('yike-swipe-feedback-v1'))"
QUEUE = "() => JSON.parse(localStorage.getItem('yike-swipe-queue-v1'))"
WISHES = "() => JSON.parse(localStorage.getItem('yike-photo-wishes-v2') || '[]')"


def current(page, selector=TOP):
    card = page.locator(selector)
    expect(card).to_have_count(1)
    return card.get_attribute("data-photo")


def advance(page, previous):
    expect(page.locator(TOP)).not_to_have_attribute("data-photo", previous)
    return current(page)


def settle(page):
    page.wait_for_function("() => !document.querySelector('.swipe-stack[data-sliding], .swipe-card[data-dragging]')")
    page.locator(TOP).evaluate("(card) => Promise.allSettled(card.getAnimations().map(animation => animation.finished))")


def expect_rating(page, photo, rating, caption):
    expect(page.locator(TOP)).to_have_attribute("data-photo", photo)
    expect(page.locator(TOP)).to_have_attribute("data-rating", rating)
    expect(page.locator(TOP + " .swipe-rating")).to_have_text(caption)


def open_feed(page, url, screenshots, name, cards=2):
    page.route("**/data/vision.json", lambda route: route.fulfill(status=404, body="missing"))
    page.goto(url)
    expect(page.get_by_role("main", name="随心选")).to_have_attribute("data-catalog-ready", "true")
    expect(page.locator("dialog, .masonry, .swipe-actions")).to_have_count(0)
    expect(page.locator(".swipe-card")).to_have_count(cards)
    expect(page.locator(TOP + " img")).to_have_count(1)
    page.locator(TOP + " img").evaluate("(img) => img.decode()")
    if screenshots:
        page.screenshot(path=str(screenshots / f"feed-{name}.png"), animations="disabled")


def desktop(browser, url, screenshots, errors):
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    page.on("pageerror", lambda error: errors.append(str(error)))
    open_feed(page, url, screenshots, "desktop")
    first = current(page)

    def drag(dx, dy):
        box = page.locator(TOP + " .swipe-picture").bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=12)
        page.mouse.up()
        settle(page)

    page.keyboard.press("Escape")
    assert current(page) == first
    upcoming = current(page, NEXT)
    page.locator(NEXT + " img").evaluate("(img) => img.decode().then(() => { window.preloaded = img })")
    drag(155, 0)
    expect_rating(page, upcoming, "neutral", "未评价")
    assert page.locator(TOP + " img").evaluate("(img) => img === window.preloaded")
    assert len(page.evaluate(WISHES)) == 1
    drag(0, 150)
    expect_rating(page, first, "like", "已喜欢")
    page.locator(".swipe-stage").evaluate("""async (stage) => {
        for (let i = 0; i < 12; i++) {
            stage.dispatchEvent(new WheelEvent('wheel', {
                deltaX: 1, deltaY: 18, bubbles: true, cancelable: true,
            }));
            await new Promise(resolve => setTimeout(resolve, 32));
        }
        await new Promise(resolve => setTimeout(resolve, 160));
    }""")
    expect_rating(page, upcoming, "neutral", "未评价")
    assert page.evaluate(QUEUE)["currentIndex"] == 1
    page.mouse.move(10, 400)
    page.mouse.wheel(0, -360)
    expect_rating(page, first, "like", "已喜欢")
    settle(page)

    page.locator(TOP + " .swipe-picture").click()
    expect(page.locator("dialog[open].detail-dialog")).to_be_visible()
    before = page.evaluate(FEEDBACK)
    page.keyboard.press("ArrowRight")
    assert page.evaluate(FEEDBACK) == before
    page.keyboard.press("Escape")
    expect(page.locator("dialog[open]")).to_have_count(0)
    assert current(page) == first
    page.get_by_role("button", name="审美配方", exact=True).click()
    expect(page.get_by_role("dialog", name="我的审美配方")).to_be_visible()
    page.get_by_role("button", name="换换口味").click()
    assert page.evaluate(QUEUE)["exploreBoostSteps"] == 8
    page.get_by_role("button", name="想做", exact=True).click()
    expect(page.locator(".masonry")).to_be_visible()
    assert "mode=gallery" in page.url and "wish=1" in page.url
    expect(page.locator(".swipe-card")).to_have_count(0)
    page.go_back()
    expect_rating(page, first, "like", "已喜欢")

    page.get_by_role("button", name="细心挑", exact=True).click()
    expect(page.locator(".masonry")).to_be_visible()
    page.get_by_role("searchbox").fill("猫眼")
    page.get_by_role("button", name="筛选", exact=True).click()
    listing = page.locator(".card-open").nth(7)
    listing.scroll_into_view_if_needed()
    scroll = page.evaluate("scrollY")
    title = listing.inner_text()
    listing.click()
    page.get_by_role("button", name="从这张开始随心选").click()
    expect(page.locator(TOP + " h2")).to_have_text(title)
    page.go_back()
    expect(page.locator("dialog[open].detail-dialog")).to_be_visible()
    page.go_back()
    expect(page.get_by_role("searchbox")).to_have_value("猫眼")
    expect(page.locator("#more-filters")).to_be_visible()
    page.wait_for_function("y => Math.abs(scrollY - y) < 3", arg=scroll)
    page.close()


def touch_drag(context, page):
    cdp = context.new_cdp_session(page)

    def swipe(dx, dy, edge=False, cancel=False, *, lead=(0, 0), origin=TOP + " .swipe-picture"):
        box = page.locator(origin).bounding_box()
        x = 12 if edge else box["x"] + box["width"] / 2
        y = box["y"] + box["height"] * 0.45
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        lead_x, lead_y = lead
        if lead_x or lead_y:
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x + lead_x, "y": y + lead_y}]})
        for step in range(1, 13):
            point = {"x": x + lead_x + (dx - lead_x) * step / 12,
                     "y": y + lead_y + (dy - lead_y) * step / 12}
            cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [point]})
        cdp.send("Input.dispatchTouchEvent", {"type": "touchCancel" if cancel else "touchEnd", "touchPoints": []})
        settle(page)

    return swipe


def feed_viewport(browser, url, errors):
    context = browser.new_context(viewport={"width": 402, "height": 874}, has_touch=True, is_mobile=True)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    open_feed(page, url, None, "feed viewport")
    swipe = touch_drag(context, page)
    first, second = current(page), current(page, NEXT)
    feedback = page.evaluate(FEEDBACK)
    page.evaluate("""() => {
        window.feedTouchMoves = [];
        document.addEventListener('touchmove', event => {
            if (event.cancelable) window.feedTouchMoves.push(event.defaultPrevented);
        }, { passive: true });
    }""")
    swipe(0, -145, origin=TOP + " .swipe-caption")
    expect_rating(page, second, "neutral", "未评价")
    swipe(0, 145)
    expect_rating(page, first, "neutral", "未评价")

    page.evaluate("window.feedTouchMoves = []")
    swipe(0, 175, origin=".feed-topbar .brand")
    expect_rating(page, first, "neutral", "未评价")
    assert page.evaluate("window.feedTouchMoves.includes(true)")
    assert page.evaluate("getComputedStyle(document.documentElement).overscrollBehaviorY") == "none"
    assert page.evaluate("window.scrollY") == 0
    assert page.evaluate(FEEDBACK) == feedback

    page.locator(TOP + " .swipe-picture").click()
    expect(page.locator("dialog[open].detail-dialog")).to_be_visible()
    page.evaluate("window.feedTouchMoves = []")
    swipe(0, -110, origin=".detail-dialog .detail-carousel")
    assert not page.evaluate("window.feedTouchMoves.includes(true)")
    page.get_by_role("button", name="关闭", exact=True).click()
    page.get_by_role("button", name="细心挑", exact=True).click()
    expect(page.locator(".masonry")).to_be_visible()
    assert page.evaluate("getComputedStyle(document.documentElement).overscrollBehaviorY") == "auto"
    context.close()


def record_swipe_transition(page):
    page.locator(TOP).evaluate("""card => {
        const stack = card.parentElement;
        const next = stack.querySelector('[data-position="1"]');
        window.swipeFrames = [];
        function record() {
            if (!stack.hasAttribute('data-sliding')) return;
            const outgoing = new DOMMatrixReadOnly(getComputedStyle(card).transform);
            const incoming = new DOMMatrixReadOnly(getComputedStyle(next).transform);
            window.swipeFrames.push({ x: outgoing.m41, y: outgoing.m42, nextY: incoming.m42 });
            requestAnimationFrame(record);
        }
        function start(event) {
            if (event.target !== card || event.propertyName !== 'transform') return;
            stack.removeEventListener('transitionstart', start);
            record();
        }
        stack.addEventListener('transitionstart', start);
    }""")


def touch(browser, url, screenshots, errors):
    context = browser.new_context(viewport={"width": 393, "height": 852}, has_touch=True, is_mobile=True, device_scale_factor=1)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    open_feed(page, url, screenshots, "mobile")
    swipe = touch_drag(context, page)

    initial = current(page)
    clean = page.evaluate(FEEDBACK)
    swipe(126, 2, edge=True)
    swipe(45, -46)
    swipe(126, -90)
    swipe(90, -126)
    swipe(3, -140, lead=(60, 0))
    swipe(-132, -6, lead=(0, -60))
    swipe(140, -1, cancel=True)
    swipe(0, 150)
    expect_rating(page, initial, "neutral", "未评价")
    expect(page.locator("dialog[open]")).to_have_count(0)
    assert page.evaluate(FEEDBACK) == clean
    assert page.evaluate(WISHES) == []

    second = current(page, NEXT)
    card_width = page.locator(TOP).evaluate("(card) => card.offsetWidth")
    record_swipe_transition(page)
    swipe(130, -20, lead=(0, -16))
    expect_rating(page, second, "neutral", "未评价")
    frames = page.evaluate("window.swipeFrames")
    assert len(frames) > 1, frames
    assert min(frame["x"] for frame in frames) >= 129, frames[:3]
    assert max(frame["x"] for frame in frames) > card_width, frames[-3:]
    assert all(abs(frame["y"]) < 2 and abs(frame["nextY"]) < 2 for frame in frames), frames[:3]
    assert page.evaluate(QUEUE)["currentIndex"] == 1
    assert len(page.evaluate(WISHES)) == 1

    third = current(page, NEXT)
    swipe(-132, 4)
    expect_rating(page, third, "neutral", "未评价")
    assert page.evaluate(QUEUE)["currentIndex"] == 2
    swipe(20, 145, lead=(16, 0))
    expect_rating(page, second, "dislike", "不喜欢")
    swipe(-132, 4)
    expect_rating(page, third, "neutral", "未评价")
    swipe(0, 145)
    expect_rating(page, second, "neutral", "未评价")
    swipe(0, 145)
    expect_rating(page, initial, "like", "已喜欢")
    swipe(130, -3)
    expect_rating(page, second, "neutral", "未评价")
    assert page.evaluate(FEEDBACK)["ratings"] == {}
    assert page.evaluate(WISHES) == []

    swipe(0, 145)
    expect_rating(page, initial, "neutral", "未评价")
    swipe(-130, 0)
    expect_rating(page, second, "neutral", "未评价")
    swipe(0, 145)
    expect_rating(page, initial, "dislike", "不喜欢")
    swipe(130, 0)
    expect_rating(page, second, "neutral", "未评价")
    swipe(0, 145)
    expect_rating(page, initial, "like", "已喜欢")
    assert len(page.evaluate(WISHES)) == 1
    swipe(-130, 0)
    expect_rating(page, second, "neutral", "未评价")
    assert page.evaluate(WISHES) == []

    rated = page.evaluate(FEEDBACK)
    swipe(0, -145)
    expect_rating(page, third, "neutral", "未评价")
    assert page.evaluate(FEEDBACK) == rated
    expect(page.locator(".swipe-hint")).to_have_count(0)
    page.reload()
    expect_rating(page, third, "neutral", "未评价")
    assert page.evaluate(QUEUE)["currentIndex"] == 2
    swipe(0, 145)
    expect_rating(page, second, "neutral", "未评价")
    swipe(0, 145)
    expect_rating(page, initial, "dislike", "不喜欢")
    expect(page.locator(".swipe-actions")).to_have_count(0)

    page.set_viewport_size({"width": 320, "height": 568})
    picture = page.locator(TOP + " .swipe-picture")
    expect(picture).to_be_in_viewport()
    assert picture.bounding_box()["height"] > 330
    expect(page.get_by_role("navigation", name="浏览方式")).to_be_in_viewport()
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    if screenshots:
        page.screenshot(path=str(screenshots / "feed-mobile-320.png"), animations="disabled")
    context.close()


def last_card(browser, url, errors):
    context = browser.new_context(viewport={"width": 393, "height": 852}, has_touch=True, is_mobile=True,
                                  device_scale_factor=1, reduced_motion="reduce")
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    library_path = Path(__file__).resolve().parents[1] / "web/public/data/nails.json"
    library = json.loads(library_path.read_text())
    note = next(note for note in library["items"] if len(note["images"]) >= 2)
    page.route("**/data/nails.json", lambda route: route.fulfill(
        json={**library, "items": [{**note, "images": note["images"][:2]}]},
    ))
    open_feed(page, url, None, "edge")
    swipe = touch_drag(context, page)
    first = current(page)
    swipe(0, -140)
    last = advance(page, first)
    swipe(0, -140)
    expect_rating(page, last, "neutral", "未评价")
    expect(page.locator(".swipe-edge-message")).to_have_text("已经是最后一张")
    swipe(-130, 0)
    expect_rating(page, last, "dislike", "不喜欢")
    expect(page.locator(".swipe-edge-message")).to_have_text("已经是最后一张")
    swipe(0, 140)
    expect_rating(page, first, "neutral", "未评价")
    swipe(130, 0)
    expect_rating(page, last, "dislike", "不喜欢")
    page.reload()
    expect_rating(page, last, "dislike", "不喜欢")
    swipe(0, 140)
    expect_rating(page, first, "like", "已喜欢")
    context.close()


def startup(browser, url, errors):
    context = browser.new_context(viewport={"width": 393, "height": 852}, has_touch=True, is_mobile=True)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""(() => {
        const load = window.fetch.bind(window);
        const released = new Promise(resolve => { window.releaseCatalog = resolve; });
        window.fetch = (input, options) => {
            const path = new URL(input instanceof Request ? input.url : input, location.href).pathname;
            return /\\/data\\/(nails|vision)\\.json$/.test(path)
                ? released.then(() => load(input, options)) : load(input, options);
        };
    })();""")
    page.goto(url)
    stage = page.get_by_role("main", name="随心选")
    expect(stage).to_have_attribute("data-catalog-ready", "false")
    expect(page.locator(TOP + " .photo.loaded img")).to_be_visible()
    first = current(page)
    page.wait_for_function("""() => new Set(performance.getEntriesByType('resource')
        .filter(entry => new URL(entry.name).pathname.includes('/media/nails/')).map(entry => entry.name)).size >= 5""")
    swipe = touch_drag(context, page)
    second = current(page, NEXT)
    swipe(130, 0)
    expect_rating(page, second, "neutral", "未评价")
    for _ in range(2):
        upcoming = current(page, NEXT)
        swipe(0, -145)
        expect_rating(page, upcoming, "neutral", "未评价")
        expect(page.locator(TOP + " .photo.loaded img")).to_be_visible()
    viewing = current(page)
    page.evaluate("window.releaseCatalog()")
    expect(stage).to_have_attribute("data-catalog-ready", "true")
    expect_rating(page, viewing, "neutral", "未评价")
    page.wait_for_function("Boolean(localStorage.getItem('yike-swipe-entry-v1'))")
    page.reload()
    expect(stage).to_have_attribute("data-catalog-ready", "false")
    expect_rating(page, viewing, "neutral", "未评价")
    expect(page.locator(TOP + " .photo.loaded img")).to_be_visible()
    page.evaluate("window.releaseCatalog()")
    expect(stage).to_have_attribute("data-catalog-ready", "true")
    for _ in range(3):
        swipe(0, 145)
    expect_rating(page, first, "like", "已喜欢")

    legacy = page.evaluate("""async () => {
        const seed = JSON.parse(document.getElementById('yike-swipe-entry').textContent);
        const seeded = new Set(seed.items.map(note => note.id));
        const library = await fetch('./data/nails.json').then(response => response.json());
        const index = await fetch('./data/vision.json').then(response => response.json());
        for (const note of library.items) {
            if (seeded.has(note.id)) continue;
            const image = note.images.find(photo => index.items[photo.imageId || photo.src]?.rep);
            if (!image) continue;
            const id = image.imageId || image.src;
            localStorage.removeItem('yike-swipe-entry-v1');
            localStorage.setItem('yike-swipe-queue-v1', JSON.stringify({
                version: 1, keys: [JSON.stringify([note.id, id])], currentIndex: 0, exploreBoostSteps: 0,
            }));
            return id;
        }
    }""")
    assert legacy
    page.reload()
    expect(stage).to_have_attribute("data-catalog-ready", "false")
    expect(page.locator(TOP)).to_have_attribute("data-photo", legacy)
    expect(page.locator(TOP + " .photo.loaded img")).to_be_visible()
    page.wait_for_function("""() => performance.getEntriesByType('resource')
        .some(entry => new URL(entry.name).pathname.includes('/data/swipe-entry/'))""")
    context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:5173/")
    parser.add_argument("--screenshots", type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        channel = None if Path(playwright.chromium.executable_path).exists() else "chrome"
        with playwright.chromium.launch(channel=channel, headless=True, args=["--no-proxy-server"]) as browser:
            errors = []
            desktop(browser, args.url, args.screenshots, errors)
            touch(browser, args.url, args.screenshots, errors)
            feed_viewport(browser, args.url, errors)
            last_card(browser, args.url, errors)
            startup(browser, args.url, errors)
            assert not errors, errors
    print("Passed: early first photo, four images ahead, catalog handoff, rating history, gesture axis locking and boundaries.")


if __name__ == "__main__":
    main()
