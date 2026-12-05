import html
import json
import os
import re
from http.cookies import CookieError, SimpleCookie
from pathlib import Path
from threading import RLock, Thread
from time import monotonic, sleep, time
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

import httpx
from playwright.sync_api import Error as BrowserError, TimeoutError as BrowserTimeout, sync_playwright

from .config import SECRETS, StudioError, read_json, write_json

XHS = "https://www.xiaohongshu.com"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36",
    "Accept-Language": "zh-CN,zh;q=0.9",
}
NOTE_HOSTS = ("xiaohongshu.com",)
REDNOTE_HOSTS = ("rednote.com",)
NOTE_PAGE_HOSTS = (*NOTE_HOSTS, *REDNOTE_HOSTS)
PAGE_HOSTS = (*NOTE_PAGE_HOSTS, "xhslink.com", "xhslink.cn")
MEDIA_HOSTS = ("xhscdn.com", "xiaohongshu.com")
LINK_HOSTS = "|".join(re.escape(host) for host in PAGE_HOSTS)
LINK_PATTERN = re.compile(
    rf"(?<![a-z0-9_.@/-])(?:https?://)?(?:[a-z0-9-]+\.)*(?:{LINK_HOSTS})"
    r"/[a-z0-9._~:/?#\[\]@!$&'()*+,;=%-]+",
    re.IGNORECASE,
)
NOTE_ID = re.compile(r"[a-f\d]{24}", re.IGNORECASE)
NOTE_PATH = re.compile(rf"/(?:explore|discovery/item|search_result)/{NOTE_ID.pattern}/?", re.IGNORECASE)
STATE_START = re.compile(r"window\.__INITIAL_STATE__\s*=\s*")
JSON_TOKEN = re.compile(r'"(?:[^"\\]|\\.)*"|\bundefined\b|[{}]')
LOGIN_BLOCKED = "小红书要求登录。请扫码登录，或粘贴有效 Cookie 后重试。"
REDNOTE_LOGIN_BLOCKED = "Rednote 要求登录。请在原站打开笔记并复制分享链接。"
VERIFICATION_REQUIRED = "小红书页面显示访问受限，采集已暂停。"
RATE_LIMITED = "小红书暂时限制访问频率，请稍后重试。"
CONNECTION_FAILED = "无法连接小红书，请检查网络连接。"


def access_issue(url, status=None):
    path = urlsplit(url).path.rstrip("/")
    if status == 429:
        return StudioError(RATE_LIMITED, code="rate_limit")
    if status in {403, 461, 471}:
        return StudioError(f"小红书限制本次访问（HTTP {status}），采集已暂停。", code="verification")
    if path.startswith("/website-login/error"):
        return StudioError("小红书返回登录错误页，采集已暂停。", code="verification")
    if path.startswith("/404/sec_"):
        return StudioError(VERIFICATION_REQUIRED, code="verification")
    if status == 401 or path in {"/login", "/website-login"}:
        return StudioError(LOGIN_BLOCKED, code="login")
    return None


def local_proxy():
    endpoint = os.environ.get("YIKE_XHS_PROXY", "").strip()
    if not endpoint:
        return None
    try:
        parts = urlsplit(endpoint)
        if (parts.scheme == "http" and parts.hostname in {"127.0.0.1", "::1"} and parts.port
                and parts.username is None and parts.password is None
                and parts.path in {"", "/"} and not parts.query and not parts.fragment):
            return f"http://{parts.netloc}"
    except ValueError:
        pass
    raise StudioError("请将 YIKE_XHS_PROXY 配置为带端口的本机 HTTP 转发地址。", code="proxy")


def allowed(url, domains):
    try:
        parts = urlsplit(url)
        domain = parts.hostname or ""
        return (
            parts.scheme in {"https", "http"}
            and not parts.username and not parts.password
            and parts.port in {None, 443}
            and any(domain == entry or domain.endswith("." + entry) for entry in domains)
        )
    except ValueError:
        return False


