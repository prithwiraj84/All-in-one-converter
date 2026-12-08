"use client";

import * as React from "react";
import { Bell, CheckCircle2, Download, FileText, GraduationCap, Loader2, Mail, RefreshCw, Receipt } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSubscription } from "@/hooks/use-subscription";
import {
  cancelAutoRenew,
  confirmStudent,
  downloadAuthed,
  getBilling,
  getInvoices,
  getPreferences,
  getStudent,
  getSubscription,
  saveBilling,
  setPreferences,
  startStudent,
  type BillingDetails,
  type InvoiceRow,
  type StudentStatus,
  type SubscriptionStatus,
} from "@/lib/account-api";
import { formatRupees } from "@/lib/plan-catalog";

const fmtDate = (s?: string | null) =>
  s ? new Date(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <span className="relative inline-flex shrink-0">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="h-6 w-11 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
    </span>
  );
}

/* ── Notifications ─────────────────────────────────────────────── */
function NotificationsCard() {
  const [emailOn, setEmailOn] = React.useState<boolean | null>(null);
  const [perm, setPerm] = React.useState<string>("unsupported");

  React.useEffect(() => {
    getPreferences().then((p) => setEmailOn(p.notify_email)).catch(() => setEmailOn(true));
    if ("Notification" in window) setPerm(Notification.permission);
  }, []);

  async function toggleEmail(v: boolean) {
    setEmailOn(v);
    try {
      await setPreferences(v);
      toast.success(v ? "We'll email you when long conversions finish." : "File-ready emails turned off.");
    } catch (e) {
      setEmailOn(!v);
      toast.error((e as Error).message);
    }
  }

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-primary" /> Notifications
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex cursor-pointer items-center justify-between gap-4">
          <span>
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <Mail className="h-4 w-4 text-muted-foreground" /> Email me when a long conversion is ready
            </span>
            <span className="block text-xs text-muted-foreground">Handy for big videos — leave the page and we&apos;ll let you know.</span>
          </span>
          <Toggle checked={Boolean(emailOn)} onChange={toggleEmail} disabled={emailOn === null} />
        </label>
        <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
          <span>
            <span className="block text-sm font-medium">Browser notifications</span>
            <span className="block text-xs text-muted-foreground">
              {perm === "granted"
                ? "On — you'll get a pop-up when a conversion finishes in another tab."
                : perm === "denied"
                  ? "Blocked in your browser settings."
                  : perm === "unsupported"
                    ? "Not supported by this browser."
                    : "Get a pop-up when a conversion finishes while you're in another tab."}
            </span>
          </span>
          {perm === "default" && (
            <Button
              variant="outline"
              size="sm"
              onClick={async () => setPerm(await Notification.requestPermission())}
            >
              Turn on
            </Button>
          )}
          {perm === "granted" && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
        </div>
      </CardContent>
    </Card>
  );
}

/* ── Auto-renew ────────────────────────────────────────────────── */
function AutoRenewCard() {
  const [sub, setSub] = React.useState<SubscriptionStatus | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    getSubscription().then(setSub).catch(() => setSub(null));
  }, []);

  if (!sub || !sub.available) return null;

  async function turnOff() {
    if (!window.confirm("Turn off auto-renew? You keep your plan until the end of the period you've paid for.")) return;
    setBusy(true);
    try {
      const r = await cancelAutoRenew();
      setSub({ ...sub!, auto_renew: false });
      toast.success(`Auto-renew is off. Your plan stays active until ${fmtDate(r.active_until)}.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 text-primary" /> Auto-renew
        </CardTitle>
        <Badge variant={sub.auto_renew ? "success" : "muted"}>{sub.auto_renew ? "On" : "Off"}</Badge>
      </CardHeader>
      <CardContent>
        {sub.auto_renew ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Your {sub.plan_name} plan renews automatically on <b className="text-foreground">{fmtDate(sub.renews_on)}</b>.
              You&apos;ll be notified before each charge.
            </p>
            <Button variant="outline" onClick={turnOff} disabled={busy} className="shrink-0">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Turn off auto-renew
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Your plan doesn&apos;t renew by itself. Next time you buy or renew, choose{" "}
            <b className="text-foreground">Renew automatically</b> to pay with UPI AutoPay or a card — cancel anytime here.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/* ── Billing details (for GST invoices) ────────────────────────── */
function BillingCard() {
  const [b, setB] = React.useState<BillingDetails>({ name: "", company: "", gstin: "", address: "", state: "" });
  const [states, setStates] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    getBilling()
      .then((r) => {
        setStates(r.states);
        setB((cur) => ({ ...cur, ...r.billing }));
      })
      .catch(() => undefined);
  }, []);

  const set = (k: keyof BillingDetails, v: string) => setB((cur) => ({ ...cur, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await saveBilling(b);
      setB(r.billing);
      toast.success("Billing details saved. They'll appear on your next invoice.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6" id="billing">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-primary" /> Billing details
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Printed on your invoices. Add your GSTIN to claim input tax credit — save it <b>before</b> you pay.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input aria-label="Name" placeholder="Name" value={b.name} onChange={(e) => set("name", e.target.value)} maxLength={80} />
            <Input aria-label="Company (optional)" placeholder="Company (optional)" value={b.company} onChange={(e) => set("company", e.target.value)} maxLength={120} />
            <Input
              aria-label="GSTIN (optional)"
              placeholder="GSTIN (optional)"
              value={b.gstin}
              onChange={(e) => set("gstin", e.target.value.toUpperCase().replace(/\s/g, ""))}
              maxLength={15}
              className="font-mono uppercase"
            />
            <Select aria-label="State" value={b.state} onChange={(e) => set("state", e.target.value)}>
              <option value="">State (for GST)</option>
              {Object.entries(states)
                .sort((x, y) => x[1].localeCompare(y[1]))
                .map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
            </Select>
          </div>
          <Textarea aria-label="Address" placeholder="Billing address (optional)" rows={2} value={b.address} onChange={(e) => set("address", e.target.value)} maxLength={300} />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save details
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/* ── Invoices ──────────────────────────────────────────────────── */
function InvoicesCard() {
  const [rows, setRows] = React.useState<InvoiceRow[] | null>(null);
  const [available, setAvailable] = React.useState(true);
  const [busy, setBusy] = React.useState<string | null>(null);

  React.useEffect(() => {
    getInvoices()
      .then((r) => {
        setRows(r.invoices);
        setAvailable(r.available);
      })
      .catch(() => setRows([]));
  }, []);

  if (!rows) return null;

  async function download(r: InvoiceRow) {
    setBusy(r.id);
    try {
      await downloadAuthed(`/api/me/invoices/${encodeURIComponent(r.id)}/pdf`, `${(r.invoice_number ?? r.id).replace(/\//g, "-")}.pdf`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-primary" /> Invoices
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Your invoices appear here after you buy a plan.</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{r.invoice_number ?? "Invoice being prepared"}</p>
                  <p className="text-xs text-muted-foreground">
                    {fmtDate(r.created_at)} · <span className="capitalize">{r.plan}</span> · {formatRupees(r.amount)}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => download(r)} disabled={!r.invoice_number || busy === r.id}>
                  {busy === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} PDF
                </Button>
              </li>
            ))}
          </ul>
        )}
        {!available && rows.length > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">Invoices will be available shortly — we&apos;re setting them up.</p>
        )}
      </CardContent>
    </Card>
  );
}

