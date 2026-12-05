#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v npm >/dev/null; then
  printf '需要安装 Node.js 22 和 npm。\n' >&2
  exit 1
fi

if [[ ! -x .venv/bin/python ]]; then
  if command -v uv >/dev/null; then
    uv venv .venv
  else
    python3 -m venv .venv
  fi
fi

if ! cmp -s server/requirements.txt .venv/.yike-requirements; then
  if command -v uv >/dev/null; then
    uv pip install --python .venv/bin/python -r server/requirements.txt
  else
    .venv/bin/python -m pip install -r server/requirements.txt
  fi
  cp server/requirements.txt .venv/.yike-requirements
fi

if [[ ! -x web/node_modules/.bin/vite ]] || ! cmp -s web/package-lock.json web/node_modules/.yike-package-lock; then
  npm --prefix web ci --no-audit --no-fund
  cp web/package-lock.json web/node_modules/.yike-package-lock
fi

read -r picked_web_port picked_api_port < <(.venv/bin/python - <<'PY'
import os
from socket import AF_INET, SOCK_STREAM, SOL_SOCKET, SO_REUSEADDR, socket

chosen = set()

def available(name, default):
    port = os.environ.get(name)
    for candidate in ([int(port)] if port else range(default, default + 20)):
        if candidate in chosen:
            continue
        try:
            with socket(AF_INET, SOCK_STREAM) as listener:
                listener.setsockopt(SOL_SOCKET, SO_REUSEADDR, 1)
                listener.bind(("127.0.0.1", candidate))
                listener.listen(1)
            chosen.add(candidate)
            return candidate
        except OSError:
            continue
    raise SystemExit(f"{name} 对应端口被占用。")

print(available("YIKE_WEB_PORT", 5173), available("YIKE_API_PORT", 8765))
PY
)
export YIKE_WEB_PORT="$picked_web_port"
export YIKE_API_PORT="$picked_api_port"

api_pid=''
web_pid=''
cleanup() {
  if [[ -n "$web_pid" ]]; then kill "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$api_pid" ]]; then kill "$api_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

api_options=(--host 127.0.0.1 --port "$YIKE_API_PORT" --no-access-log)
if [[ "${YIKE_CONTINUOUS:-0}" != 1 ]]; then
  api_options+=(--reload --reload-dir server)
fi
.venv/bin/python -m uvicorn server.main:app "${api_options[@]}" &
api_pid=$!
(
  cd web
  exec node node_modules/vite/bin/vite.js --mode studio --host 127.0.0.1 --port "$YIKE_WEB_PORT" --strictPort
) &
web_pid=$!

base="http://127.0.0.1:$YIKE_WEB_PORT"
url="$base/?studio=collect"
for ((attempt=0; attempt<80; attempt++)); do
  if ! kill -0 "$web_pid" 2>/dev/null || ! kill -0 "$api_pid" 2>/dev/null; then
    printf '本地管理台启动失败，请查看上面的日志。\n' >&2
    exit 1
  fi
  if curl --noproxy '*' -fsS "$url" >/dev/null 2>&1 &&
     [[ "$(curl --noproxy '*' -fsS "$base/api/health" 2>/dev/null)" == *'"service":"yike-studio"'* ]] &&
     curl --noproxy '*' -fsS "$base/api/xhs/crawl" >/dev/null 2>&1; then
    printf '\n管理台 %s\n展示端 %s/\n\n' "$url" "$base"
    if [[ "${1:-}" != "--no-open" ]]; then
      if command -v open >/dev/null; then open "$url"
      elif command -v xdg-open >/dev/null; then xdg-open "$url"
      fi
    fi
    break
  fi
  if (( attempt == 79 )); then
    printf '本地管理台未在预期时间内启动。\n' >&2
    exit 1
  fi
  sleep .25
done

while kill -0 "$api_pid" 2>/dev/null && kill -0 "$web_pid" 2>/dev/null; do sleep 1; done
