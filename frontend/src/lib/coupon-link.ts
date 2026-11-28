/**
 * Coupon share links: visiting any page with `?coupon=CODE` remembers the code
 * on this device for 30 days, and checkout fills it in automatically — even if
 * the visitor signs up first. Only the code is stored (no personal data).
 */
const KEY = "aio-coupon";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function normalizeCoupon(code: string): string {
  return code.replace(/\s+/g, "").toUpperCase();
}

export function rememberCoupon(code: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code: normalizeCoupon(code), at: Date.now() }));
  } catch {
    /* storage blocked */
  }
}

export function savedCoupon(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const { code, at } = JSON.parse(raw) as { code?: string; at?: number };
    if (!code || !at || Date.now() - at > MAX_AGE_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    return code;
  } catch {
    return null;
  }
}

export function forgetCoupon(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** The shareable link an admin copies from the Coupons tab. */
export function couponLink(code: string, origin = typeof window !== "undefined" ? window.location.origin : ""): string {
  return `${origin}/?coupon=${encodeURIComponent(normalizeCoupon(code))}`;
}