def https_url(url):
    if url.startswith("//"):
        url = "https:" + url
    if "://" not in url:
        url = "https://" + url
    parts = urlsplit(url)
    return urlunsplit(("https", parts.netloc, parts.path, parts.query, ""))


def links(raw):
    found = []
    for match in LINK_PATTERN.finditer(html.unescape(raw)):
        value = match.group().rstrip(".,;!?)]}'\"")
        try:
            value = https_url(value)
        except ValueError:
            continue
        if not allowed(value, PAGE_HOSTS):
            continue
        path = urlsplit(value).path.rstrip("/")
        if path == "/search_result" or (allowed(value, REDNOTE_HOSTS) and not NOTE_PATH.fullmatch(path)):
            continue
        found.append(value)
    return list(dict.fromkeys(found))


def request(last_url, domains, limit, *, referer=None):
    if not allowed(last_url, domains):
        raise StudioError("链接地址不属于小红书。", code="link")
    with httpx.Client(headers=HEADERS, proxy=local_proxy(), trust_env=False, timeout=12) as client:
        for _ in range(8):
            try:
                with client.stream("GET", https_url(last_url), headers={"Referer": referer} if referer else None) as response:
                    if response.is_redirect and "location" in response.headers:
                        next_url = urljoin(str(response.url), response.headers["location"])
                        if not allowed(next_url, domains):
                            raise StudioError("小红书链接跳转到了其他站点，请检查链接或网络。", code="redirect")
                        last_url = next_url
                        continue
                    content = bytearray()
                    for chunk in response.iter_bytes():
                        content.extend(chunk)
                        if len(content) > limit:
                            raise StudioError("返回文件超出大小限制。", code="size")
                    return str(response.url), response.status_code, bytes(content)
            except httpx.HTTPError as error:
                raise StudioError(CONNECTION_FAILED, code="network") from error
    raise StudioError("链接重定向次数过多。", code="redirect")


def parse_state(text):
    match = STATE_START.search(text)
    if not match or text[match.end():match.end() + 1] != "{":
        return {}
    source = text[match.end():]
    depth = 0
    start = 0
    chunks = []
    for token in JSON_TOKEN.finditer(source):
        value = token.group()
        if value == "undefined":
            chunks.extend((source[start:token.start()], "null"))
            start = token.end()
        elif value == "{":
            depth += 1
        elif value == "}":
            depth -= 1
            if depth == 0:
                chunks.append(source[start:token.end()])
                try:
                    return json.loads("".join(chunks))
                except ValueError:
                    return {}
    return {}


def unwrap(value):
    while isinstance(value, dict) and ("_value" in value or "_rawValue" in value):
        value = value.get("_value", value.get("_rawValue"))
    return value


def note_id_from(url):
    identifier = urlsplit(url).path.rstrip("/").split("/")[-1]
    return identifier.lower() if NOTE_ID.fullmatch(identifier) else ""


def note_page_target(url):
    if allowed(url, NOTE_PAGE_HOSTS) and note_id_from(url):
        return url
    parts = urlsplit(url)
    if not allowed(url, NOTE_HOSTS) or "login" not in parts.path:
        return None
    redirect = dict(parse_qsl(parts.query)).get("redirectPath")
    if redirect:
        candidate = urljoin(url, redirect)
        if allowed(candidate, NOTE_HOSTS) and note_id_from(candidate):
            return https_url(candidate)
    return None


def pick_note(state, identifier):
    data = unwrap(state.get("note")) if isinstance(state, dict) else None
    if not isinstance(data, dict):
        return None
    details = unwrap(data.get("noteDetailMap"))
    if not isinstance(details, dict):
        return None
    first = unwrap(data.get("firstNoteId"))
    key = identifier or (first if isinstance(first, str) else "")
    if not key and len(details) == 1:
        key = next(iter(details))
    info = unwrap(details.get(key))
    if not isinstance(info, dict):
        return None
    note = unwrap(info.get("note", info))
    if isinstance(note, dict) and (note.get("imageList") or note.get("video") or note.get("cover")):
        return note
    return None


