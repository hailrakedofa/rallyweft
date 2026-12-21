"""Regenerate the two real UI captures. Requires Playwright Chromium and Pillow."""
import io
import os
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URI = (ROOT / "dist" / "Rallyweft.html").as_uri()


def capture(browser, size, name, selected):
    ctx = browser.new_context(offline=True, viewport={"width": size[0], "height": size[1]}, device_scale_factor=1, reduced_motion="reduce")
    pg = ctx.new_page()
    pg.goto(URI)
    pg.locator("#matrix [data-pair='" + selected + "']").click()
    pg.evaluate("window.scrollTo(0,0)")
    pg.evaluate("document.activeElement.blur()")
    raster = Image.open(io.BytesIO(pg.screenshot(animations="disabled")))
    raster.save(ROOT / "docs" / name, "WEBP", quality=89, method=6)
    ctx.close()


if __name__ == "__main__":
    with sync_playwright() as p:
        opts = {"headless": True, "args": ["--disable-gpu", "--disable-dev-shm-usage"]}
        if os.environ.get("CHROMIUM_BIN"):
            opts["executable_path"] = os.environ["CHROMIUM_BIN"]
        b = p.chromium.launch(**opts)
        capture(b, (1392, 1110), "preview.webp", "0:4")
        capture(b, (390, 950), "mobile.webp", "2:7")
        b.close()
