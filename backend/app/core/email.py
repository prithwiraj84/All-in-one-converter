"""Transactional email — team invites, purchase thank-you, expiry reminders.

Polished, responsive, table-based HTML (email-safe) with a branded header + plan
badge, a feature grid of the *real* plan perks, an order-details card (purchase),
a CTA, a help section, and a dark footer. Best-effort delivery: Resend (if
`RESEND_API_KEY`) → SMTP (if `SMTP_HOST`); invites also fall back to Supabase's
invite email. Senders never raise into the caller.
"""
from __future__ import annotations

import asyncio
import logging
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage
from html import escape

import httpx
from starlette.concurrency import run_in_threadpool

from app.config import settings

logger = logging.getLogger("aio.email")

_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
SUPPORT_EMAIL = "prithwirajdas84@gmail.com"

# Progressive-enhancement CSS (kept out of f-strings so literal braces are safe).
_STYLE = """
<style>
  @media only screen and (max-width:620px){
    .container{width:100%!important}
    .px{padding-left:22px!important;padding-right:22px!important}
    .stack{display:block!important;width:100%!important;box-sizing:border-box;padding-left:0!important}
  }
  .btn:hover{filter:brightness(1.08)}
</style>
"""


def can_send() -> bool:
    return bool(settings.resend_api_key or settings.smtp_host)


def _app() -> str:
    return settings.app_url.rstrip("/")


def _fmt_date(iso: str | None) -> str:
    if not iso:
        return ""
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).strftime("%d %b %Y")
    except Exception:  # noqa: BLE001
        return ""


def _fmt_amount(paise: int | None, currency: str) -> str:
    if not paise:
        return "Complimentary"
    major = paise / 100
    if (currency or "INR").upper() == "INR":
        return f"₹{major:,.0f}"
    return f"{major:,.2f} {currency}"


# ── Building blocks ─────────────────────────────────────────────────
def _plan_pill(text: str) -> str:
    if text.upper() in ("PRO", "BUSINESS"):
        return (
            "<span style='display:inline-block;background:linear-gradient(120deg,#f59e0b,#f97316);color:#ffffff;"
            "font-weight:800;font-size:12px;letter-spacing:.06em;padding:6px 14px;border-radius:999px;"
            f"box-shadow:0 4px 12px -3px rgba(245,158,11,.55)'>\U0001F451 {escape(text)}</span>"
        )
    # Non-plan badge (e.g. WELCOME) — brand gradient, no crown.
    return (
        "<span style='display:inline-block;background:linear-gradient(120deg,#2563EB,#7C3AED);color:#ffffff;"
        "font-weight:800;font-size:12px;letter-spacing:.06em;padding:6px 14px;border-radius:999px;"
        f"box-shadow:0 4px 12px -3px rgba(124,58,237,.5)'>✨ {escape(text)}</span>"
    )


def _btn(label: str, href: str) -> str:
    return (
        f"<a class='btn' href='{href}' style='display:inline-block;"
        "background:linear-gradient(120deg,#2563EB,#7C3AED);background-color:#2563EB;color:#ffffff;"
        "text-decoration:none;font-weight:700;font-size:15px;padding:14px 30px;border-radius:12px;"
        f"box-shadow:0 10px 22px -8px rgba(124,58,237,.65)'>{escape(label)}&nbsp;&nbsp;&rarr;</a>"
    )


def _hero(emoji: str, heading_html: str, intro_html: str) -> str:
    return (
        f"<div style='font-size:40px;line-height:1'>{emoji}</div>"
        f"<h1 style='margin:12px 0 0;font-size:26px;line-height:1.22;color:#0f172a;letter-spacing:-.5px'>{heading_html}</h1>"
        "<div style='width:54px;height:4px;border-radius:3px;background:linear-gradient(90deg,#2563EB,#7C3AED);margin:16px 0'></div>"
        f"<div style='color:#475569;font-size:15px;line-height:1.65'>{intro_html}</div>"
    )


