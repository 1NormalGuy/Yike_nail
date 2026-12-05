import shutil
import tempfile
from pathlib import Path
from threading import RLock

from .config import DIMENSIONS, HEX, ID, LOCAL, PUBLIC, StudioError, now, read_json, write_json

NAILS_FILE = PUBLIC / "data/nails.json"
CATALOG_FILE = PUBLIC / "data/taxonomy.json"
MEDIA = PUBLIC / "media/nails"
REJECTED = LOCAL / "crawl-rejected.json"
lock = RLock()


def library():
    with lock:
        return read_json(NAILS_FILE)


def catalog():
    return read_json(CATALOG_FILE)


def find_item(data, nail_id):
    for item in data["items"]:
        if item["id"] == nail_id:
            return item
    raise StudioError("这款美甲已经移除或不存在。", 404)


def find_duplicate(note_id):
    return next((item for item in library()["items"] if item["xhsNoteId"] == note_id), None)


def known_note_ids():
    with lock:
        known = {item["xhsNoteId"] for item in library()["items"]}
        if REJECTED.is_file():
            known.update(read_json(REJECTED))
        return known


def _check_revision(current, revision):
    if revision and current.get("updatedAt") != revision:
        raise StudioError("这款美甲已在其他操作中更新。重新打开编辑后再保存。", 409, "changed")


def valid_media_filename(file):
    prefix, dot, extension = file.partition(".")
    return dot and extension == "webp" and len(prefix) >= 2 and prefix.isascii() and prefix.isdecimal()


def official_image(src):
    parts = src.split("/")
    if len(parts) == 4 and parts[:2] == ["media", "nails"] and ID.fullmatch(parts[2]) and valid_media_filename(parts[3]):
        path = MEDIA / parts[2] / parts[3]
        if path.is_file():
            return path
    raise StudioError("找不到这张图片。", 404)


def validate_tags(taxonomy):
    current = catalog()
    result = {}
    for dimension in DIMENSIONS:
        allowed = {option["label"] for option in current[dimension]["options"]}
        tags = list(dict.fromkeys(taxonomy.get(dimension, [])))
        if any(tag not in allowed for tag in tags):
            raise StudioError(f"「{current[dimension]['label']}」包含配置中不存在的分类。")
        result[dimension] = tags
    return result


def _save_data(data):
    previous = read_json(NAILS_FILE)
    write_json(LOCAL / "nails.previous.json", previous)
    write_json(NAILS_FILE, {**data, "updatedAt": now()})


def image_id(image):
    return image.get("imageId") or image["src"]


def wished_images(nail):
    wished = {image_id(image) for image in nail["images"] if image.get("wishlisted")}
    if nail.get("wishlisted") and nail["images"]:
        wished.add(image_id(nail["images"][0]))
    return wished


def _install_media(data, key, staged):
    MEDIA.mkdir(parents=True, exist_ok=True)
    live = MEDIA / key
    backup = staged.parent / "previous"
    if live.exists():
        live.replace(backup)
    try:
        staged.replace(live)
        _save_data(data)
    except Exception:
        shutil.rmtree(live, ignore_errors=True)
        if backup.exists():
            backup.replace(live)
        raise


def add_entry(source, staged):
    with lock:
        data = library()
        if any(item["xhsNoteId"] == source["xhsNoteId"] for item in data["items"]):
            raise StudioError("该笔记已收录。", 409, "duplicate")
        stamp = now()
        entry = {**source, "createdAt": stamp, "updatedAt": stamp}
        data["items"].insert(0, entry)
        _install_media(data, entry["id"], staged)
        return entry


