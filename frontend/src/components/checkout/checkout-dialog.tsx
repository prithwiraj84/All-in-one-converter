"use client";

import * as React from "react";
import { Check, Loader2, Lock, RefreshCw, Tag, X } from "lucide-react";
import Link from "next/link";
import { startSubscription, verifySubscription } from "@/lib/account-api";
import { periodLabel } from "@/lib/plan-catalog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/browser-client";
import { forgetCoupon, normalizeCoupon, savedCoupon } from "@/lib/coupon-link";
import {
  createOrder,
  devUpgrade,
  formatPrice,
  getPaymentConfig,
  getQuote,
  redeemCoupon,
  verifyPayment,
  type PaymentConfig,
  type Quote,
  type RazorpayResult,
} from "@/lib/payments";
import { useSiteSettings } from "@/providers/site-settings-provider";
import { usePlans } from "@/providers/plans-provider";

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (resp: unknown) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

function loadRazorpay(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${CHECKOUT_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = CHECKOUT_SRC;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/** Plan lengths Razorpay can bill automatically (mirrors the backend). */
function canAutoRenew(days: number): boolean {
  return [28, 29, 30, 31, 365, 366].includes(days) || (days % 30 === 0 && days / 30 <= 12) || days % 7 === 0 || days >= 7;
}

async function accessToken(): Promise<string | null> {
  const { data } = await createClient().auth.getSession();
  return data.session?.access_token ?? null;
}

function finish(message: string) {
  forgetCoupon();
  toast.success(message);
  window.setTimeout(() => window.location.reload(), 1200);
}

/**
 * Order summary shown before payment: plan, price, coupon box and total.
 * "Pay" opens Razorpay with the server-priced amount; a 100%-off coupon
 * activates the plan directly.
 */
export function CheckoutDialog({
  plan,
  open,
  onOpenChange,
}: {
  plan: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const site = useSiteSettings();
  const catalogPlan = usePlans().resolve(plan);
  const planName = catalogPlan.key === plan ? catalogPlan.name : plan.charAt(0).toUpperCase() + plan.slice(1);
  const [config, setConfig] = React.useState<PaymentConfig | null>(null);
  const [quote, setQuote] = React.useState<Quote | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [paying, setPaying] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [showCode, setShowCode] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [codeError, setCodeError] = React.useState<string | null>(null);
  const [applying, setApplying] = React.useState(false);
  const [renew, setRenew] = React.useState(false);

  /** Price the plan; with a code, fall back to the normal price if it's rejected. */
  const price = React.useCallback(
    async (coupon: string | null): Promise<boolean> => {
      const token = await accessToken();
      if (!token) {
        window.location.href = `/login?redirectedFrom=${encodeURIComponent(window.location.pathname)}`;
        return false;
      }
      try {
        setQuote(await getQuote(plan, token, coupon));
        setCodeError(null);
        return true;
      } catch (e) {
        if (!coupon) throw e;
        setCodeError((e as Error).message);
        setQuote(await getQuote(plan, token, null));
        return false;
      }
    },
    [plan],
  );

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCodeError(null);
    const stored = savedCoupon();
    setCode(stored ?? "");
    setShowCode(Boolean(stored));
    (async () => {
      try {
        const [cfg] = await Promise.all([getPaymentConfig(), price(stored)]);
        if (!cancelled) setConfig(cfg);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, price]);

  async function applyCode(e: React.FormEvent) {
    e.preventDefault();
    const c = normalizeCoupon(code);
    if (!c) return;
    setApplying(true);
    try {
      if (await price(c)) toast.success(`Coupon ${c} applied.`);
    } catch (err) {
      setCodeError((err as Error).message);
    } finally {
      setApplying(false);
    }
  }

  async function removeCode() {
    setCode("");
    forgetCoupon();
    setApplying(true);
    try {
      await price(null);
    } finally {
      setApplying(false);
    }
  }

  async function pay() {
    if (!quote || paying) return;
    const token = await accessToken();
    if (!token) {
      window.location.href = "/login?redirectedFrom=/dashboard";
      return;
    }
    const couponCode = quote.coupon && !quote.coupon.auto_applied ? quote.coupon.code : null;
    setPaying(true);
    setError(null);
    try {
      if (renew && autoRenewOffered) {
        const sub = await startSubscription(plan);
        if (!(await loadRazorpay()) || !window.Razorpay) {
          throw new Error("Couldn't load the payment window. Check your connection and try again.");
        }
        onOpenChange(false);
        const rzp = new window.Razorpay({
          key: sub.key_id,
          subscription_id: sub.subscription_id,
          name: site.site_name,
          description: `${planName} plan · renews every ${days} days`,
          prefill: { email: sub.email ?? undefined },
          theme: { color: site.theme_color },
          handler: async (resp: unknown) => {
            try {
              await verifySubscription(resp as Parameters<typeof verifySubscription>[0]);
              finish(`You're on ${planName} now, renewing automatically. Turn it off anytime in Settings. 🎉`);
            } catch (err) {
              toast.error((err as Error).message);
            }
          },
        });
        rzp.on("payment.failed", () => toast.error("Payment failed or was cancelled."));
        rzp.open();
        return;
      }
      if (quote.free && quote.coupon) {
        await redeemCoupon(plan, quote.coupon.code, token);
        onOpenChange(false);
        finish(`You're on ${planName} now — free with coupon ${quote.coupon.code}! 🎉`);
        return;
      }
      if (!config?.enabled) {
        if (config?.dev_mode) {
          await devUpgrade(plan, token);
          onOpenChange(false);
          finish(`${planName} unlocked (test mode) — no payment needed 🎉`);
          return;
        }
        throw new Error(`Payments aren't available right now. Please try again shortly or email ${site.contact_email}.`);
      }
      const order = await createOrder(plan, token, couponCode);
      if (!(await loadRazorpay()) || !window.Razorpay) {
        throw new Error("Couldn't load the payment window. Check your connection and try again.");
      }
      // Close our dialog first: its focus lock would block clicks inside Razorpay's window.
      onOpenChange(false);
      const rzp = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        order_id: order.order_id,
        name: site.site_name,
        description: quote.coupon ? `${planName} plan · ${quote.coupon.code}` : `${planName} plan`,
        prefill: { email: order.email ?? undefined },
        theme: { color: site.theme_color },
        handler: async (resp: unknown) => {
          try {
            await verifyPayment(plan, resp as RazorpayResult, token);
            finish(`You're on ${planName} now! 🎉 Enjoy the upgrade.`);
          } catch (err) {
            toast.error(
              (err as Error).message ||
                `We couldn't confirm the payment. If you were charged it'll be applied shortly — or email ${site.contact_email}.`,
            );
          }
        },
      });
      rzp.on("payment.failed", () => toast.error("Payment failed or was cancelled."));
      rzp.open();
    } catch (err) {
      setError((err as Error).message || "Something went wrong starting checkout.");
    } finally {
      setPaying(false);
    }
  }

  const days = config?.plans?.[plan]?.period_days ?? catalogPlan.period_days ?? 30;
  const autoRenewOffered = Boolean(config?.enabled && config?.subscriptions && quote && !quote.free && canAutoRenew(days));
  const cur = quote?.currency ?? "INR";
  const typed = quote?.coupon && !quote.coupon.auto_applied;
  const canPay = !!quote && !loading && (quote.free || config?.enabled || config?.dev_mode);

  return (
    <Dialog open={open} onOpenChange={(o) => !paying && onOpenChange(o)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Get {planName}</DialogTitle>
          <DialogDescription>Review your order. You can add a coupon before paying.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {loading && !quote ? (
            <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin" /> Getting your price…
            </div>
          ) : quote ? (
            <>
              <dl className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">
                    {planName} plan · {days} days
                  </dt>
                  <dd className={quote.discount ? "text-slate-400 line-through" : "font-medium text-slate-900"}>
                    {formatPrice(quote.original_amount, cur)}
                  </dd>
                </div>
                {quote.coupon && (
                  <div className="flex items-center justify-between gap-3 text-emerald-700">
                    <dt className="flex min-w-0 items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {quote.coupon.auto_applied ? "Special offer" : `Coupon ${quote.coupon.code}`} ({quote.coupon.label})
                      </span>
                    </dt>
                    <dd className="shrink-0 font-medium">−{formatPrice(quote.discount, cur)}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-2.5">
                  <dt className="font-semibold text-slate-900">Total</dt>
                  <dd className="font-display text-2xl font-bold text-slate-900">
                    {quote.free ? "Free" : formatPrice(quote.amount, cur)}
                  </dd>
                </div>
              </dl>

              {typed ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  <span className="flex items-center gap-1.5">
                    <Check className="h-4 w-4" /> Coupon <b>{quote.coupon!.code}</b> applied
                  </span>
                  <button
                    type="button"
                    onClick={removeCode}
                    disabled={applying || paying}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 font-medium hover:bg-emerald-100"
                  >
                    <X className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              ) : showCode ? (
                <form onSubmit={applyCode} className="space-y-1.5">
                  <label htmlFor="coupon-code" className="text-sm font-medium text-slate-800">
                    Coupon code
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="coupon-code"
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase());
                        setCodeError(null);
                      }}
                      placeholder="e.g. SAVE20"
                      autoCapitalize="characters"
                      autoComplete="off"
                      maxLength={32}
                      className="font-mono uppercase"
                      aria-invalid={!!codeError}
                    />
                    <Button type="submit" variant="outline" disabled={!code.trim() || applying}>
                      {applying ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
                    </Button>
                  </div>
                  {codeError && <p className="text-sm text-red-600">{codeError}</p>}
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCode(true)}
                  className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                >
                  <Tag className="h-4 w-4" /> Have a coupon code?
                </button>
              )}

              {autoRenewOffered && (
                <div role="radiogroup" aria-label="How to pay" className="grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      [false, "Pay once", `${formatPrice(quote.amount, cur)} for ${days} days`],
                      [true, "Renew automatically", `${formatPrice(quote.original_amount, cur)} every ${periodLabel(days)} · cancel anytime`],
                    ] as const
                  ).map(([value, title, sub]) => (
                    <button
                      key={title}
                      type="button"
                      role="radio"
                      aria-checked={renew === value}
                      onClick={() => setRenew(value)}
                      className={cn(
                        "rounded-xl border p-3 text-left transition-colors",
                        renew === value ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-slate-200 hover:bg-slate-50",
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                        {value && <RefreshCw className="h-3.5 w-3.5" />} {title}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">{sub}</span>
                    </button>
                  ))}
                </div>
              )}
              {renew && autoRenewOffered && quote.discount > 0 && (
                <p className="text-xs text-amber-700">Coupons and discounts apply to one-time payments only.</p>
              )}

              <p className="text-xs text-slate-500">
                {quote.free
                  ? `No payment needed. Your ${planName} plan starts right away for ${days} days.`
                  : renew && autoRenewOffered
                    ? `Charged now, then every ${days} days with UPI AutoPay or your card. You're notified before each charge and can turn it off anytime in Settings.`
                    : `One-time payment for ${days} days — it doesn't renew automatically.`}
                {!quote.free && (
                  <>
                    {" "}
                    Need a GST invoice?{" "}
                    <Link href="/dashboard?tab=settings#billing" className="font-medium text-primary hover:underline" onClick={() => onOpenChange(false)}>
                      Add your GSTIN
                    </Link>{" "}
                    before paying.
                  </>
                )}
              </p>
            </>
          ) : null}
          {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={paying}>
            Cancel
          </Button>
          <Button variant="gradient" onClick={pay} disabled={!canPay || paying || applying}>
            {paying ? <Loader2 className="h-4 w-4 animate-spin" /> : quote?.free ? <Check className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            {quote?.free
              ? "Activate for free"
              : !config?.enabled && config?.dev_mode
                ? "Unlock (test mode)"
                : quote && renew && autoRenewOffered
                  ? `Start auto-renew · ${formatPrice(quote.original_amount, cur)}`
                  : quote
                    ? `Pay ${formatPrice(quote.amount, cur)} securely`
                    : "Pay securely"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