def _feature_grid(items: list[tuple[str, str, str]]) -> str:
    def cell(emoji: str, label: str, bg: str) -> str:
        return (
            "<td align='center' valign='top' width='33%' style='padding:10px 6px'>"
            f"<div style='width:50px;height:50px;line-height:50px;border-radius:50%;background:{bg};font-size:23px;margin:0 auto'>{emoji}</div>"
            f"<div style='margin-top:8px;font-size:12px;font-weight:600;color:#334155;line-height:1.35'>{escape(label)}</div>"
            "</td>"
        )

    rows = ""
    for i in range(0, len(items), 3):
        chunk = items[i : i + 3]
        rows += "<tr>" + "".join(cell(e, l, c) for e, l, c in chunk) + "</tr>"
    return f"<table role='presentation' width='100%' cellpadding='0' cellspacing='0'>{rows}</table>"


def _features_block(title: str, items: list[tuple[str, str, str]]) -> str:
    return (
        "<div style='margin-top:26px;background:#f8fafc;border:1px solid #eef1f6;border-radius:14px;padding:20px 16px'>"
        f"<p style='margin:0 0 12px;text-align:center;font-size:16px;font-weight:700;color:#0f172a'>{escape(title)}</p>"
        f"{_feature_grid(items)}"
        "</div>"
    )


def _order_block(plan_label: str, rows: list[tuple[str, str]]) -> str:
    row_html = ""
    for k, v in rows:
        row_html += (
            "<tr>"
            f"<td style='padding:8px 0;font-size:13px;color:#64748b'>{escape(k)}</td>"
            f"<td align='right' style='padding:8px 0;font-size:13px;font-weight:600;color:#0f172a'>{v}</td>"
            "</tr>"
        )
    badge = (
        "<div style='display:inline-block;background:linear-gradient(135deg,#2563EB,#7C3AED);border-radius:14px;"
        "padding:16px 22px;text-align:center;color:#ffffff'>"
        "<div style='font-size:26px;line-height:1'>\U0001F451</div>"
        f"<div style='margin-top:4px;font-weight:800;font-size:17px;letter-spacing:.05em'>{escape(plan_label.upper())}</div>"
        "<div style='display:inline-block;margin-top:8px;background:#22c55e;color:#ffffff;font-size:11px;font-weight:700;"
        "padding:3px 12px;border-radius:999px'>ACTIVE &#10003;</div></div>"
    )
    return (
        "<div style='margin-top:22px;border:1px solid #eef1f6;border-radius:14px;padding:20px'>"
        "<p style='margin:0 0 8px;font-size:15px;font-weight:700;color:#0f172a'>\U0001F4CB Your order details</p>"
        "<table role='presentation' width='100%'><tr>"
        f"<td valign='middle' class='stack' width='60%'><table role='presentation' width='100%'>{row_html}</table></td>"
        f"<td valign='middle' align='center' class='stack' width='40%' style='padding-left:12px'>{badge}</td>"
        "</tr></table></div>"
    )


def _cta_block(label: str, href: str, subtext: str) -> str:
    return (
        "<div style='margin-top:26px;text-align:center'>"
        f"{_btn(label, href)}"
        f"<p style='margin:14px 0 0;font-size:13px;color:#64748b'>{escape(subtext)}</p>"
        "</div>"
    )