def media_candidates(info):
    if isinstance(info, str):
        info = {"url": info}
    if not isinstance(info, dict):
        return []
    alternatives = info.get("infoList") or []
    raw = [info.get("urlDefault"), info.get("url"), info.get("masterUrl"), info.get("coverUrl")]
    raw.extend(option.get("url") for option in alternatives if isinstance(option, dict))
    raw.extend((info.get("urlPre"), info.get("poster")))
    urls = []
    for value in raw:
        if isinstance(value, str) and allowed(https_url(value), MEDIA_HOSTS):
            urls.append(https_url(value))
    return list(dict.fromkeys(urls))


def normalize(note, url):
    note_id = str(note.get("noteId") or note.get("id") or note_id_from(url))
    if not NOTE_ID.fullmatch(note_id):
        raise StudioError("页面中没有找到笔记 ID。", code="unavailable")
    images = note.get("imageList") or []
    if not isinstance(images, list):
        raise StudioError("原帖图集格式无法识别。", code="incomplete_gallery")
    video = note.get("type") == "video"
    if video:
        video_info = note.get("video") or {}
        if not isinstance(video_info, dict):
            video_info = {}
        cover_options = [note.get("cover"), video_info.get("cover"), video_info.get("coverUrl"),
                         video_info.get("poster"), *(images[:1])]
        candidates = [list(dict.fromkeys(url for cover in cover_options for url in media_candidates(cover)))]
    else:
        candidates = [media_candidates(image) for image in images]
    if not candidates or not any(candidates):
        raise StudioError("没有找到可保存的图片或视频封面。", code="no_media")

    tags = note.get("tagList") or []
    tags = [str(tag.get("name") or "") if isinstance(tag, dict) else str(tag) for tag in tags if tag]
    description = note.get("desc")
    if not isinstance(description, str):
        description = note.get("description")
    body = description if isinstance(description, str) else ""
    topic = re.compile(r"#([^#\s]+?)\[话题\]#|#([^#\s]+)#")
    tags.extend(next(part for part in match.groups() if part) for match in topic.finditer(body))
    parts = urlsplit(url)
    query = urlencode([(key, value) for key, value in parse_qsl(parts.query)
                       if key in {"xsec_token", "xsec_source"}])
    source = f"{XHS}/explore/{note_id.lower()}"
    if allowed(url, REDNOTE_HOSTS) and NOTE_PATH.fullmatch(parts.path):
        source = urlunsplit(("https", parts.netloc, parts.path, "", ""))
    author = note.get("user") or note.get("author") or {}
    return {
        "xhsNoteId": note_id.lower(),
        "sourceUrl": source + (f"?{query}" if query else ""),
        "sourceType": "video_cover" if video else "image",
        "title": str(note.get("title") or "").strip() or body.strip()[:28] or "未命名美甲",
        "noteText": body,
        "sourceTextLoaded": isinstance(description, str),
        "authorName": str(author.get("nickname") or author.get("nickName") or "") if isinstance(author, dict) else "",
        "customTags": list(dict.fromkeys(tag.strip("# ")[:48] for tag in tags if tag.strip("# ")))[:40],
    }, candidates


def start_chromium(playwright, headless):
    endpoint = local_proxy()
    options = {"headless": headless}
    if endpoint:
        options.update(
            proxy={"server": endpoint},
            args=[
                "--disable-quic",
                "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
                f"--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE {urlsplit(endpoint).hostname}",
            ],
        )
    else:
        options["args"] = ["--no-proxy-server"]
    if not Path(playwright.chromium.executable_path).exists() and Path("/Applications/Google Chrome.app").exists():
        options["channel"] = "chrome"
    return playwright.chromium.launch(**options)


