"""More PDF tools: page images, images to PDF, redaction, OCR layer, target-size
compression and PDF to PowerPoint.

Pages are normalised with `remove_rotation()` before anything is measured or
drawn, so coordinates always match what a person sees on screen.
"""
from __future__ import annotations

import io
import json
import re
import shutil
import time
import zipfile
from pathlib import Path

import fitz  # PyMuPDF
from PIL import Image

from app.core import progress
from app.core.errors import ProcessingError
from app.core.storage import public_url
from app.schemas.jobs import FileEntry, JobResult
from app.services.base import file_result, stem

MAX_PAGES = 500
# Pages larger than this (pixels per side) are rendered at a lower DPI.
MAX_SIDE = 9000


def open_pdf(src: Path) -> fitz.Document:
    """Open a PDF with friendly errors for broken or locked files."""
    try:
        doc = fitz.open(str(src))
    except Exception as exc:  # noqa: BLE001
        raise ProcessingError("Could not read the PDF. The file may be damaged.") from exc
    if doc.needs_pass:
        doc.close()
        raise ProcessingError("This PDF is password-protected. Unlock it first.", code="password_required")
    if not doc.is_pdf or doc.page_count == 0:
        doc.close()
        raise ProcessingError("This file isn't a valid PDF.")
    return doc


def parse_pages(spec: str, count: int) -> list[int]:
    """'1-3, 5' → 0-based indices in the order given; empty = every page."""
    if not spec.strip():
        return list(range(count))
    out: list[int] = []
    for chunk in re.split(r"[,\s]+", spec.strip()):
        m = re.fullmatch(r"(\d+)(?:-(\d+))?", chunk)
        if not m:
            raise ProcessingError(f"'{chunk[:20]}' isn't a valid page or range. Use e.g. 1-3, 5.")
        a = int(m.group(1))
        b = min(int(m.group(2) or a), count)
        out.extend(p - 1 for p in range(max(a, 1), b + 1) if p <= count)
    pages = list(dict.fromkeys(out))
    if not pages:
        raise ProcessingError(f"No valid pages in that range — the PDF has {count} page(s).")
    return pages


def _render(page: fitz.Page, dpi: int, *, gray: bool = False) -> Image.Image:
    longest = max(page.rect.width, page.rect.height) or 1
    zoom = min(dpi / 72, MAX_SIDE / longest)
    pix = page.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False, colorspace=fitz.csGRAY if gray else fitz.csRGB)
    return Image.frombytes("L" if gray else "RGB", (pix.width, pix.height), pix.samples)


# ── PDF → images ────────────────────────────────────────────────────
def to_images(
    job_id: str, src: Path, out_dir: Path, *, target: str = "jpg", dpi: int = 150, pages: str = ""
) -> JobResult:
    target = "png" if target.lower() == "png" else "jpg"
    dpi = max(50, min(300, int(dpi)))
    base = stem(src.name)
    made: list[Path] = []
    with open_pdf(src) as doc:
        wanted = parse_pages(pages, doc.page_count)
        if len(wanted) > MAX_PAGES:
            raise ProcessingError(f"That's {len(wanted)} pages. Please convert up to {MAX_PAGES} at a time.")
        width = len(str(doc.page_count))
        for n, i in enumerate(wanted, start=1):
            img = _render(doc[i], dpi)
            dest = out_dir / f"{base}-page-{i + 1:0{width}d}.{target}"
            if target == "png":
                img.save(dest, "PNG", dpi=(dpi, dpi))
            else:
                img.save(dest, "JPEG", quality=90, dpi=(dpi, dpi))
            made.append(dest)
            progress.report(n / len(wanted) * 95, "converting pages")

    if len(made) == 1:
        return file_result(job_id, f"pdf-to-{target}", made[0], meta={"pages": 1, "dpi": dpi})
    bundle = out_dir / f"{base}-images.zip"
    with zipfile.ZipFile(bundle, "w", zipfile.ZIP_STORED) as zf:  # images are already compressed
        for p in made:
            zf.write(p, arcname=p.name)
    result = file_result(job_id, f"pdf-to-{target}", bundle, meta={"pages": len(made), "dpi": dpi})
    result.files = [
        FileEntry(name=p.name, download_url=public_url(job_id, p.name), size=p.stat().st_size) for p in made
    ]
    return result


# ── Images → PDF ────────────────────────────────────────────────────
_PAPER = {"a4": (595.28, 841.89), "letter": (612.0, 792.0)}
_MARGIN = {"none": 0.0, "small": 18.0, "big": 45.0}