def _help_block() -> str:
    app = _app()
    link = "font-size:13px;font-weight:600;color:#2563EB;text-decoration:none"
    return (
        "<div style='margin-top:22px;background:#f8fafc;border:1px solid #eef1f6;border-radius:14px;padding:18px'>"
        "<table role='presentation' width='100%'><tr>"
        "<td valign='top' class='stack' width='50%' style='padding:4px 10px'>"
        "<p style='margin:0;font-size:14px;font-weight:700;color:#0f172a'>\U0001F3A7 Need help?</p>"
        "<p style='margin:3px 0 6px;font-size:12px;color:#64748b'>We&rsquo;re here for you.</p>"
        f"<a href='mailto:{SUPPORT_EMAIL}' style='{link}'>Contact support &rarr;</a></td>"
        "<td valign='top' class='stack' width='50%' style='padding:4px 10px'>"
        "<p style='margin:0;font-size:14px;font-weight:700;color:#0f172a'>✉️ Have questions?</p>"
        "<p style='margin:3px 0 6px;font-size:12px;color:#64748b'>Browse the tools &amp; FAQ.</p>"
        f"<a href='{app}/#how-it-works' style='{link}'>Visit help center &rarr;</a></td>"
        "</tr></table></div>"
    )


def _footer(reason: str) -> str:
    app = _app()
    link = "color:#93c5fd;text-decoration:none;font-size:12px"
    return (
        "<tr><td style='background:#0b1220;padding:24px 32px'>"
        "<table role='presentation' width='100%'><tr>"
        "<td style='color:#ffffff;font-weight:800;font-size:15px'>\U0001F504 All in one converter</td>"
        f"<td align='right'><a href='{app}/tools' style='{link}'>Tools</a>&nbsp;&middot;&nbsp;"
        f"<a href='{app}/dashboard' style='{link}'>Dashboard</a>&nbsp;&middot;&nbsp;"
        f"<a href='{app}/#pricing' style='{link}'>Pricing</a>&nbsp;&middot;&nbsp;"
        f"<a href='{app}/api-docs' style='{link}'>API</a></td>"
        "</tr></table>"
        "<p style='margin:10px 0 0;color:#94a3b8;font-size:12px'>All your file conversion needs, in one powerful solution.</p>"
        f"<p style='margin:14px 0 0;color:#64748b;font-size:11px;line-height:1.6'>&copy; All in one converter. {escape(reason)}</p>"
        "</td></tr>"
    )


def _page(preheader: str, plan_badge: str, inner: str, footer_reason: str) -> str:
    app = _app()
    return (
        "<!doctype html><html><head><meta charset='utf-8'>"
        "<meta name='viewport' content='width=device-width,initial-scale=1'>"
        f"{_STYLE}</head>"
        f"<body style='margin:0;padding:0;background:#eef1f8;font-family:{_FONT}'>"
        f"<span style='display:none;opacity:0;color:#eef1f8;font-size:1px;line-height:1px'>{escape(preheader)}</span>"
        "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' style='background:#eef1f8;padding:28px 12px'>"
        "<tr><td align='center'>"
        "<table role='presentation' class='container' width='600' cellpadding='0' cellspacing='0' "
        "style='width:600px;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 12px 44px rgba(15,23,42,.12)'>"
        # ── header (white) ──
        "<tr><td style='padding:20px 32px;border-bottom:1px solid #eef1f6'>"
        "<table role='presentation' width='100%'><tr>"
        "<td style='font-weight:800;font-size:18px;color:#0f172a'>\U0001F504 All in one converter</td>"
        f"<td align='right'>{_plan_pill(plan_badge)}</td>"
        "</tr></table></td></tr>"
        # ── animated gradient ribbon (GIF — animates in Gmail/Apple Mail too) ──
        "<tr><td style='font-size:0;line-height:0'>"
        f"<img src='{app}/email-banner.gif' width='600' height='10' alt='' style='display:block;width:100%;height:10px;border:0'/></td></tr>"
        # ── body ──
        f"<tr><td class='px' style='padding:30px 36px'>{inner}</td></tr>"
        # ── footer (dark) ──
        f"{_footer(footer_reason)}"
        "</table></td></tr></table></body></html>"
    )


def _size(mb: int) -> str:
    return f"{mb // 1024} GB" if mb >= 1024 and mb % 1024 == 0 else f"{mb:,} MB"


