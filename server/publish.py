import gzip
import json
import os
import re
import signal
import subprocess
from collections import deque
from http.client import HTTPException
from threading import Thread
from time import monotonic, sleep
from urllib.request import Request, urlopen

from . import library
from .config import ROOT, StudioError

DATA_PATH = "web/public/data/nails.json"
MEDIA_PATH = "web/public/media/nails"
ICONS_PATH = "web/public/icons"
MANIFEST_PATH = "web/public/manifest.webmanifest"
TARGETS = [DATA_PATH, "web/public/data/taxonomy.json", MANIFEST_PATH, ICONS_PATH, MEDIA_PATH]
GITHUB = re.compile(r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)"
                    r"([A-Za-z0-9-]+)/([A-Za-z0-9._-]+?)(?:\.git)?/?$")
REMOTE = "refs/remotes/origin/main"
PUSH_TIMEOUT = 1200
PAGES_TIMEOUT = 300
WRITING = re.compile(r"^Writing objects:\s+(\d+)%")


def git(*args, timeout=12):
    try:
        return subprocess.run(
            ["git", "-C", str(ROOT), *args],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=timeout, check=False, env={**os.environ, "GIT_TERMINAL_PROMPT": "0"},
        )
    except FileNotFoundError as error:
        raise StudioError("找不到 Git，请安装后再发布。", code="git") from error
    except subprocess.TimeoutExpired as error:
        raise StudioError("Git 操作超时，改动已保留，可以再次发布。", code="git") from error


def repo_info():
    tree = git("rev-parse", "--show-toplevel")
    if tree.returncode or os.path.realpath(tree.stdout.strip()) != str(ROOT):
        return None, "项目还没有初始化 Git 仓库。"
    branch = git("branch", "--show-current").stdout.strip()
    if branch != "main":
        return None, "当前分支不是 main。请切换到 Pages 使用的 main 分支。"
    url = git("config", "--get", "remote.origin.pushurl").stdout.strip()
    if not url:
        url = git("config", "--get", "remote.origin.url").stdout.strip()
    match = GITHUB.fullmatch(url)
    if not match:
        return None, "请给项目配置 GitHub 远程仓库 origin。"
    owner, name = match.groups()
    base = f"https://{owner.lower()}.github.io"
    return base + ("/" if name.casefold() == f"{owner}.github.io".casefold() else f"/{name}/"), ""


def previous_data(revision=REMOTE):
    previous = git("show", f"{revision}:{DATA_PATH}")
    if previous.returncode:
        return None
    try:
        items = json.loads(previous.stdout)["items"]
    except (KeyError, TypeError, ValueError):
        return None
    if isinstance(items, list) and all(isinstance(item, dict) and isinstance(item.get("id"), str) for item in items):
        return items
    return None


def note_sync_states(items):
    if not items:
        return {}
    try:
        remote = git("rev-parse", "--verify", REMOTE)
        if remote.returncode:
            return {}
        revision = remote.stdout.strip()
        previous = previous_data(revision)
        if previous is None:
            return {}
        images = git("ls-tree", "-r", "--name-only", "-z", revision, "--", MEDIA_PATH)
        changed = git("diff", "--name-only", "--no-renames", "-z", revision, "--", MEDIA_PATH)
    except StudioError:
        return {}
    if images.returncode or changed.returncode:
        return {}
    unchanged_images = set(images.stdout.split("\0")).difference(changed.stdout.split("\0"))
    before = {item["id"]: item for item in previous}
    states = {}
    for item in items:
        same_note = before.get(item["id"]) == item
        same_images = all(f"web/public/{image['src']}" in unchanged_images for image in item["images"])
        states[item["id"]] = "synced" if same_note and same_images else "pending"
    return states


def active_targets():
    # Skip empty, untracked directories while still staging tracked deletions.
    paths = git("ls-files", "--", *TARGETS).stdout.splitlines()
    return [
        target for target in TARGETS
        if (ROOT / target).is_file()
        or any(path == target or path.startswith(target + "/") for path in paths)
        or ((ROOT / target).is_dir() and any(path.is_file() for path in (ROOT / target).rglob("*")))
    ]


def status():
    with library.lock:
        live = library.library()["items"]
        url, issue = repo_info()
        previous = previous_data() if url else None
        before = {item["id"]: item for item in (previous or [])}
        current = {item["id"]: item for item in live}
        changes = [
            {"kind": "added" if key not in before else "modified", "id": key, "title": item["title"]}
            for key, item in current.items() if before.get(key) != item
        ]
        changes.extend({"kind": "deleted", "id": key, "title": item["title"]}
                       for key, item in before.items() if key not in current)
        count = sum(len(item["images"]) for item in live)
        size = sum(path.stat().st_size for path in library.MEDIA.glob("*/*.webp") if path.is_file())
        ahead = bool(url and git("rev-list", "-n", "1", f"HEAD", "--not", "--remotes=origin").stdout.strip())
        local_changes = bool(url and git("status", "--porcelain", "--untracked-files=normal", "--", *TARGETS).stdout.strip())
        synced = bool(url and git("rev-parse", "--verify", REMOTE).returncode == 0 and not (ahead or local_changes))
        return {
            "nails": len(live), "images": count, "bytes": size, "changes": changes, "url": url,
            "issue": issue, "canPush": bool(url), "ahead": ahead, "localChanges": local_changes, "synced": synced,
        }


