"""Audio and video via FFmpeg: convert, compress, trim, join, mute, subtitles, noise."""
from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

from app.config import settings
from app.core.errors import ProcessingError
from app.schemas.jobs import JobResult
from app.services.base import _ffprobe_bin, ensure_binary, file_result, run_command, run_ffmpeg, stem

AUDIO_TARGETS = {"mp3", "wav", "ogg", "flac", "aac", "m4a"}
VIDEO_TARGETS = {"mp4", "webm", "mov", "avi", "mkv", "gif"}


def audio_convert(job_id: str, src: Path, out_dir: Path, *, target: str = "mp3") -> JobResult:
    target = target.lower()
    if target not in AUDIO_TARGETS:
        raise ProcessingError(f"Unsupported audio format '{target}'.")
    ffmpeg = ensure_binary(settings.ffmpeg_cmd)
    out = out_dir / f"{stem(src.name)}.{target}"

    # -vn: take only the sound, also from videos and songs with cover art.
    cmd = [ffmpeg, "-y", "-i", str(src), "-vn"]
    if target == "mp3":
        cmd += ["-codec:a", "libmp3lame", "-q:a", "2"]
    elif target == "aac" or target == "m4a":
        cmd += ["-codec:a", "aac", "-b:a", "192k"]
    elif target == "ogg":
        cmd += ["-codec:a", "libvorbis", "-q:a", "5"]
    cmd.append(str(out))

    run_ffmpeg(cmd, src, timeout=420, stage="converting audio")
    return file_result(job_id, "audio-converter", out, meta={"format": target})


def video_convert(job_id: str, src: Path, out_dir: Path, *, target: str = "mp4") -> JobResult:
    target = target.lower()
    if target not in VIDEO_TARGETS:
        raise ProcessingError(f"Unsupported video format '{target}'.")
    ffmpeg = ensure_binary(settings.ffmpeg_cmd)
    out = out_dir / f"{stem(src.name)}.{target}"

    if target == "gif":
        cmd = [ffmpeg, "-y", "-i", str(src), "-vf", "fps=12,scale=480:-1:flags=lanczos", str(out)]
    elif target == "mp4":
        cmd = [
            ffmpeg, "-y", "-i", str(src),
            "-c:v", "libx264", "-preset", "fast", "-crf", "23",
            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(out),
        ]
    elif target == "webm":
        cmd = [ffmpeg, "-y", "-i", str(src), "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-c:a", "libopus", str(out)]
    else:
        cmd = [ffmpeg, "-y", "-i", str(src), str(out)]

    run_ffmpeg(cmd, src, timeout=900, stage="transcoding video")
    return file_result(job_id, "video-converter", out, meta={"format": target})


# ── Shared helpers for the editing tools below ──────────────────────
VIDEO_EXTS = {".mp4", ".webm", ".mov", ".avi", ".mkv"}
_H264 = ["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p"]
_AAC = ["-c:a", "aac", "-b:a", "128k"]
# x264 needs even dimensions; odd-sized phone clips would fail otherwise.
_EVEN = "scale=trunc(iw/2)*2:trunc(ih/2)*2"


def _probe(src: Path) -> dict:
    """Duration (s), size and whether there is sound/picture in a media file."""
    ffprobe = _ffprobe_bin() or ensure_binary("ffprobe")
    proc = run_command([
        ffprobe, "-v", "error", "-print_format", "json", "-show_entries",
        "format=duration:stream=codec_type,width,height,duration:stream_disposition=attached_pic:stream_side_data=rotation",
        str(src),
    ], timeout=60)
    data = json.loads(proc.stdout or b"{}")
    video = next(
        (s for s in data.get("streams", [])
         if s.get("codec_type") == "video" and not (s.get("disposition") or {}).get("attached_pic")), None,
    )
    width, height = (int(video.get("width") or 0), int(video.get("height") or 0)) if video else (0, 0)
    turned = any(abs(int(d.get("rotation") or 0)) % 180 == 90 for d in (video or {}).get("side_data_list", []))
    try:
        duration = float((data.get("format") or {}).get("duration") or 0)
    except ValueError:
        duration = 0.0
    return {
        "duration": duration,
        "width": height if turned else width,
        "height": width if turned else height,
        "video": video is not None,
        "audio": any(s.get("codec_type") == "audio" for s in data.get("streams", [])),
    }


def _need(info: dict, kind: str) -> None:
    if not info[kind]:
        raise ProcessingError(
            "This file has no picture track — please add a video." if kind == "video" else "This video has no sound."
        )