def _retention(minutes: int) -> str:
    if minutes % 1440 == 0:
        d = minutes // 1440
        return f"{d} day{'s' if d != 1 else ''}"
    if minutes % 60 == 0:
        h = minutes // 60
        return f"{h} hour{'s' if h != 1 else ''}"
    return f"{minutes} minutes"


def _perk_items(plan_key: str | None) -> list[tuple[str, str, str]]:
    """The plan's real limits and features (Admin Panel → Plans)."""
    from app.core import plans

    p = plans.resolve(plan_key)
    daily = p["daily_tasks"]
    items = [
        ("♾️", "Unlimited conversions" if daily is None else f"{daily} conversions a day", "#e0e7ff"),
        ("\U0001F4E6", f"Files up to {_size(p['max_file_mb'])}", "#dcfce7"),
        ("\U0001F4BE", f"{_size(p['storage_mb'])} storage", "#ede9fe"),
        ("\U0001F9F0", "100+ tools", "#ffedd5"),
        ("⏳", f"Files kept {_retention(p['retention_minutes'])}", "#cffafe"),
    ]
    if p["api_access"]:
        items.append(("\U0001F50C", "REST API access", "#cffafe"))
    if p["team_access"]:
        items.append(("\U0001F465", "Team workspaces", "#fce7f3"))
    if not p["show_ads"]:
        items.append(("\U0001F6AB", "No ads", "#fce7f3"))
    return items[:6]


def _plan_name(plan_key: str | None) -> str:
    from app.core import plans

    return plans.name(plan_key or "pro")


# ── Delivery ────────────────────────────────────────────────────────
_UNSUB = f"<mailto:{SUPPORT_EMAIL}?subject=unsubscribe>"


RESEND_TRIES = 3  # a "too many requests" or a server hiccup is retried within seconds


def _resend_error(resp: httpx.Response) -> str:
    try:
        body = resp.json()
        return str(body.get("message") or body.get("error") or resp.text)[:300]
    except ValueError:
        return resp.text[:300] or f"HTTP {resp.status_code}"


async def _send_resend(to: str, subject: str, html: str, text: str) -> tuple[bool, str | None]:
    """Send through Resend straight away → (sent, error). Rate limits (429) and
    server errors are retried after a short pause instead of losing the email."""
    error: str | None = None
    for attempt in range(RESEND_TRIES):
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                resp = await client.post(
                    "https://api.resend.com/emails",
                    headers={"Authorization": f"Bearer {settings.resend_api_key}", "Content-Type": "application/json"},
                    json={
                        "from": settings.email_from,
                        "to": [to],
                        "subject": subject,
                        "html": html,
                        "text": text,
                        # Deliverability: a real reply-to + List-Unsubscribe signal legitimacy.
                        "reply_to": SUPPORT_EMAIL,
                        "headers": {"List-Unsubscribe": _UNSUB},
                    },
                )
            if resp.status_code < 300:
                return True, None
            error = _resend_error(resp)
            if resp.status_code != 429 and resp.status_code < 500:
                break  # a permanent problem (e.g. unverified domain): retrying won't help
            try:
                wait = float(resp.headers.get("retry-after") or 0)
            except ValueError:
                wait = 0
        except httpx.HTTPError as exc:
            error, wait = f"Couldn't reach Resend ({exc.__class__.__name__}).", 0
        if attempt < RESEND_TRIES - 1:
            await asyncio.sleep(min(max(wait, 1.0 * (attempt + 1)), 5))
    logger.warning("resend send failed to %s: %s", _mask(to), error)
    return False, error


def _mask(addr: str) -> str:
    name, _, domain = addr.partition("@")
    return f"{name[:2]}***@{domain}" if domain else "***"


def _smtp_send_blocking(to: str, subject: str, html: str, text: str) -> bool:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.email_from
    msg["To"] = to
    msg["Reply-To"] = SUPPORT_EMAIL
    msg["List-Unsubscribe"] = _UNSUB
    msg.set_content(text)
    msg.add_alternative(html, subtype="html")
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as server:
        server.starttls()
        if settings.smtp_user:
            server.login(settings.smtp_user, settings.smtp_password or "")
        server.send_message(msg)
    return True


