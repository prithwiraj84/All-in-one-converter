"""CSV / JSON / Excel conversion.

CSV and JSON are normally handled in the visitor's browser; Excel files (and
anything the browser can't read) come here.
"""
from __future__ import annotations

import csv
import datetime as dt
import io
import json
import re
from pathlib import Path

from openpyxl import Workbook, load_workbook

from app.core.errors import ProcessingError
from app.schemas.jobs import JobResult
from app.services.base import file_result, stem

MAX_ROWS = 200_000
_NUMBER = re.compile(r"-?(0|[1-9]\d{0,14})(\.\d+)?$")


def _read_text(src: Path) -> str:
    raw = src.read_bytes()
    if raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
        return raw.decode("utf-16", "ignore")
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp1252", "ignore")


def _plain(value):
    if isinstance(value, (dt.datetime, dt.date, dt.time)):
        if isinstance(value, dt.datetime) and value.time() == dt.time():
            return value.date().isoformat()
        return value.isoformat()
    return value


def _flatten(item: dict, prefix: str = "") -> dict:
    out: dict = {}
    for key, value in item.items():
        name = f"{prefix}{key}"
        if isinstance(value, dict) and value:
            out.update(_flatten(value, f"{name}."))
        elif isinstance(value, (list, dict)):
            out[name] = json.dumps(value, ensure_ascii=False)
        else:
            out[name] = value
    return out


def _load(src: Path) -> list[list]:
    """Any supported file → rows, the first one being the header."""
    ext = src.suffix.lower()
    if ext == ".xlsx":
        try:
            wb = load_workbook(str(src), read_only=True, data_only=True)
        except Exception as exc:  # noqa: BLE001
            raise ProcessingError("Could not read the Excel file. Is it a valid .xlsx?") from exc
        rows = [[_plain(c) for c in row] for row in wb.worksheets[0].iter_rows(values_only=True)]
        wb.close()
        while rows and all(c is None for c in rows[-1]):
            rows.pop()
    elif ext == ".json":
        try:
            data = json.loads(_read_text(src))
        except ValueError as exc:
            raise ProcessingError(f"This isn't valid JSON: {exc}") from exc
        if isinstance(data, dict):  # {"items": [...]} → the list inside
            inner = [v for v in data.values() if isinstance(v, list)]
            data = inner[0] if len(inner) == 1 and inner[0] and isinstance(inner[0][0], dict) else [data]
        if not isinstance(data, list) or not data:
            raise ProcessingError("The JSON must contain a list of records.")
        if all(isinstance(r, list) for r in data):
            rows = data
        else:
            records = [_flatten(r) if isinstance(r, dict) else {"value": r} for r in data]
            header = list(dict.fromkeys(k for r in records for k in r))
            rows = [header, *[[r.get(k) for k in header] for r in records]]
    else:
        text = _read_text(src)
        try:
            dialect = csv.Sniffer().sniff(text[:20_000], delimiters=",;\t|")
        except csv.Error:
            dialect = csv.excel
        rows = [r for r in csv.reader(io.StringIO(text), dialect) if r]
    if not rows:
        raise ProcessingError("The file is empty.")
    if len(rows) > MAX_ROWS:
        raise ProcessingError(f"That's {len(rows):,} rows. Please convert up to {MAX_ROWS:,} at a time.")
    return rows


def _typed(value):
    """'42' → 42 for Excel and JSON, but keep '007' and long ids as text."""
    if isinstance(value, str) and _NUMBER.match(value):
        return float(value) if "." in value else int(value)
    return value


def convert(job_id: str, src: Path, out_dir: Path, *, target: str = "xlsx") -> JobResult:
    target = target.lower()
    if target not in ("xlsx", "csv", "json"):
        raise ProcessingError(f"Unsupported format '{target}'.")
    rows = _load(src)
    out = out_dir / f"{stem(src.name)}.{target}"

    if target == "xlsx":
        wb = Workbook(write_only=False)
        ws = wb.active
        ws.title = "Data"
        for r, row in enumerate(rows, start=1):
            for c, value in enumerate(row, start=1):
                if value is None or value == "":
                    continue
                value = value if r == 1 else _typed(value)
                if isinstance(value, str):
                    value = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", value)[:32_767]
                elif not isinstance(value, (int, float, bool)):
                    value = json.dumps(value, ensure_ascii=False)
                cell = ws.cell(row=r, column=c, value=value)
                if isinstance(value, str) and value.startswith("="):
                    cell.data_type = "s"  # imported text must never run as a formula
        ws.freeze_panes = "A2"
        wb.save(str(out))
    elif target == "csv":
        with out.open("w", encoding="utf-8-sig", newline="") as f:  # the BOM makes Excel read UTF-8 correctly
            csv.writer(f).writerows([["" if c is None else c for c in row] for row in rows])
    else:
        header = [str(h) if h not in (None, "") else f"column_{i + 1}" for i, h in enumerate(rows[0])]
        records = [
            {h: _typed(row[i]) if i < len(row) else None for i, h in enumerate(header)} for row in rows[1:]
        ]
        out.write_text(json.dumps(records, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    return file_result(job_id, "data-converter", out, meta={"rows": max(0, len(rows) - 1)})