class Auth:
    def __init__(self):
        self.file = SECRETS / "xhs_state.json"
        self.lock = RLock()
        self.status = {"state": "idle", "message": ""}
        self.needs_login = False
        self.verified_public = False

    def state(self):
        with self.lock:
            try:
                return read_json(self.file) if self.file.is_file() else None
            except (OSError, ValueError):
                return None

    @staticmethod
    def has_session(cookies):
        return any(cookie["name"] == "web_session" and cookie.get("value")
                   and (cookie.get("expires", -1) <= 0 or cookie["expires"] > time()) for cookie in cookies)

    def info(self):
        with self.lock:
            saved = self.state()
            if self.needs_login or (saved and not self.has_session(saved.get("cookies", []))):
                return {"state": "required", "label": "需要登录"}
            if saved:
                return {"state": "saved", "label": "已保存登录状态"}
            return {"state": "public", "label": "公开笔记采集可用" if self.verified_public else "可尝试采集公开笔记"}

    def mark_needed(self, value, attempted_state):
        with self.lock:
            if self.state() == attempted_state:
                self.needs_login = value

    def mark_public(self):
        with self.lock:
            self.verified_public = True

    def save(self, state):
        with self.lock:
            SECRETS.mkdir(parents=True, exist_ok=True, mode=0o700)
            write_json(self.file, state)
            self.needs_login = False

    def save_cookie(self, raw):
        if "\n" in raw.strip() or "\r" in raw.strip():
            raise StudioError("请粘贴单行 Cookie 请求头。")
        prefix, separator, value = raw.partition(":")
        if separator and prefix.strip().lower() == "cookie":
            raw = value
        cookie = SimpleCookie()
        try:
            cookie.load(raw.strip())
        except CookieError as error:
            raise StudioError("Cookie 格式无法识别。") from error
        records = [{"name": name, "value": item.value, "domain": ".xiaohongshu.com", "path": "/",
                    "expires": -1, "httpOnly": False, "secure": True, "sameSite": "Lax"} for name, item in cookie.items()]
        if not self.has_session(records):
            raise StudioError("这段 Cookie 缺少 web_session，请先登录小红书再复制。")
        self.save({"cookies": records, "origins": []})

    def login_status(self):
        with self.lock:
            return self.status.copy()

    def start_login(self):
        with self.lock:
            if self.status["state"] != "waiting_scan":
                self.status = {"state": "waiting_scan", "message": "请在弹出的浏览器窗口中扫码登录。"}
                Thread(target=self._login, daemon=True, name="xhs-login").start()
            return self.status.copy()

    def _login(self):
        result = {"state": "timeout", "message": "扫码等待超时，请重新打开登录窗口。"}
        try:
            with sync_playwright() as playwright:
                browser = start_chromium(playwright, headless=False)
                context = browser.new_context(locale="zh-CN")
                page = context.new_page()
                response = page.goto(f"{XHS}/login", wait_until="domcontentloaded", timeout=20000)
                issue = access_issue(page.url, response.status if response else None)
                if issue and issue.code != "login":
                    raise issue
                # The signed-in site replaces its login entry after the QR flow completes.
                login_entry = page.get_by_text("登录", exact=True).first
                qr_prompt = page.get_by_text("扫码登录", exact=True).first
                try:
                    login_entry.click(timeout=3500)
                except BrowserError:
                    pass
                deadline = monotonic() + 180
                while monotonic() < deadline and not page.is_closed() and browser.is_connected():
                    issue = access_issue(page.url)
                    if issue and issue.code != "login":
                        raise issue
                    if page.get_by_text("安全限制", exact=True).first.is_visible():
                        raise StudioError(VERIFICATION_REQUIRED, code="verification")
                    cookies = context.cookies([XHS])
                    if (not issue and allowed(page.url, NOTE_HOSTS) and self.has_session(cookies)
                            and not login_entry.is_visible() and not qr_prompt.is_visible()):
                        self.save(context.storage_state())
                        result = {"state": "success", "message": "已保存登录状态。"}
                        break
                    sleep(1.2)
                if page.is_closed():
                    result = {"state": "closed", "message": "登录窗口已关闭，可再次扫码。"}
                browser.close()
        except StudioError as error:
            result = {"state": "error", "message": str(error)}
        except BrowserError:
            result = {"state": "error", "message": "无法打开小红书登录窗口。请检查网络连接和浏览器安装。"}
        except OSError:
            result = {"state": "error", "message": "本机无法保存登录状态，请检查目录权限。"}
        with self.lock:
            self.status = result