async def _send_smtp(to: str, subject: str, html: str, text: str) -> tuple[bool, str | None]:
    try:
        return await run_in_threadpool(_smtp_send_blocking, to, subject, html, text), None
    except Exception as exc:  # noqa: BLE001
        logger.warning("smtp send error", exc_info=True)
        return False, f"SMTP: {exc}"[:300]


async def _deliver_detail(to: str, subject: str, html: str, text: str) -> tuple[bool, str | None]:
    if not to:
        return False, "No recipient."
    errors: list[str] = []
    if settings.resend_api_key:
        ok, err = await _send_resend(to, subject, html, text)
        if ok:
            return True, None
        errors.append(f"Resend: {err}")
    if settings.smtp_host:
        ok, err = await _send_smtp(to, subject, html, text)
        if ok:
            return True, None
        errors.append(err or "SMTP failed.")
    return False, " · ".join(errors) or "Email sending isn't set up (no RESEND_API_KEY or SMTP_HOST)."


async def _deliver(to: str, subject: str, html: str, text: str) -> bool:
    return (await _deliver_detail(to, subject, html, text))[0]


# ── Setup check (Admin Panel → Email) ───────────────────────────────
TEST_SENDER_DOMAIN = "resend.dev"


def sender_address() -> str:
    raw = settings.email_from or ""
    return (raw.rsplit("<", 1)[-1].rstrip(">").strip() if "<" in raw else raw.strip()).lower()


def uses_test_sender() -> bool:
    return bool(settings.resend_api_key) and sender_address().endswith("@" + TEST_SENDER_DOMAIN)


def delivery_status() -> dict:
    provider = "resend" if settings.resend_api_key else "smtp" if settings.smtp_host else None
    problems: list[str] = []
    if not provider:
        problems.append("No email provider is set up, so no emails are sent. Add RESEND_API_KEY on the backend.")
    if uses_test_sender():
        problems.append(
            "EMAIL_FROM uses Resend's test address (onboarding@resend.dev). Resend only delivers it to the email "
            "you signed up to Resend with — everyone else's email is rejected. Verify your domain in Resend and "
            "set EMAIL_FROM to an address on it."
        )
    return {
        "provider": provider,
        "fallback_smtp": bool(settings.resend_api_key and settings.smtp_host),
        "sender": settings.email_from,
        "sender_domain": sender_address().partition("@")[2] or None,
        "ready": bool(provider) and not uses_test_sender(),
        "problems": problems,
    }


def explain(error: str | None) -> str | None:
    """Plain-language next step for the usual Resend errors."""
    e = (error or "").lower()
    if "only send testing emails" in e or "testing emails to your own" in e:
        return ("You're using Resend's test sender, which only delivers to your own Resend email. Verify your domain "
                "at resend.com/domains and set EMAIL_FROM to an address on it, e.g. noreply@yourdomain.")
    if "domain is not verified" in e or "not verified" in e:
        return ("The domain in EMAIL_FROM isn't verified in Resend yet. Add the DNS records Resend shows "
                "(resend.com/domains), wait until it says Verified, then try again.")
    if "api key is invalid" in e or "invalid api key" in e or "401" in e:
        return "RESEND_API_KEY is wrong or was deleted. Create a new key in Resend and update the backend secret."
    if "rate limit" in e or "too many requests" in e:
        return "Resend's sending limit was hit. Emails are retried automatically; a paid Resend plan raises the limit."
    if "daily" in e and "quota" in e:
        return "Resend's daily free quota is used up. It resets tomorrow, or upgrade your Resend plan."
    return None


