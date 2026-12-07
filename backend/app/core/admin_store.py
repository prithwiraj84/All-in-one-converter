"""Admin panel data access — create / read / update / delete over Supabase.

Everything goes through PostgREST and the Auth admin API with the server key
(`supa.service_headers`). Unlike the user-facing helpers in `supa`, which fail
open by design, these raise `AdminStoreError` so the admin sees what went wrong.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

import httpx

from app.config import settings
from app.core import supa
from app.core.errors import AdminStoreError

_TIMEOUT = httpx.Timeout(20.0)
SITE_ASSETS_BUCKET = "site-assets"


# ── HTTP plumbing ────────────────────────────────────────────────────
def _error_message(resp: httpx.Response) -> str:
    try:
        body = resp.json()
    except ValueError:
        return resp.text[:200] or f"Supabase returned HTTP {resp.status_code}."
    if isinstance(body, dict):
        msg = body.get("message") or body.get("msg") or body.get("error_description") or body.get("error")
        if body.get("code") == "PGRST205" or "Could not find the table" in str(msg):
            return f"{msg} — re-run supabase/schema.sql to create it."
        return str(msg or body)[:300]
    return str(body)[:300]


async def _request(
    method: str,
    path: str,
    *,
    params: dict | None = None,
    json: object | None = None,
    prefer: str | None = None,
    content: bytes | None = None,
    content_type: str | None = None,
    headers: dict[str, str] | None = None,
) -> httpx.Response:
    if not supa.is_configured():
        raise AdminStoreError("Supabase is not configured on the backend.", 503)
    extra: dict[str, str] = dict(headers or {})
    if json is not None:
        extra["Content-Type"] = "application/json"
    if content_type:
        extra["Content-Type"] = content_type
    if prefer:
        extra["Prefer"] = prefer
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.request(
                method,
                f"{settings.supabase_url}{path}",
                params=params,
                json=json,
                content=content,
                headers=supa.service_headers(extra),
            )
    except httpx.HTTPError as exc:
        raise AdminStoreError("Couldn't reach Supabase. Please try again.", 503) from exc
    if resp.status_code >= 400:
        status = resp.status_code if resp.status_code in (400, 404, 409, 422) else 502
        raise AdminStoreError(_error_message(resp), status)
    return resp


async def _select(table: str, params: dict) -> list[dict]:
    return (await _request("GET", f"/rest/v1/{table}", params=params)).json()


async def _delete(table: str, params: dict) -> int:
    """Delete matching rows; returns how many were removed."""
    resp = await _request("DELETE", f"/rest/v1/{table}", params=params, prefer="return=representation")
    return len(resp.json())


async def _update(table: str, params: dict, data: dict) -> list[dict]:
    resp = await _request("PATCH", f"/rest/v1/{table}", params=params, json=data, prefer="return=representation")
    return resp.json()


def search_term(q: str | None) -> str | None:
    """Keep only characters that are safe inside a PostgREST filter."""
    if not q:
        return None
    term = re.sub(r"[^\w@.+\- ]", "", q).strip()[:80]
    return term or None


def _quote(value: str) -> str:
    """Double-quote a value inside a PostgREST in.(...) list."""
    return '"' + str(value).replace('"', "") + '"'


def _page(limit: int, offset: int) -> dict:
    return {"limit": str(min(max(limit, 1), 500)), "offset": str(max(offset, 0))}


async def _emails(user_ids: list[str]) -> dict[str, str | None]:
    ids = sorted({u for u in user_ids if u})
    if not ids:
        return {}
    rows = await _select("profiles", {"id": f"in.({','.join(ids)})", "select": "id,email"})
    return {r["id"]: r.get("email") for r in rows}


async def _with_emails(rows: list[dict], key: str = "user_id", field: str = "user_email") -> list[dict]:
    emails = await _emails([r.get(key) for r in rows])
    for r in rows:
        r[field] = emails.get(r.get(key))
    return rows


def _until(plan: str, days: int | None) -> str | None:
    from app.core import plans  # local: plans imports this module

    if plan == plans.FREE:
        return None
    days = days if days and days > 0 else plans.period_days(plan)
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


async def _set_plan(user_id: str, plan: str, days: int | None) -> None:
    """Same writes as the payment flow's plan change, but errors reach the
    admin instead of failing open."""
    until = _until(plan, days)
    if not await _update(
        "profiles", {"id": f"eq.{user_id}"}, {"plan": plan, "pro_until": until, "renewal_reminded_at": None}
    ):
        raise AdminStoreError("User not found.", 404)
    await _request(
        "POST", "/rest/v1/subscriptions",
        params={"on_conflict": "user_id"},
        json={
            "user_id": user_id,
            "plan": plan,
            "status": "active" if plan != "free" else "canceled",
            "current_period_end": until,
        },
        prefer="resolution=merge-duplicates,return=minimal",
    )


# ── Users ───────────────────────────────────────────────────────────
async def list_users(q: str | None, plan: str | None, limit: int, offset: int) -> list[dict]:
    params = {"select": "id,email,name,plan,pro_until,created_at", "order": "created_at.desc", **_page(limit, offset)}
    if term := search_term(q):
        params["or"] = f'(email.ilike."*{term}*",name.ilike."*{term}*")'
    if plan and re.fullmatch(r"[a-z][a-z0-9_-]{0,23}", plan):
        params["plan"] = f"eq.{plan}"
    users = await _select("profiles", params)
    ids = [u["id"] for u in users]
    counts: dict[str, int] = {}
    last: dict[str, str] = {}
    if ids:
        rows = await _select(
            "conversions", {"user_id": f"in.({','.join(ids)})", "select": "user_id,created_at", "limit": "50000"}
        )
        for r in rows:
            uid = r["user_id"]
            counts[uid] = counts.get(uid, 0) + 1
            if (r.get("created_at") or "") > last.get(uid, ""):
                last[uid] = r["created_at"]
    for u in users:
        u["conversions"] = counts.get(u["id"], 0)
        u["last_active"] = last.get(u["id"])
    return users


async def get_user(user_id: str) -> dict:
    rows = await _select("profiles", {"id": f"eq.{user_id}", "select": "*", "limit": "1"})
    if not rows:
        raise AdminStoreError("User not found.", 404)
    profile = rows[0]
    conversions = await _select(
        "conversions",
        {"user_id": f"eq.{user_id}", "select": "id,tool,source_file,status,created_at", "order": "created_at.desc", "limit": "20"},
    )
    files = await _select(
        "files",
        {"user_id": f"eq.{user_id}", "select": "id,filename,size,expires_at,created_at", "order": "created_at.desc", "limit": "20"},
    )
    try:
        payments = await _select(
            "payments", {"user_id": f"eq.{user_id}", "select": "*", "order": "created_at.desc", "limit": "20"}
        )
    except AdminStoreError:
        payments = []  # payments table not migrated yet
    return {"profile": profile, "conversions": conversions, "files": files, "payments": payments}


async def create_user(email: str, name: str | None, password: str | None, plan: str, days: int | None) -> dict:
    meta = {"full_name": name} if name else {}
    if password:
        body = {"email": email, "password": password, "email_confirm": True, "user_metadata": meta}
        user = (await _request("POST", "/auth/v1/admin/users", json=body)).json()
    else:
        # No password → Supabase emails an invite link to set one.
        user = (
            await _request(
                "POST", "/auth/v1/invite",
                params={"redirect_to": f"{settings.app_url.rstrip('/')}/login"},
                json={"email": email, "data": meta},
            )
        ).json()
    user_id = user.get("id")
    if not user_id:
        raise AdminStoreError("Supabase didn't return the new user.", 502)
    if plan != "free":
        await _set_plan(user_id, plan, days)
    return {"id": user_id, "email": email, "invited": not password}


async def update_user(
    user_id: str,
    *,
    name: str | None = None,
    email: str | None = None,
    plan: str | None = None,
    days: int | None = None,
) -> dict:
    if name is not None or email is not None:
        current = (await _request("GET", f"/auth/v1/admin/users/{user_id}")).json()
        body: dict = {}
        if email is not None:
            body.update(email=email, email_confirm=True)
        if name is not None:
            body["user_metadata"] = {**(current.get("user_metadata") or {}), "full_name": name}
        await _request("PUT", f"/auth/v1/admin/users/{user_id}", json=body)
        profile = {k: v for k, v in (("name", name), ("email", email)) if v is not None}
        await _update("profiles", {"id": f"eq.{user_id}"}, profile)
    if plan is not None:
        await _set_plan(user_id, plan, days)
    return (await get_user(user_id))["profile"]


async def delete_user(user_id: str) -> None:
    # Deleting the auth user cascades to their profile, file records, history,
    # keys and teams. Payment records are kept (unlinked) because tax law requires
    # them; uploaded files themselves are purged by the retention timer anyway.
    await _request("DELETE", f"/auth/v1/admin/users/{user_id}")


# ── Files & conversions ─────────────────────────────────────────────
async def list_files(q: str | None, user_id: str | None, limit: int, offset: int) -> list[dict]:
    # No storage_path: it is the download link, and the privacy policy promises
    # that nobody on the team can open or download a user's files.
    params = {
        "select": "id,user_id,filename,size,type,tool,status,created_at,expires_at",
        "order": "created_at.desc",
        **_page(limit, offset),
    }
    if term := search_term(q):
        params["filename"] = f"ilike.*{term}*"
    if user_id:
        params["user_id"] = f"eq.{user_id}"
    return await _with_emails(await _select("files", params))


async def delete_file(file_id: str) -> int:
    return await _delete("files", {"id": f"eq.{file_id}"})


async def delete_expired_files() -> int:
    return await _delete("files", {"expires_at": f"lt.{datetime.now(timezone.utc).isoformat()}"})


async def list_conversions(q: str | None, user_id: str | None, limit: int, offset: int) -> list[dict]:
    params = {
        "select": "id,user_id,tool,source_file,output_file,status,error,created_at",
        "order": "created_at.desc",
        **_page(limit, offset),
    }
    if term := search_term(q):
        params["or"] = f'(tool.ilike."*{term}*",source_file.ilike."*{term}*")'
    if user_id:
        params["user_id"] = f"eq.{user_id}"
    return await _with_emails(await _select("conversions", params))


async def delete_conversion(conversion_id: str) -> int:
    return await _delete("conversions", {"id": f"eq.{conversion_id}"})


# ── Teams, API keys, payments ───────────────────────────────────────
async def list_teams() -> list[dict]:
    teams = await _select("teams", {"select": "id,name,owner_id,created_at", "order": "created_at.desc", "limit": "500"})
    await _with_emails(teams, key="owner_id", field="owner_email")
    if teams:
        members = await _select(
            "team_members",
            {"team_id": f"in.({','.join(t['id'] for t in teams)})", "select": "id,team_id,email,role,status,created_at"},
        )
        for t in teams:
            t["members"] = [m for m in members if m["team_id"] == t["id"]]
    return teams


async def rename_team(team_id: str, name: str) -> None:
    if not await _update("teams", {"id": f"eq.{team_id}"}, {"name": name}):
        raise AdminStoreError("Team not found.", 404)


async def delete_team(team_id: str) -> int:
    return await _delete("teams", {"id": f"eq.{team_id}"})  # members cascade


async def remove_team_member(team_id: str, member_id: str) -> int:
    return await _delete("team_members", {"id": f"eq.{member_id}", "team_id": f"eq.{team_id}"})


async def list_api_keys(q: str | None) -> list[dict]:
    params = {
        "select": "id,user_id,name,key_prefix,last_used_at,revoked,created_at",
        "order": "created_at.desc",
        "limit": "500",
    }
    if term := search_term(q):
        params["name"] = f"ilike.*{term}*"
    return await _with_emails(await _select("api_keys", params))


async def revoke_api_key(key_id: str) -> None:
    if not await _update("api_keys", {"id": f"eq.{key_id}"}, {"revoked": True}):
        raise AdminStoreError("API key not found.", 404)


async def delete_api_key(key_id: str) -> int:
    return await _delete("api_keys", {"id": f"eq.{key_id}"})


async def list_payments(limit: int, offset: int) -> dict:
    rows = await _with_emails(
        await _select("payments", {"select": "*", "order": "created_at.desc", **_page(limit, offset)})
    )
    if rows:
        try:
            used = await _select(
                "coupon_redemptions",
                {"payment_id": f"in.({','.join(_quote(r['id']) for r in rows)})", "select": "payment_id,code,discount_amount"},
            )
        except AdminStoreError:
            used = []  # coupons not migrated yet
        by_payment = {u["payment_id"]: u for u in used}
        for r in rows:
            u = by_payment.get(r["id"])
            r["coupon_code"] = u["code"] if u else None
            r["discount_amount"] = int(u["discount_amount"]) if u else 0
    totals: dict[str, int] = {}
    for r in rows:
        totals[r.get("currency") or "INR"] = totals.get(r.get("currency") or "INR", 0) + int(r.get("amount") or 0)
    return {"payments": rows, "totals": totals}


# ── Site settings (public, shown on the website) ────────────────────
DEFAULT_SITE_SETTINGS: dict = {
    "site_name": "All in one converter",
    "short_name": "AIO Converter",
    "tagline": "All Your File Tools. One Powerful Platform.",
    "description": (
        "Convert, compress, edit, protect and optimize PDFs, images, videos, audio and documents "
        "using one intelligent platform. 100+ free file tools."
    ),
    "contact_email": "prithwirajdas84@gmail.com",
    "theme_color": "#2563EB",
    "background_color": "#ffffff",
    "icon": None,  # {"version": "...", "base_url": "https://…/site-assets/icons/<version>"}
    "announcement": {"enabled": False, "text": "", "link": "", "tone": "info"},
}


def merge_site_settings(stored: dict | None) -> dict:
    """Stored values over the defaults (one level deep for the announcement)."""
    merged = {**DEFAULT_SITE_SETTINGS, **{k: v for k, v in (stored or {}).items() if k in DEFAULT_SITE_SETTINGS}}
    merged["announcement"] = {**DEFAULT_SITE_SETTINGS["announcement"], **(merged.get("announcement") or {})}
    return merged


async def get_site_settings() -> dict:
    rows = await _select("site_settings", {"id": "eq.1", "select": "data,updated_at", "limit": "1"})
    data = merge_site_settings(rows[0]["data"] if rows else None)
    data["updated_at"] = rows[0]["updated_at"] if rows else None
    return data


async def save_site_settings(data: dict) -> dict:
    clean = merge_site_settings(data)
    clean.pop("updated_at", None)
    await _request(
        "POST", "/rest/v1/site_settings",
        params={"on_conflict": "id"},
        json={"id": 1, "data": clean, "updated_at": datetime.now(timezone.utc).isoformat()},
        prefer="resolution=merge-duplicates,return=minimal",
    )
    return await get_site_settings()


def public_asset_url(path: str) -> str:
    return f"{settings.supabase_url}/storage/v1/object/public/{SITE_ASSETS_BUCKET}/{path}"


async def upload_public_asset(path: str, data: bytes, content_type: str) -> None:
    await _request(
        "POST", f"/storage/v1/object/{SITE_ASSETS_BUCKET}/{path}",
        content=data, content_type=content_type, headers={"x-upsert": "true"},
    )


async def delete_public_prefix(prefix: str) -> None:
    """Best-effort removal of an old icon set (never blocks the caller)."""
    try:
        listed = (
            await _request("POST", f"/storage/v1/object/list/{SITE_ASSETS_BUCKET}", json={"prefix": prefix})
        ).json()
        names = [f"{prefix}/{o['name']}" for o in listed or [] if o.get("name")]
        if names:
            await _request("DELETE", f"/storage/v1/object/{SITE_ASSETS_BUCKET}", json={"prefixes": names})
    except AdminStoreError:
        pass