def _checked(result, message, update, *, push=False):
    if result.returncode == 0:
        return
    error = (result.stderr or result.stdout).lower()
    if push:
        if "non-fast-forward" in error or "fetch first" in error:
            message = "远程 main 有新提交，请先同步后重新发布。"
        elif any(word in error for word in ("permission denied", "authentication", "403", "could not read username", "password")):
            message = "GitHub 认证失败，请检查本机 Git 登录或 SSH 密钥。"
        elif "http 413" in error or "error: 413" in error or "payload too large" in error:
            message = "网络代理或 GitHub 拒绝了本次上传大小，提交已保存在本地。"
        elif "could not resolve" in error or "timed out" in error or "connect" in error:
            message = "无法连接 GitHub，请检查网络后重试。"
    # Raw Git errors may contain a credential-bearing URL.
    update(log=message)
    raise StudioError(message, code="git")


def _upload(commit, update):
    command = ["git", "-C", str(ROOT), "push", "--progress", "origin", f"{commit}:refs/heads/main"]
    output = deque(maxlen=30)
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          text=True, encoding="utf-8", errors="replace", start_new_session=True,
                          env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "LC_ALL": "C"}) as process:
        def read_progress():
            for line in process.stdout:
                output.append(line)
                match = WRITING.match(line)
                if match:
                    progress = int(match[1])
                    update(f"发送文件 {progress}%" if progress < 100 else "等待 GitHub 接收")

        reader = Thread(target=read_progress, daemon=True, name="git-push-progress")
        reader.start()
        try:
            code = process.wait(timeout=PUSH_TIMEOUT)
        except subprocess.TimeoutExpired as error:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait()
            raise StudioError("上传超过 20 分钟，提交已保存在本地，可以重试。", code="git") from error
        finally:
            reader.join(timeout=5)
    return subprocess.CompletedProcess(command, code, "", "".join(output))


def _confirm_pages(url, commit, expected):
    deadline = monotonic() + PAGES_TIMEOUT
    request = Request(
        f"{url}data/nails.json?revision={commit}",
        headers={"Cache-Control": "no-cache", "Accept-Encoding": "gzip"},
    )
    while monotonic() < deadline:
        try:
            with urlopen(request, timeout=10) as response:
                if response.headers.get("Content-Encoding") == "gzip":
                    with gzip.GzipFile(fileobj=response) as compressed:
                        actual = compressed.read(len(expected) + 1)
                else:
                    actual = response.read(len(expected) + 1)
                if actual == expected:
                    return True
        except (OSError, EOFError, HTTPException):
            pass
        sleep(8)
    return False


def push(update):
    with library.lock:
        url, issue = repo_info()
        if not url:
            raise StudioError(issue, code="git")
        if git("rev-parse", "--verify", "HEAD").returncode:
            raise StudioError("请先完成项目的初始 Git 提交，再从管理台发布。", code="git")
        if git("diff", "--name-only", "--diff-filter=U").stdout.strip():
            raise StudioError("仓库中存在未解决的 Git 冲突。", code="git")
        files = active_targets()
        update("提交数据", "正在检查灵感库和正式图片")
        _checked(git("add", "-A", "--", *files), "暂存灵感库改动失败。", update)
        changed = git("diff", "--cached", "--quiet", "--", *files)
        if changed.returncode == 1:
            _checked(git("commit", "--only", "-m", "Update Yike Nail collection", "--", *files),
                     "提交失败，请检查 Git 用户名、邮箱或仓库钩子。", update)
            update(log="已提交本次灵感库改动")
        elif changed.returncode:
            _checked(changed, "无法检查待提交的改动。", update)
        else:
            update(log="本地没有新的灵感库文件改动")
        head = git("rev-parse", "HEAD")
        _checked(head, "无法读取当前提交。", update)
        commit = head.stdout.strip()
        snapshot = git("show", f"{commit}:{DATA_PATH}")
        _checked(snapshot, "无法读取已提交的灵感库。", update)
        already_pushed = git("rev-parse", "--verify", REMOTE).stdout.strip() == commit
    if not already_pushed:
        update("推送到 GitHub", "正在上传已提交的笔记和图片。")
        _checked(_upload(commit, update), "推送失败，提交保留在本地，可以再次发布。", update, push=True)
    update("等待 Pages 部署", "GitHub 已接收，正在核对线上灵感库。")
    deployed = _confirm_pages(url, commit, snapshot.stdout.encode("utf-8"))
    if deployed:
        update("已上线", "线上数据与本次发布的提交一致。")
    else:
        update("已推送", "暂未确认 Pages 上线，可以再次核查。")
    return {"url": url, "commit": commit, "deployed": deployed}
