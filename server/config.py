import json
import os
import re
import tempfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = Path(os.environ.get("YIKE_PUBLIC_DIR", ROOT / "web/public")).resolve()
LOCAL = Path(os.environ.get("YIKE_LOCAL_DIR", ROOT / "server/.local")).resolve()
SECRETS = Path(os.environ.get("YIKE_SECRETS_DIR", ROOT / "server/.secrets")).resolve()
DIMENSIONS = ("styles", "shapes", "moods")
ID = re.compile(r"[a-zA-Z0-9_-]{1,96}")
HEX = re.compile(r"#[0-9a-fA-F]{6}")


class StudioError(Exception):
    def __init__(self, message, status=400, code="invalid"):
        super().__init__(message)
        self.status = status
        self.code = code


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    temporary = Path(name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            json.dump(data, file, ensure_ascii=False, indent=2)
            file.write("\n")
            file.flush()
            os.fsync(file.fileno())
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
