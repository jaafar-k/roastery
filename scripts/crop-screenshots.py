"""Trim near-solid empty margins from README screenshots."""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

THRESH = 18  # per-channel distance from corner background
PAD = 12


def is_bg(px: tuple[int, ...], bg: tuple[int, ...]) -> bool:
    return all(abs(int(a) - int(b)) <= THRESH for a, b in zip(px[:3], bg[:3]))


def content_box(im: Image.Image) -> tuple[int, int, int, int]:
    rgb = im.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    bg = px[w - 2, h - 2]

    top, bottom, left, right = h, -1, w, -1
    for y in range(h):
        for x in range(w):
            if not is_bg(px[x, y], bg):
                top = min(top, y)
                bottom = max(bottom, y)
                left = min(left, x)
                right = max(right, x)

    if bottom < 0:
        return 0, 0, w, h

    left = max(0, left - PAD)
    top = max(0, top - PAD)
    right = min(w, right + PAD + 1)
    bottom = min(h, bottom + PAD + 1)
    return left, top, right, bottom


def crop_file(path: Path) -> None:
    im = Image.open(path)
    box = content_box(im)
    cropped = im.crop(box)
    # Prefer a tidy 16:10-ish max height; don't pad — just save tight crop
    cropped.save(path, optimize=True)
    print(f"{path.name}: {im.size} -> {cropped.size}")


def main() -> int:
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else "docs/screenshots")
    for path in sorted(folder.glob("*.png")):
        crop_file(path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