def parse_time(value: str, label: str) -> float | None:
    """'90', '1:30' or '00:01:30.5' → seconds. Empty → None."""
    raw = str(value or "").strip()
    if not raw:
        return None
    if not re.fullmatch(r"(\d+:){0,2}\d+(\.\d+)?", raw):
        raise ProcessingError(f"The {label} time '{raw[:20]}' isn't valid. Use seconds (90) or minutes:seconds (1:30).")
    total = 0.0
    for part in raw.split(":"):
        total = total * 60 + float(part)
    return total


def _size(n: int) -> str:
    return f"{n / 1024:.0f} KB" if n < 1024 * 1024 else f"{n / 1024 / 1024:.1f} MB"


# ── Compress ────────────────────────────────────────────────────────
_CRF = {"high": "24", "balanced": "28", "small": "33"}


def video_compress(
    job_id: str, src: Path, out_dir: Path, *, level: str = "balanced", resolution: str = "keep", target_mb: float = 0,
) -> JobResult:
    ffmpeg = ensure_binary(settings.ffmpeg_cmd)
    info = _probe(src)
    _need(info, "video")
    out = out_dir / f"{stem(src.name)}-compressed.mp4"
    before = src.stat().st_size

    height = int(resolution) if str(resolution).isdigit() else 0
    rate: list[str]
    if target_mb and float(target_mb) > 0 and info["duration"] > 0:
        # Aim a little under the limit; the rest is container overhead.
        total_kbps = float(target_mb) * 8192 * 0.94 / info["duration"]
        audio_kbps = 0 if not info["audio"] else (96 if total_kbps > 500 else 48)
        video_kbps = int(total_kbps - audio_kbps)
        if video_kbps < 60:
            raise ProcessingError(
                f"This video is too long to fit in {float(target_mb):g} MB. Trim it or choose a bigger size."
            )
        # A low bitrate looks far better on a smaller picture than on a blocky big one.
        best = 1080 if video_kbps > 2500 else 720 if video_kbps > 1100 else 480 if video_kbps > 450 else 360
        height = min(height or best, best)
        rate = ["-b:v", f"{video_kbps}k", "-maxrate", f"{int(video_kbps * 1.2)}k", "-bufsize", f"{video_kbps * 2}k"]
        audio = ["-c:a", "aac", "-b:a", f"{audio_kbps}k"] if audio_kbps else ["-an"]
    else:
        rate, audio = ["-crf", _CRF.get(level, _CRF["balanced"])], _AAC

    short = min(info["width"], info["height"])
    if height and short > height:  # "720p" means the short side, so portrait clips work too
        vf = f"scale='if(gt(iw,ih),-2,{height})':'if(gt(iw,ih),{height},-2)'"
    else:
        vf = _EVEN
    cmd = [ffmpeg, "-y", "-i", str(src), "-map", "0:v:0", "-map", "0:a:0?", "-vf", vf, *_H264, *rate, *audio,
           "-movflags", "+faststart", str(out)]
    run_ffmpeg(cmd, src, timeout=900, stage="compressing video")
    after = out.stat().st_size
    if after >= before and not target_mb and src.suffix.lower() == ".mp4":
        shutil.copyfile(src, out)
        note = "This video is already well compressed. Pick “Smallest file” or a lower resolution to go further."
    else:
        note = f"{_size(before)} → {_size(after)}"
    return file_result(job_id, "compress-video", out, meta={"note": note})


# ── Trim ────────────────────────────────────────────────────────────
def trim(job_id: str, src: Path, out_dir: Path, *, start: str = "", end: str = "") -> JobResult:
    ffmpeg = ensure_binary(settings.ffmpeg_cmd)
    info = _probe(src)
    is_video = info["video"] and src.suffix.lower() in VIDEO_EXTS
    t0 = parse_time(start, "start") or 0.0
    t1 = parse_time(end, "end")
    length = info["duration"]
    if t1 is None:
        t1 = length or None
    if length and t0 >= length:
        raise ProcessingError(f"The start time is after the end of the file ({length:.0f} seconds long).")
    if t1 is not None and t1 <= t0:
        raise ProcessingError("The end time must be after the start time.")
    if t0 == 0 and (t1 is None or (length and t1 >= length)):
        raise ProcessingError("Enter a start or end time to cut the file.")

    ext = src.suffix.lower()
    out = out_dir / f"{stem(src.name)}-trimmed{'.mp4' if is_video else ext}"
    cmd = [ffmpeg, "-y", "-ss", f"{t0:.3f}", "-i", str(src)]
    if t1 is not None:
        cmd += ["-t", f"{t1 - t0:.3f}"]
    if is_video:  # re-encoding is what makes the cut land exactly on the chosen moment
        cmd += ["-map", "0:v:0", "-map", "0:a:0?", "-vf", _EVEN, *_H264, "-crf", "21", *_AAC, "-movflags", "+faststart"]
    else:
        cmd += ["-map", "0:a:0", "-vn"]
        cmd += {".mp3": ["-c:a", "libmp3lame", "-q:a", "2"], ".aac": _AAC, ".m4a": _AAC,
                ".ogg": ["-c:a", "libvorbis", "-q:a", "5"]}.get(ext, [])
    cmd.append(str(out))
    run_ffmpeg(cmd, src, timeout=900, stage="trimming")
    return file_result(job_id, "trim-video" if is_video else "trim-audio", out, meta={"start": t0, "end": t1})


