"""The second wave of tools: PDF images/redaction/compression/PowerPoint, exact
image sizes, media editing, data conversion and the AI study tools."""
import io
import json
import shutil
import subprocess
import zipfile

import fitz
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core import llm
from app.main import app
from app.services import ai_study_service, pdf_extra_service

client = TestClient(app)
HAS_FFMPEG = bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))
needs_ffmpeg = pytest.mark.skipif(not HAS_FFMPEG, reason="ffmpeg isn't installed")
needs_tesseract = pytest.mark.skipif(not shutil.which("tesseract"), reason="tesseract isn't installed")


def make_pdf(pages=2, *, rotate=0, photo=False, text="Hello page {n}. Secret 12345."):
    doc = fitz.open()
    for n in range(1, pages + 1):
        page = doc.new_page()
        page.insert_text((72, 100), text.format(n=n), fontsize=14)
        if photo:
            img = Image.effect_noise((1600, 1200), 60).convert("RGB")
            buf = io.BytesIO()
            img.save(buf, "JPEG", quality=95)
            page.insert_image(fitz.Rect(72, 150, 500, 470), stream=buf.getvalue())
        page.set_rotation(rotate)
    doc.set_metadata({"author": "Private Person"})
    return doc.tobytes()


def photo(size=(1200, 900), fmt="JPEG"):
    buf = io.BytesIO()
    Image.effect_noise(size, 50).convert("RGB").save(buf, fmt)
    return buf.getvalue()


def post(url, files, data=None, ok=True):
    res = client.post(url, files=[("files", f) for f in files], data=data or {})
    if ok:
        assert res.status_code == 200, res.text
    return res


def fetch(body):
    res = client.get(body["download_url"])
    assert res.status_code == 200
    return res.content


# ── PDF ─────────────────────────────────────────────────────────────
def test_pdf_to_images_gives_every_page_and_a_zip():
    body = post("/api/pdf/to-images", [("a.pdf", make_pdf(3))], {"target": "png", "dpi": "72"}).json()
    assert [f["name"] for f in body["files"]] == ["a-page-1.png", "a-page-2.png", "a-page-3.png"]
    assert len(zipfile.ZipFile(io.BytesIO(fetch(body))).namelist()) == 3
    one = post("/api/pdf/to-images", [("a.pdf", make_pdf(3))], {"pages": "2"}).json()
    assert one["output_filename"] == "a-page-2.jpg" and not one["files"]
    bad = post("/api/pdf/to-images", [("a.pdf", make_pdf(3))], {"pages": "9"}, ok=False)
    assert bad.status_code == 422 and "3 page" in bad.json()["detail"]


def test_images_to_pdf_keeps_same_named_photos_and_order():
    red, blue = (io.BytesIO() for _ in range(2))
    Image.new("RGB", (300, 200), "red").save(red, "PNG")
    Image.new("RGB", (200, 300), "blue").save(blue, "PNG")
    body = post("/api/pdf/from-images", [("image.png", red.getvalue()), ("image.png", blue.getvalue())]).json()
    doc = fitz.open("pdf", fetch(body))
    assert doc.page_count == 2
    assert doc[0].rect.width > doc[0].rect.height and doc[1].rect.height > doc[1].rect.width
    centre = [doc[i].get_pixmap().pixel(int(doc[i].rect.width / 2), int(doc[i].rect.height / 2)) for i in (0, 1)]
    assert centre[0][0] > 200 > centre[0][2] and centre[1][2] > 200 > centre[1][0]


@pytest.mark.parametrize("rotate", [0, 90, 180, 270])
def test_redaction_removes_the_text_for_good(rotate):
    body = post("/api/pdf/redact", [("a.pdf", make_pdf(2, rotate=rotate))], {"words": "12345"}).json()
    raw = fetch(body)
    doc = fitz.open("pdf", raw)
    text = "".join(p.get_text() for p in doc)
    assert "12345" not in text and "Hello page 1" in text and "Hello page 2" in text
    assert not doc.metadata.get("author") and b"Private Person" not in raw
    assert body["meta"]["redacted"] == 2