async def send_test(to_email: str) -> dict:
    """Send a short test email right now and report exactly what happened."""
    started = datetime.now(timezone.utc)
    hero = _hero(
        "✉️", "Email delivery works",
        "This is a test from your admin panel. If it arrived within a few seconds, emails reach your users instantly.",
    )
    html = _page(preheader="Test email from your admin panel.", plan_badge="TEST", inner=hero,
                 footer_reason="You are receiving this because an admin sent a test email to this address.")
    ok, error = await _deliver_detail(to_email, "Test email — delivery works", html, "This is a test email. Delivery works.")
    took = (datetime.now(timezone.utc) - started).total_seconds()
    return {"sent": ok, "to": to_email, "seconds": round(took, 1), "error": error, "hint": explain(error),
            **{"status": delivery_status()}}


# ── Public templates ────────────────────────────────────────────────
async def send_purchase_thankyou(
    to_email: str,
    plan: str,
    until_iso: str | None,
    *,
    amount: int | None = None,
    currency: str | None = None,
    order_id: str | None = None,
) -> bool:
    from app.core import plans

    await plans.load()
    label = _plan_name(plan)
    until = _fmt_date(until_iso)
    days = plans.period_days(plan)
    cycle = "Monthly" if days == 30 else "Annual" if days == 365 else f"{days} days"
    amount_str = _fmt_amount(amount, currency or settings.razorpay_currency)

    hero = _hero(
        "\U0001F389",
        f"Thank you for choosing<br>All in one converter "
        f"<span style='color:#7C3AED'>{label}!</span>",
        f"Your <strong>{label}</strong> subscription is now active. You now have access to all premium "
        "features and tools.",
    )
    feats = _features_block(f"Unlock the power of {label}", _perk_items(plan))
    rows = [
        ("Plan", f"All in one converter {label}"),
        ("Order ID", escape(order_id) if order_id else "—"),
        ("Date", datetime.now(timezone.utc).strftime("%d %b %Y")),
        ("Billing cycle", cycle),
        ("Amount paid", f"<span style='color:#16a34a;font-weight:700'>{amount_str}</span>"),
    ]
    order = _order_block(label, rows)
    cta = _cta_block(
        "Go to dashboard", f"{_app()}/dashboard",
        "Start converting, editing and managing your files like a pro!",
    )
    inner = hero + feats + order + cta + _help_block()
    html = _page(
        preheader=f"Your {label} subscription is now active.",
        plan_badge=label.upper(),
        inner=inner,
        footer_reason="You are receiving this email because you made a purchase.",
    )
    text = (
        f"Thank you for choosing All in one converter {label}!\n"
        f"Your {label} subscription is now active"
        + (f" until {until}" if until else "")
        + f".\nAmount paid: {amount_str} ({cycle})"
        + (f" · Order {order_id}" if order_id else "")
        + f"\nOpen your dashboard: {_app()}/dashboard"
    )
    return await _deliver(to_email, f"Welcome to {label} — your subscription is now active", html, text)


_WELCOME_ITEMS = [
    ("\U0001F9F0", "100+ free tools", "#e0e7ff"),
    ("\U0001F4C4", "PDF tools", "#dcfce7"),
    ("\U0001F5BC️", "Image tools", "#ede9fe"),
    ("\U0001F3AC", "Audio & video", "#ffedd5"),
    ("\U0001F512", "Files auto-deleted", "#cffafe"),
    ("⚡", "Fast & free", "#fce7f3"),
]


async def send_welcome(to_email: str, name: str | None = None) -> bool:
    first = (name or "").strip().split(" ")[0] if name else ""
    heading = f"Welcome aboard{', ' + escape(first) if first else ''}! \U0001F44B"
    hero = _hero(
        "\U0001F44B",
        heading,
        "Your <strong>All in one converter</strong> account is ready. Convert, compress, edit and optimize "
        "your files with 100+ free tools — no watermarks, no hassle.",
    )
    feats = _features_block("What you can do", _WELCOME_ITEMS)
    cta = _cta_block(
        "Explore all tools", f"{_app()}/tools",
        "Most tools work instantly, right in your browser.",
    )
    inner = hero + feats + cta + _help_block()
    html = _page(
        preheader="Your account is ready — start converting with 100+ free tools.",
        plan_badge="WELCOME",
        inner=inner,
        footer_reason="You are receiving this email because you signed up.",
    )
    text = (
        "Welcome to All in one converter! Your account is ready.\n"
        f"Explore 100+ free tools: {_app()}/tools"
    )
    return await _deliver(to_email, "Welcome to All in one converter", html, text)