def read_browser_note(page, identifier):
    # Search navigation seeds the store with a cover before the detail request finishes.
    script = """(id) => {
      const unwrap = x => x?.__v_isRef ? x.value ?? x._value ?? x._rawValue : x;
      const store = unwrap(window.__INITIAL_STATE__?.note);
      const key = id || unwrap(store?.firstNoteId);
      const entry = unwrap(unwrap(store?.noteDetailMap)?.[key]);
      const note = unwrap(entry?.note ?? entry);
      if (!(note?.imageList?.length || note?.video || note?.cover)) return null;
      const hasText = typeof note.desc === 'string' || typeof note.description === 'string';
      const detailsLoaded = entry?.currentTime != null || note.lastUpdateTime != null ||
        Object.hasOwn(note, 'tagList');
      if (!hasText || !detailsLoaded) return null;
      const {noteId, id: fallbackId, type, title, desc, description, imageList, video, cover, tagList, user} = note;
      return JSON.parse(JSON.stringify({noteId, id: fallbackId, type, title, desc, description,
        imageList, video: video && {cover: video.cover, coverUrl: video.coverUrl, poster: video.poster}, cover, tagList, user}));
    }"""
    try:
        result = page.wait_for_function(script, arg=identifier, timeout=8000, polling=100)
    except BrowserTimeout:
        return None
    try:
        return result.json_value()
    finally:
        result.dispose()


def browser_note(url, auth_state):
    try:
        with sync_playwright() as playwright:
            browser = start_chromium(playwright, headless=True)
            context = browser.new_context(storage_state=auth_state, locale="zh-CN")
            page = context.new_page()
            response = page.goto(url, wait_until="domcontentloaded", timeout=18000)
            if not allowed(page.url, PAGE_HOSTS):
                raise StudioError("笔记跳转到了小红书以外的页面。", code="verification")
            issue = access_issue(page.url, response.status if response else None)
            if issue:
                raise issue
            if page.get_by_text("安全限制", exact=True).first.is_visible():
                raise StudioError(VERIFICATION_REQUIRED, code="verification")
            identifier = note_id_from(page.url) or note_id_from(url)
            return read_browser_note(page, identifier), page.url
    except BrowserError as error:
        raise StudioError(CONNECTION_FAILED, code="network") from error


def fetch_note(url, auth):
    final, status, body = request(url, PAGE_HOSTS, 6_000_000)
    issue = access_issue(final, status)
    if issue and issue.code != "login":
        raise issue
    rednote = allowed(final, REDNOTE_HOSTS)
    if issue and rednote:
        raise StudioError(REDNOTE_LOGIN_BLOCKED, code="login")
    text = body.decode("utf-8", errors="replace")
    note = pick_note(parse_state(text), note_id_from(final))
    if not issue and note and any(isinstance(note.get(key), str) for key in ("desc", "description")):
        auth.mark_public()
        return normalize(note, final)
    if any(marker in text for marker in ("笔记已被删除", "该笔记已删除", "作者仅自己可见", "笔记不存在")):
        raise StudioError("笔记无法访问，可能已删除或设为私密。", code="unavailable")
    auth_state = None if rednote else auth.state()
    target = note_page_target(final)
    if (rednote and target and status < 400) or (auth_state and auth.has_session(auth_state.get("cookies", []))):
        try:
            detail, browser_url = browser_note(target or url, auth_state)
        except StudioError as error:
            if error.code == "login":
                if rednote:
                    raise StudioError(REDNOTE_LOGIN_BLOCKED, code="login") from error
                auth.mark_needed(True, auth_state)
            raise
        if detail:
            if target and note_id_from(target) == note_id_from(browser_url):
                if not dict(parse_qsl(urlsplit(browser_url).query)).get("xsec_token"):
                    browser_url = target
            return normalize(detail, browser_url)
    elif issue:
        auth.mark_needed(True, auth_state)
        raise issue
    if note or (target and status < 400):
        raise StudioError("原帖详情未返回完整内容，请稍后重新采集。", code="incomplete_gallery")
    raise StudioError("笔记无法访问，请确认分享链接仍有效。", code="unavailable")