def test_redaction_boxes_use_the_page_as_displayed():
    source = make_pdf(1, rotate=90)
    shown = fitz.open("pdf", source)[0]
    shown.remove_rotation()
    r = shown.search_for("Secret")[0]
    box = [{"page": 0, "x": r.x0 - 2, "y": r.y0 - 2, "w": r.width + 4, "h": r.height + 4}]
    body = post("/api/pdf/redact", [("a.pdf", source)], {"boxes": json.dumps(box)}).json()
    text = fitz.open("pdf", fetch(body))[0].get_text()
    assert "Secret" not in text and "Hello" in text
    assert post("/api/pdf/redact", [("a.pdf", source)], {"words": "absent"}, ok=False).status_code == 422
    assert post("/api/pdf/redact", [("a.pdf", source)], {"boxes": "oops"}, ok=False).status_code == 422


def test_compress_shrinks_photos_and_never_grows():
    big = make_pdf(2, photo=True)
    sizes = {}
    for level in ("recommended", "extreme"):
        body = post("/api/pdf/compress", [("a.pdf", big)], {"level": level}).json()
        sizes[level] = body["output_size"]
        assert "Hello page 1" in fitz.open("pdf", fetch(body))[0].get_text()
    assert sizes["extreme"] < sizes["recommended"] < len(big)
    small = post("/api/pdf/compress", [("a.pdf", big)], {"level": "extreme"}).json()
    again = post("/api/pdf/compress", [("b.pdf", fetch(small))], {"level": "recommended"}).json()
    assert again["output_size"] <= small["output_size"]


def test_compress_to_a_target_size():
    big = make_pdf(2, photo=True)
    body = post("/api/pdf/compress", [("a.pdf", big)], {"target_kb": "100"}).json()
    assert body["output_size"] <= 100 * 1024 < len(big)
    assert fitz.open("pdf", fetch(body)).page_count == 2
    impossible = post("/api/pdf/compress", [("a.pdf", big)], {"target_kb": "1"}).json()
    assert "smallest" in impossible["meta"]["note"]


def test_pdf_to_powerpoint_has_editable_text():
    from pptx import Presentation

    body = post("/api/document/pdf-to-ppt", [("deck.pdf", make_pdf(2, photo=True))]).json()
    deck = Presentation(io.BytesIO(fetch(body)))
    assert len(deck.slides) == 2
    texts = [s.text_frame.text for s in deck.slides[0].shapes if s.has_text_frame]
    assert any("Hello page 1" in t for t in texts)


def test_locked_and_broken_pdfs_get_a_clear_message():
    doc = fitz.open()
    doc.new_page()
    locked = doc.tobytes(encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="x", owner_pw="y")
    res = post("/api/pdf/to-images", [("a.pdf", locked)], ok=False)
    assert res.status_code == 422 and "password" in res.json()["detail"]
    assert post("/api/pdf/to-images", [("a.pdf", b"not a pdf")], ok=False).status_code == 422


@needs_tesseract
def test_searchable_pdf():
    page = fitz.open("pdf", make_pdf(1, text="Invoice number {n}"))[0]
    scan = fitz.open()
    p = scan.new_page(width=page.rect.width, height=page.rect.height)
    p.insert_image(p.rect, stream=page.get_pixmap(dpi=200).tobytes("png"))
    body = post("/api/ocr/searchable-pdf", [("scan.pdf", scan.tobytes())]).json()
    assert "Invoice" in fitz.open("pdf", fetch(body))[0].get_text()


# ── Images ──────────────────────────────────────────────────────────
@pytest.mark.parametrize("kb", [20, 50, 100])
def test_image_to_an_exact_size(kb):
    body = post("/api/image/compress-to-size", [("me.jpg", photo())], {"target_kb": str(kb)}).json()
    assert body["output_size"] <= kb * 1024
    assert body["output_size"] > kb * 1024 * 0.6  # close to the limit, not needlessly tiny
    Image.open(io.BytesIO(fetch(body))).load()


