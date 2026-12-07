"use client";

import * as React from "react";
import { Copy, History, Loader2, Pause, Pencil, Play, Plus, Shuffle, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatPrice } from "@/lib/payments";
import { couponLink } from "@/lib/coupon-link";
import { adminApi, type CouponInput, type CouponRow, type CouponStatus, type RedemptionRow } from "@/lib/admin-api";
import {
  EmptyRow,
  ErrorNote,
  Field,
  Pill,
  SearchInput,
  TableShell,
  THead,
  fmtDate,
  fmtDateTime,
  useAdminData,
  useConfirm,
} from "./shared";

/* ── helpers ────────────────────────────────────────────────── */
const STATUS: Record<CouponStatus, { label: string; tone: "green" | "blue" | "slate" | "red" | "amber" }> = {
  active: { label: "Active", tone: "green" },
  scheduled: { label: "Scheduled", tone: "blue" },
  paused: { label: "Paused", tone: "slate" },
  expired: { label: "Expired", tone: "red" },
  used_up: { label: "Used up", tone: "amber" },
};

function couponLabel(c: Pick<CouponInput, "discount_type" | "discount_value">): string {
  return c.discount_type === "percent" ? `${c.discount_value}% off` : `${formatPrice(c.discount_value)} off`;
}

/** Same rules as the server: whole rupees, capped, free or at least ₹1. */
function priceAfter(c: Pick<CouponInput, "discount_type" | "discount_value" | "max_discount">, amount: number): number {
  let off = c.discount_type === "percent" ? (amount * c.discount_value) / 100 : c.discount_value;
  if (c.discount_type === "percent" && c.max_discount) off = Math.min(off, c.max_discount);
  off = Math.min(Math.round(off / 100) * 100, amount);
  const left = amount - off;
  return left <= 0 ? 0 : Math.max(left, 100);
}

function randomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I mix-ups
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

/* ── form state (strings, so fields can be left blank) ──────── */
interface FormState {
  code: string;
  description: string;
  discount_type: "percent" | "fixed";
  value: string; // percent, or rupees for fixed
  max_discount: string; // rupees
  plans: string[];
  starts_at: string;
  expires_at: string;
  max_redemptions: string;
  max_per_user: string;
  first_purchase_only: boolean;
  emails: string;
  auto_apply: boolean;
  active: boolean;
  students_only: boolean;
}

const EMPTY: FormState = {
  code: "",
  description: "",
  discount_type: "percent",
  value: "20",
  max_discount: "",
  plans: [],
  starts_at: "",
  expires_at: "",
  max_redemptions: "",
  max_per_user: "1",
  first_purchase_only: false,
  emails: "",
  auto_apply: false,
  active: true,
  students_only: false,
};

function fromRow(c: CouponRow): FormState {
  return {
    code: c.code,
    description: c.description ?? "",
    discount_type: c.discount_type,
    value: c.discount_type === "percent" ? String(c.discount_value) : String(c.discount_value / 100),
    max_discount: c.max_discount ? String(c.max_discount / 100) : "",
    plans: [...c.plans],
    starts_at: toLocalInput(c.starts_at),
    expires_at: toLocalInput(c.expires_at),
    max_redemptions: c.max_redemptions ? String(c.max_redemptions) : "",
    max_per_user: c.max_per_user ? String(c.max_per_user) : "",
    first_purchase_only: c.first_purchase_only,
    emails: (c.allowed_emails ?? []).join("\n"),
    auto_apply: c.auto_apply,
    active: c.active,
    students_only: Boolean(c.students_only),
  };
}

const rupees = (v: string) => Math.round(parseFloat(v) * 100);
const intOrNull = (v: string) => (v.trim() ? Math.round(Number(v)) : null);

function toInput(f: FormState): CouponInput {
  return {
    code: f.code.trim().toUpperCase(),
    description: f.description.trim(),
    discount_type: f.discount_type,
    discount_value: f.discount_type === "percent" ? Math.round(Number(f.value)) : rupees(f.value),
    max_discount: f.discount_type === "percent" && f.max_discount.trim() ? rupees(f.max_discount) : null,
    plans: f.plans,
    starts_at: fromLocalInput(f.starts_at),
    expires_at: fromLocalInput(f.expires_at),
    max_redemptions: intOrNull(f.max_redemptions),
    max_per_user: intOrNull(f.max_per_user),
    first_purchase_only: f.first_purchase_only,
    allowed_emails: f.emails
      .split(/[\s,;]+/)
      .map((e) => e.trim())
      .filter(Boolean),
    auto_apply: f.auto_apply,
    active: f.active,
    students_only: f.students_only,
  };
}