async def send_team_invite(to_email: str, team_name: str, inviter: str | None) -> bool:
    who = f"<strong>{escape(inviter)}</strong> invited you" if inviter else "You&rsquo;ve been invited"
    hero = _hero(
        "✉️",
        f"You&rsquo;re invited to<br>{escape(team_name)}",
        f"{who} to join the <strong>{escape(team_name)}</strong> workspace on All in one converter — "
        "and share its plan&rsquo;s features with the team.",
    )
    from app.core import plans

    await plans.load()
    team_plans = plans.keys_with("team_access")
    feats = _features_block("What you&rsquo;ll unlock", _perk_items(team_plans[-1] if team_plans else None))
    cta = _cta_block(
        "Accept invitation", f"{_app()}/signup",
        "Sign in (or sign up) with this email and your team access is applied automatically.",
    )
    inner = hero + feats + cta + _help_block()
    html = _page(
        preheader=f"Join {team_name} and unlock Business access.",
        plan_badge="BUSINESS",
        inner=inner,
        footer_reason="You are receiving this email because you were invited to a team.",
    )
    subject = f"You're invited to {team_name} on All in one converter"
    text = (
        f"You're invited to {team_name} on All in one converter.\n"
        f"Sign in (or sign up) with this email to join and get Business access:\n{_app()}/signup"
    )
    if await _deliver(to_email, subject, html, text):
        return True
    from app.core import supa

    if supa.is_configured():
        return await supa.send_invite_email(to_email)
    return False


async def send_expiry_reminder(to_email: str, plan: str, until_iso: str | None, days_left: int) -> bool:
    from app.core import plans

    await plans.load()
    label = _plan_name(plan)
    until = _fmt_date(until_iso)
    when = "today" if days_left <= 0 else "tomorrow" if days_left == 1 else f"in {days_left} days"
    hero = _hero(
        "⏰",
        f"Your {label} plan expires {when}",
        f"Renew now to keep your premium features"
        + (f" — your plan ends on <strong>{until}</strong>" if until else "")
        + ". If it lapses you simply return to Free; your files and history stay.",
    )
    feats = _features_block(f"Keep your {label} benefits", _perk_items(plan))
    cta = _cta_block(
        f"Renew {label}", f"{_app()}/dashboard?tab=settings",
        "Renew in a couple of clicks from your dashboard.",
    )
    inner = hero + feats + cta + _help_block()
    html = _page(
        preheader=f"Your {label} plan expires {when}. Renew to keep your benefits.",
        plan_badge=label.upper(),
        inner=inner,
        footer_reason="You are receiving this email because your paid plan is about to expire.",
    )
    text = (
        f"Your {label} plan expires {when}"
        + (f" (on {until})" if until else "")
        + f".\nRenew to keep your benefits: {_app()}/dashboard?tab=settings"
    )
    return await _deliver(to_email, f"Your {label} plan expires {when}", html, text)