def test_heic_photo_to_jpg():
    pi_heif = pytest.importorskip("pi_heif")
    # pi-heif only reads; make a sample with ffmpeg-free tooling when it can write.
    if not hasattr(pi_heif, "from_pillow") or not getattr(pi_heif, "options", None):
        pytest.skip("no HEIC writer available")
    pytest.importorskip("pillow_heif")
    import pillow_heif

    buf = io.BytesIO()
    pillow_heif.from_pillow(Image.new("RGB", (64, 48), "red")).save(buf)
    body = post("/api/image/convert", [("IMG_1.HEIC", buf.getvalue())], {"target": "jpg"}).json()
    assert Image.open(io.BytesIO(fetch(body))).size == (64, 48)


def test_a_bad_heic_file_is_rejected_politely():
    pytest.importorskip("pi_heif")
    assert post("/api/image/convert", [("x.heic", b"nope")], {"target": "jpg"}, ok=False).status_code == 422


# ── Media ───────────────────────────────────────────────────────────
def clip(tmp_path, name, *, size="320x240", seconds=2, sound=True, video=True):
    out = tmp_path / name
    cmd = ["ffmpeg", "-y", "-loglevel", "error"]
    if video:
        cmd += ["-f", "lavfi", "-i", f"testsrc=size={size}:rate=15:duration={seconds}"]
    if sound:
        cmd += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}"]
    subprocess.run([*cmd, "-pix_fmt", "yuv420p", str(out)] if video else [*cmd, str(out)], check=True)
    return (name, out.read_bytes())


def probe(content, tmp_path, ext):
    from app.services.media_service import _probe

    path = tmp_path / f"probe{ext}"
    path.write_bytes(content)
    return _probe(path)


@needs_ffmpeg
def test_trim_merge_and_mute_video(tmp_path):
    a = clip(tmp_path, "a.mp4", seconds=3)
    tall_silent = clip(tmp_path, "b.mp4", size="240x320", seconds=2, sound=False)

    info = probe(fetch(post("/api/video/trim", [a], {"start": "0:01", "end": "2"}).json()), tmp_path, ".mp4")
    assert abs(info["duration"] - 1) < 0.2 and info["audio"]

    merged = probe(fetch(post("/api/video/merge", [a, tall_silent]).json()), tmp_path, ".mp4")
    assert abs(merged["duration"] - 5) < 0.4
    assert (merged["width"], merged["height"], merged["audio"]) == (320, 240, True)

    muted = probe(fetch(post("/api/video/mute", [a]).json()), tmp_path, ".mp4")
    assert muted["video"] and not muted["audio"]

    for data in ({}, {"start": "9"}, {"start": "2", "end": "1"}, {"start": "abc"}):
        assert post("/api/video/trim", [a], data, ok=False).status_code == 422
    assert post("/api/video/merge", [a], ok=False).status_code == 400


@needs_ffmpeg
def test_compress_video_to_a_size_and_resolution(tmp_path):
    a = clip(tmp_path, "a.mp4", size="1280x720", seconds=6)
    body = post("/api/video/compress", [a], {"target_mb": "0.3"}).json()
    assert body["output_size"] <= 0.3 * 1024 * 1024
    tall = clip(tmp_path, "t.mp4", size="720x1280", seconds=1)
    info = probe(fetch(post("/api/video/compress", [tall], {"resolution": "480"}).json()), tmp_path, ".mp4")
    assert info["width"] == 480 and info["height"] in (852, 854)
    assert post("/api/video/compress", [a], {"target_mb": "0.01"}, ok=False).status_code == 422


@needs_ffmpeg
@pytest.mark.parametrize("ext", ["srt", "vtt"])
def test_burn_subtitles(tmp_path, ext):
    a = clip(tmp_path, "it's a [test], ok.mp4")
    head = "WEBVTT\n\n00:00.000 --> 00:02.000\n" if ext == "vtt" else "1\n00:00:00,000 --> 00:00:02,000\n"
    subs = (f"my: subs.{ext}", (head + "नमस्ते Hello\n").encode("utf-8"))
    body = post("/api/video/burn-subtitles", [a, subs]).json()
    assert probe(fetch(body), tmp_path, ".mp4")["video"]
    assert fetch(body) != a[1]
    res = post("/api/video/burn-subtitles", [a, a], ok=False)
    assert res.status_code == 422 and "subtitle" in res.json()["detail"]


