#!/usr/bin/env python3
"""Optional Playwright reference capture of the live v3 UI.

Requires the web dev server on http://127.0.0.1:5179 and Playwright.
The video composition is drawn from web/src styles, not from these stills,
but the frames are useful for visual calibration.
"""

from __future__ import annotations

import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "public" / "refs"
URL = "http://127.0.0.1:5179/"


def main() -> None:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("playwright is not installed; skip reference capture", file=sys.stderr)
        sys.exit(0)
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=3)
        page.goto(URL, wait_until="networkidle")
        page.screenshot(path=str(OUT / "feed.png"))
        browser.close()
    print(f"wrote {OUT / 'feed.png'}")


if __name__ == "__main__":
    main()
