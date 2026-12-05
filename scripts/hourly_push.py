#!/usr/bin/env python3
import argparse
import json
import os
import time
from datetime import datetime
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener


INTERVAL = 3600
PAGES_URL = "https://1normalguy.github.io/Yike_nail/"
OPENER = build_opener(ProxyHandler({}))


def api(path, *, post=False):
    port = int(os.environ.get("YIKE_API_PORT", "8765"))
    request = Request(f"http://127.0.0.1:{port}/api/{path}",
                      data=b"{}" if post else None,
                      headers={"Content-Type": "application/json"})
    with OPENER.open(request, timeout=20) as response:
        return json.load(response)


def sync():
    status = api("publish")
    if not status["canPush"] or (status["url"] or "").casefold() != PAGES_URL.casefold():
        raise RuntimeError(status["issue"] or "当前远程仓库与 1NormalGuy/Yike_nail 不一致。")
    latest_result = (status.get("job") or {}).get("result", {})
    if status["synced"] and latest_result.get("deployed") is not False:
        return "GitHub 数据已同步。"

    job = api("publish/push", post=True)
    deadline = time.monotonic() + 30 * 60
    while job["state"] in {"queued", "running"} and time.monotonic() < deadline:
        time.sleep(2)
        job = api(f"publish/jobs/{job['id']}")
    if job["state"] == "done":
        result = job["result"]
        stage = "Pages 已上线。" if result.get("deployed") else "等待 Pages 上线。"
        return f"已推送 {result['commit'][:12]} 至 origin/main。{stage}"
    raise RuntimeError(job.get("error") or "等待发布超过 30 分钟。")


def log(message):
    print(f"{datetime.now().astimezone().isoformat(timespec='seconds')} {message}", flush=True)


def sync_once():
    try:
        log(sync())
        return True
    except (URLError, TimeoutError, RuntimeError, ValueError, KeyError) as error:
        log(f"本次同步失败。{error}")
        return False


def main():
    parser = argparse.ArgumentParser(description="每小时将本地 Yike Nail 灵感库同步到 GitHub")
    parser.add_argument("--once", action="store_true", help="立即检查并同步一次")
    args = parser.parse_args()
    if args.once:
        return 0 if sync_once() else 1

    next_run = time.time() + INTERVAL
    log(f"每小时同步已启动。下次同步 {datetime.fromtimestamp(next_run).astimezone().isoformat(timespec='seconds')}。")
    while True:
        remaining = next_run - time.time()
        if remaining > 0:
            time.sleep(min(remaining, 60))
            continue
        sync_once()
        # Preserve the hourly cadence and coalesce checks missed while the Mac was asleep.
        elapsed_hours = int((time.time() - next_run) // INTERVAL)
        next_run += (max(0, elapsed_hours) + 1) * INTERVAL


if __name__ == "__main__":
    raise SystemExit(main())