# ── Merge ───────────────────────────────────────────────────────────
MAX_MERGE = 20


def _check_merge(inputs: list[Path]) -> None:
    if len(inputs) < 2:
        raise ProcessingError("Please add at least two files to join.")
    if len(inputs) > MAX_MERGE:
        raise ProcessingError(f"Please join up to {MAX_MERGE} files at a time.")


def merge_videos(job_id: str, inputs: list[Path], out_dir: Path) -> JobResult:
    """Join clips in order. Different sizes are fitted onto the first clip's frame."""
    _check_merge(inputs)
    ffmpeg = ensure_binary(settings.ffmpeg_cmd)
    infos = [_probe(p) for p in inputs]
    for path, info in zip(inputs, infos):
        if not info["video"]:
            raise ProcessingError(f"'{path.name}' has no picture track. Please add videos only.")
    w, h = infos[0]["width"] or 1280, infos[0]["height"] or 720
    fit = min(1.0, 1920 / max(w, h))
    w, h = int(w * fit) // 2 * 2, int(h * fit) // 2 * 2

    args: list[str] = []
    chains: list[str] = []
    for i, (path, info) in enumerate(zip(inputs, infos)):
        args += ["-i", str(path)]
        chains.append(
            f"[{i}:v:0]scale={w}:{h}:force_original_aspect_ratio=decrease,"
            f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v{i}]"
        )
        if info["audio"]:
            chains.append(f"[{i}:a:0]aresample=44100,aformat=channel_layouts=stereo,apad,atrim=0:{info['duration']:.3f}[a{i}]")
        else:  # a silent clip still needs a sound track to be joined
            chains.append(f"anullsrc=r=44100:cl=stereo,atrim=0:{info['duration']:.3f}[a{i}]")
    joined = "".join(f"[v{i}][a{i}]" for i in range(len(inputs)))
    graph = ";".join([*chains, f"{joined}concat=n={len(inputs)}:v=1:a=1[v][a]"])
    out = out_dir / "merged.mp4"
    run_ffmpeg(
        [ffmpeg, "-y", *args, "-filter_complex", graph, "-map", "[v]", "-map", "[a]", *_H264, "-crf", "23", *_AAC,
         "-movflags", "+faststart", str(out)],
        inputs[0], timeout=900, stage="joining videos", duration=sum(i["duration"] for i in infos),
    )
    return file_result(job_id, "merge-videos", out, meta={"clips": len(inputs)})


def merge_audio(job_id: str, inputs: list[Path], out_dir: Path) -> JobResult:
    _check_merge(inputs)
    ffmpeg = ensure_binary(settings.ffmpeg_cmd)
    args: list[str] = []
    chains: list[str] = []
    total = 0.0
    for i, path in enumerate(inputs):
        info = _probe(path)
        if not info["audio"]:
            raise ProcessingError(f"'{path.name}' has no sound.")
        total += info["duration"]
        args += ["-i", str(path)]
        chains.append(f"[{i}:a:0]aresample=44100,aformat=channel_layouts=stereo[a{i}]")
    joined = "".join(f"[a{i}]" for i in range(len(inputs)))
    graph = ";".join([*chains, f"{joined}concat=n={len(inputs)}:v=0:a=1[a]"])
    out = out_dir / "merged.mp3"
    run_ffmpeg(
        [ffmpeg, "-y", *args, "-filter_complex", graph, "-map", "[a]", "-c:a", "libmp3lame", "-q:a", "2", str(out)],
        inputs[0], timeout=600, stage="joining audio", duration=total,
    )
    return file_result(job_id, "merge-audio", out, meta={"clips": len(inputs)})


