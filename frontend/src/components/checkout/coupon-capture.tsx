"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { normalizeCoupon, rememberCoupon } from "@/lib/coupon-link";

/** Saves `?coupon=CODE` from a shared link so checkout can apply it later. */
export function CouponCapture() {
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("coupon");
    if (!raw) return;
    const code = normalizeCoupon(raw);
    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) return;
    rememberCoupon(code);
    // Drop it from the address bar, so a reload after checkout doesn't save it again.
    const url = new URL(window.location.href);
    url.searchParams.delete("coupon");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    toast.success(`Coupon ${code} saved`, { description: "It will be applied automatically when you upgrade." });
  }, []);
  return null;
}