def from_images(
    job_id: str, inputs: list[Path], out_dir: Path,
    *, page_size: str = "a4", orientation: str = "auto", margin: str = "small",
) -> JobResult:
    from app.services.image_service import open_image

    gap = _MARGIN.get(margin, 18.0)
    doc = fitz.open()
    for path in inputs:
        img = open_image(path)
        if img.mode in ("RGBA", "LA", "P"):
            rgba = img.convert("RGBA")
            flat = Image.new("RGB", rgba.size, (255, 255, 255))
            flat.paste(rgba, mask=rgba.split()[-1])
            img = flat
        img = img.convert("RGB")
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=92)
        w, h = img.size
        if page_size in _PAPER:
            pw, ph = _PAPER[page_size]
            landscape = orientation == "landscape" or (orientation == "auto" and w > h)
            if landscape:
                pw, ph = ph, pw
        else:  # "fit": the page takes the image's shape (at 96 px per inch)
            pw, ph = w * 0.75 + 2 * gap, h * 0.75 + 2 * gap
            longest = max(pw, ph)
            if longest > 14000:  # PDF viewers reject pages over 200 inches
                pw, ph = pw * 14000 / longest, ph * 14000 / longest
        page = doc.new_page(width=pw, height=ph)
        page.insert_image(fitz.Rect(gap, gap, pw - gap, ph - gap), stream=buf.getvalue(), keep_proportion=True)
    out = out_dir / (f"{stem(inputs[0].name)}.pdf" if len(inputs) == 1 else "images.pdf")
    doc.save(str(out), garbage=3, deflate=True)
    doc.close()
    return file_result(job_id, "jpg-to-pdf", out, meta={"pages": len(inputs)})


# ── Redaction ───────────────────────────────────────────────────────
def _parse_boxes(raw: str) -> dict[int, list[fitz.Rect]]:
    """[{page, x, y, w, h}] in points, measured from the page's top-left."""
    if not raw.strip():
        return {}
    try:
        items = json.loads(raw)
        boxes: dict[int, list[fitz.Rect]] = {}
        for b in items[:2000]:
            x, y, w, h = (float(b[k]) for k in ("x", "y", "w", "h"))
            if w > 0 and h > 0:
                boxes.setdefault(int(b["page"]), []).append(fitz.Rect(x, y, x + w, y + h))
        return boxes
    except (ValueError, TypeError, KeyError) as exc:
        raise ProcessingError("The marked areas couldn't be read. Please mark them again.") from exc


def redact(job_id: str, src: Path, out_dir: Path, *, boxes: str = "[]", words: str = "") -> JobResult:
    """Permanently remove the marked areas and every match of the given words.

    The text, image pixels and drawings underneath are deleted from the file —
    not just covered — and the document's hidden metadata is cleared too.
    """
    areas = _parse_boxes(boxes)
    terms = [t.strip() for t in re.split(r"[\n,;]+", words) if t.strip()][:50]
    if not areas and not terms:
        raise ProcessingError("Mark an area or enter a word to redact first.")
    hits = 0
    with open_pdf(src) as doc:
        for page in doc:
            page.remove_rotation()
            rects = list(areas.get(page.number, []))
            for term in terms:
                rects.extend(page.search_for(term))
            if not rects:
                continue
            for rect in rects:
                page.add_redact_annot(rect, fill=(0, 0, 0))
            hits += len(rects)
            page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_PIXELS)
        if not hits:
            raise ProcessingError(
                "None of those words were found. If the PDF is a scan, draw boxes over the areas instead."
            )
        doc.set_metadata({})
        doc.del_xml_metadata()
        out = out_dir / f"{stem(src.name)}-redacted.pdf"
        # garbage=4 drops the replaced originals, so nothing can be recovered.
        doc.save(str(out), garbage=4, deflate=True, clean=True)
    return file_result(
        job_id, "redact-pdf", out,
        meta={"redacted": hits, "note": f"{hits} area{'s' if hits != 1 else ''} permanently removed."},
    )


# ── Searchable PDF (OCR text layer) ─────────────────────────────────
MAX_OCR_PAGES = 60


