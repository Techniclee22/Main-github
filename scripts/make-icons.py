#!/usr/bin/env python3
"""Draw Read to Me PWA icons as PNGs."""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

TEAL = (15, 76, 74, 255)
FOAM = (244, 250, 247, 255)
AMBER = (196, 122, 44, 255)
LINE = (15, 76, 74, 140)
LINE_SOFT = (15, 76, 74, 76)


def draw_icon(size: int, maskable: bool = False) -> Image.Image:
    img = Image.new("RGBA", (size, size), TEAL if maskable else (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = int(size * (0.18 if maskable else 0.0))
    box = [pad, pad, size - pad - 1, size - pad - 1]
    radius = int((box[2] - box[0]) * 0.22)
    if not maskable:
        draw.rounded_rectangle(box, radius=radius, fill=TEAL)
    inner = size - 2 * pad
    # Document
    dx0 = pad + int(inner * 0.22)
    dy0 = pad + int(inner * 0.23)
    dx1 = pad + int(inner * 0.62)
    dy1 = pad + int(inner * 0.77)
    draw.rounded_rectangle([dx0, dy0, dx1, dy1], radius=max(4, inner // 16), fill=FOAM)
    # Lines
    lx0 = dx0 + int(inner * 0.06)
    draw.rounded_rectangle(
        [lx0, dy0 + int(inner * 0.10), dx0 + int(inner * 0.34), dy0 + int(inner * 0.15)],
        radius=3,
        fill=LINE,
    )
    draw.rounded_rectangle(
        [lx0, dy0 + int(inner * 0.20), dx0 + int(inner * 0.30), dy0 + int(inner * 0.24)],
        radius=3,
        fill=LINE_SOFT,
    )
    draw.rounded_rectangle(
        [lx0, dy0 + int(inner * 0.30), dx0 + int(inner * 0.33), dy0 + int(inner * 0.34)],
        radius=3,
        fill=AMBER,
    )
    # Play badge
    cx = pad + int(inner * 0.72)
    cy = pad + int(inner * 0.66)
    r = int(inner * 0.14)
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=AMBER)
    tri = [
        (cx - int(r * 0.28), cy - int(r * 0.42)),
        (cx - int(r * 0.28), cy + int(r * 0.42)),
        (cx + int(r * 0.48), cy),
    ]
    draw.polygon(tri, fill=FOAM)
    return img


def save(img: Image.Image, name: str) -> None:
    path = OUT / name
    img.save(path, format="PNG")
    print(path)


def main() -> None:
    save(draw_icon(192), "icon-192.png")
    save(draw_icon(512), "icon-512.png")
    save(draw_icon(512, maskable=True), "icon-512-maskable.png")
    save(draw_icon(180), "apple-touch-icon.png")
    save(draw_icon(32), "favicon-32.png")


if __name__ == "__main__":
    main()
