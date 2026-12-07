"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { useUser } from "@/hooks/use-user";
import { claimReferral, referralInfo } from "@/lib/account-api";

const KEY = "aio-referral";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function saved(): string | null {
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

function forget() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/**
 * Invite links (`?ref=CODE`): remember the code, tell the visitor what they'll
 * get, and claim it once they've signed up and confirmed their email.
 */
export function ReferralCapture() {
  const { user, loading } = useUser();

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("ref");
    if (!raw) return;
    const code = raw.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 16);
    const url = new URL(window.location.href);
    url.searchParams.delete("ref");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (code.length < 4) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
    } catch {
      /* storage blocked */
    }
    referralInfo(code).then((info) => {
      if (!info.valid) return;
      toast.success("You've been invited 🎁", {
        description:
          info.trigger === "purchase"
            ? `Sign up free — you'll get ${info.friend_days} extra days of ${info.plan_name} with your first purchase.`
            : `Sign up free and confirm your email to get ${info.friend_days} days of ${info.plan_name}.`,
        duration: 8000,
      });
    });
  }, []);

  useEffect(() => {
    if (loading || !user) return;
    const code = saved();
    if (!code) return;
    if (!user.email_confirmed_at) return; // try again after they confirm
    claimReferral(code)
      .then((r) => {
        forget();
        toast.success(
          r.status === "rewarded"
            ? `🎁 ${r.friend_days} days of ${r.plan_name} added to your account!`
            : `Invite accepted — your ${r.friend_days} bonus days arrive with your first purchase.`,
        );
      })
      .catch((e: Error) => {
        forget();
        if (!/already used|own invite|new accounts/i.test(e.message)) toast.message(e.message);
      });
  }, [user, loading]);

  return null;
}