@needs_ffmpeg
def test_audio_tools(tmp_path):
    a = clip(tmp_path, "a.wav", video=False, seconds=3)
    b = clip(tmp_path, "b.mp3", video=False, seconds=2)
    movie = clip(tmp_path, "m.mp4")
    assert abs(probe(fetch(post("/api/audio/trim", [a], {"end": "1.5"}).json()), tmp_path, ".wav")["duration"] - 1.5) < 0.1
    assert abs(probe(fetch(post("/api/audio/merge", [a, b]).json()), tmp_path, ".mp3")["duration"] - 5) < 0.3
    mp3 = post("/api/audio/convert", [movie], {"target": "mp3"}).json()
    info = probe(fetch(mp3), tmp_path, ".mp3")
    assert info["audio"] and not info["video"]
    # WhatsApp voice notes are .opus files.
    voice = clip(tmp_path, "PTT-1.opus", video=False, seconds=2)
    info = probe(fetch(post("/api/audio/convert", [voice], {"target": "mp3"}).json()), tmp_path, ".mp3")
    assert abs(info["duration"] - 2) < 0.2
    assert abs(probe(fetch(post("/api/audio/trim", [voice], {"end": "1"}).json()), tmp_path, ".opus")["duration"] - 1) < 0.1
    assert post("/api/audio/remove-noise", [a], {"strength": "strong"}).json()["output_filename"] == "a-clean.wav"
    assert probe(fetch(post("/api/audio/remove-noise", [movie]).json()), tmp_path, ".mp4")["video"]
    silent = clip(tmp_path, "s.mp4", sound=False)
    assert "no sound" in post("/api/audio/remove-noise", [silent], ok=False).json()["detail"]


# ── Data ────────────────────────────────────────────────────────────
def test_data_round_trip_keeps_codes_and_blocks_formulas():
    csv_in = "name,pin,amount,note\nAsha,007001,12.5,=1+1\nরবি,110001,3,\n".encode("utf-8")
    body = post("/api/data/convert", [("people.csv", csv_in)], {"target": "xlsx"}).json()
    from openpyxl import load_workbook

    xlsx = fetch(body)
    ws = load_workbook(io.BytesIO(xlsx)).active
    assert ws["B2"].value == "007001" and ws["C2"].value == 12.5 and ws["B3"].value == 110001
    assert ws["D2"].value == "=1+1" and ws["D2"].data_type == "s"

    as_json = json.loads(fetch(post("/api/data/convert", [("p.xlsx", xlsx)], {"target": "json"}).json()))
    assert as_json[0] == {"name": "Asha", "pin": "007001", "amount": 12.5, "note": "=1+1"}
    back = fetch(post("/api/data/convert", [("p.xlsx", xlsx)], {"target": "csv"}).json()).decode("utf-8-sig")
    assert back.splitlines()[2].startswith("রবি,110001,3")

    nested = json.dumps({"items": [{"a": {"b": 1}, "c": [1, 2]}, {"a": {"b": 2}}]}).encode()
    flat = fetch(post("/api/data/convert", [("n.json", nested)], {"target": "csv"}).json()).decode("utf-8-sig")
    assert flat.splitlines()[0] == "a.b,c"
    assert post("/api/data/convert", [("n.json", b"{oops")], {"target": "csv"}, ok=False).status_code == 422


# ── AI ──────────────────────────────────────────────────────────────
@pytest.fixture
def fake_ai(monkeypatch):
    calls = []

    def generate(prompt, *, system=None, max_tokens=0):
        calls.append(prompt)
        if "exactly three short questions" in prompt:
            return "A short letter.\nQ: Who wrote it?\nQ: When?\nQ: Why?"
        return "## Heading\n**Bold** answer (page 1)\n* item"

    monkeypatch.setattr(llm, "llm_available", lambda: True)
    monkeypatch.setattr(llm, "generate_text", generate)
    monkeypatch.setattr(llm, "describe_image", lambda *a, **k: "Dear diary")
    return calls


