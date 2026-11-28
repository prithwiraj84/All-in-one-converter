"""Turn one uploaded image into every icon the website and installed app need.

The image is fitted (never cropped) onto a square canvas, then rendered as:
  favicon.ico               16/32/48 px — browser tabs
  icon-32.png               small PNG favicon
  apple-touch-icon.png      180 px, flattened (iOS shows transparency as black)
  icon-192.png / icon-512.png   PWA icons ("any" purpose)
  icon-maskable-512.png     PWA maskable icon — artwork inside the 80 % safe zone
"""
from __future__ import annotations

import io

from PIL import Image, ImageOps, UnidentifiedImageError

MIN_SIDE = 128
MAX_BYTES = 5 * 1024 * 1024
ICON_FILES = (
    "favicon.ico",
    "icon-32.png",
    "apple-touch-icon.png",
    "icon-192.png",
    "icon-512.png",
    "icon-maskable-512.png",
)


def _square(img: Image.Image) -> Image.Image:
    side = max(img.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - img.width) // 2, (side - img.height) // 2), img)
    return canvas


def _png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def _on_background(img: Image.Image, size: int, color: str, scale: float = 1.0) -> Image.Image:
    bg = Image.new("RGBA", (size, size), color)
    inner = round(size * scale)
    art = img.resize((inner, inner), Image.Resampling.LANCZOS)
    offset = (size - inner) // 2
    bg.alpha_composite(art, (offset, offset))
    return bg


def render_icons(raw: bytes, background: str = "#ffffff") -> dict[str, tuple[bytes, str]]:
    """Return {filename: (bytes, content_type)}. Raises ValueError with a
    message for the admin when the image can't be used."""
    if len(raw) > MAX_BYTES:
        raise ValueError("The image is larger than 5 MB.")
    try:
        img = Image.open(io.BytesIO(raw))
        img.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("That file isn't a supported image. Use PNG, JPG or WebP.") from exc
    img = ImageOps.exif_transpose(img).convert("RGBA")
    if min(img.size) < MIN_SIDE:
        raise ValueError(f"The image is too small — use at least {MIN_SIDE}×{MIN_SIDE} px (512×512 is ideal).")

    square = _square(img)
    big = square.resize((512, 512), Image.Resampling.LANCZOS)

    ico = io.BytesIO()
    big.save(ico, "ICO", sizes=[(16, 16), (32, 32), (48, 48)])
    return {
        "favicon.ico": (ico.getvalue(), "image/x-icon"),
        "icon-32.png": (_png(square.resize((32, 32), Image.Resampling.LANCZOS)), "image/png"),
        "apple-touch-icon.png": (_png(_on_background(square, 180, "#ffffff").convert("RGB")), "image/png"),
        "icon-192.png": (_png(square.resize((192, 192), Image.Resampling.LANCZOS)), "image/png"),
        "icon-512.png": (_png(big), "image/png"),
        "icon-maskable-512.png": (_png(_on_background(square, 512, background, scale=0.8)), "image/png"),
    }
