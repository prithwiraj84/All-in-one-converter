"""GST invoices for paid plans.

One invoice per paid payment, numbered without gaps per Indian financial year
(April–March): `<prefix>/<2026-27>/<0001>`. Seller details come from Admin
Panel → Invoices & GST; buyer details from the customer's billing details
(Settings). Seller and buyer are frozen into the invoice when it's issued.

Prices are GST-inclusive. With a seller GSTIN, the total is split into the
taxable value plus CGST+SGST (same state) or IGST (different state); the place
of supply is the buyer's state when known, otherwise the seller's. Without a
GSTIN, a plain invoice with no tax lines is issued.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timedelta, timezone

from app.config import settings
from app.core import admin_store as store, app_settings, plans
from app.core.errors import AdminStoreError

logger = logging.getLogger("aio.invoices")

IST = timezone(timedelta(hours=5, minutes=30))

# GST state / UT codes.
STATES: dict[str, str] = {
    "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
    "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
    "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
    "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
    "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "29": "Karnataka", "30": "Goa",
    "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
    "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
    "97": "Other Territory",
}

_GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"


def gstin_valid(gstin: str) -> bool:
    """Format + state code + check digit (the GSTN mod-36 checksum)."""
    g = (gstin or "").strip().upper()
    if not _GSTIN_RE.match(g) or g[:2] not in STATES:
        return False
    total = 0
    for i, ch in enumerate(g[:14]):
        product = _CHARS.index(ch) * (2 if i % 2 else 1)
        total += product // 36 + product % 36
    return _CHARS[(36 - total % 36) % 36] == g[14]


def financial_year(when: datetime) -> str:
    d = when.astimezone(IST)
    start = d.year if d.month >= 4 else d.year - 1
    return f"{start}-{(start + 1) % 100:02d}"


def tax_split(amount: int, seller: dict, buyer_state: str | None) -> dict:
    """Taxable value and GST components (paise) for a GST-inclusive total."""
    rate = float(seller.get("gst_rate") or 0)
    if not seller.get("gstin") or rate <= 0:
        return {"taxable": amount, "cgst": 0, "sgst": 0, "igst": 0, "gst_rate": 0.0,
                "place_of_supply": buyer_state or seller.get("state") or ""}
    taxable = round(amount * 100 / (100 + rate))
    tax = amount - taxable
    place = buyer_state or seller.get("state") or ""
    if place and place == seller.get("state"):
        cgst = tax // 2
        return {"taxable": taxable, "cgst": cgst, "sgst": tax - cgst, "igst": 0, "gst_rate": rate, "place_of_supply": place}
    return {"taxable": taxable, "cgst": 0, "sgst": 0, "igst": tax, "gst_rate": rate, "place_of_supply": place}


async def seller_ready() -> dict | None:
    """Seller details, or None until an admin has filled them in."""
    seller = await app_settings.get("billing")
    if not (seller.get("legal_name") and seller.get("address")):
        return None
    return seller


async def for_payment(payment_id: str) -> dict | None:
    rows = await store._select("invoices", {"payment_id": f"eq.{payment_id}", "select": "*", "limit": "1"})
    return rows[0] if rows else None


async def create_for_payment(payment: dict) -> dict | None:
    """Issue the invoice for a paid payment (idempotent). None for free
    activations or while seller details aren't set up."""
    amount = int(payment.get("amount") or 0)
    if amount <= 0:
        return None
    existing = await for_payment(payment["id"])
    if existing:
        return existing
    seller = await seller_ready()
    if not seller:
        return None
    await plans.load()

    buyer: dict = {"email": None, "name": None}
    if payment.get("user_id"):
        rows = await store._select(
            "profiles", {"id": f"eq.{payment['user_id']}", "select": "email,name,billing", "limit": "1"}
        )
        if rows:
            billing = rows[0].get("billing") or {}
            buyer = {
                "email": rows[0].get("email"),
                "name": billing.get("name") or rows[0].get("name"),
                "company": billing.get("company") or "",
                "gstin": billing.get("gstin") or "",
                "address": billing.get("address") or "",
                "state": billing.get("state") or "",
            }
    split = tax_split(amount, seller, buyer.get("state") or (buyer.get("gstin") or "")[:2] or None)
    now = datetime.now(timezone.utc)
    paid_at = payment.get("created_at") or now.isoformat()
    fy = financial_year(now)
    seq_resp = await store._request("POST", "/rest/v1/rpc/next_invoice_seq", json={"p_fy": fy})
    seq = int(seq_resp.json())
    prefix = re.sub(r"[^A-Za-z0-9-]", "", seller.get("invoice_prefix") or "INV") or "INV"
    plan_name = plans.name(payment.get("plan"))
    row = {
        "number": f"{prefix}/{fy}/{seq:04d}",
        "fy": fy,
        "seq": seq,
        "payment_id": payment["id"],
        "user_id": payment.get("user_id"),
        "issued_at": now.isoformat(),
        "seller": {**{k: seller.get(k) for k in ("legal_name", "address", "state", "gstin", "pan", "sac", "email", "phone")},
                   "state_name": STATES.get(seller.get("state") or "", "")},
        "buyer": {**buyer, "state_name": STATES.get(buyer.get("state") or "", "")},
        "plan": payment.get("plan") or "",
        "description": f"{plan_name} plan, {plans.period_days(payment.get('plan'))} days (paid {str(paid_at)[:10]})",
        "amount": amount,
        "taxable": split["taxable"],
        "cgst": split["cgst"],
        "sgst": split["sgst"],
        "igst": split["igst"],
        "gst_rate": split["gst_rate"],
        "currency": payment.get("currency") or settings.razorpay_currency,
    }
    row["buyer"]["place_of_supply"] = STATES.get(split["place_of_supply"], "")
    try:
        resp = await store._request("POST", "/rest/v1/invoices", json=row, prefer="return=representation")
        return resp.json()[0]
    except AdminStoreError as exc:
        if exc.http_status == 409:  # issued concurrently
            return await for_payment(payment["id"])
        raise


