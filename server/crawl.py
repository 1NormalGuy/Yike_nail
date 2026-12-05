import re
from collections import deque
from functools import partial
from random import uniform
from threading import Event, RLock, Thread
from time import time
from urllib.parse import parse_qs, urlencode, urlsplit

from playwright.sync_api import Error as BrowserError, TimeoutError as BrowserTimeout, sync_playwright

from . import library, media, xhs
from .config import LOCAL, StudioError, read_json, write_json

NOTE_ANCHORS = 'a[href*="/explore/"], a[href*="/discovery/item/"], a[href*="/search_result/"]'
SEARCH_NOTE = re.compile(r"/(?:explore|discovery/item|search_result)/([a-f\d]{24})/?", re.IGNORECASE)
STOP_CODES = {"login", "rate_limit", "network", "verification"}
DEFAULT_KEYWORD = "美甲 本甲"
KEYWORD_SUFFIXES = ("简约", "轻透", "秋冬", "猫眼")
NOTES_PER_BREAK = 10
SETTINGS_FILE = LOCAL / "crawl-settings.json"


def search_note_links(urls):
    candidates = {}
    for url in urls:
        if not xhs.allowed(url, xhs.NOTE_HOSTS):
            continue
        parts = urlsplit(url)
        match = SEARCH_NOTE.fullmatch(parts.path)
        if not match:
            continue
        note_id = match[1].lower()
        token = parse_qs(parts.query).get("xsec_token")
        # A result may also appear as a title link without the share parameters.
        if note_id not in candidates or (token and not parse_qs(urlsplit(candidates[note_id]).query).get("xsec_token")):
            candidates[note_id] = xhs.https_url(url)
    return candidates


def _check_search(page, response, auth, session):
    if not xhs.allowed(page.url, xhs.NOTE_HOSTS):
        raise StudioError("搜索页跳转到了其他站点，自动采集已停下。", code="verification")
    issue = xhs.access_issue(page.url, response.status if response else None)
    if issue and issue.code != "login":
        raise issue
    if page.get_by_text("安全限制", exact=True).first.is_visible():
        raise StudioError(xhs.VERIFICATION_REQUIRED, code="verification")
    if issue:
        auth.mark_needed(True, session)
        raise issue


def _read_result(page, auth, session, note_id, url, restrictions):
    search_url = page.url
    anchors = page.locator(NOTE_ANCHORS).and_(page.locator(f'a[href*="{note_id}"]')).filter(visible=True)
    access_denied = False
    try:
        anchors.first.click(timeout=6500)
        try:
            page.locator("#noteContainer, .note-content").first.wait_for(state="visible", timeout=6500)
        except BrowserTimeout:
            pass
        if restrictions:
            raise restrictions[0]
        _check_search(page, None, auth, session)
        note = xhs.read_browser_note(page, note_id)
        if restrictions:
            raise restrictions[0]
        _check_search(page, None, auth, session)
        if not note:
            if page.get_by_text("扫码登录", exact=True).first.is_visible():
                auth.mark_needed(True, session)
                raise StudioError(xhs.LOGIN_BLOCKED, code="login")
            raise StudioError("原帖图集未加载完成，已跳过这篇笔记。", code="incomplete_gallery")
        source = page.url if parse_qs(urlsplit(page.url).query).get("xsec_token") else url
        capture = xhs.normalize(note, source)
        if capture[0]["xhsNoteId"] != note_id:
            raise StudioError("打开的笔记与搜索结果不一致，已跳过。", code="unavailable")
        if session:
            auth.mark_needed(False, session)
        return capture
    except StudioError as error:
        access_denied = error.code in STOP_CODES
        raise
    except BrowserTimeout as error:
        raise StudioError("这篇搜索结果暂时无法打开。", code="unavailable") from error
    finally:
        if page.url != search_url and not restrictions and not access_denied:
            page.go_back(wait_until="domcontentloaded", timeout=12000)


