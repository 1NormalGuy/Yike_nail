#!/usr/bin/env python3
"""Copy real Yike Nail icons and demo stills into video/public and write src/data/demo-nails.json."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / "web" / "public"
OUT = Path(__file__).resolve().parents[1]
PUBLIC = OUT / "public"
DATA = OUT / "src" / "data"

FEATURED = [
    "nail_6aeda8cf000000001201858f",
    "nail_6a9cdeb9000000002503696c",
    "nail_6ae88ddd0000000032030fb9",
    "nail_6a1ada4e000000003502a643",
    "nail_69785004000000001a02cdc9",
    "nail_6ac4ae62000000000a024478",
]
GALLERY = FEATURED + [
    "nail_69e076af000000001a02691e",
    "nail_6a6d5adc00000000050215fe",
    "nail_69f31eec00000000360194ee",
    "nail_6a3260d70000000017008491",
    "nail_6ac326bd00000000140038f6",
    "nail_678601690000000017038138",
]
DETAIL_FRAMES = {
    "nail_6ac4ae62000000000a024478": 5,
}


def decode(vocab: dict, label: dict | None) -> tuple[str, list[str]]:
    if not label:
        return "", []
    colors = vocab["colors"]
    luster = vocab["luster"]
    shape = vocab["shape"]
    craft = vocab["craft"]
    tags: list[str] = []
    for value in (
        colors[label["pc"]] if isinstance(label.get("pc"), int) else None,
        luster[label["lf"][0]] if label.get("lf") else None,
        shape[label["ns"]] if isinstance(label.get("ns"), int) else None,
    ):
        if value and value not in tags and value != "无次色":
            tags.append(value)
    for index in (label.get("cr") or [])[:1]:
        if isinstance(index, int) and craft[index] not in tags:
            tags.append(craft[index])
    return label.get("cap") or "", tags[:4]


def main() -> None:
    nails = json.loads((WEB / "data" / "nails.json").read_text())
    vision = json.loads((WEB / "data" / "vision.json").read_text())
    items = {nail["id"]: nail for nail in nails["items"]}
    labels = vision["items"]
    notes = len(nails["items"])
    images = sum(len(nail["images"]) for nail in nails["items"])
    annotations = len(labels)

    icons = PUBLIC / "icons"
    icons.mkdir(parents=True, exist_ok=True)
    for name in ("apple-touch-icon.png", "brand-avatar.webp"):
        shutil.copy2(WEB / "icons" / name, icons / name)

    records = []
    for nail_id in GALLERY:
        nail = items[nail_id]
        frames = DETAIL_FRAMES.get(nail_id, 1)
        copied = []
        for image in nail["images"][:frames]:
            src = Path(image["src"])
            dest = PUBLIC / src
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(WEB / src, dest)
            copied.append({
                "src": image["src"],
                "w": image["width"],
                "h": image["height"],
                "color": image.get("dominantColor") or "#E8DDD3",
            })
        first = nail["images"][0]
        cap, tags = decode(vision["vocab"], labels.get(first.get("imageId")))
        if not tags:
            tax = nail.get("taxonomy") or {}
            tags = [*(tax.get("styles") or []), *(tax.get("shapes") or []), *(tax.get("moods") or [])][:3]
        records.append({
            "id": nail_id,
            "title": nail["title"],
            "palette": nail.get("palette") or [],
            "cap": cap,
            "tags": tags,
            "count": len(nail["images"]),
            "taxonomy": nail.get("taxonomy") or {"styles": [], "shapes": [], "moods": []},
            "images": copied,
        })

    payload = {
        "stats": {
            "notes": notes,
            "images": images,
            "annotations": annotations,
            "model": vision.get("model") or "Qwen3.8-27B",
        },
        "nails": records,
    }
    DATA.mkdir(parents=True, exist_ok=True)
    (DATA / "demo-nails.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"staged {len(records)} nails · catalog {notes} notes / {images} images / {annotations} labels")


if __name__ == "__main__":
    main()
