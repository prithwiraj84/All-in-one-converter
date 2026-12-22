"""Image processing with Pillow: convert, resize, compress."""
from __future__ import annotations

import io
import zipfile
from pathlib import Path

from PIL import Image, ImageOps

from app.core.errors import ProcessingError
from app.core.storage import public_url
from app.schemas.jobs import FileEntry, JobResult
from app.services.base import file_result, stem

# Pillow save format names per target extension.
_FORMATS = {
    "jpg": ("JPEG", ".jpg"),
    "jpeg": ("JPEG", ".jpg"),
    "png": ("PNG", ".png"),
    "webp": ("WEBP", ".webp"),
    "gif": ("GIF", ".gif"),
    "bmp": ("BMP", ".bmp"),
    "tiff": ("TIFF", ".tiff"),
}


def _register_heif() -> None:
    """Teach Pillow to read iPhone photos (HEIC/HEIF)."""
    try:
        import pi_heif

        pi_heif.register_heif_opener()
    except ImportError as exc:
        raise ProcessingError("HEIC photos aren't supported on this server yet.") from exc


def open_image(path: Path) -> Image.Image:
    """Open an image upright (EXIF rotation applied), with friendly errors."""
    if path.suffix.lower() in (".heic", ".heif"):
        _register_heif()
    try:
        img = Image.open(path)
        return ImageOps.exif_transpose(img)
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError(f"Could not read image '{path.name}'.") from exc


def _flatten_for_jpeg(img: Image.Image) -> Image.Image:
    if img.mode in ("RGBA", "LA", "P"):
        background = Image.new("RGB", img.size, (255, 255, 255))
        rgba = img.convert("RGBA")
        background.paste(rgba, mask=rgba.split()[-1])
        return background
    return img.convert("RGB")


def _save(img: Image.Image, dest: Path, fmt: str, *, quality: int = 90) -> None:
    if fmt in ("JPEG", "WEBP"):
        if fmt == "JPEG":
            img = _flatten_for_jpeg(img)
        img.save(dest, fmt, quality=quality, optimize=True)
    elif fmt == "PNG":
        img.save(dest, fmt, optimize=True)
    else:
        img.save(dest, fmt)


def _convert_one(src: Path, out_dir: Path, target: str) -> Path:
    fmt, ext = _FORMATS[target]
    img = open_image(src)
    dest = out_dir / f"{stem(src.name)}{ext}"
    _save(img, dest, fmt, quality=90)
    return dest


def convert(job_id: str, inputs: list[Path], out_dir: Path, *, target: str = "png") -> JobResult:
    target = target.lower()
    if target not in _FORMATS:
        raise ProcessingError(f"Unsupported target format '{target}'.")

    if len(inputs) == 1:
        dest = _convert_one(inputs[0], out_dir, target)
        return file_result(job_id, "image-converter", dest, meta={"format": target})

    # Batch → zip the results.
    out = out_dir / f"converted-{target}.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for src in inputs:
            dest = _convert_one(src, out_dir, target)
            zf.write(dest, arcname=dest.name)
            dest.unlink(missing_ok=True)
    return file_result(job_id, "image-converter", out, meta={"format": target, "count": len(inputs)})


def resize(
    job_id: str,
    inputs: list[Path],
    out_dir: Path,
    *,
    width: int = 1280,
    height: int = 720,
    keep_ratio: bool = True,
    target: str = "png",
) -> JobResult:
    width, height = max(1, int(width)), max(1, int(height))
    target = (target or "png").lower()
    if target not in _FORMATS:
        target = "png"
    fmt, ext = _FORMATS[target]

    def _resize_one(src: Path) -> Path:
        img = open_image(src)
        if keep_ratio:
            img = img.copy()
            img.thumbnail((width, height), Image.Resampling.LANCZOS)
        else:
            img = img.resize((width, height), Image.Resampling.LANCZOS)
        dest = out_dir / f"{stem(src.name)}-resized{ext}"
        _save(img, dest, fmt, quality=92)
        return dest

    meta = {"width": width, "height": height, "format": target}
    if len(inputs) == 1:
        return file_result(job_id, "resize-image", _resize_one(inputs[0]), meta=meta)

    out = out_dir / f"resized-{target}.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for src in inputs:
            dest = _resize_one(src)
            zf.write(dest, arcname=dest.name)
            dest.unlink(missing_ok=True)
    return file_result(job_id, "resize-image", out, meta={**meta, "count": len(inputs)})