def ocr_layer(job_id: str, src: Path, out_dir: Path, *, lang: str = "eng", force: bool = False) -> JobResult:
    """Add an invisible text layer to scanned pages; the page itself is untouched."""
    import pytesseract

    from app.services.ocr_service import _configure_tesseract, check_lang

    _configure_tesseract()
    lang = check_lang(lang)
    done = 0
    with open_pdf(src) as doc:
        todo = [i for i in range(doc.page_count) if force or not doc[i].get_text().strip()]
        if not todo:
            raise ProcessingError(
                "This PDF already has selectable text. Turn on “Redo pages that already have text” to scan it anyway."
            )
        if len(todo) > MAX_OCR_PAGES:
            raise ProcessingError(
                f"{len(todo)} pages need scanning. Please split the PDF and do up to {MAX_OCR_PAGES} pages at a time."
            )
        for n, i in enumerate(todo, start=1):
            page = doc[i]
            page.remove_rotation()
            img = _render(page, 250, gray=True)
            try:
                layer = pytesseract.image_to_pdf_or_hocr(img, extension="pdf", lang=lang, config="-c textonly_pdf=1")
            except pytesseract.TesseractError as exc:
                raise ProcessingError("Text recognition failed on this PDF.") from exc
            with fitz.open("pdf", layer) as text_pdf:
                page.show_pdf_page(page.rect, text_pdf, 0, overlay=True)
            done += 1
            progress.report(n / len(todo) * 95, "reading pages")
        out = out_dir / f"{stem(src.name)}-searchable.pdf"
        doc.save(str(out), garbage=3, deflate=True)
    return file_result(
        job_id, "ocr-pdf", out,
        meta={"pages": done, "note": f"Text added to {done} page{'s' if done != 1 else ''}."},
    )


# ── Compression ─────────────────────────────────────────────────────
# level → (max image DPI, JPEG quality)
LEVELS: dict[str, tuple[int, int] | None] = {"low": None, "recommended": (150, 75), "extreme": (100, 50)}
_TARGET_STEPS = [(170, 80), (150, 70), (120, 60), (100, 50), (80, 40), (65, 30)]
_RASTER_STEPS = [(120, 50, False), (100, 45, False), (85, 40, False), (72, 35, False), (72, 30, True), (55, 25, True)]


