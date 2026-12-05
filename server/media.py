import io
import math
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageOps

from . import library, xhs
from .config import DIMENSIONS, StudioError


def dominant_colors(image):
    sample = image.copy()
    sample.thumbnail((96, 96), Image.Resampling.BOX)
    quantized = sample.convert("RGB").quantize(colors=12, method=Image.Quantize.MEDIANCUT)
    rgb = quantized.getpalette()
    colors = []
    for _, index in sorted(quantized.getcolors() or [], reverse=True):
        color = tuple(rgb[index * 3:index * 3 + 3])
        if all(math.dist(color, other) >= 25 for other in colors):
            colors.append(color)
        if len(colors) == 3:
            break
    colors = (colors + [colors[-1]] * 3)[:3] if colors else [(233, 221, 211)] * 3
    return ["#" + "".join(f"{part:02X}" for part in color) for color in colors]


def palette_for(path):
    with Image.open(path) as image:
        return dominant_colors(image)


def process_image(candidates, path):
    last = "图片下载失败。"
    for url in candidates:
        try:
            _, status, content = xhs.request(url, xhs.MEDIA_HOSTS, 22_000_000, referer=xhs.XHS + "/")
            if status == 429:
                raise StudioError("小红书暂时限制图片下载频率。", code="rate_limit")
            if status != 200:
                last = f"图片下载返回 HTTP {status}。"
                continue
            with Image.open(io.BytesIO(content)) as original:
                if original.width * original.height > 36_000_000:
                    raise StudioError("原图像素过大，无法压缩。")
                corrected = ImageOps.exif_transpose(original).convert("RGB")
                corrected.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
            picture = io.BytesIO()
            corrected.save(picture, "WEBP", quality=84, method=6)
            if picture.tell() > 120 * 1024:
                picture = io.BytesIO()
                corrected.save(picture, "WEBP", quality=76, method=6)
            palette = dominant_colors(corrected)
        except (OSError, Image.DecompressionBombError, ValueError):
            last = "下载内容无法识别为图片。"
            continue
        except StudioError as error:
            if error.code in {"rate_limit", "network"}:
                raise
            last = str(error)
            continue

        path.write_bytes(picture.getvalue())
        return {
            "width": corrected.width,
            "height": corrected.height,
            "dominantColor": palette[0],
            "imageId": f"{sha256(picture.getbuffer()).hexdigest()[:24]}-{path.stem}",
        }, palette
    raise StudioError(last)


def classify(metadata):
    catalog = library.catalog()
    text = " ".join([metadata["title"], metadata["noteText"], *metadata["customTags"]]).casefold()
    return {
        key: [option["label"] for option in catalog[key]["options"]
              if any(keyword.casefold() in text for keyword in option.get("keywords", []) if keyword)]
        for key in DIMENSIONS
    }


def extract(raw, auth, update):
    update("识别链接")
    found = xhs.links(raw)
    if not found:
        raise StudioError("未找到小红书链接。", code="link")
    update("获取笔记")
    data, candidates = xhs.fetch_note(found[0], auth)
    return ingest_note(data, candidates, update)


def ingest_note(data, candidates, update):
    if not data.get("sourceTextLoaded") or not candidates or not all(candidates):
        raise StudioError("原帖正文或图集未完整加载，将在重新采集时核对。", code="incomplete_gallery")
    note_id = data["xhsNoteId"]
    if library.find_duplicate(note_id):
        raise StudioError("该笔记已收录。", 409, "duplicate")

    key = f"nail_{note_id}"
    library.LOCAL.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="capture-", dir=library.LOCAL) as working:
        staged = Path(working) / "photos"
        staged.mkdir()
        images = []
        for index, urls in enumerate(candidates, start=1):
            update(f"下载原帖第 {index}/{len(candidates)} 张图")
            filename = f"{index:02d}.webp"
            try:
                image, palette = process_image(urls, staged / filename)
            except StudioError as error:
                raise StudioError(f"第 {index}/{len(candidates)} 张图未通过校验。{error}",
                                  error.status, error.code) from error
            if index == 1:
                cover_palette = palette
            images.append({**image, "src": f"media/nails/{key}/{filename}", "wishlisted": False})
        update("核对完整图集并入库")
        entry = {field: value for field, value in data.items() if field != "sourceTextLoaded"}
        return library.add_entry({
            **entry, "id": key, "images": images,
            "palette": cover_palette, "taxonomy": classify(data),
        }, staged)