def save_entry(payload, nail_id):
    with lock:
        data = library()
        current = find_item(data, nail_id)
        _check_revision(current, payload.revision)
        title = payload.title.strip()
        if not title:
            raise StudioError("请填写标题。")
        taxonomy = validate_tags(payload.taxonomy)
        palette = [color.upper() for color in payload.palette]
        if len(palette) != 3 or not all(HEX.fullmatch(color) for color in palette):
            raise StudioError("主色色板需要三个有效的 HEX 色号。")
        available = {image["src"]: image for image in current["images"]}
        chosen = payload.images
        if not chosen or len(set(chosen)) != len(chosen) or not all(src in available for src in chosen):
            raise StudioError("请至少保留一张图片，且每张图片只能使用一次。")
        if current["sourceType"] == "video_cover" and len(chosen) != 1:
            raise StudioError("视频笔记只收录一张封面。")

        wishes = payload.imageWishes
        if wishes is None:
            saved_wishes = wished_images(current)
            wishes = [src for src in chosen if image_id(available[src]) in saved_wishes]
            if payload.wishlisted is not None:
                wishes = [src for src in wishes if src != chosen[0]]
                if payload.wishlisted:
                    wishes.append(chosen[0])
        if not set(wishes).issubset(chosen):
            raise StudioError("只能标记此次保留的图片。")
        wishes = set(wishes)

        stamp = now()
        key = current["id"]
        reuse_media = chosen == [image["src"] for image in current["images"]]
        images = []
        for index, src in enumerate(chosen, start=1):
            image = available[src]
            images.append({
                **{field: image[field] for field in ("width", "height", "dominantColor")},
                "src": f"media/nails/{key}/{index:02d}.webp",
                "imageId": image_id(image),
                "wishlisted": src in wishes,
            })
        tags = list(dict.fromkeys(tag.strip() for tag in payload.customTags if tag.strip()))
        previous_tags = set(current.get("customTags", []))
        previously_added = set(current.get("siteTags", []))
        site_tags = [tag for tag in tags if tag in previously_added or tag not in previous_tags]
        entry = {
            **current,
            "id": key,
            "images": images,
            "title": title,
            "noteText": payload.noteText,
            "taxonomy": taxonomy,
            "palette": palette,
            "customTags": tags,
            "updatedAt": stamp,
        }
        if site_tags or "siteTags" in current:
            entry["siteTags"] = site_tags
        entry.pop("wishlisted", None)
        data["items"] = [entry if item["id"] == key else item for item in data["items"]]

        if reuse_media:
            _save_data(data)
        else:
            LOCAL.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(prefix="shelf-", dir=LOCAL) as workspace:
                staged = Path(workspace) / "new"
                staged.mkdir()
                for src, image in zip(chosen, images):
                    shutil.copyfile(official_image(src), staged / Path(image["src"]).name)
                _install_media(data, key, staged)
        return entry


def set_wish(nail_id, wished, image_key=None):
    with lock:
        data = library()
        nail = find_item(data, nail_id)
        images = nail["images"]
        target = next((image for image in images if image_id(image) == image_key), None) if image_key else images[0]
        if target is None:
            raise StudioError("找不到这张图片，请刷新后重试。", 404)
        if nail.pop("wishlisted", False):
            images[0]["wishlisted"] = True
        target["wishlisted"] = wished
        nail["updatedAt"] = now()
        _save_data(data)
        return nail


def batch(payload):
    with lock:
        data = library()
        keys = set(payload.ids)
        selected = {item["id"]: item for item in data["items"] if item["id"] in keys}
        if len(selected) != len(keys):
            raise StudioError("有部分美甲已移除，请刷新列表。", 409)
        if payload.action == "delete":
            LOCAL.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(prefix="delete-", dir=LOCAL) as workspace:
                removed = []
                try:
                    for key in keys:
                        live = MEDIA / key
                        if live.exists():
                            trash = Path(workspace) / key
                            live.replace(trash)
                            removed.append((trash, live))
                    data["items"] = [item for item in data["items"] if item["id"] not in keys]
                    _save_data(data)
                except Exception:
                    for trash, live in removed:
                        trash.replace(live)
                    raise
        else:
            changes = validate_tags(payload.taxonomy)
            for item in selected.values():
                for dimension in DIMENSIONS:
                    existing = item["taxonomy"][dimension]
                    if payload.action == "add":
                        item["taxonomy"][dimension] = list(dict.fromkeys([*existing, *changes[dimension]]))
                    else:
                        item["taxonomy"][dimension] = [tag for tag in existing if tag not in changes[dimension]]
                item["updatedAt"] = now()
            _save_data(data)
        return {"affected": len(keys)}