async def issue_quietly(payment: dict) -> None:
    """Fulfilment hook: never let invoicing break a payment."""
    try:
        await create_for_payment(payment)
    except Exception:  # noqa: BLE001
        logger.warning("invoice not issued for %s", payment.get("id"), exc_info=True)


# ── PDF ─────────────────────────────────────────────────────────────
def _money(paise: int, currency: str) -> str:
    return f"{'Rs.' if currency == 'INR' else currency} {paise / 100:,.2f}"


def _wrap(text: str, width: float, font: str, size: float) -> list[str]:
    import pymupdf

    out: list[str] = []
    for para in str(text or "").splitlines():
        line = ""
        for word in para.split():
            trial = f"{line} {word}".strip()
            if pymupdf.get_text_length(trial, fontname=font, fontsize=size) <= width:
                line = trial
            else:
                if line:
                    out.append(line)
                line = word
        if line:
            out.append(line)
    return out


def render_pdf(inv: dict) -> bytes:
    """A4 invoice drawn with PyMuPDF (no extra dependencies)."""
    import pymupdf

    s, b, cur = inv["seller"], inv["buyer"], inv.get("currency") or "INR"
    taxed = bool(s.get("gstin")) and float(inv.get("gst_rate") or 0) > 0
    rate = float(inv.get("gst_rate") or 0)
    ink, muted, line_c = (0.06, 0.09, 0.16), (0.39, 0.45, 0.55), (0.89, 0.91, 0.94)
    L, R = 48, 547
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)

    def text(x: float, y: float, t: str, size: float = 10, bold: bool = False, color=ink, right: bool = False) -> None:
        font = "hebo" if bold else "helv"
        if right:
            x -= pymupdf.get_text_length(t, fontname=font, fontsize=size)
        page.insert_text((x, y), t, fontname=font, fontsize=size, color=color)

    def hline(y: float, x0: float = L, x1: float = R, width: float = 0.8, color=line_c) -> None:
        page.draw_line((x0, y), (x1, y), color=color, width=width)

    # Header
    text(L, 70, "TAX INVOICE" if taxed else "INVOICE", 20, True)
    text(L, 88, s.get("legal_name") or "", 10, color=muted)
    y = 58
    for label, value in (("Invoice no.", inv["number"]), ("Date", str(inv.get("issued_at") or "")[:10]),
                         ("Payment ID", inv["payment_id"])):
        text(R - 150, y, label, 8.5, color=muted, right=True)
        text(R, y, value, 9.5, True, right=True)
        y += 15
    hline(108)

    # Parties
    def block(x: float, title: str, rows: list[str]) -> float:
        yy = 130
        text(x, yy, title.upper(), 8, True, color=muted)
        yy += 16
        for r in rows:
            for part in _wrap(r, 230, "helv", 9.5):
                text(x, yy, part, 9.5)
                yy += 13
        return yy

    seller_rows = [r for r in (
        s.get("legal_name"), s.get("address"),
        f"State: {s.get('state_name')} ({s.get('state')})" if s.get("state") else None,
        f"GSTIN: {s.get('gstin')}" if s.get("gstin") else None,
        f"PAN: {s.get('pan')}" if s.get("pan") else None,
        s.get("email"), s.get("phone"),
    ) if r]
    buyer_rows = [r for r in (
        b.get("company") or None, b.get("name"), b.get("address") or None,
        f"State: {b.get('state_name')} ({b.get('state')})" if b.get("state") else None,
        f"GSTIN: {b.get('gstin')}" if b.get("gstin") else None, b.get("email"),
    ) if r] or ["Customer"]
    y = max(block(L, "From", seller_rows), block(310, "Billed to", buyer_rows)) + 14

    # Items
    page.draw_rect(pymupdf.Rect(L, y, R, y + 22), color=None, fill=(0.95, 0.96, 0.98))
    text(L + 8, y + 15, "Description", 9, True)
    text(390, y + 15, "SAC", 9, True)
    text(R - 8, y + 15, "Amount", 9, True, right=True)
    y += 22
    desc_lines = _wrap(inv["description"], 320, "helv", 9.5)
    for i, part in enumerate(desc_lines):
        text(L + 8, y + 16 + i * 13, part, 9.5)
    text(390, y + 16, s.get("sac") or "-", 9.5)
    text(R - 8, y + 16, _money(inv["taxable"], cur), 9.5, right=True)
    y += 16 + 13 * len(desc_lines) + 4
    hline(y)

    # Totals
    y += 20
    rows = [("Taxable value", inv["taxable"])]
    if inv.get("cgst") or inv.get("sgst"):
        rows += [(f"CGST @ {rate / 2:g}%", inv["cgst"]), (f"SGST @ {rate / 2:g}%", inv["sgst"])]
    if inv.get("igst"):
        rows.append((f"IGST @ {rate:g}%", inv["igst"]))
    for label, value in rows:
        text(430, y, label, 9.5, color=muted, right=True)
        text(R - 8, y, _money(value, cur), 9.5, right=True)
        y += 17
    hline(y - 6, 320, R, 1.4, ink)
    y += 12
    text(430, y, "Total paid", 12, True, right=True)
    text(R - 8, y, _money(inv["amount"], cur), 12, True, right=True)

    # Notes
    y += 40
    note = (f"Place of supply: {b.get('place_of_supply')}. " if taxed and b.get("place_of_supply") else "") + (
        "Prices include GST where applicable. This is a computer-generated invoice and needs no signature."
    )
    for part in _wrap(note, R - L, "helv", 8.5):
        text(L, y, part, 8.5, color=muted)
        y += 12

    data = doc.tobytes()
    doc.close()
    return data
