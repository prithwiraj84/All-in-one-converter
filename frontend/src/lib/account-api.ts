"use client";

import { API_BASE } from "./api";
import { authFetch, detail, sessionToken } from "./business-api";

/** Signed-in account features: preferences, billing details & GST invoices,
 *  auto-renew, referrals, student verification, share links, feedback and
 *  import from a link. */

async function json<T>(path: string, init?: RequestInit, fallback = "Something went wrong."): Promise<T> {
  const res = await authFetch(path, init);
  if (!res.ok) throw new Error(await detail(res, fallback));
  return res.json();
}

const body = (method: string, data?: unknown): RequestInit => ({
  method,
  ...(data === undefined ? {} : { body: JSON.stringify(data) }),
});

/* ── preferences ──────────────────────────────────────────────── */
export const getPreferences = () => json<{ notify_email: boolean }>("/api/me/preferences");
export const setPreferences = (notify_email: boolean) =>
  json<{ notify_email: boolean }>("/api/me/preferences", body("PATCH", { notify_email }));

/* ── billing details & invoices ───────────────────────────────── */
export interface BillingDetails {
  name: string;
  company: string;
  gstin: string;
  address: string;
  state: string;
}

export const getBilling = () =>
  json<{ billing: Partial<BillingDetails>; states: Record<string, string> }>("/api/me/billing");
export const saveBilling = (b: BillingDetails) => json<{ billing: BillingDetails }>("/api/me/billing", body("PUT", b));

export interface InvoiceRow {
  id: string;
  plan: string;
  amount: number;
  currency: string;
  created_at: string;
  invoice_number: string | null;
}

export const getInvoices = () => json<{ invoices: InvoiceRow[]; available: boolean }>("/api/me/invoices");

/** Download a file from an authenticated endpoint. */
export async function downloadAuthed(path: string, filename: string): Promise<void> {
  const res = await authFetch(path);
  if (!res.ok) throw new Error(await detail(res, "Couldn't download the file."));
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/* ── auto-renew ───────────────────────────────────────────────── */
export interface SubscriptionStatus {
  auto_renew: boolean;
  plan: string | null;
  plan_name: string | null;
  renews_on: string | null;
  available: boolean;
}

export const getSubscription = () => json<SubscriptionStatus>("/api/payments/subscription");
export const cancelAutoRenew = () =>
  json<{ auto_renew: false; active_until: string | null }>("/api/payments/subscription/cancel", body("POST"));

export interface SubscribeResponse {
  subscription_id: string;
  key_id: string;
  plan: string;
  amount: number;
  currency: string;
  period_days: number;
  email: string | null;
}

export const startSubscription = (plan: string) =>
  json<SubscribeResponse>("/api/payments/subscribe", body("POST", { plan }), "Couldn't start auto-renew.");
export const verifySubscription = (r: {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
}) => json<{ plan: string; until: string }>("/api/payments/subscribe/verify", body("POST", r), "Payment verification failed.");

/* ── referrals ────────────────────────────────────────────────── */
export interface ReferralSummary {
  enabled: boolean;
  code: string;
  link: string;
  friend_days: number;
  referrer_days: number;
  plan_name: string;
  trigger: "signup" | "purchase";
  invited: number;
  rewarded: number;
  days_earned: number;
}

export const getReferral = () => json<ReferralSummary>("/api/me/referral");
export const claimReferral = (code: string) =>
  json<{ status: string; friend_days: number; plan_name: string; trigger: string }>(
    "/api/me/referral/claim",
    body("POST", { code }),
  );

export async function referralInfo(code: string): Promise<{ valid: boolean; friend_days?: number; plan_name?: string; trigger?: string }> {
  try {
    const res = await fetch(`${API_BASE}/api/referrals/info?code=${encodeURIComponent(code)}`);
    return res.ok ? res.json() : { valid: false };
  } catch {
    return { valid: false };
  }
}

/* ── student verification ─────────────────────────────────────── */
export interface StudentStatus {
  enabled: boolean;
  verified: boolean;
  email: string | null;
  until: string | null;
  valid_months: number;
  /** Plan verified students get free (null = discount coupons only). */
  free_plan: string | null;
  free_plan_name: string | null;
}

export const getStudent = () => json<StudentStatus>("/api/me/student");
export const startStudent = (email: string) =>
  json<{ sent_to: string; expires_in_minutes: number }>("/api/me/student/start", body("POST", { email }));
export const confirmStudent = (code: string) => json<StudentStatus>("/api/me/student/confirm", body("POST", { code }));

/* ── share links ──────────────────────────────────────────────── */
export interface ShareLink {
  id: string;
  token: string;
  url: string;
  filename: string;
  size: number;
  expires_at: string;
  has_password: boolean;
  max_downloads: number | null;
  downloads: number;
  revoked: boolean;
  state?: "active" | "expired" | "used_up" | "revoked";
  created_at?: string;
}

export const createShare = (data: { download_url: string; hours: number; password?: string; max_downloads?: number | null }) =>
  json<ShareLink>("/api/shares", body("POST", data), "Couldn't create the link.");
export const listShares = () => json<{ links: ShareLink[] }>("/api/shares");
export const revokeShare = (id: string) => json<{ ok: true }>(`/api/shares/${id}`, body("DELETE"));

export async function shareInfo(token: string) {
  const res = await fetch(`${API_BASE}/api/shares/public/${encodeURIComponent(token)}`, { cache: "no-store" });
  if (!res.ok) throw new Error(await detail(res, "This link isn't valid."));
  return (await res.json()) as {
    filename: string;
    size: number;
    expires_at: string;
    has_password: boolean;
    state: "active" | "expired" | "used_up" | "revoked";
  };
}

export async function unlockShare(token: string, password: string | null): Promise<string> {
  const res = await fetch(`${API_BASE}/api/shares/public/${encodeURIComponent(token)}/unlock`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(await detail(res, "Couldn't open this link."));
  const { url } = (await res.json()) as { url: string };
  return `${API_BASE}${url}`;
}

/* ── feedback ─────────────────────────────────────────────────── */
export async function sendFeedback(data: { tool: string; rating: 1 | -1; reason?: string; comment?: string }) {
  const token = await sessionToken();
  try {
    await fetch(`${API_BASE}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ reason: "", comment: "", ...data }),
    });
  } catch {
    /* feedback is best-effort */
  }
}

/* ── import from a link ───────────────────────────────────────── */
export async function importFromUrl(url: string): Promise<File> {
  const res = await authFetch("/api/import/url", body("POST", { url }));
  if (!res.ok) throw new Error(await detail(res, "Couldn't import that link."));
  const name = decodeURIComponent(res.headers.get("X-Filename") || "download");
  const blob = await res.blob();
  return new File([blob], name, { type: blob.type || "application/octet-stream" });
}
