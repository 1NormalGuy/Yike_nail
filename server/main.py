import os
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import library, media, publish, xhs
from .config import PUBLIC, StudioError
from .crawl import DEFAULT_KEYWORD, Crawl
from .jobs import Jobs

auth = xhs.Auth()
crawler = Crawl(auth)


@asynccontextmanager
async def lifespan(_app):
    crawler.restore(os.getenv("YIKE_KEYWORD", DEFAULT_KEYWORD), enabled=os.getenv("YIKE_CONTINUOUS") == "1")
    try:
        yield
    finally:
        crawler.stop()


app = FastAPI(title="Yike Studio", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
collection_jobs = Jobs()
publish_jobs = Jobs()
VISION_FILE = PUBLIC / "data/vision.json"
ORIGINS = {
    f"http://{host}:{port}"
    for host in ("127.0.0.1", "localhost")
    for port in (os.getenv("YIKE_WEB_PORT", "5173"), os.getenv("YIKE_API_PORT", "8765"))
}


@app.middleware("http")
async def local_requests(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and origin not in ORIGINS:
        return JSONResponse(status_code=403, content={"detail": "请从本地管理台发起操作。"})
    if request.method in {"POST", "PUT", "PATCH"} and not request.headers.get("content-type", "").startswith("application/json"):
        return JSONResponse(status_code=415, content={"detail": "请从本地管理台发起操作。"})
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(StudioError)
def expected_error(_request: Request, error: StudioError):
    return JSONResponse(status_code=error.status, content={"detail": str(error), "code": error.code})


@app.exception_handler(OSError)
def file_error(_request: Request, _error: OSError):
    return JSONResponse(status_code=500, content={"detail": "无法读写本地文件，请检查目录权限和磁盘空间。"})


class RawInput(BaseModel):
    raw_input: str = Field(max_length=50000)


class CrawlInput(BaseModel):
    keyword: str = Field(default=DEFAULT_KEYWORD, max_length=60)


class CookieInput(BaseModel):
    cookie: str = Field(max_length=16000)


class EditorInput(BaseModel):
    title: str
    noteText: str
    images: list[str] = Field(min_length=1)
    palette: list[str] = Field(min_length=3, max_length=3)
    taxonomy: dict[str, list[str]]
    customTags: list[str] = Field(max_length=40)
    wishlisted: bool | None = None
    imageWishes: list[str] | None = None
    revision: str | None = None


class WishInput(BaseModel):
    wished: bool
    imageId: str | None = Field(default=None, max_length=320)


class BatchInput(BaseModel):
    ids: list[str] = Field(min_length=1)
    action: Literal["add", "remove", "delete"]
    taxonomy: dict[str, list[str]] = Field(default_factory=dict)


class PaletteInput(BaseModel):
    src: str = Field(max_length=280)


@app.get("/api/health")
def health():
    return {"service": "yike-studio", "version": 1, "local": True}


@app.get("/api/xhs/auth-status")
def auth_status():
    return auth.info()


@app.post("/api/xhs/login/start")
def login_start():
    return auth.start_login()


@app.get("/api/xhs/login/status")
def login_status():
    return auth.login_status()


@app.post("/api/xhs/cookie")
def cookie(payload: CookieInput):
    auth.save_cookie(payload.cookie)
    return auth.info()


@app.post("/api/xhs/links")
def extract_links(payload: RawInput):
    return {"links": xhs.links(payload.raw_input)}


@app.post("/api/xhs/extract")
def extract(payload: RawInput):
    return collection_jobs.start(lambda update: media.extract(payload.raw_input, auth, update))


@app.get("/api/xhs/jobs/{key}")
def collection_job(key: str):
    return collection_jobs.read(key)


@app.get("/api/xhs/crawl")
def crawl_status():
    return crawler.read()


@app.post("/api/xhs/crawl/start")
def crawl_start(payload: CrawlInput):
    return crawler.start(payload.keyword, continuous=True, remember=True)


@app.post("/api/xhs/crawl/stop")
def crawl_stop():
    return crawler.stop(remember=True)


@app.post("/api/palette")
def extract_palette(payload: PaletteInput):
    with library.lock:
        return {"palette": media.palette_for(library.official_image(payload.src))}


@app.get("/api/nails")
def get_nails():
    with library.lock:
        revision = _library_revision()
        data = library.library()
        sync_states = publish.note_sync_states(data["items"])
        return {"library": data, "catalog": library.catalog(), "syncStates": sync_states, "revision": revision}


def _file_revision(path):
    try:
        stat = path.stat()
    except FileNotFoundError:
        return ""
    return f"{stat.st_mtime_ns}:{stat.st_size}"


def _library_revision():
    try:
        remote = publish.git("rev-parse", "--verify", publish.REMOTE).stdout.strip()
    except StudioError:
        remote = ""
    return "|".join((_file_revision(library.NAILS_FILE), _file_revision(library.CATALOG_FILE), remote))


@app.get("/api/nails/revision")
def nails_revision():
    return {"revision": _library_revision(), "visionRevision": _file_revision(VISION_FILE)}


@app.get("/api/nails/vision")
def get_vision():
    if VISION_FILE.is_file():
        return FileResponse(VISION_FILE, media_type="application/json")
    return None


@app.post("/api/nails/batch")
def batch(payload: BatchInput):
    return library.batch(payload)


@app.put("/api/nails/{nail_id}")
def change_nail(nail_id: str, payload: EditorInput):
    return library.save_entry(payload, nail_id)


@app.patch("/api/nails/{nail_id}/wish")
def wish(nail_id: str, payload: WishInput):
    return library.set_wish(nail_id, payload.wished, payload.imageId)


@app.delete("/api/nails/{nail_id}")
def delete_nail(nail_id: str):
    return library.batch(BatchInput(ids=[nail_id], action="delete"))


@app.get("/api/publish")
def publish_status():
    return {**publish.status(), "job": publish_jobs.latest()}


@app.post("/api/publish/push")
def publish_start():
    return publish_jobs.start(publish.push, reuse_pending=True)


@app.get("/api/publish/jobs/{key}")
def publish_job(key: str):
    return publish_jobs.read(key)
