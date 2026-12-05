from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from threading import RLock
from uuid import uuid4

from .config import StudioError


class Jobs:
    def __init__(self):
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="yike")
        self.lock = RLock()
        self.jobs = {}

    def read(self, key):
        with self.lock:
            if key not in self.jobs:
                raise StudioError("该任务已结束，请重新发起。", 404)
            return deepcopy(self.jobs[key])

    def latest(self):
        with self.lock:
            key = next(reversed(self.jobs), None)
            return deepcopy(self.jobs[key]) if key is not None else None

    def start(self, operation, *, reuse_pending=False):
        with self.lock:
            pending = [job for job in self.jobs.values() if job["state"] in {"queued", "running"}]
            if reuse_pending and pending:
                return deepcopy(pending[-1])
            if len(pending) >= 80:
                raise StudioError("任务队列已满，请稍后再试。", 429)
            completed = [key for key, job in self.jobs.items() if job["state"] in {"done", "error"}]
            for old in completed[:-100]:
                self.jobs.pop(old, None)
            key = uuid4().hex
            self.jobs[key] = {"id": key, "state": "queued", "stage": "", "logs": []}
        self.executor.submit(self.run, key, operation)
        return self.read(key)

    def run(self, key, operation):
        def update(stage=None, log=None):
            with self.lock:
                if stage is not None:
                    self.jobs[key]["stage"] = stage
                if log is not None:
                    self.jobs[key]["logs"].append(log)

        with self.lock:
            self.jobs[key]["state"] = "running"
        try:
            result = operation(update)
        except StudioError as error:
            with self.lock:
                self.jobs[key].update(state="error", error=str(error), code=error.code)
        except OSError:
            with self.lock:
                self.jobs[key].update(state="error", error="本地文件操作失败，请检查空间和目录权限。")
        except Exception:
            with self.lock:
                self.jobs[key].update(state="error", error="任务意外中断，请重试。")
        else:
            with self.lock:
                self.jobs[key].update(state="done", result=result)
