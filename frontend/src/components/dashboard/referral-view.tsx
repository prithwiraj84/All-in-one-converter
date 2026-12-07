"use client";

import * as React from "react";
import { Check, Copy, Gift, Loader2, MessageCircle, Share2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getReferral, type ReferralSummary } from "@/lib/account-api";

/** "Refer & earn": the user's invite link, how it works and what they've earned. */
export function ReferralView() {
  const [r, setR] = React.useState<ReferralSummary | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    getReferral().then(setR).catch((e) => setError((e as Error).message));
  }, []);

  if (error) return <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!r) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading…
      </div>
    );
  }
  if (!r.enabled) {
    return <p className="rounded-xl border border-dashed border-border p-8 text-center text-muted-foreground">The referral program isn&apos;t running right now.</p>;
  }

  const message = `I use this for converting and compressing files — sign up with my link and get ${r.friend_days} days of ${r.plan_name} free: ${r.link}`;

  async function copy() {
    await navigator.clipboard.writeText(r!.link);
    setCopied(true);
    toast.success("Invite link copied");
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Join me", text: message, url: r!.link });
      } catch {
        /* closed */
      }
    } else {
      void copy();
    }
  }

  const steps = [
    { icon: Share2, title: "Share your link", text: "Send it to friends on WhatsApp, email or anywhere." },
    {
      icon: UserPlus,
      title: r.trigger === "purchase" ? "They buy a plan" : "They sign up",
      text:
        r.trigger === "purchase"
          ? "When a friend makes their first purchase, the reward unlocks."
          : "Your friend creates a free account and confirms their email.",
    },
    { icon: Gift, title: "You both get rewarded", text: `They get ${r.friend_days} days and you get ${r.referrer_days} days of ${r.plan_name}.` },
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight">Refer &amp; earn</h1>
        <p className="mt-1 text-muted-foreground">
          Invite friends and you both get free days of {r.plan_name}.
        </p>
      </div>

      <Card className="overflow-hidden">
        <div className="bg-brand-gradient p-6 text-white">
          <p className="text-sm font-medium text-white/80">Your invite link</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <Input readOnly value={r.link} onFocus={(e) => e.currentTarget.select()} className="border-white/30 bg-white/95 font-medium text-slate-900" aria-label="Your invite link" />
            <Button variant="secondary" onClick={copy} className="shrink-0">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button asChild size="sm" className="bg-[#25D366] text-white hover:bg-[#1ebe5a]">
              <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="h-4 w-4" /> Share on WhatsApp
              </a>
            </Button>
            <Button size="sm" variant="outline" className="border-white/40 bg-white/10 text-white hover:bg-white/20" onClick={share}>
              <Share2 className="h-4 w-4" /> More ways to share
            </Button>
          </div>
        </div>
        <CardContent className="grid grid-cols-3 divide-x divide-border p-0">
          {[
            { label: "Friends invited", value: r.invited, icon: Users },
            { label: "Rewards earned", value: r.rewarded, icon: Gift },
            { label: "Free days earned", value: r.days_earned, icon: Check },
          ].map((s) => (
            <div key={s.label} className="p-4 text-center">
              <p className="font-display text-2xl font-bold">{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        {steps.map((s, i) => (
          <Card key={s.title}>
            <CardContent className="space-y-2 p-5">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary">
                <s.icon className="h-5 w-5" />
              </span>
              <p className="text-sm font-semibold">
                {i + 1}. {s.title}
              </p>
              <p className="text-sm text-muted-foreground">{s.text}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Rewards are added to your current paid plan, or give you {r.plan_name} if you&apos;re on Free. Invite links work for new
        accounts only; self-referrals and fake accounts don&apos;t count. See the Terms for details.
      </p>
    </div>
  );
}
