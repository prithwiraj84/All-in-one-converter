import { API_BASE, errorText } from "./api";

export interface CreateOrderResponse {
  order_id: string;
  /** What will be charged, after any coupon. */
  amount: number;
  discount?: number;
  currency: string;
  key_id: string;
  plan: string;
  email?: string | null;
}

export interface RazorpayResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

async function detail(res: Response, fallback: string): Promise<string> {
  try {
    return errorText(await res.json()) || fallback;
  } catch {
    return fallback;
  }
}

export interface PaymentConfig {
  enabled: boolean;
  /** Auto-renewing plans (Razorpay Subscriptions) are switched on. */
  subscriptions?: boolean;
  plans?: Record<string, { amount: number; period_days: number }>;
  /** Backend opted into free test upgrades (PAYMENTS_DEV_MODE, no Razorpay keys). */
  dev_mode?: boolean;
  currency?: string;
  period_days?: number;
}

/** Is Razorpay checkout configured on the backend? */
export async function getPaymentConfig(): Promise<PaymentConfig> {
  try {
    const res = await fetch(`${API_BASE}/api/payments/config`);
    if (!res.ok) return { enabled: false };
    return res.json();
  } catch {
    return { enabled: false };
  }
}

/** Dev-only: grant the plan without payment (only when the backend reports dev_mode). */
export async function devUpgrade(plan: string, token: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/payments/dev-upgrade`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ plan }),
  });
  if (!res.ok) throw new Error(await detail(res, "Couldn't unlock the plan."));
}

/** Ask the backend to create a Razorpay order for a plan (priced with the coupon, if any). */
export async function createOrder(plan: string, token: string, coupon?: string | null): Promise<CreateOrderResponse> {
  const res = await fetch(`${API_BASE}/api/payments/create-order`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ plan, coupon: coupon || null }),
  });
  if (!res.ok) throw new Error(await detail(res, "Couldn't start checkout."));
  return res.json();
}

export interface QuoteCoupon {
  id: string;
  code: string;
  /** e.g. "20% off" or "₹50 off" */
  label: string;
  /** Applied automatically (an admin promotion), not typed by the buyer. */
  auto_applied: boolean;
}

export interface Quote {
  plan: string;
  currency: string;
  original_amount: number;
  discount: number;
  amount: number;
  coupon: QuoteCoupon | null;
  free: boolean;
}

/** Price of a plan for the signed-in buyer, with a coupon code or the best
 *  automatic discount. Throws with the reason when the code can't be used. */
export async function getQuote(plan: string, token: string, coupon?: string | null): Promise<Quote> {
  const res = await fetch(`${API_BASE}/api/payments/quote`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ plan, coupon: coupon || null }),
  });
  if (!res.ok) throw new Error(await detail(res, "Couldn't check the price."));
  return res.json();
}

/** Activate a plan with a 100%-off coupon (no payment). */
export async function redeemCoupon(plan: string, coupon: string, token: string): Promise<{ plan: string; until: string }> {
  const res = await fetch(`${API_BASE}/api/payments/redeem`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ plan, coupon }),
  });
  if (!res.ok) throw new Error(await detail(res, "Couldn't apply the coupon."));
  return res.json();
}

/** "₹79" — amounts are in paise; decimals only when needed. */
export function formatPrice(paise: number, currency = "INR"): string {
  const major = paise / 100;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: Number.isInteger(major) ? 0 : 2,
    }).format(major);
  } catch {
    return `${major} ${currency}`;
  }
}

/** Verify the Razorpay payment server-side, which grants the plan. */
export async function verifyPayment(
  plan: string,
  result: RazorpayResult,
  token: string,
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/payments/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ plan, ...result }),
  });
  if (!res.ok) throw new Error(await detail(res, "Payment verification failed."));
}
