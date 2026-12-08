"use client";

import * as React from "react";
import { Download, GraduationCap, Loader2, MessageSquareWarning, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  adminApi,
  adminDownload,
  type BillingSettings,
  type ReferralSettings,
  type StudentSettings,
} from "@/lib/admin-api";
import { getTool } from "@/lib/tools-registry";
import { money, percent } from "./charts";
import { Card, EmptyRow, ErrorNote, Field, Pill, TableShell, THead, fmtDate, fmtDateTime, useAdminData, useConfirm } from "./shared";

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

function SaveBar({ busy, error, label = "Save settings" }: { busy: boolean; error: string | null; label?: string }) {
  return (
    <div className="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-red-600">{error}</p>
      <Button type="submit" disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />} {label}
      </Button>
    </div>
  );
}

/* ── Invoices & GST ─────────────────────────────────────────────── */
export function InvoicesSection({ refreshKey }: { refreshKey: number }) {
  const settings = useAdminData(() => adminApi.billingSettings(), [refreshKey]);
  const list = useAdminData(() => adminApi.invoices(), [refreshKey]);
  const [f, setF] = React.useState<BillingSettings | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [dl, setDl] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (settings.data) setF(settings.data.settings);
  }, [settings.data]);
  const set = <K extends keyof BillingSettings>(k: K, v: BillingSettings[K]) => setF((s) => (s ? { ...s, [k]: v } : s));
  const states = settings.data?.states ?? {};

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      const r = await adminApi.saveBillingSettings(f);
      setF(r.settings);
      toast.success("Invoice details saved.");
      list.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function download(paymentId: string, number: string) {
    setDl(paymentId);
    try {
      await adminDownload(`/invoices/${encodeURIComponent(paymentId)}/pdf`, `${number.replace(/\//g, "-")}.pdf`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDl(null);
    }
  }

  return (
    <div className="space-y-5">
      <ErrorNote error={settings.error ?? list.error} />
      {f && (
        <Card title="Your business details (printed on every invoice)">
          <form onSubmit={save} className="space-y-4">
            <p className="text-sm text-slate-600">
              Invoices are issued automatically for every payment, numbered per financial year (April–March). With a GSTIN,
              they&apos;re <b>tax invoices</b>: the price stays the same and GST is shown inside it — CGST + SGST for buyers in
              your state, IGST for others. Without a GSTIN, a plain invoice is issued.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Legal / business name" htmlFor="b-name">
                <Input id="b-name" value={f.legal_name} onChange={(e) => set("legal_name", e.target.value)} maxLength={120} required />
              </Field>
              <Field label="State" htmlFor="b-state">
                <Select id="b-state" value={f.state} onChange={(e) => set("state", e.target.value)}>
                  <option value="">Choose…</option>
                  {Object.entries(states)
                    .sort((a, b) => a[1].localeCompare(b[1]))
                    .map(([code, name]) => (
                      <option key={code} value={code}>
                        {name}
                      </option>
                    ))}
                </Select>
              </Field>
              <div className="sm:col-span-2">
                <Field label="Address" htmlFor="b-addr">
                  <Textarea id="b-addr" rows={2} value={f.address} onChange={(e) => set("address", e.target.value)} maxLength={300} required />
                </Field>
              </div>
              <Field label="GSTIN (if registered)" htmlFor="b-gstin" hint="Leave empty if you aren't GST-registered.">
                <Input id="b-gstin" value={f.gstin} onChange={(e) => set("gstin", e.target.value.toUpperCase().replace(/\s/g, ""))} maxLength={15} className="font-mono uppercase" />
              </Field>
              <Field label="SAC code" htmlFor="b-sac" hint="Needed with a GSTIN — ask your CA which code fits your service.">
                <Input id="b-sac" value={f.sac} onChange={(e) => set("sac", e.target.value.replace(/\D/g, ""))} maxLength={8} className="font-mono" />
              </Field>
              <Field label="GST rate (%)" htmlFor="b-rate">
                <Input id="b-rate" type="number" min={0} max={28} step="0.01" value={f.gst_rate} onChange={(e) => set("gst_rate", Number(e.target.value))} />
              </Field>
              <Field label="PAN (optional)" htmlFor="b-pan">
                <Input id="b-pan" value={f.pan} onChange={(e) => set("pan", e.target.value.toUpperCase())} maxLength={10} className="font-mono uppercase" />
              </Field>
              <Field label="Invoice number prefix" htmlFor="b-prefix" hint={`Example: ${f.invoice_prefix || "INV"}/2026-27/0001`}>
                <Input id="b-prefix" value={f.invoice_prefix} onChange={(e) => set("invoice_prefix", e.target.value.toUpperCase())} maxLength={12} className="font-mono uppercase" />
              </Field>
              <Field label="Billing email (optional)" htmlFor="b-email">
                <Input id="b-email" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
              </Field>
              <Field label="Phone (optional)" htmlFor="b-phone">
                <Input id="b-phone" value={f.phone} onChange={(e) => set("phone", e.target.value)} maxLength={20} />
              </Field>
            </div>
            <SaveBar busy={busy} error={error} />
          </form>
        </Card>
      )}

      <Card title="Issued invoices">
        {!list.data?.ready && list.data && (
          <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            Fill in your business details above — until then, no invoices are issued.
          </p>
        )}
        <TableShell minWidth={720}>
          <THead cols={["Invoice", "Customer", "Date", { label: "Taxable", right: true }, { label: "GST", right: true }, { label: "Total", right: true }, ""]} />
          <tbody className="divide-y divide-slate-100">
            {(list.data?.invoices ?? []).map((i) => (
              <tr key={i.number} className="hover:bg-slate-50">
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold">{i.number}</td>
                <td className="max-w-[14rem] truncate px-4 py-3 text-slate-600">{i.buyer.company || i.buyer.name || i.buyer.email || "—"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDate(i.issued_at)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">{money(i.taxable)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right text-slate-500">{money(i.cgst + i.sgst + i.igst)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{money(i.amount)}</td>
                <td className="px-4 py-3 text-right">
                  <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => download(i.payment_id, i.number)} disabled={dl === i.payment_id} aria-label={`Download ${i.number}`}>
                    {dl === i.payment_id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  </Button>
                </td>
              </tr>
            ))}
            {(list.data?.invoices ?? []).length === 0 && (
              <EmptyRow cols={7} loading={list.loading && !list.data}>
                No invoices yet — they&apos;re issued with each new payment.
              </EmptyRow>
            )}
          </tbody>
        </TableShell>
      </Card>
    </div>
  );
}

/* ── Referrals ──────────────────────────────────────────────────── */
export function ReferralsSection({ refreshKey }: { refreshKey: number }) {
  const { data, error, loading, reload } = useAdminData(() => adminApi.referrals(), [refreshKey]);
  const [f, setF] = React.useState<ReferralSettings | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  React.useEffect(() => {
    if (data) setF(data.settings);
  }, [data]);
  const set = <K extends keyof ReferralSettings>(k: K, v: ReferralSettings[K]) => setF((s) => (s ? { ...s, [k]: v } : s));
  const rows = data?.referrals ?? [];
  const rewarded = rows.filter((r) => r.status === "rewarded");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f) return;
    setBusy(true);
    setSaveError(null);
    try {
      setF((await adminApi.saveReferralSettings(f)).settings);
      toast.success(f.enabled ? "Referral program is on." : "Referral settings saved.");
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[
          ["Invites used", rows.length],
          ["Rewarded", rewarded.length],
          ["Waiting for purchase", rows.filter((r) => r.status === "pending").length],
          ["Free days given", rewarded.reduce((s, r) => s + r.friend_days + r.referrer_days, 0)],
        ].map(([label, value]) => (
          <div key={label as string} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-1 font-display text-2xl font-bold">{(value as number).toLocaleString()}</p>
          </div>
        ))}
      </div>

      {f && (
        <Card title="Program settings">
          <form onSubmit={save} className="space-y-4">
            <Toggle
              checked={f.enabled}
              onChange={(v) => set("enabled", v)}
              label="Run the referral program"
              hint="Adds “Refer & earn” to every user's dashboard with their personal invite link."
            />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Reward plan" htmlFor="r-plan">
                <Select id="r-plan" value={f.reward_plan} onChange={(e) => set("reward_plan", e.target.value)}>
                  {(data?.plans ?? []).map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Days for the new friend" htmlFor="r-friend">
                <Input id="r-friend" type="number" min={0} max={365} value={f.friend_days} onChange={(e) => set("friend_days", Number(e.target.value))} />
              </Field>
              <Field label="Days for the inviter" htmlFor="r-ref">
                <Input id="r-ref" type="number" min={0} max={365} value={f.referrer_days} onChange={(e) => set("referrer_days", Number(e.target.value))} />
              </Field>
              <Field label="Reward when the friend…" htmlFor="r-trigger">
                <Select id="r-trigger" value={f.trigger} onChange={(e) => set("trigger", e.target.value as ReferralSettings["trigger"])}>
                  <option value="signup">signs up and confirms their email</option>
                  <option value="purchase">makes their first purchase</option>
                </Select>
              </Field>
              <Field label="Max inviter rewards per 30 days" htmlFor="r-cap" hint="Stops abuse. Friends still get their reward.">
                <Input id="r-cap" type="number" min={0} max={1000} value={f.monthly_cap} onChange={(e) => set("monthly_cap", Number(e.target.value))} />
              </Field>
              <Field label="Invite links work for accounts younger than (hours)" htmlFor="r-age">
                <Input id="r-age" type="number" min={1} max={720} value={f.max_account_age_hours} onChange={(e) => set("max_account_age_hours", Number(e.target.value))} />
              </Field>
            </div>
            <p className="text-xs text-slate-500">
              Rewards extend someone&apos;s current paid plan, or give the reward plan to people on Free — never a downgrade.
              Self-referrals and repeat claims are blocked automatically.
            </p>
            <SaveBar busy={busy} error={saveError} />
          </form>
        </Card>
      )}

      <Card title="Referrals">
        <TableShell minWidth={760}>
          <THead cols={["Inviter", "New user", "Status", "Reward", "When", ""]} />
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="max-w-[12rem] truncate px-4 py-3">{r.referrer_email ?? "Deleted account"}</td>
                <td className="max-w-[12rem] truncate px-4 py-3">{r.referred_email ?? "—"}</td>
                <td className="px-4 py-3">
                  <Pill tone={r.status === "rewarded" ? "green" : r.status === "pending" ? "amber" : "red"}>{r.status}</Pill>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {r.status === "rewarded" ? `${r.friend_days}d friend · ${r.referrer_days}d inviter` : "—"}
                  {r.reason && <span className="block text-slate-400">{r.reason}</span>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDateTime(r.created_at)}</td>
                <td className="px-4 py-3 text-right">
                  {r.status === "pending" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 text-red-600 hover:bg-red-50"
                      onClick={() =>
                        confirm({
                          title: "Reject this referral?",
                          description: "Neither person will get the reward for it.",
                          confirmLabel: "Reject",
                          destructive: true,
                          action: async () => {
                            await adminApi.rejectReferral(r.id);
                            toast.success("Referral rejected.");
                            reload();
                          },
                        })
                      }
                    >
                      Reject
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <EmptyRow cols={6} loading={loading && !data}>
                No referrals yet.
              </EmptyRow>
            )}
          </tbody>
        </TableShell>
      </Card>
      {dialog}
    </div>
  );
}