/* ── Student plan ──────────────────────────────────────────────── */
const REVERIFY_DAYS = 30; // offer "Verify again" this close to the end

function StudentCard() {
  const [st, setSt] = React.useState<StudentStatus | null>(null);
  const [email, setEmail] = React.useState("");
  const [code, setCode] = React.useState("");
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [renewing, setRenewing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    getStudent().then(setSt).catch(() => setSt(null));
  }, []);

  if (!st || !st.enabled) return null;
  const planName = st.free_plan_name;
  const daysLeft = st.until ? Math.ceil((new Date(st.until).getTime() - Date.now()) / 86_400_000) : 0;
  const canRenew = st.verified && daysLeft <= REVERIFY_DAYS;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await startStudent(email);
      setSentTo(r.sent_to);
      toast.success(`Code sent to ${r.sent_to}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const next = await confirmStudent(code);
      setSt(next);
      setSentTo(null);
      setRenewing(false);
      setCode("");
      if (next.free_plan_name) {
        toast.success(`You're verified 🎓 — ${next.free_plan_name} is free until ${fmtDate(next.until)}.`);
        // Refresh so the plan shows everywhere (sidebar, limits, Plan & Usage).
        window.setTimeout(() => window.location.reload(), 1500);
      } else {
        toast.success("You're verified 🎓 — the student discount applies at checkout.");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-6">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-primary" /> {planName ? `Free ${planName} for students` : "Student discount"}
        </CardTitle>
        {st.verified && <Badge variant="success">Verified</Badge>}
      </CardHeader>
      <CardContent>
        {st.verified && !renewing && !sentTo ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Verified with <b className="text-foreground">{st.email}</b> until {fmtDate(st.until)}.{" "}
              {planName ? (
                <>
                  You have <b className="text-foreground">{planName} free</b> until then. When it ends you return to Free
                  (plus any days you paid for) — verify again to keep it.
                </>
              ) : (
                <>Your student discount is applied automatically at checkout.</>
              )}
            </p>
            {canRenew && (
              <Button type="button" variant="outline" size="sm" onClick={() => { setEmail(st.email ?? ""); setRenewing(true); }}>
                Verify again{daysLeft > 0 ? ` — ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"}` : ""}
              </Button>
            )}
          </div>
        ) : sentTo ? (
          <form onSubmit={verify} className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Enter the 6-digit code we emailed to <b className="text-foreground">{sentTo}</b>.
            </p>
            <div className="flex gap-2">
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                placeholder="123456"
                className="max-w-[10rem] font-mono tracking-[0.3em]"
                aria-label="Verification code"
              />
              <Button type="submit" disabled={busy || code.length !== 6}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Verify
              </Button>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setSentTo(null)}>
              Use a different email
            </button>
          </form>
        ) : (
          <form onSubmit={send} className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {renewing
                ? `Still studying? Verify again and it lasts ${st.valid_months} months from today.`
                : planName
                  ? `Studying? Verify your college or university email (for example one ending in .ac.in or .edu) and get ${planName} free for ${st.valid_months} months. Verify again before it ends to keep it.`
                  : `Studying? Verify your college or university email (for example one ending in .ac.in or .edu) to get the student price. Verification lasts ${st.valid_months} months.`}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.ac.in" aria-label="Student email" />
              <Button type="submit" disabled={busy} className="shrink-0">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Send code
              </Button>
              {renewing && (
                <Button type="button" variant="ghost" className="shrink-0" onClick={() => { setRenewing(false); setError(null); }}>
                  Cancel
                </Button>
              )}
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
          </form>
        )}
      </CardContent>
    </Card>
  );
}

/** Extra Settings cards (client side): notifications, auto-renew, billing
 *  details, invoices and the student discount. */
export function AccountCards() {
  const { features, loggedIn } = useSubscription();
  if (!loggedIn) return null;
  return (
    <>
      <NotificationsCard />
      {features.auto_renew && <AutoRenewCard />}
      <BillingCard />
      <InvoicesCard />
      {features.students && <StudentCard />}
    </>
  );
}
