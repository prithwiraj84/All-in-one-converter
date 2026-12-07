"""A tiny in-memory stand-in for Supabase PostgREST, for tests that patch
`admin_store._request`. Supports the filters the app uses: eq, neq, gt, gte,
lt, lte, in.(…), cs.{…}, is.null / not.is.null, plus select/order/limit."""
from __future__ import annotations

import json
import re
from datetime import date, datetime

import httpx

from app.core.errors import AdminStoreError

_CONTROL = {"select", "order", "limit", "offset", "on_conflict", "or"}


def _parse(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return v
    s = str(v)
    for parse in (lambda x: datetime.fromisoformat(x.replace("Z", "+00:00")), date.fromisoformat):
        try:
            out = parse(s)
            if isinstance(out, datetime) and out.tzinfo is None:
                continue
            return out
        except ValueError:
            pass
    try:
        return float(s)
    except ValueError:
        return s


def _cmp_key(a, b):
    a, b = _parse(a), _parse(b)
    if isinstance(a, datetime) and isinstance(b, date) and not isinstance(b, datetime):
        a = a.date()
    if isinstance(b, datetime) and isinstance(a, date) and not isinstance(a, datetime):
        b = b.date()
    return a, b


def matches(row: dict, col: str, expr: str) -> bool:
    val = row.get(col)
    neg = expr.startswith("not.")
    if neg:
        expr = expr[4:]
    op, _, arg = expr.partition(".")
    if op == "is":
        ok = val is None if arg == "null" else val is (arg == "true")
    elif op == "in":
        items = [x.strip().strip('"') for x in arg.strip("()").split(",") if x.strip()]
        ok = str(val) in items
    elif op == "cs":
        want = [x.strip() for x in arg.strip("{}").split(",") if x.strip()]
        ok = isinstance(val, list) and all(w in val for w in want)
    elif op in ("eq", "neq"):
        ok = (str(val).lower() == arg.lower()) if isinstance(val, bool) else str(val) == arg
        ok = ok if op == "eq" else not ok
    elif op in ("gt", "gte", "lt", "lte"):
        if val is None:
            ok = False
        else:
            a, b = _cmp_key(val, arg)
            ok = {"gt": a > b, "gte": a >= b, "lt": a < b, "lte": a <= b}[op]
    elif op in ("ilike", "like"):
        pat = re.escape(arg.strip('"')).replace(r"\*", ".*")
        ok = bool(re.fullmatch(pat, str(val or ""), re.I if op == "ilike" else 0))
    else:
        raise AssertionError(f"unsupported filter {col}={expr}")
    return not ok if neg else ok


class FakeRest:
    def __init__(self, tables: dict[str, list[dict]] | None = None, unique: dict[str, str] | None = None):
        self.tables: dict[str, list[dict]] = {k: list(v) for k, v in (tables or {}).items()}
        self.unique = unique or {}
        self.calls: list[tuple] = []
        self.missing: set[str] = set()  # tables that "don't exist" (PGRST205)
        self.rpc: dict = {"next_invoice_seq": self._next_seq}
        self.counters: dict[str, int] = {}

    def _next_seq(self, body):
        fy = body["p_fy"]
        self.counters[fy] = self.counters.get(fy, 0) + 1
        return self.counters[fy]

    def _rows(self, table, params):
        rows = self.tables.get(table, [])
        for col, expr in params.items():
            if col in _CONTROL:
                continue
            rows = [r for r in rows if matches(r, col, str(expr))]
        if "limit" in params:
            rows = rows[: int(params["limit"])]
        return rows

    async def request(self, method, path, *, params=None, json=None, prefer=None, content=None,
                      content_type=None, headers=None):
        params = params or {}
        self.calls.append((method, path, params, json))
        body: object = []
        if path.startswith("/rest/v1/rpc/"):
            body = self.rpc[path.removeprefix("/rest/v1/rpc/")](json)
        elif path.startswith("/rest/v1/"):
            table = path.removeprefix("/rest/v1/")
            if table in self.missing:
                raise AdminStoreError(f"Could not find the table 'public.{table}' — re-run supabase/schema.sql to create it.", 404)
            store = self.tables.setdefault(table, [])
            if method == "GET":
                body = self._rows(table, params)
            elif method == "POST":
                new = json if isinstance(json, list) else [json]
                key = params.get("on_conflict") or self.unique.get(table)
                out = []
                for row in new:
                    existing = next((r for r in store if key and r.get(key) == row.get(key)), None)
                    if existing is not None:
                        if prefer and "ignore-duplicates" in prefer:
                            continue
                        if prefer and "merge-duplicates" in prefer:  # upsert
                            existing.update(row)
                            out.append(existing)
                            continue
                        raise AdminStoreError("duplicate key value violates unique constraint", 409)
                    row = {**row}
                    row.setdefault("id", f"id-{len(store) + 1}")
                    row.setdefault("created_at", datetime.now().astimezone().isoformat())
                    store.append(row)
                    out.append(row)
                body = out
            elif method == "PATCH":
                rows = self._rows(table, params)
                for r in rows:
                    r.update(json)
                body = rows
            elif method == "DELETE":
                rows = self._rows(table, params)
                self.tables[table] = [r for r in store if r not in rows]
                body = rows
        return httpx.Response(200, content=__import__("json").dumps(body, default=str).encode())

    def find(self, method, path):
        return [c for c in self.calls if c[0] == method and c[1] == path]