/** Quick checks so the admin sees mistakes before saving (the server re-checks). */
function problems(f: FormState): string | null {
  if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/i.test(f.code.trim())) return "Code: use 3–32 letters, numbers, - or _.";
  const v = Number(f.value);
  if (!f.value.trim() || !Number.isFinite(v) || v <= 0) return "Enter the discount.";
  if (f.discount_type === "percent" && (v > 100 || !Number.isInteger(v))) return "Percentage must be a whole number from 1 to 100.";
  if (f.discount_type === "fixed" && v < 1) return "A fixed discount must be at least ₹1.";
  if (!f.plans.length) return "Pick at least one plan.";
  if (f.starts_at && f.expires_at && new Date(f.expires_at) <= new Date(f.starts_at)) return "The end date must be after the start date.";
  for (const n of [f.max_redemptions, f.max_per_user]) {
    if (n.trim() && (!Number.isInteger(Number(n)) || Number(n) < 1)) return "Limits must be whole numbers (1 or more), or blank for no limit.";
  }
  return null;
}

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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-b border-slate-100 pb-5 last:border-0 last:pb-0">
      <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
      {children}
    </section>
  );
}

/* ── create / edit dialog ───────────────────────────────────── */
function CouponDialog({
  open,
  editing,
  prices,
  names,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  editing: CouponRow | null;
  prices: Record<string, number>;
  names: Record<string, string>;
  onOpenChange: (o: boolean) => void;
  onSaved: () => void;
}) {
  const [f, setF] = React.useState<FormState>(EMPTY);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));

  React.useEffect(() => {
    if (open) {
      setF(editing ? fromRow(editing) : { ...EMPTY, code: randomCode(), plans: Object.keys(prices) });
      setError(null);
    }
  }, [open, editing]);

  const issue = problems(f);
  const preview = issue ? null : toInput(f);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (issue) {
      setError(issue);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = toInput(f);
      if (editing) await adminApi.updateCoupon(editing.id, body);
      else await adminApi.createCoupon(body);
      toast.success(editing ? `Coupon ${body.code} updated.` : `Coupon ${body.code} created.`);
      onOpenChange(false);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent wide>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit coupon ${editing.code}` : "Create a coupon"}</DialogTitle>
            <DialogDescription>Customers enter the code at checkout, or open your share link.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5">
            <Section title="Code">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Coupon code" htmlFor="c-code" hint="What customers type. Letters, numbers, - and _.">
                  <div className="flex gap-2">
                    <Input
                      id="c-code"
                      value={f.code}
                      onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s/g, ""))}
                      maxLength={32}
                      className="font-mono uppercase"
                      required
                    />
                    <Button type="button" variant="outline" onClick={() => set("code", randomCode())} title="Make a random code" aria-label="Make a random code">
                      <Shuffle className="h-4 w-4" />
                    </Button>
                  </div>
                </Field>
                <Field label="Note (only admins see this)" htmlFor="c-desc" hint="e.g. Diwali sale, YouTube partner, refund goodwill">
                  <Input id="c-desc" value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={200} />
                </Field>
              </div>
            </Section>

            <Section title="Discount">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1" role="radiogroup" aria-label="Discount type">
                {(
                  [
                    ["percent", "Percentage (%)"],
                    ["fixed", "Fixed amount (₹)"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={f.discount_type === key}
                    onClick={() => set("discount_type", key)}
                    className={cn(
                      "min-h-9 rounded-md px-3 text-sm font-medium transition-colors",
                      f.discount_type === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={f.discount_type === "percent" ? "Percent off" : "Amount off (₹)"} htmlFor="c-value">
                  <Input
                    id="c-value"
                    type="number"
                    inputMode="decimal"
                    min={1}
                    step={1}
                    value={f.value}
                    onChange={(e) => set("value", e.target.value)}
                    required
                  />
                </Field>
                {f.discount_type === "percent" && (
                  <Field label="Maximum discount (₹, optional)" htmlFor="c-cap" hint="Caps big orders, e.g. 50% off up to ₹100.">
                    <Input id="c-cap" type="number" inputMode="decimal" min={1} value={f.max_discount} onChange={(e) => set("max_discount", e.target.value)} placeholder="No cap" />
                  </Field>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Prices are rounded to whole rupees. A coupon that covers the full price makes the plan free (no payment
                needed); otherwise customers pay at least ₹1.
              </p>
            </Section>

            <Section title="Plans">
              <div className="flex flex-wrap gap-4">
                {Object.keys(prices).map((p) => (
                  <label key={p} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
                    <input
                      type="checkbox"
                      checked={f.plans.includes(p)}
                      onChange={(e) => set("plans", e.target.checked ? [...f.plans, p] : f.plans.filter((x) => x !== p))}
                      className="h-4 w-4 accent-[hsl(var(--primary))]"
                    />
                    {names[p] ?? p}
                    {prices[p] ? <span className="font-normal text-slate-400">({formatPrice(prices[p])})</span> : null}
                  </label>
                ))}
              </div>
              {preview && (
                <div className="flex flex-wrap gap-2">
                  {preview.plans.map((p) => (
                    <span key={p} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-sm text-emerald-800">
                      {names[p] ?? p}: <span className="text-emerald-600 line-through">{formatPrice(prices[p] ?? 0)}</span>{" "}
                      →{" "}
                      <b>{priceAfter(preview, prices[p] ?? 0) === 0 ? "Free" : formatPrice(priceAfter(preview, prices[p] ?? 0))}</b>
                    </span>
                  ))}
                </div>
              )}
            </Section>

            <Section title="When it works">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Starts (optional)" htmlFor="c-start" hint="Blank = works right away.">
                  <Input id="c-start" type="datetime-local" value={f.starts_at} onChange={(e) => set("starts_at", e.target.value)} />
                </Field>
                <Field label="Ends (optional)" htmlFor="c-end" hint="Blank = never expires. Times are in your time zone.">
                  <Input id="c-end" type="datetime-local" value={f.expires_at} onChange={(e) => set("expires_at", e.target.value)} />
                </Field>
              </div>
            </Section>

            <Section title="Limits">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Total uses (optional)" htmlFor="c-max" hint="e.g. first 100 customers. Blank = unlimited.">
                  <Input id="c-max" type="number" inputMode="numeric" min={1} value={f.max_redemptions} onChange={(e) => set("max_redemptions", e.target.value)} placeholder="Unlimited" />
                </Field>
                <Field label="Uses per customer" htmlFor="c-per" hint="Usually 1. Blank = unlimited.">
                  <Input id="c-per" type="number" inputMode="numeric" min={1} value={f.max_per_user} onChange={(e) => set("max_per_user", e.target.value)} placeholder="Unlimited" />
                </Field>
              </div>
            </Section>

            <Section title="Who can use it">
              <Toggle
                checked={f.first_purchase_only}
                onChange={(v) => set("first_purchase_only", v)}
                label="First-time buyers only"
                hint="People who have never paid before."
              />
              <Toggle
                checked={f.students_only}
                onChange={(v) => set("students_only", v)}
                label="Verified students only"
                hint="For a student discount: switch on “Apply automatically” too. Set up verification in Growth → Students."
              />
              <Field
                label="Only these customers (optional)"
                htmlFor="c-emails"
                hint="One email per line. Leave empty so anyone with the code can use it."
              >
                <Textarea id="c-emails" rows={3} value={f.emails} onChange={(e) => set("emails", e.target.value)} placeholder={"friend@example.com\nclient@company.com"} />
              </Field>
            </Section>

            <Section title="How it's applied">
              <Toggle
                checked={f.auto_apply}
                onChange={(v) => set("auto_apply", v)}
                label="Apply automatically — no code needed"
                hint="Great for a site-wide sale. If several apply, the customer gets the biggest discount."
              />
              <Toggle checked={f.active} onChange={(v) => set("active", v)} label="Active" hint="Turn off to pause the coupon without deleting it." />
            </Section>

            {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "Save changes" : "Create coupon"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── usage history ──────────────────────────────────────────── */
function RedemptionsDialog({ coupon, onClose }: { coupon: CouponRow | null; onClose: () => void }) {
  const [rows, setRows] = React.useState<RedemptionRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!coupon) return;
    setRows(null);
    setError(null);
    adminApi
      .couponRedemptions(coupon.id)
      .then((r) => setRows(r.redemptions))
      .catch((e) => setError((e as Error).message));
  }, [coupon]);

  return (
    <Dialog open={!!coupon} onOpenChange={(o) => !o && onClose()}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle>Uses of {coupon?.code}</DialogTitle>
          <DialogDescription>
            {coupon ? `${coupon.uses} ${coupon.uses === 1 ? "use" : "uses"} · ${formatPrice(coupon.discount_total)} discount given · ${formatPrice(coupon.revenue)} paid` : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <TableShell minWidth={620}>
            <THead cols={["When", "Customer", "Plan", { label: "Paid", right: true }, { label: "Discount", right: true }]} />
            <tbody className="divide-y divide-slate-100">
              {(rows ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDateTime(r.created_at)}</td>
                  <td className="max-w-[14rem] truncate px-4 py-3 text-slate-700">{r.user_email ?? "Deleted account"}</td>
                  <td className="px-4 py-3 capitalize">{r.plan}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-medium">{r.final_amount ? formatPrice(r.final_amount, r.currency) : "Free"}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-emerald-700">−{formatPrice(r.discount_amount, r.currency)}</td>
                </tr>
              ))}
              {(!rows || rows.length === 0) && (
                <EmptyRow cols={5} loading={!rows && !error}>
                  Nobody has used this coupon yet.
                </EmptyRow>
              )}
            </tbody>
          </TableShell>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

/* ── section ────────────────────────────────────────────────── */
function StatCard({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold text-slate-900">{value}</p>
    </div>
  );
}

function validity(c: CouponRow): string {
  if (c.starts_at && c.expires_at) return `${fmtDate(c.starts_at)} – ${fmtDate(c.expires_at)}`;
  if (c.expires_at) return `Until ${fmtDate(c.expires_at)}`;
  if (c.starts_at) return `From ${fmtDate(c.starts_at)}`;
  return "No end date";
}

export function CouponsSection({ refreshKey }: { refreshKey: number }) {
  const [q, setQ] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"" | CouponStatus>("");
  const [dialog, setDialog] = React.useState<{ editing: CouponRow | null } | null>(null);
  const [history, setHistory] = React.useState<CouponRow | null>(null);
  const [toggling, setToggling] = React.useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { data, error, loading, reload } = useAdminData(() => adminApi.coupons(), [refreshKey]);

  const all = data?.coupons ?? [];
  const prices = data?.prices ?? {};
  const names = data?.plan_names ?? {};
  const term = q.toLowerCase();
  const list = all.filter(
    (c) =>
      (!statusFilter || c.status === statusFilter) &&
      (!term || c.code.toLowerCase().includes(term) || (c.description ?? "").toLowerCase().includes(term)),
  );
  const totals = all.reduce(
    (t, c) => ({ uses: t.uses + c.uses, discount: t.discount + c.discount_total, revenue: t.revenue + c.revenue }),
    { uses: 0, discount: 0, revenue: 0 },
  );

  async function copyLink(c: CouponRow) {
    const link = couponLink(c.code);
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Share link copied", { description: link });
    } catch {
      toast.info(link);
    }
  }

  async function toggle(c: CouponRow) {
    setToggling(c.id);
    try {
      await adminApi.updateCoupon(c.id, { active: !c.active });
      toast.success(c.active ? `${c.code} paused.` : `${c.code} is active again.`);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setToggling(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Active coupons" value={data ? all.filter((c) => c.status === "active").length : "—"} />
        <StatCard label="Times used" value={data ? totals.uses.toLocaleString() : "—"} />
        <StatCard label="Discount given" value={data ? formatPrice(totals.discount) : "—"} />
        <StatCard label="Paid with coupons" value={data ? formatPrice(totals.revenue) : "—"} />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput placeholder="Search code or note" onSearch={setQ} className="sm:max-w-xs sm:flex-1" />
        <div className="sm:w-44">
          <Select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "" | CouponStatus)} className="h-10">
            <option value="">All statuses</option>
            {Object.entries(STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </div>
        <Button onClick={() => setDialog({ editing: null })} className="sm:ml-auto">
          <Plus className="h-4 w-4" /> Create coupon
        </Button>
      </div>

      <ErrorNote error={error} />

      <TableShell minWidth={880}>
        <THead cols={["Code", "Discount", "Used", "Valid", "Status", { label: "Actions", right: true }]} />
        <tbody className="divide-y divide-slate-100">
          {list.map((c) => {
            const st = STATUS[c.status] ?? STATUS.active;
            return (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="max-w-[14rem] px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-sm font-semibold text-slate-900">{c.code}</code>
                    {c.students_only && (
                      <span title="Verified students only" className="inline-flex items-center rounded-full bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">
                        🎓 Students
                      </span>
                    )}
                    {c.auto_apply && (
                      <span title="Applied automatically" className="inline-flex items-center gap-0.5 rounded-full bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">
                        <Sparkles className="h-3 w-3" /> Auto
                      </span>
                    )}
                  </div>
                  {c.description && <p className="mt-1 truncate text-xs text-slate-400" title={c.description}>{c.description}</p>}
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{couponLabel(c)}</p>
                  <p className="text-xs text-slate-400">
                    {c.plans.map((p) => names[p] ?? p).join(" + ")}
                    {c.max_discount ? ` · max ${formatPrice(c.max_discount)}` : ""}
                    {c.first_purchase_only ? " · first purchase" : ""}
                    {c.allowed_emails?.length ? ` · ${c.allowed_emails.length} customer${c.allowed_emails.length === 1 ? "" : "s"}` : ""}
                  </p>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <button type="button" onClick={() => setHistory(c)} className="text-left hover:text-primary" title="See who used it">
                    <span className="font-medium">{c.uses}</span>
                    <span className="text-slate-400"> / {c.max_redemptions ?? "∞"}</span>
                    <span className="block text-xs text-slate-400">{c.max_per_user ? `${c.max_per_user} per customer` : "no per-customer limit"}</span>
                  </button>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-500">{validity(c)}</td>
                <td className="px-4 py-3">
                  <Pill tone={st.tone}>{st.label}</Pill>
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => copyLink(c)} aria-label={`Copy share link for ${c.code}`} title="Copy share link">
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setHistory(c)} aria-label={`Usage history for ${c.code}`} title="Usage history">
                      <History className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2"
                      onClick={() => toggle(c)}
                      disabled={toggling === c.id}
                      aria-label={c.active ? `Pause ${c.code}` : `Resume ${c.code}`}
                      title={c.active ? "Pause" : "Resume"}
                    >
                      {toggling === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : c.active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setDialog({ editing: c })} aria-label={`Edit ${c.code}`} title="Edit">
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                      aria-label={`Delete ${c.code}`}
                      title="Delete"
                      onClick={() =>
                        confirm({
                          title: `Delete coupon ${c.code}?`,
                          description:
                            c.uses > 0
                              ? `It stops working right away. Its ${c.uses} past ${c.uses === 1 ? "use stays" : "uses stay"} in your payment records. Tip: pause it instead if you may want it back.`
                              : "It stops working right away. Tip: pause it instead if you may want it back.",
                          confirmLabel: "Delete coupon",
                          destructive: true,
                          action: async () => {
                            await adminApi.deleteCoupon(c.id);
                            toast.success(`Coupon ${c.code} deleted.`);
                            reload();
                          },
                        })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
          {list.length === 0 && (
            <EmptyRow cols={6} loading={loading && !data}>
              {all.length ? "No coupons match." : "No coupons yet — create your first one."}
            </EmptyRow>
          )}
        </tbody>
      </TableShell>
      <p className="text-xs text-slate-400">
        Share link: customers who open it get the code filled in automatically at checkout. Coupons are checked on the
        server, so prices can&apos;t be changed in the browser.
      </p>

      <CouponDialog
        open={!!dialog}
        editing={dialog?.editing ?? null}
        prices={prices}
        names={names}
        onOpenChange={(o) => !o && setDialog(null)}
        onSaved={reload}
      />
      <RedemptionsDialog coupon={history} onClose={() => setHistory(null)} />
      {confirmDialog}
    </div>
  );
}