def compress(job_id: str, inputs: list[Path], out_dir: Path, *, quality: int = 80) -> JobResult:
    quality = max(10, min(100, int(quality)))

    def _compress_one(src: Path) -> Path:
        img = open_image(src)
        ext = src.suffix.lower().lstrip(".") or "jpg"
        if ext in ("jpg", "jpeg"):
            fmt, out_ext = "JPEG", ".jpg"
        elif ext == "webp":
            fmt, out_ext = "WEBP", ".webp"
        elif ext == "png":
            fmt, out_ext = "PNG", ".png"
        else:
            fmt, out_ext = "JPEG", ".jpg"
        dest = out_dir / f"{stem(src.name)}-compressed{out_ext}"
        _save(img, dest, fmt, quality=quality)
        return dest

    if len(inputs) == 1:
        src = inputs[0]
        dest = _compress_one(src)
        before, after = src.stat().st_size, dest.stat().st_size
        saved = max(0, round((1 - after / before) * 100)) if before else 0
        return file_result(job_id, "compress-image", dest, meta={"quality": quality, "reduced_percent": saved})

    out = out_dir / "compressed.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for src in inputs:
            dest = _compress_one(src)
            zf.write(dest, arcname=dest.name)
            dest.unlink(missing_ok=True)
    return file_result(job_id, "compress-image", out, meta={"quality": quality, "count": len(inputs)})


def _bundle(job_id: str, tool: str, made: list[Path], out_dir: Path, *, meta: dict | None = None) -> JobResult:
    """One file → that file; several → each one downloadable, plus a ZIP of all."""
    if len(made) == 1:
        return file_result(job_id, tool, made[0], meta=meta)
    out = out_dir / f"{tool}.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_STORED) as zf:
        for p in made:
            zf.write(p, arcname=p.name)
    result = file_result(job_id, tool, out, meta=meta)
    result.files = [
        FileEntry(name=p.name, download_url=public_url(job_id, p.name), size=p.stat().st_size) for p in made
    ]
    return result


def _fit_kb(img: Image.Image, limit: int) -> bytes:
    """Best-looking JPEG that is at most `limit` bytes: lower the quality first,
    then the dimensions."""
    img = _flatten_for_jpeg(img)
    smallest = b""
    for scale in (1.0, 0.85, 0.7, 0.55, 0.42, 0.32, 0.24, 0.18, 0.12, 0.08):
        size = (max(1, round(img.width * scale)), max(1, round(img.height * scale)))
        cur = img if scale == 1.0 else img.resize(size, Image.LANCZOS)
        best = b""
        lo, hi = 35, 95
        while lo <= hi:
            q = (lo + hi) // 2
            buf = io.BytesIO()
            cur.save(buf, "JPEG", quality=q, optimize=True)
            data = buf.getvalue()
            if not smallest or len(data) < len(smallest):
                smallest = data
            if len(data) <= limit:
                best, lo = data, q + 1
            else:
                hi = q - 1
        if best:
            return best
    return smallest


def compress_to_size(job_id: str, inputs: list[Path], out_dir: Path, *, target_kb: int = 50) -> JobResult:
    target_kb = max(3, min(20_000, int(target_kb)))
    made: list[Path] = []
    for src in inputs:
        dest = out_dir / f"{stem(src.name)}-{target_kb}kb.jpg"
        dest.write_bytes(_fit_kb(open_image(src), target_kb * 1024))
        made.append(dest)
    note = f"{made[0].stat().st_size / 1024:.1f} KB — under your {target_kb} KB limit." if len(made) == 1 else None
    return _bundle(job_id, "compress-image-to-kb", made, out_dir, meta={"target_kb": target_kb, "note": note})