def discover_notes(keyword, auth, cancel):
    address = f"{xhs.XHS}/search_result?" + urlencode({"keyword": keyword, "type": "51"})
    try:
        with sync_playwright() as playwright, xhs.start_chromium(playwright, headless=True) as browser:
            session = auth.state()
            context = browser.new_context(storage_state=session, locale="zh-CN")
            page = context.new_page()
            restrictions = []

            def record_restriction(response):
                if (not restrictions and response.status in {429, 461, 471}
                        and xhs.allowed(response.url, xhs.NOTE_HOSTS)):
                    restrictions.append(xhs.access_issue(response.url, response.status))

            page.on("response", record_restriction)
            response = page.goto(address, wait_until="domcontentloaded", timeout=18000)
            if restrictions:
                raise restrictions[0]
            _check_search(page, response, auth, session)
            anchors = page.locator(NOTE_ANCHORS)
            try:
                anchors.first.wait_for(state="attached", timeout=7500)
            except BrowserTimeout:
                if restrictions:
                    raise restrictions[0]
                _check_search(page, response, auth, session)
                if page.get_by_text("扫码登录", exact=True).first.is_visible():
                    auth.mark_needed(True, session)
                    raise StudioError(xhs.LOGIN_BLOCKED, code="login")
                return
            seen = set()
            unchanged = 0
            while not cancel.is_set() and unchanged < 3:
                if restrictions:
                    raise restrictions[0]
                _check_search(page, response, auth, session)
                candidates = search_note_links(anchors.evaluate_all("(links) => links.map(link => link.href)"))
                fresh = [note_id for note_id in candidates if note_id not in seen]
                for note_id in fresh:
                    if cancel.is_set():
                        return
                    seen.add(note_id)
                    yield note_id, partial(_read_result, page, auth, session, note_id, candidates[note_id], restrictions)
                unchanged = 0 if fresh else unchanged + 1
                if cancel.is_set() or unchanged >= 3:
                    return
                visible = anchors.filter(visible=True)
                if visible.count():
                    try:
                        visible.last.scroll_into_view_if_needed(timeout=1500)
                    except BrowserTimeout:
                        pass
                viewport = page.viewport_size
                if viewport:
                    page.mouse.move(viewport["width"] * .65, viewport["height"] * .78)
                page.mouse.wheel(0, 740)
                page.wait_for_timeout(900)
    except BrowserError as error:
        raise StudioError(xhs.CONNECTION_FAILED, code="network") from error