# ── Job finished / student code / referral reward ───────────────────
async def send_job_ready(to_email: str, tool_label: str, filename: str | None, kept_for: str) -> bool:
    """A long conversion finished after the user may have left the page."""
    name = escape(filename or "Your file")
    hero = _hero(
        "✅",
        "Your file is ready",
        f"<strong>{name}</strong> finished processing with <strong>{escape(tool_label)}</strong>. "
        f"Download it from your dashboard within <strong>{escape(kept_for)}</strong> — after that it's "
        "deleted automatically for your privacy.",
    )
    cta = _cta_block("Open my files", f"{_app()}/dashboard?tab=files", "Signed in on this device? It's one click.")
    html = _page(
        preheader=f"{filename or 'Your file'} is ready to download.",
        plan_badge="READY",
        inner=hero + cta + _help_block(),
        footer_reason="You are receiving this because a long conversion finished. Turn these emails off in Settings.",
    )
    text = f"Your file {filename or ''} is ready. Download it within {kept_for}: {_app()}/dashboard?tab=files"
    return await _deliver(to_email, "Your file is ready to download", html, text)


async def send_student_code(to_email: str, code: str, minutes: int) -> bool:
    hero = _hero(
        "\U0001F393",
        "Verify your student email",
        f"Enter this code on the website to confirm you're a student. It expires in {minutes} minutes."
        f"<div style='margin:22px 0 4px;font-size:32px;font-weight:800;letter-spacing:8px;color:#0f172a'>{escape(code)}</div>",
    )
    html = _page(
        preheader=f"Your verification code is {code}",
        plan_badge="STUDENT",
        inner=hero + _help_block(),
        footer_reason="You are receiving this because someone asked to verify this address as a student email. "
        "If it wasn't you, ignore this email.",
    )
    text = f"Your student verification code is {code}. It expires in {minutes} minutes."
    return await _deliver(to_email, f"{code} is your student verification code", html, text)


async def send_student_reverify(to_email: str, plan: str, until_iso: str | None, days_left: int) -> bool:
    """The free student plan ends with the verification — ask them to verify again."""
    from app.core import plans

    await plans.load()
    label = _plan_name(plan)
    until = _fmt_date(until_iso)
    when = "today" if days_left <= 0 else "tomorrow" if days_left == 1 else f"in {days_left} days"
    hero = _hero(
        "\U0001F393",
        f"Your free student {label} ends {when}",
        "Still studying? Verify your student email again to keep "
        f"<strong>{label}</strong> free"
        + (f" — it ends on <strong>{until}</strong>" if until else "")
        + ". It takes a minute. If you don't, you simply return to Free; your files and history stay.",
    )
    cta = _cta_block(
        "Verify again", f"{_app()}/dashboard?tab=settings",
        "Open Settings → Student plan and enter your college email.",
    )
    html = _page(
        preheader=f"Your free student {label} ends {when}. Verify again to keep it.",
        plan_badge="STUDENT",
        inner=hero + cta + _help_block(),
        footer_reason="You are receiving this email because your free student plan is about to end.",
    )
    text = (
        f"Your free student {label} ends {when}" + (f" (on {until})" if until else "")
        + f".\nStill studying? Verify your student email again to keep it: {_app()}/dashboard?tab=settings"
    )
    return await _deliver(to_email, f"Your free student {label} ends {when}", html, text)


async def send_referral_reward(to_email: str, days: int, plan_label: str, friend: bool) -> bool:
    if friend:
        heading, intro = "You've got a welcome gift \U0001F381", (
            f"Thanks for joining through a friend's invite — enjoy <strong>{days} days of {escape(plan_label)}</strong>, on us."
        )
    else:
        heading, intro = "Your friend joined \U0001F389", (
            f"Someone signed up with your invite link, so you've earned <strong>{days} days of {escape(plan_label)}</strong>. "
            "Keep sharing to earn more."
        )
    hero = _hero("\U0001F381", heading, intro)
    cta = _cta_block("Go to my dashboard", f"{_app()}/dashboard", "Your extra days are already active.")
    html = _page(
        preheader=f"{days} days of {plan_label} added to your account.",
        plan_badge="REWARD",
        inner=hero + cta + _help_block(),
        footer_reason="You are receiving this because of our referral program.",
    )
    return await _deliver(to_email, f"{days} days of {plan_label} added to your account", html, f"{days} days of {plan_label} added.")
