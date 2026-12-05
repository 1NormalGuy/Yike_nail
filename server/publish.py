import json
import os
import re
import subprocess

from . import library
from .config import ROOT, StudioError

DATA_PATH = "web/public/data/nails.json"
TARGETS = [DATA_PATH, "web/public/data/taxonomy.json", "web/public/media/nails"]
GITHUB = re.compile(r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)"
                    r"([A-Za-z0-9-]+)/([A-Za-z0-9._-]+?)(?:\.git)?/?$")
REMOTE = "refs/remotes/origin/main"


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


def previous_data():
    previous = git("show", f"{REMOTE}:{DATA_PATH}")
    if previous.returncode:
        return []
    try:
        return json.loads(previous.stdout)["items"]
    except (KeyError, ValueError):
        return []


def active_targets():
    # An untracked empty media directory has no pathspec. A tracked deletion must still be staged.
    paths = git("ls-files", "--", *TARGETS).stdout.splitlines()
    return [target for target in TARGETS if (ROOT / target).is_file() or any((ROOT / target).glob("*/*.webp")) or any(
        path == target or path.startswith(target + "/") for path in paths)]


def status():
    with library.lock:
        live = library.library()["items"]
        url, issue = repo_info()
        previous = previous_data() if url else []
        before = {item["id"]: item for item in previous}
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
        elif "could not resolve" in error or "timed out" in error or "connect" in error:
            message = "无法连接 GitHub，请检查网络后重试。"
    # Raw Git errors may contain a credential-bearing URL.
    update(log=message)
    raise StudioError(message, code="git")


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
        commit = git("rev-parse", "HEAD").stdout.strip()
    update("推送中", "正在推送到 origin/main")
    _checked(git("push", "origin", f"{commit}:refs/heads/main", timeout=120),
             "推送失败，提交保留在本地，可以再次发布。", update, push=True)
    update("已推送", "GitHub 已接收。Pages 工作流将在推送后部署。")
    return {"url": url, "commit": commit}