def test_chat_with_a_document(fake_ai, monkeypatch):
    opened = post("/api/ai/chat/open", [("a.pdf", make_pdf(2))]).json()
    doc_id = opened["meta"]["doc_id"]
    assert opened["text"] == "A short letter." and opened["meta"]["questions"][0] == "Who wrote it?"
    # The stored text must not be downloadable, unlike converted files.
    for name in (".chat.json", "in/.chat.json", "in%2F.chat.json"):
        assert client.get(f"/api/files/download/{doc_id}/{name}").status_code == 404

    ask = {"doc_id": doc_id, "question": "What is the secret?", "history": [{"role": "user", "text": "Hi"}]}
    res = client.post("/api/chat/ask", json=ask).json()
    assert res["answer"] == "Heading\nBold answer (page 1)\n- item"
    assert res["questions_left"] == ai_study_service.MAX_QUESTIONS - 1
    assert "[Page 2]" in fake_ai[-1] and "Secret 12345" in fake_ai[-1]

    monkeypatch.setattr(ai_study_service, "MAX_QUESTIONS", 1)
    assert client.post("/api/chat/ask", json=ask).status_code == 429
    for bad in ("0" * 32, "../../etc", ""):
        assert client.post("/api/chat/ask", json={**ask, "doc_id": bad}).status_code == 404


def test_a_failed_question_is_not_counted(fake_ai, monkeypatch):
    doc_id = post("/api/ai/chat/open", [("a.pdf", make_pdf(1))]).json()["meta"]["doc_id"]

    def broken(*_a, **_k):
        raise RuntimeError("key=SECRET")

    monkeypatch.setattr(llm, "generate_text", broken)
    res = client.post("/api/chat/ask", json={"doc_id": doc_id, "question": "Hi?"})
    assert res.status_code == 503 and "SECRET" not in res.text
    monkeypatch.setattr(llm, "generate_text", lambda *_a, **_k: "ok")
    res = client.post("/api/chat/ask", json={"doc_id": doc_id, "question": "Hi?"}).json()
    assert res["questions_left"] == ai_study_service.MAX_QUESTIONS - 1


def test_long_documents_send_only_the_matching_parts():
    pages = [f"Filler about gardens number {i}. " * 60 for i in range(200)]
    pages[150] += " The warranty lasts eleven years."
    context = ai_study_service._relevant(pages, "How long is the warranty?")
    assert "eleven years" in context and "[Page 151]" in context
    assert len(context) < ai_study_service.MAX_CONTEXT * 1.1


def test_other_ai_tools(fake_ai):
    pdf = ("a.pdf", make_pdf(1, text="The meeting is on Monday. " * 3))
    assert post("/api/ai/notes", [pdf]).json()["text"].startswith("Heading")
    post("/api/ai/quiz", [pdf], {"count": "5", "kind": "truefalse"})
    assert "exactly 5 true-or-false" in fake_ai[-1]
    assert post("/api/ai/handwriting", [("n.jpg", photo((300, 200)))]).json()["text"] == "Dear diary"
    resume = ("cv.txt", ("Asha Roy, engineer. " * 20).encode())
    post("/api/ai/resume-check", [resume], {"job": "Python developer"})
    assert "Python developer" in fake_ai[-1] and "JOB MATCH" in fake_ai[-1]
    blank = fitz.open()
    blank.new_page()
    res = post("/api/ai/notes", [("scan.pdf", blank.tobytes())], ok=False)
    assert res.status_code == 422 and "scan" in res.json()["detail"]


def test_ai_tools_say_so_when_not_configured(monkeypatch):
    monkeypatch.setattr(llm, "llm_available", lambda: False)
    assert post("/api/ai/notes", [("a.pdf", make_pdf(1))], ok=False).status_code == 503


# ── Pipeline ────────────────────────────────────────────────────────
def test_downloads_work_with_names_in_any_language():
    body = post("/api/pdf/to-images", [("मेरा काग़ज़.pdf", make_pdf(1))]).json()
    res = client.get(body["download_url"])
    assert res.status_code == 200 and res.headers["content-disposition"].startswith("attachment")


def test_page_ranges():
    assert pdf_extra_service.parse_pages("3-5, 1", 4) == [2, 3, 0]
    assert pdf_extra_service.parse_pages("", 2) == [0, 1]