# ── Mute ────────────────────────────────────────────────────────────
def mute(job_id: str, src: Path, out_dir: Path) -> JobResult:
    ffmpeg = ensure_binary(settings.ffmpeg_cmd)
    _need(_probe(src), "video")
    out = out_dir / f"{stem(src.name)}-muted{src.suffix.lower()}"
    # The picture is copied untouched, so this is instant and lossless.
    run_ffmpeg([ffmpeg, "-y", "-i", str(src), "-map", "0:v:0", "-c", "copy", "-an", str(out)], src,
               timeout=300, stage="removing sound")
    return file_result(job_id, "mute-video", out)


# ── Burn in subtitles ───────────────────────────────────────────────
SUB_EXTS = {".srt", ".vtt", ".ass"}


def burn_subtitles(
    job_id: str, inputs: list[Path], out_dir: Path, *, size: str = "medium", position: str = "bottom",
) -> JobResult:
    ffmpeg = ensure_binary(settings.ffmpeg_cmd)
    video = next((p for p in inputs if p.suffix.lower() in VIDEO_EXTS), None)
    subs = next((p for p in inputs if p.suffix.lower() in SUB_EXTS), None)
    if not video or not subs:
        raise ProcessingError("Please add both files: one video and one subtitle file (.srt or .vtt).")
    _need(_probe(video), "video")

    raw = subs.read_bytes()
    for enc in ("utf-8-sig", "utf-16", "cp1252"):
        try:
            text = raw.decode(enc) if enc != "utf-16" or raw[:2] in (b"\xff\xfe", b"\xfe\xff") else ""
        except UnicodeDecodeError:
            continue
        if text:
            break
    else:
        text = raw.decode("utf-8", "ignore")
    # A fixed, safe file name: the original could contain characters that mean
    # something inside an ffmpeg filter.
    clean = out_dir / f"subs{subs.suffix.lower()}"
    clean.write_text(text, encoding="utf-8")
    path = clean.resolve().as_posix().replace(":", "\\:").replace("'", "\\'")
    font = {"small": 16, "medium": 22, "large": 30}.get(size, 22)
    align, margin = (8, 14) if position == "top" else (2, 18)
    style = f"FontName=Noto Sans,FontSize={font},Outline=1.5,Shadow=0.5,Alignment={align},MarginV={margin}"
    vf = f"{_EVEN},subtitles=filename='{path}'"
    if subs.suffix.lower() != ".ass":  # .ass files carry their own styling
        vf += f":force_style='{style}'"
    out = out_dir / f"{stem(video.name)}-subtitled.mp4"
    try:
        run_ffmpeg(
            [ffmpeg, "-y", "-i", str(video), "-map", "0:v:0", "-map", "0:a:0?", "-vf", vf, *_H264, "-crf", "22", *_AAC,
             "-movflags", "+faststart", str(out)],
            video, timeout=900, stage="adding subtitles",
        )
    finally:
        clean.unlink(missing_ok=True)
    return file_result(job_id, "add-subtitles-to-video", out)


# ── Background noise ────────────────────────────────────────────────
_NOISE = {
    "light": "highpass=f=70,afftdn=nr=10:nf=-35:tn=1",
    "medium": "highpass=f=80,afftdn=nr=20:nf=-30:tn=1",
    "strong": "highpass=f=100,lowpass=f=9000,afftdn=nr=35:nf=-25:tn=1",
}


def remove_noise(job_id: str, src: Path, out_dir: Path, *, strength: str = "medium") -> JobResult:
    ffmpeg = ensure_binary(settings.ffmpeg_cmd)
    info = _probe(src)
    _need(info, "audio")
    af = _NOISE.get(strength, _NOISE["medium"])
    is_video = info["video"] and src.suffix.lower() in VIDEO_EXTS
    if is_video:
        ext = src.suffix.lower()
        codec = ["-c:a", "libopus"] if ext == ".webm" else _AAC
        out = out_dir / f"{stem(src.name)}-clean{ext}"
        cmd = [ffmpeg, "-y", "-i", str(src), "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", af, *codec, str(out)]
    else:
        wav = src.suffix.lower() in (".wav", ".flac")
        out = out_dir / f"{stem(src.name)}-clean{src.suffix.lower() if wav else '.mp3'}"
        cmd = [ffmpeg, "-y", "-i", str(src), "-map", "0:a:0", "-vn", "-af", af,
               *([] if wav else ["-c:a", "libmp3lame", "-q:a", "2"]), str(out)]
    run_ffmpeg(cmd, src, timeout=600, stage="cleaning the sound")
    return file_result(job_id, "remove-background-noise", out, meta={"strength": strength})