class Crawl:
    def __init__(self, auth):
        self.auth = auth
        self.lock = RLock()
        self.cancel = Event()
        self.worker = None
        self.status = self._initial()

    @staticmethod
    def _initial(keyword=DEFAULT_KEYWORD):
        return {
            "state": "idle", "enabled": False, "baseKeyword": keyword, "keyword": keyword,
            "stage": "", "attempted": 0, "added": 0,
            "skipped": 0, "failed": 0, "pauseUntil": None, "message": "", "lastError": "",
        }

    def read(self):
        with self.lock:
            return self.status.copy()

    def restore(self, keyword, *, enabled):
        if SETTINGS_FILE.is_file():
            settings = read_json(SETTINGS_FILE)
            keyword, enabled = settings["keyword"], settings["enabled"]
        self._update(keyword=keyword, baseKeyword=keyword)
        if enabled:
            self.start(keyword, continuous=True)

    def start(self, keyword, *, continuous=False, remember=False):
        keyword = " ".join(keyword.split())
        if not keyword:
            raise StudioError("请输入要采集的关键词。")
        with self.lock:
            if self.worker and self.worker.is_alive():
                raise StudioError("已有自动采集正在运行。", 409)
            if remember:
                write_json(SETTINGS_FILE, {"enabled": True, "keyword": keyword})
            self.status = self._initial(keyword)
            self.status.update(enabled=True, state="discovering", stage="正在查找相关笔记")
            self.cancel = Event()
            self.worker = Thread(target=self._run, args=(keyword, continuous), name="xhs-crawl", daemon=True)
            self.worker.start()
            return self.read()

    def stop(self, *, remember=False):
        with self.lock:
            if remember:
                write_json(SETTINGS_FILE, {"enabled": False, "keyword": self.status["baseKeyword"]})
                self.status["enabled"] = False
            if self.worker and self.worker.is_alive() and self.status["state"] not in {"done", "stopped", "error"}:
                self.cancel.set()
                self.status.update(state="stopping", stage="正在结束当前操作", pauseUntil=None)
            elif remember:
                self.status.update(state="stopped", stage="", pauseUntil=None, message="已停止自动采集。", lastError="")
            return self.read()

    def _update(self, **changes):
        with self.lock:
            if "state" in changes and self.cancel.is_set() and changes["state"] not in {"stopped", "error"}:
                return
            self.status.update(changes)

    def _stage(self, stage):
        if not self.cancel.is_set():
            self._update(stage=stage)

    def _increment(self, counter):
        with self.lock:
            self.status[counter] += 1
            return self.status[counter]

    def _pause(self, seconds, resting):
        self._update(
            state="resting" if resting else "waiting",
            stage="已处理十篇，休息一分钟" if resting else "等待采集下一篇",
            pauseUntil=time() + seconds,
        )
        self.cancel.wait(seconds)

    def _scan(self, keyword, limit):
        known = library.known_note_ids()
        notes = discover_notes(keyword, self.auth, self.cancel)
        processed = 0
        try:
            for note_id, read_result in notes:
                if self.cancel.is_set():
                    break
                if note_id in known:
                    self._increment("skipped")
                    continue
                known.add(note_id)
                attempted = self._increment("attempted")
                processed += 1
                self._update(state="collecting", stage="获取笔记", pauseUntil=None)
                try:
                    data, images = read_result()
                    media.ingest_note(data, images, self._stage)
                except StudioError as error:
                    if error.code == "duplicate":
                        self._increment("skipped")
                    else:
                        self._increment("failed")
                        self._update(lastError=str(error))
                        if error.code in STOP_CODES:
                            raise
                else:
                    self._increment("added")
                if self.cancel.is_set():
                    break
                resting = attempted % NOTES_PER_BREAK == 0
                self._pause(60 if resting else uniform(1, 3), resting)
                if processed == limit:
                    break
                self._update(state="discovering", stage="正在查找下一篇", pauseUntil=None)
        finally:
            notes.close()
        return processed

    def _run(self, keyword, continuous=False):
        state, message = "done", "已处理当前关键词下找到的笔记。"
        queries = deque([keyword])
        if continuous and keyword == DEFAULT_KEYWORD:
            queries.extend(f"{keyword} {suffix}" for suffix in KEYWORD_SUFFIXES)
        limit = NOTES_PER_BREAK if len(queries) > 1 else None
        empty_scans = 0
        try:
            while not self.cancel.is_set():
                active_keyword = queries[0]
                self._update(state="discovering", keyword=active_keyword, stage="正在查找相关笔记", pauseUntil=None, lastError="")
                try:
                    processed = self._scan(active_keyword, limit)
                except StudioError as error:
                    if not continuous or error.code not in {"rate_limit", "network"}:
                        raise
                    seconds = 600 if error.code == "rate_limit" else 120
                    stage = f"{error} 等待 {seconds // 60} 分钟后重试"
                else:
                    if not continuous:
                        break
                    queries.rotate(-1)
                    if limit:
                        empty_scans = 0 if processed else empty_scans + 1
                        if empty_scans < len(queries):
                            continue
                        empty_scans = 0
                    seconds = 300
                    stage = "本轮搜索结束，等待下一轮"
                self._update(state="waiting", stage=stage, pauseUntil=time() + seconds)
                self.cancel.wait(seconds)
            if self.read()["attempted"] == 0:
                message = "当前搜索结果中没有可采集的新笔记。"
        except StudioError as error:
            state, message = "error", str(error)
        except BrowserError:
            state, message = "error", "小红书页面已关闭或加载中断，可以重新开始采集。"
        except (OSError, ValueError):
            state, message = "error", "自动采集无法读写本地数据，请检查空间和目录权限。"
        except Exception:
            state, message = "error", "自动采集意外中断，可以重新开始。"
        finally:
            if self.cancel.is_set():
                state, message = "stopped", "已停止自动采集。"
            self._update(state=state, message=message, stage="", pauseUntil=None)