/* ── Students ───────────────────────────────────────────────────── */
export function StudentsSection({ refreshKey }: { refreshKey: number }) {
  const { data, error, loading, reload } = useAdminData(() => adminApi.students(), [refreshKey]);
  const [f, setF] = React.useState<StudentSettings | null>(null);
  const [domains, setDomains] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  React.useEffect(() => {
    if (data) {
      setF(data.settings);
      setDomains(data.settings.domains.join("\n"));
    }
  }, [data]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f) return;
    setBusy(true);
    setSaveError(null);
    try {
      const r = await adminApi.saveStudentSettings({ ...f, domains: domains.split(/[\s,]+/).filter(Boolean) });
      setF(r.settings);
      setDomains(r.settings.domains.join("\n"));
      toast.success("Student settings saved.");
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const students = data?.students ?? [];
  const now = Date.now();
  return (
    <div className="space-y-5">
      <ErrorNote error={error} />
      {f && (
        <Card title="Student verification">
          <form onSubmit={save} className="space-y-4">
            <Toggle
              checked={f.enabled}
              onChange={(v) => setF({ ...f, enabled: v })}
              label="Let students verify their school email"
              hint="Adds a student card to every user's Settings."
            />
            <div className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900">
              <p className="flex items-center gap-1.5 font-semibold">
                <GraduationCap className="h-4 w-4" /> How it works
              </p>
              <p className="mt-1">
                Students enter their college email. We check it ends with an academic domain below, that the domain receives
                mail, and send a 6-digit code to prove they use that inbox. One student email unlocks one account. Verified
                students get the <b>free plan</b> below until their verification ends — then they return to Free unless they
                verify again (we email them a few days before). Paid days are never lost. You can also offer a discount in{" "}
                <b>Sales → Coupons</b> with <b>Verified students only</b> on.
              </p>
              <p className="mt-1 text-xs text-sky-800">
                This proves an active school mailbox, not current enrolment — that&apos;s why verification expires and you can
                revoke it (which also ends their free plan).
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
              <Field label="Accepted email endings (one per line)" htmlFor="s-domains" hint="“.ac.in” matches every college on .ac.in; add a full domain (e.g. christuniversity.in) for colleges with other addresses.">
                <Textarea id="s-domains" rows={6} value={domains} onChange={(e) => setDomains(e.target.value)} className="font-mono text-xs" />
              </Field>
              <div className="space-y-3">
                <Field label="Free plan for verified students" htmlFor="s-plan">
                  <Select id="s-plan" value={f.free_plan} onChange={(e) => setF({ ...f, free_plan: e.target.value })}>
                    <option value="">None — coupons only</option>
                    {(data?.plans ?? []).map((p) => (
                      <option key={p.key} value={p.key}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Verification lasts (months)" htmlFor="s-months" hint="Also how long the free plan lasts.">
                  <Input id="s-months" type="number" min={1} max={48} value={f.valid_months} onChange={(e) => setF({ ...f, valid_months: Number(e.target.value) })} />
                </Field>
              </div>
            </div>
            <SaveBar busy={busy} error={saveError} />
          </form>
        </Card>
      )}
      <Card title={`Verified students (${students.length})`}>
        <TableShell minWidth={680}>
          <THead cols={["Account", "Student email", "Valid until", "Plan", ""]} />
          <tbody className="divide-y divide-slate-100">
            {students.map((s) => {
              const valid = s.student_until && new Date(s.student_until).getTime() > now;
              return (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="max-w-[12rem] truncate px-4 py-3">{s.email}</td>
                  <td className="max-w-[14rem] truncate px-4 py-3 text-slate-600">{s.student_email}</td>
                  <td className="whitespace-nowrap px-4 py-3">{valid ? fmtDate(s.student_until) : <Pill tone="red">expired</Pill>}</td>
                  <td className="px-4 py-3 capitalize">{s.plan}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-red-600 hover:bg-red-50"
                      aria-label={`Revoke ${s.email}`}
                      onClick={() =>
                        confirm({
                          title: `Revoke student status for ${s.email}?`,
                          description:
                            "Their free student plan ends now (any days they paid for stay) and student coupons stop working. They can verify again.",
                          confirmLabel: "Revoke",
                          destructive: true,
                          action: async () => {
                            await adminApi.revokeStudent(s.id);
                            toast.success("Student status revoked.");
                            reload();
                          },
                        })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              );
            })}
            {students.length === 0 && (
              <EmptyRow cols={5} loading={loading && !data}>
                No verified students yet.
              </EmptyRow>
            )}
          </tbody>
        </TableShell>
      </Card>
      {dialog}
    </div>
  );
}

/* ── Tool feedback ─────────────────────────────────────────────── */
const REASON_LABEL: Record<string, string> = {
  wrong_output: "Wrong result",
  quality: "Poor quality",
  too_slow: "Too slow",
  error: "It failed",
  other: "Other",
};

export function FeedbackSection({ refreshKey }: { refreshKey: number }) {
  const [days, setDays] = React.useState(30);
  const { data, error, loading } = useAdminData(() => adminApi.feedback(days), [days, refreshKey]);
  const tools = data?.tools ?? [];
  const up = tools.reduce((s, t) => s + t.up, 0);
  const down = tools.reduce((s, t) => s + t.down, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">Tools are sorted worst-rated first, so problems show up at the top.</p>
        <Select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-10 w-40">
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </Select>
      </div>
      <ErrorNote error={error} />
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-500">Ratings</p>
          <p className="mt-1 font-display text-2xl font-bold">{(up + down).toLocaleString()}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-sm text-slate-500">
            <ThumbsUp className="h-4 w-4 text-emerald-500" /> Happy
          </p>
          <p className="mt-1 font-display text-2xl font-bold">{up + down ? percent(up / (up + down), 0) : "—"}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-sm text-slate-500">
            <ThumbsDown className="h-4 w-4 text-red-500" /> Unhappy
          </p>
          <p className="mt-1 font-display text-2xl font-bold">{down.toLocaleString()}</p>
        </div>
      </div>

      <Card title="By tool">
        <TableShell minWidth={640}>
          <THead cols={["Tool", "Satisfaction", { label: "👍", right: true }, { label: "👎", right: true }, "Main complaint"]} />
          <tbody className="divide-y divide-slate-100">
            {tools.map((t) => {
              const top = Object.entries(t.reasons).sort((a, b) => b[1] - a[1])[0];
              const pct = t.satisfaction;
              return (
                <tr key={t.tool} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium">{getTool(t.tool)?.title ?? t.tool}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-28 overflow-hidden rounded-full bg-red-100">
                        <div className={cn("h-full rounded-full", pct >= 0.8 ? "bg-emerald-500" : pct >= 0.5 ? "bg-amber-500" : "bg-red-500")} style={{ width: `${pct * 100}%` }} />
                      </div>
                      <span className="text-xs font-semibold">{percent(pct, 0)}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">{t.up}</td>
                  <td className="px-4 py-3 text-right">{t.down}</td>
                  <td className="px-4 py-3 text-slate-600">{top ? `${REASON_LABEL[top[0]] ?? top[0]} (${top[1]})` : "—"}</td>
                </tr>
              );
            })}
            {tools.length === 0 && (
              <EmptyRow cols={5} loading={loading && !data}>
                No ratings in this period yet.
              </EmptyRow>
            )}
          </tbody>
        </TableShell>
      </Card>

      <Card title="Recent comments">
        <ul className="divide-y divide-slate-100">
          {(data?.comments ?? []).slice(0, 30).map((c, i) => (
            <li key={i} className="flex gap-3 py-3">
              <MessageSquareWarning className={cn("mt-0.5 h-4 w-4 shrink-0", c.rating > 0 ? "text-emerald-500" : "text-red-500")} />
              <div className="min-w-0">
                <p className="text-sm text-slate-800">{c.comment}</p>
                <p className="text-xs text-slate-400">
                  {getTool(c.tool)?.title ?? c.tool} · {REASON_LABEL[c.reason] ?? "—"} · {c.user_email ?? "anonymous"} · {fmtDateTime(c.created_at)}
                </p>
              </div>
            </li>
          ))}
          {(data?.comments ?? []).length === 0 && <li className="py-8 text-center text-sm text-slate-400">No comments yet.</li>}
        </ul>
      </Card>
    </div>
  );
}