def _shrink_images(doc: fitz.Document, max_dpi: int, quality: int) -> None:
    """Re-encode embedded pictures that are sharper or heavier than needed."""
    seen: set[int] = set()
    for page in doc:
        for info in page.get_images(full=True):
            xref, smask, bpc = info[0], info[1], info[4]
            if xref in seen or smask or bpc == 1:  # transparency and 1-bit scans are best left alone
                continue
            seen.add(xref)
            try:
                raw = doc.extract_image(xref)
                img = Image.open(io.BytesIO(raw["image"]))
                img.load()
                rects = page.get_image_rects(xref)
                inches = max((max(r.width, r.height) for r in rects), default=0) / 72
                if inches > 0:
                    dpi = max(img.size) / inches
                    if dpi > max_dpi * 1.1:
                        scale = max_dpi / dpi
                        img = img.resize(
                            (max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS
                        )
                img = img.convert("L" if img.mode in ("L", "1", "LA") else "RGB")
                buf = io.BytesIO()
                img.save(buf, "JPEG", quality=quality, optimize=True)
                if buf.tell() < len(raw["image"]) * 0.95:
                    page.replace_image(xref, stream=buf.getvalue())
            except Exception:  # noqa: BLE001 - an odd image is simply kept as it is
                continue


def _save_small(doc: fitz.Document, out: Path) -> int:
    doc.save(str(out), garbage=4, deflate=True, deflate_images=True, deflate_fonts=True, clean=True)
    return out.stat().st_size


def _rasterize(src: Path, out: Path, dpi: int, quality: int, gray: bool) -> int:
    """Turn every page into one compressed picture (last resort: text can't be selected)."""
    with fitz.open(str(src)) as doc, fitz.open() as new:
        for page in doc:
            buf = io.BytesIO()
            _render(page, dpi, gray=gray).save(buf, "JPEG", quality=quality, optimize=True)
            p = new.new_page(width=page.rect.width, height=page.rect.height)
            p.insert_image(p.rect, stream=buf.getvalue())
        new.save(str(out), garbage=3, deflate=True)
    return out.stat().st_size


def _kb(size: int) -> str:
    return f"{size / 1024:.0f} KB" if size < 1024 * 1024 else f"{size / 1024 / 1024:.1f} MB"


def compress(
    job_id: str, src: Path, out_dir: Path, *, level: str = "recommended", target_kb: int = 0
) -> JobResult:
    out = out_dir / f"{stem(src.name)}-compressed.pdf"
    trial = out_dir / ".trial.pdf"
    before = src.stat().st_size
    note = ""

    def attempt(step: tuple[int, int] | None) -> int:
        with open_pdf(src) as doc:
            if step:
                _shrink_images(doc, *step)
            return _save_small(doc, trial)

    best: int | None = None

    def keep(size: int) -> None:
        nonlocal best
        if best is None or size < best:
            shutil.copyfile(trial, out)
            best = size

    if target_kb and target_kb > 0:
        goal = int(target_kb) * 1024
        deadline = time.monotonic() + 100  # stay well inside the browser's request timeout
        steps: list[tuple[int, int] | None] = [None, *_TARGET_STEPS]
        for n, step in enumerate(steps):
            keep(attempt(step))
            progress.report((n + 1) / (len(steps) + len(_RASTER_STEPS)) * 95, "compressing")
            if best <= goal or time.monotonic() > deadline:
                break
        flattened = False
        with open_pdf(src) as doc:
            can_flatten = doc.page_count <= 60
        if best > goal and can_flatten:
            for dpi, quality, gray in _RASTER_STEPS:
                if time.monotonic() > deadline:
                    break
                size = _rasterize(src, trial, dpi, quality, gray)
                if size < best:
                    keep(size)
                    flattened = True
                if best <= goal:
                    break
        if best > goal:
            note = f"The smallest we could make it is {_kb(best)} — splitting the PDF will get you under {target_kb} KB."
        elif flattened:
            note = f"Now {_kb(best)}. To fit, pages were turned into pictures, so the text can't be selected."
        else:
            note = f"Now {_kb(best)} — under your {target_kb} KB limit."
    else:
        keep(attempt(LEVELS.get(level, LEVELS["recommended"])))

    trial.unlink(missing_ok=True)
    if best is None or best >= before:
        shutil.copyfile(src, out)  # never hand back something bigger
        best = before
        note = note or "This PDF is already as small as we can make it."
    saved = max(0, round((1 - best / before) * 100)) if before else 0
    if not note:
        note = f"{_kb(before)} → {_kb(best)} ({saved}% smaller)."
    return file_result(
        job_id, "compress-pdf", out, meta={"reduced_percent": saved, "level": level, "note": note}
    )


# ── PDF → PowerPoint ────────────────────────────────────────────────
def to_pptx(job_id: str, src: Path, out_dir: Path) -> JobResult:
    """One slide per page: the page's artwork as the background, its text as
    real, editable text boxes on top."""
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.util import Emu, Pt

    pt = 12700  # EMU per point
    with open_pdf(src) as doc:
        if doc.page_count > 200:
            raise ProcessingError("Please convert up to 200 pages at a time.")
        first = doc[0].rect
        prs = Presentation()
        # PowerPoint only allows slides between 1 and 56 inches.
        fit = min(1.0, 4000 / max(first.width, first.height))
        prs.slide_width = Emu(int(max(72, first.width * fit) * pt))
        prs.slide_height = Emu(int(max(72, first.height * fit) * pt))
        blank = prs.slide_layouts[6]
        for page in doc:
            page.remove_rotation()
            scale = min(prs.slide_width / pt / page.rect.width, prs.slide_height / pt / page.rect.height)
            lines = [
                line
                for block in page.get_text("dict")["blocks"] if block.get("type") == 0
                for line in block["lines"]
                if any(s["text"].strip() for s in line["spans"]) and abs(line["dir"][1]) < 0.01
            ]
            for line in lines:  # take the text out of the artwork so it isn't there twice
                page.add_redact_annot(fitz.Rect(line["bbox"]))
            if lines:
                page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE, graphics=fitz.PDF_REDACT_LINE_ART_NONE)
            slide = prs.slides.add_slide(blank)
            buf = io.BytesIO()
            _render(page, 150).save(buf, "JPEG", quality=88)
            buf.seek(0)
            slide.shapes.add_picture(
                buf, 0, 0, Emu(int(page.rect.width * scale * pt)), Emu(int(page.rect.height * scale * pt))
            )
            for line in lines:
                x0, y0, x1, y1 = line["bbox"]
                box = slide.shapes.add_textbox(
                    Emu(int(x0 * scale * pt)), Emu(int(y0 * scale * pt)),
                    Emu(int((x1 - x0) * scale * 1.06 * pt)), Emu(int((y1 - y0) * scale * pt)),
                )
                frame = box.text_frame
                frame.margin_left = frame.margin_right = frame.margin_top = frame.margin_bottom = 0
                frame.word_wrap = False
                para = frame.paragraphs[0]
                for span in line["spans"]:
                    if not span["text"]:
                        continue
                    run = para.add_run()
                    # Control characters aren't allowed in Office files.
                    run.text = re.sub(r"[\x00-\x08\x0b-\x1f]", "", span["text"])
                    run.font.size = Pt(max(1, round(span["size"] * scale, 1)))
                    run.font.bold = bool(span["flags"] & 16)
                    run.font.italic = bool(span["flags"] & 2)
                    run.font.color.rgb = RGBColor.from_string(f"{span['color'] & 0xFFFFFF:06X}")
            progress.report((page.number + 1) / doc.page_count * 95, "building slides")
        out = out_dir / f"{stem(src.name)}.pptx"
        prs.save(str(out))
        count = doc.page_count
    return file_result(job_id, "pdf-to-ppt", out, meta={"slides": count})

