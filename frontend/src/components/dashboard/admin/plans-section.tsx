"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  HardDrive,
  Info,
  KeyRound,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingCart,
  Timer,
  Trash2,
  Users,
  UsersRound,
  Wand2,
  X,
} from "lucide-react";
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
import { adminApi, refreshLiveSite, type AdminPlan, type PlanInput } from "@/lib/admin-api";
import { FREE_PLAN, formatMb, formatMinutes, formatRupees, periodLabel } from "@/lib/plan-catalog";
import { ErrorNote, Field, Pill, useAdminData, useConfirm } from "./shared";

/* ── form model (strings so fields can be cleared while typing) ── */
type SizeUnit = "MB" | "GB";
type TimeUnit = "minutes" | "hours" | "days";

interface PlanForm {
  key: string;
  name: string;
  description: string;
  badge: string;
  cta: string;
  price: string; // rupees
  period: string; // days
  maxFile: string;
  maxFileUnit: SizeUnit;
  storage: string;
  storageUnit: SizeUnit;
  unlimited: boolean;
  dailyTasks: string;
  retention: string;
  retentionUnit: TimeUnit;
  show_ads: boolean;
  api_access: boolean;
  team_access: boolean;
  visible: boolean;
  purchasable: boolean;
  features: string[];
  compare_to: string;
}

const PERIODS = [
  { days: 7, label: "1 week" },
  { days: 30, label: "1 month (30 days)" },
  { days: 90, label: "3 months" },
  { days: 180, label: "6 months" },
  { days: 365, label: "1 year" },
];

function sizeField(mb: number): [string, SizeUnit] {
  return mb >= 1024 && mb % 1024 === 0 ? [String(mb / 1024), "GB"] : [String(mb), "MB"];
}

function timeField(min: number): [string, TimeUnit] {
  if (min % 1440 === 0) return [String(min / 1440), "days"];
  if (min % 60 === 0) return [String(min / 60), "hours"];
  return [String(min), "minutes"];
}

const toMb = (v: string, u: SizeUnit) => Math.round(Number(v) * (u === "GB" ? 1024 : 1));
const toMinutes = (v: string, u: TimeUnit) => Math.round(Number(v) * (u === "days" ? 1440 : u === "hours" ? 60 : 1));

function slugify(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  return /^[a-z]/.test(s) ? s : s ? `plan-${s}`.slice(0, 24) : "";
}

function fromPlan(p: AdminPlan | null): PlanForm {
  const base: AdminPlan = p ?? {
    key: "", name: "", description: "", price: 19900, period_days: 30, max_file_mb: 500, storage_mb: 5120,
    daily_tasks: null, retention_minutes: 1440, show_ads: false, api_access: false, team_access: false,
    features: [], cta: "", badge: "", visible: true, purchasable: true, sort_order: 0, subscribers: 0,
  };
  const [maxFile, maxFileUnit] = sizeField(base.max_file_mb);
  const [storage, storageUnit] = sizeField(base.storage_mb);
  const [retention, retentionUnit] = timeField(base.retention_minutes);
  return {
    key: base.key,
    name: base.name,
    description: base.description,
    badge: base.badge,
    cta: base.cta,
    price: String(base.price / 100),
    period: String(base.period_days),
    maxFile,
    maxFileUnit,
    storage,
    storageUnit,
    unlimited: base.daily_tasks == null,
    dailyTasks: base.daily_tasks == null ? "50" : String(base.daily_tasks),
    retention,
    retentionUnit,
    show_ads: base.show_ads,
    api_access: base.api_access,
    team_access: base.team_access,
    visible: base.visible,
    purchasable: base.key === FREE_PLAN ? false : base.purchasable,
    features: [...base.features],
    compare_to: base.compare_to ?? "",
  };
}

function toInput(f: PlanForm, sortOrder: number): PlanInput {
  const price = Math.round(Number(f.price || 0) * 100);
  return {
    name: f.name.trim(),
    description: f.description.trim(),
    price,
    period_days: Math.round(Number(f.period)),
    max_file_mb: toMb(f.maxFile, f.maxFileUnit),
    storage_mb: toMb(f.storage, f.storageUnit),
    daily_tasks: f.unlimited ? null : Math.round(Number(f.dailyTasks)),
    retention_minutes: toMinutes(f.retention, f.retentionUnit),
    show_ads: f.show_ads,
    api_access: f.api_access,
    team_access: f.team_access,
    features: f.features.map((x) => x.trim()).filter(Boolean),
    cta: f.cta.trim(),
    badge: f.badge.trim(),
    visible: f.visible,
    purchasable: price > 0 && f.purchasable,
    sort_order: sortOrder,
    compare_to: f.compare_to || null,
  };
}

function problems(f: PlanForm, creating: boolean): string | null {
  if (!f.name.trim()) return "Give the plan a name.";
  if (creating && !/^[a-z][a-z0-9_-]{1,23}$/.test(f.key)) return "Plan ID: 2–24 lowercase letters, numbers, - or _, starting with a letter.";
  const price = Number(f.price || 0);
  if (!Number.isFinite(price) || price < 0) return "Enter a valid price.";
  if (price > 0 && price < 1) return "A paid plan must cost at least ₹1.";
  const period = Number(f.period);
  if (!Number.isInteger(period) || period < 1 || period > 3650) return "Validity must be between 1 and 3650 days.";
  if (!(Number(f.maxFile) > 0) || !(Number(f.storage) > 0)) return "File size and storage must be more than 0.";
  if (!f.unlimited && !(Number.isInteger(Number(f.dailyTasks)) && Number(f.dailyTasks) >= 1)) return "Conversions per day must be a whole number (1 or more), or Unlimited.";
  const ret = toMinutes(f.retention, f.retentionUnit);
  if (!(ret >= 5 && ret <= 43200)) return "Keep files for between 5 minutes and 30 days.";
  if (f.features.filter((x) => x.trim()).length > 12) return "Use at most 12 pricing-card lines.";
  if (f.features.some((x) => x.trim().length > 80)) return "Each pricing-card line can be at most 80 characters.";
  return null;
}

/** Pricing-card lines generated from the limits (a quick starting point). */
function suggestedFeatures(p: PlanInput): string[] {
  return [
    `Up to ${formatMb(p.max_file_mb)} per file`,
    `${formatMb(p.storage_mb)} total storage`,
    p.daily_tasks == null ? "Unlimited conversions" : `${p.daily_tasks} conversions per day`,
    `Files kept for ${formatMinutes(p.retention_minutes)}`,
    ...(p.api_access ? ["REST API access"] : []),
    ...(p.team_access ? ["Team workspaces & roles"] : []),
    p.show_ads ? "Ad-supported" : "No ads, ever",
  ];
}

/* ── small inputs ───────────────────────────────────────────── */
function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={cn("flex items-start gap-3", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-slate-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring" />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

function NumberWithUnit<U extends string>({
  id,
  value,
  unit,
  units,
  onValue,
  onUnit,
  disabled,
}: {
  id: string;
  value: string;
  unit: U;
  units: readonly U[];
  onValue: (v: string) => void;
  onUnit: (u: U) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-2">
      <Input id={id} type="number" inputMode="decimal" min={0} step="any" value={value} onChange={(e) => onValue(e.target.value)} disabled={disabled} className="min-w-0" />
      <div className="w-28 shrink-0">
        <Select aria-label="Unit" value={unit} onChange={(e) => onUnit(e.target.value as U)} disabled={disabled}>
          {units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

function Section({ title, children, hint }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-b border-slate-100 pb-5 last:border-0 last:pb-0">
      <div>
        <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/* ── preview (same look as the public pricing card) ─────────── */
function PricingPreview({ input }: { input: PlanInput }) {
  const highlighted = Boolean(input.badge);
  return (
    <div
      className={cn(
        "relative rounded-2xl border bg-white p-6",
        highlighted ? "border-primary/40 shadow-glow ring-2 ring-primary" : "border-slate-200 shadow-card",
      )}
    >
      {highlighted && (
        <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand-gradient px-3 py-1 text-xs font-semibold text-white shadow-glow">
          {input.badge}
        </span>
      )}
      <p className="font-display text-lg font-semibold text-slate-900">{input.name || "Plan name"}</p>
      <p className="mt-3 flex items-end gap-1">
        <span className={cn("font-display text-4xl font-bold", highlighted ? "text-gradient" : "text-slate-900")}>
          {input.price > 0 ? formatRupees(input.price) : "Free"}
        </span>
        {input.price > 0 && <span className="mb-1 text-sm text-slate-500">/{periodLabel(input.period_days)}</span>}
      </p>
      {input.description && <p className="mt-2 text-sm text-slate-500">{input.description}</p>}
      <ul className="mt-5 space-y-2.5">
        {(input.features.length ? input.features : ["Add pricing-card lines"]).map((f, i) => (
          <li key={i} className={cn("flex items-start gap-2.5 text-sm", input.features.length ? "text-slate-800" : "text-slate-400")}>
            <CheckCircle2 className={cn("mt-0.5 h-4 w-4 shrink-0", highlighted ? "text-primary" : "text-emerald-500")} />
            {f}
          </li>
        ))}
      </ul>
      <div
        className={cn(
          "mt-6 rounded-xl py-2.5 text-center text-sm font-semibold",
          highlighted ? "bg-brand-gradient text-white" : "border border-slate-300 text-slate-700",
        )}
      >
        {input.cta || (input.price > 0 ? `Get ${input.name || "plan"}` : "Start Free")}
      </div>
      {!input.visible && <p className="mt-3 text-center text-xs font-medium text-amber-700">Hidden from the pricing page</p>}
    </div>
  );
}

/* ── create / edit dialog ───────────────────────────────────── */
function PlanDialog({
  open,
  mode,
  source,
  serverMaxMb,
  nextOrder,
  allPlans,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  mode: "create" | "edit";
  source: AdminPlan | null;
  serverMaxMb: number;
  allPlans: AdminPlan[];
  nextOrder: number;
  onOpenChange: (o: boolean) => void;
  onSaved: () => void;
}) {
  const [f, setF] = React.useState<PlanForm>(() => fromPlan(null));
  const [keyTouched, setKeyTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const set = <K extends keyof PlanForm>(k: K, v: PlanForm[K]) => setF((s) => ({ ...s, [k]: v }));
  const creating = mode === "create";
  const isFree = !creating && source?.key === FREE_PLAN;

  React.useEffect(() => {
    if (!open) return;
    const form = fromPlan(source);
    if (creating && source) {
      // Duplicate: a copy with a new name and ID.
      form.name = `${source.name} copy`;
      form.key = slugify(`${source.key}-copy`);
      form.badge = "";
    }
    setF(form);
    setKeyTouched(!creating || Boolean(source));
    setError(null);
  }, [open, source, creating]);

  const issue = problems(f, creating);
  const input = toInput(f, source && !creating ? source.sort_order : nextOrder);
  const periodPreset = PERIODS.some((p) => String(p.days) === f.period) ? f.period : "custom";

  // Warnings for people who already paid (Terms: changes apply to future purchases).
  const reduced: string[] = [];
  if (!creating && source && source.subscribers > 0 && source.key !== FREE_PLAN) {
    if (input.max_file_mb < source.max_file_mb) reduced.push("max file size");
    if (input.storage_mb < source.storage_mb) reduced.push("storage");
    if ((source.daily_tasks == null && input.daily_tasks != null) || (source.daily_tasks != null && input.daily_tasks != null && input.daily_tasks < source.daily_tasks))
      reduced.push("conversions per day");
    if (input.retention_minutes < source.retention_minutes) reduced.push("how long files are kept");
    if (source.api_access && !input.api_access) reduced.push("API access");
    if (source.team_access && !input.team_access) reduced.push("team workspaces");
    if (!source.show_ads && input.show_ads) reduced.push("ad-free browsing");
  }
  const retentionChanged = !creating && source ? input.retention_minutes !== source.retention_minutes : false;
  const priceChanged = !creating && source ? input.price !== source.price || input.period_days !== source.period_days : false;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (issue) {
      setError(issue);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (creating) await adminApi.createPlan({ ...input, key: f.key });
      else await adminApi.updatePlan(source!.key, input);
      const live = await refreshLiveSite();
      toast.success(creating ? `Plan “${input.name}” created.` : `Plan “${input.name}” saved.`, {
        description: live ? "The pricing page is updated." : "The pricing page updates within a few minutes.",
      });
      onOpenChange(false);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function moveFeature(i: number, dir: -1 | 1) {
    setF((s) => {
      const list = [...s.features];
      const j = i + dir;
      if (j < 0 || j >= list.length) return s;
      [list[i], list[j]] = [list[j], list[i]];
      return { ...s, features: list };
    });
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-5xl">
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{creating ? (source ? `Duplicate “${source.name}”` : "Create a plan") : `Edit “${source?.name}”`}</DialogTitle>
            <DialogDescription>
              {isFree
                ? "The Free plan is what everyone gets without paying. Set its limits here."
                : "Everything about this plan — price, limits, features and how it looks on the pricing page."}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
              <div className="space-y-5">
                <Section title="Basics">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Plan name" htmlFor="p-name">
                      <Input
                        id="p-name"
                        value={f.name}
                        maxLength={40}
                        onChange={(e) => {
                          const name = e.target.value;
                          setF((s) => ({ ...s, name, key: creating && !keyTouched ? slugify(name) : s.key }));
                        }}
                        placeholder="e.g. Starter"
                        required
                      />
                    </Field>
                    <Field
                      label="Plan ID"
                      htmlFor="p-key"
                      hint={creating ? "Used internally and in reports. Can't be changed later." : "Can't be changed."}
                    >
                      <Input
                        id="p-key"
                        value={f.key}
                        onChange={(e) => {
                          setKeyTouched(true);
                          set("key", e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""));
                        }}
                        disabled={!creating}
                        maxLength={24}
                        className="font-mono"
                        placeholder="starter"
                      />
                    </Field>
                  </div>
                  <Field label="Short description" htmlFor="p-desc" hint="One line under the price on the pricing card.">
                    <Textarea id="p-desc" rows={2} maxLength={200} value={f.description} onChange={(e) => set("description", e.target.value)} />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Badge (optional)" htmlFor="p-badge" hint="e.g. Most popular — highlights the card.">
                      <Input id="p-badge" value={f.badge} maxLength={24} onChange={(e) => set("badge", e.target.value)} />
                    </Field>
                    <Field label="Button text (optional)" htmlFor="p-cta" hint={`Default: ${isFree ? "Start Free" : `Get ${f.name || "plan"}`}`}>
                      <Input id="p-cta" value={f.cta} maxLength={30} onChange={(e) => set("cta", e.target.value)} />
                    </Field>
                  </div>
                </Section>

                <Section title="Price" hint={isFree ? "The Free plan always costs ₹0." : "Customers pay once for the validity period; plans don't renew automatically."}>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Price (₹)" htmlFor="p-price" hint={isFree ? undefined : "0 makes it free — you can then give it to people from Users."}>
                      <Input
                        id="p-price"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="1"
                        value={isFree ? "0" : f.price}
                        disabled={isFree}
                        onChange={(e) => set("price", e.target.value)}
                      />
                    </Field>
                    <Field label="Valid for" htmlFor="p-period">
                      <div className="flex gap-2">
                        <div className="min-w-0 flex-1">
                          <Select
                            id="p-period"
                            value={periodPreset}
                            disabled={isFree}
                            onChange={(e) => e.target.value !== "custom" && set("period", e.target.value)}
                          >
                            {PERIODS.map((p) => (
                              <option key={p.days} value={String(p.days)}>
                                {p.label}
                              </option>
                            ))}
                            <option value="custom">Custom…</option>
                          </Select>
                        </div>
                        {periodPreset === "custom" && (
                          <Input
                            aria-label="Days"
                            type="number"
                            min={1}
                            max={3650}
                            value={f.period}
                            onChange={(e) => set("period", e.target.value)}
                            className="w-24"
                          />
                        )}
                      </div>
                    </Field>
                  </div>
                </Section>

                {!isFree && (
                  <Field
                    label="Compare with (optional)"
                    htmlFor="p-compare"
                    hint="Shows “Save X%” on the pricing page — e.g. link a yearly plan to its monthly version. Plans of a year or longer appear under the Yearly tab."
                  >
                    <Select id="p-compare" value={f.compare_to} onChange={(e) => set("compare_to", e.target.value)}>
                      <option value="">No comparison</option>
                      {allPlans
                        .filter((p) => p.key !== f.key && p.price > 0)
                        .map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.name} — {formatRupees(p.price)} / {periodLabel(p.period_days)}
                          </option>
                        ))}
                    </Select>
                  </Field>
                )}

                <Section title="Limits" hint="Apply to everyone on this plan as soon as you save.">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Max size per file" htmlFor="p-file">
                      <NumberWithUnit id="p-file" value={f.maxFile} unit={f.maxFileUnit} units={["MB", "GB"] as const} onValue={(v) => set("maxFile", v)} onUnit={(u) => set("maxFileUnit", u)} />
                    </Field>
                    <Field label="Total storage" htmlFor="p-storage">
                      <NumberWithUnit id="p-storage" value={f.storage} unit={f.storageUnit} units={["MB", "GB"] as const} onValue={(v) => set("storage", v)} onUnit={(u) => set("storageUnit", u)} />
                    </Field>
                    <Field label="Conversions per day" htmlFor="p-tasks">
                      <div className="flex items-center gap-3">
                        <Input
                          id="p-tasks"
                          type="number"
                          min={1}
                          value={f.unlimited ? "" : f.dailyTasks}
                          placeholder={f.unlimited ? "Unlimited" : ""}
                          disabled={f.unlimited}
                          onChange={(e) => set("dailyTasks", e.target.value)}
                          className="min-w-0"
                        />
                        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                          <input type="checkbox" checked={f.unlimited} onChange={(e) => set("unlimited", e.target.checked)} className="h-4 w-4 accent-[hsl(var(--primary))]" />
                          Unlimited
                        </label>
                      </div>
                    </Field>
                    <Field label="Keep processed files for" htmlFor="p-ret" hint="Then they're deleted for good (5 minutes – 30 days).">
                      <NumberWithUnit
                        id="p-ret"
                        value={f.retention}
                        unit={f.retentionUnit}
                        units={["minutes", "hours", "days"] as const}
                        onValue={(v) => set("retention", v)}
                        onUnit={(u) => set("retentionUnit", u)}
                      />
                    </Field>
                  </div>
                  {input.max_file_mb > serverMaxMb && (
                    <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      Your server accepts files up to {formatMb(serverMaxMb)} (MAX_UPLOAD_MB on the backend). Files bigger
                      than that are still refused until you raise it.
                    </p>
                  )}
                </Section>

                <Section title="Features">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Toggle checked={f.show_ads} onChange={(v) => set("show_ads", v)} label="Show ads" hint="AdSense ads on pages (your ad revenue)." />
                    <Toggle checked={f.api_access} onChange={(v) => set("api_access", v)} label="REST API access" hint="Customers can create API keys." />
                    <Toggle checked={f.team_access} onChange={(v) => set("team_access", v)} label="Team workspace" hint="Invite members who share this plan." />
                  </div>
                </Section>

                <Section title="Pricing-card lines" hint="The ✓ list on the pricing page. Up to 12 lines.">
                  <ul className="space-y-2">
                    {f.features.map((line, i) => (
                      <li key={i} className="flex items-center gap-1.5">
                        <Input
                          aria-label={`Line ${i + 1}`}
                          value={line}
                          maxLength={80}
                          onChange={(e) => set("features", f.features.map((x, j) => (j === i ? e.target.value : x)))}
                          className="h-10 min-w-0"
                        />
                        <Button type="button" variant="ghost" size="sm" className="h-9 w-9 shrink-0 px-0" onClick={() => moveFeature(i, -1)} disabled={i === 0} aria-label="Move up">
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button type="button" variant="ghost" size="sm" className="h-9 w-9 shrink-0 px-0" onClick={() => moveFeature(i, 1)} disabled={i === f.features.length - 1} aria-label="Move down">
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-9 w-9 shrink-0 px-0 text-red-600 hover:bg-red-50"
                          onClick={() => set("features", f.features.filter((_, j) => j !== i))}
                          aria-label="Remove line"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => set("features", [...f.features, ""])} disabled={f.features.length >= 12}>
                      <Plus className="h-3.5 w-3.5" /> Add line
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => set("features", suggestedFeatures(input))}>
                      <Wand2 className="h-3.5 w-3.5" /> Write from limits
                    </Button>
                  </div>
                </Section>

                <Section title="Visibility">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Toggle checked={f.visible} onChange={(v) => set("visible", v)} label="Show on pricing page" />
                    <Toggle
                      checked={!isFree && input.price > 0 && f.purchasable}
                      onChange={(v) => set("purchasable", v)}
                      disabled={isFree || input.price === 0}
                      label="Available to buy"
                      hint={input.price === 0 ? "Free plans aren't sold." : "Turn off to stop new purchases; current customers keep it until it ends."}
                    />
                  </div>
                </Section>
              </div>

              <aside className="space-y-3 lg:sticky lg:top-0 lg:self-start">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Preview</p>
                <div className="pt-3">
                  <PricingPreview input={{ ...input, features: input.features }} />
                </div>
                {reduced.length > 0 && (
                  <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      <b>{source!.subscribers} {source!.subscribers === 1 ? "person has" : "people have"} paid for this plan.</b> You&apos;re
                      reducing {reduced.join(", ")}. Your Terms say plan changes apply to future purchases — consider creating a
                      new plan instead, or wait until their periods end.
                    </span>
                  </p>
                )}
                {priceChanged && (source?.subscribers ?? 0) > 0 && (
                  <p className="flex items-start gap-2 rounded-lg bg-sky-50 p-3 text-xs text-sky-900">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" /> The new price applies to new purchases and renewals. Nobody is
                    charged again.
                  </p>
                )}
                {retentionChanged && (
                  <p className="flex items-start gap-2 rounded-lg bg-sky-50 p-3 text-xs text-sky-900">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" /> Your Privacy Policy and Terms update automatically with the new
                    deletion time.
                  </p>
                )}
              </aside>
            </div>
            {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {creating ? "Create plan" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── plan card ──────────────────────────────────────────────── */
function Limit({ icon: Icon, label, value }: { icon: typeof FileUp; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 text-sm">
      <span className="flex items-center gap-2 text-slate-500">
        <Icon className="h-4 w-4 text-slate-400" /> {label}
      </span>
      <span className="font-medium text-slate-900">{value}</span>
    </div>
  );
}

function PlanCard({
  plan,
  first,
  last,
  onEdit,
  onDuplicate,
  onDelete,
  onMove,
  moving,
}: {
  plan: AdminPlan;
  first: boolean;
  last: boolean;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  moving: boolean;
}) {
  const isFree = plan.key === FREE_PLAN;
  return (
    <div className={cn("flex flex-col rounded-2xl border bg-white shadow-sm", plan.badge ? "border-primary/40 ring-1 ring-primary/30" : "border-slate-200")}>
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-lg font-semibold text-slate-900">{plan.name}</h3>
            {plan.badge && <Pill tone="blue">{plan.badge}</Pill>}
          </div>
          <code className="text-xs text-slate-400">{plan.key}</code>
        </div>
        <div className="text-right">
          <p className="font-display text-2xl font-bold text-slate-900">{plan.price > 0 ? formatRupees(plan.price) : "Free"}</p>
          {plan.price > 0 && <p className="text-xs text-slate-500">per {periodLabel(plan.period_days)}</p>}
        </div>
      </div>
      <div className="flex-1 px-5 py-3">
        <Limit icon={FileUp} label="Max file" value={formatMb(plan.max_file_mb)} />
        <Limit icon={HardDrive} label="Storage" value={formatMb(plan.storage_mb)} />
        <Limit icon={RefreshCw} label="Conversions" value={plan.daily_tasks == null ? "Unlimited" : `${plan.daily_tasks} / day`} />
        <Limit icon={Timer} label="Files kept" value={formatMinutes(plan.retention_minutes)} />
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Pill tone={plan.show_ads ? "amber" : "green"}>
            <Megaphone className="mr-1 h-3 w-3" /> {plan.show_ads ? "Ads" : "No ads"}
          </Pill>
          {plan.api_access && (
            <Pill tone="blue">
              <KeyRound className="mr-1 h-3 w-3" /> API
            </Pill>
          )}
          {plan.team_access && (
            <Pill tone="blue">
              <UsersRound className="mr-1 h-3 w-3" /> Teams
            </Pill>
          )}
          {!plan.visible && (
            <Pill tone="slate">
              <EyeOff className="mr-1 h-3 w-3" /> Hidden
            </Pill>
          )}
          {plan.visible && (
            <Pill tone="slate">
              <Eye className="mr-1 h-3 w-3" /> On pricing page
            </Pill>
          )}
          {!isFree && plan.price > 0 && !plan.purchasable && (
            <Pill tone="red">
              <ShoppingCart className="mr-1 h-3 w-3" /> Not for sale
            </Pill>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2">
        <span className="flex items-center gap-1.5 px-2 text-xs text-slate-500">
          <Users className="h-3.5 w-3.5" /> {plan.subscribers.toLocaleString()} {plan.subscribers === 1 ? "person" : "people"}
        </span>
        <div className="flex gap-0.5">
          <Button size="sm" variant="ghost" className="h-8 w-8 px-0" onClick={() => onMove(-1)} disabled={first || moving} aria-label={`Move ${plan.name} earlier`} title="Move earlier">
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="ghost" className="h-8 w-8 px-0" onClick={() => onMove(1)} disabled={last || moving} aria-label={`Move ${plan.name} later`} title="Move later">
            <ArrowDown className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="ghost" className="h-8 w-8 px-0" onClick={onDuplicate} aria-label={`Duplicate ${plan.name}`} title="Duplicate">
            <Copy className="h-4 w-4" />
          </Button>
          <Button size="sm" variant="ghost" className="h-8 w-8 px-0" onClick={onEdit} aria-label={`Edit ${plan.name}`} title="Edit">
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 w-8 px-0 text-red-600 hover:bg-red-50 hover:text-red-700"
            onClick={onDelete}
            disabled={isFree}
            aria-label={`Delete ${plan.name}`}
            title={isFree ? "The Free plan can't be deleted" : "Delete"}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ── section ────────────────────────────────────────────────── */
export function PlansSection({ refreshKey }: { refreshKey: number }) {
  const { data, error, loading, reload, setData } = useAdminData(() => adminApi.plans(), [refreshKey]);
  const [dialog, setDialog] = React.useState<{ mode: "create" | "edit"; source: AdminPlan | null } | null>(null);
  const [moving, setMoving] = React.useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const plans = data?.plans ?? [];

  async function move(index: number, dir: -1 | 1) {
    const order = plans.map((p) => p.key);
    const j = index + dir;
    if (j < 0 || j >= order.length) return;
    [order[index], order[j]] = [order[j], order[index]];
    setMoving(true);
    setData((d) => (d ? { ...d, plans: order.map((k) => d.plans.find((p) => p.key === k)!) } : d));
    try {
      await adminApi.reorderPlans(order);
      await refreshLiveSite();
    } catch (e) {
      toast.error((e as Error).message);
      reload();
    } finally {
      setMoving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Plans appear on the pricing page in this order. Price changes apply to new purchases; limit changes apply to
          everyone on the plan right away.
        </p>
        <Button onClick={() => setDialog({ mode: "create", source: null })} className="shrink-0">
          <Plus className="h-4 w-4" /> Create plan
        </Button>
      </div>

      <ErrorNote error={error} />
      {loading && !data && (
        <div className="flex items-center justify-center gap-2 py-24 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading plans…
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
        {plans.map((p, i) => (
          <PlanCard
            key={p.key}
            plan={p}
            first={i === 0}
            last={i === plans.length - 1}
            moving={moving}
            onMove={(dir) => move(i, dir)}
            onEdit={() => setDialog({ mode: "edit", source: p })}
            onDuplicate={() => setDialog({ mode: "create", source: p })}
            onDelete={() =>
              confirm({
                title: `Delete the ${p.name} plan?`,
                description:
                  p.subscribers > 0
                    ? `${p.subscribers} ${p.subscribers === 1 ? "person is" : "people are"} on this plan, so it can't be deleted yet. Move them to another plan in Users, or hide the plan instead (turn off “Show on pricing page” and “Available to buy”).`
                    : "It disappears from the pricing page and can't be bought. Past payments keep their records. This can't be undone.",
                confirmLabel: "Delete plan",
                destructive: true,
                action: async () => {
                  await adminApi.deletePlan(p.key);
                  await refreshLiveSite();
                  toast.success(`Plan “${p.name}” deleted.`);
                  reload();
                },
              })
            }
          />
        ))}
      </div>

      <PlanDialog
        open={!!dialog}
        mode={dialog?.mode ?? "create"}
        source={dialog?.source ?? null}
        serverMaxMb={data?.server_max_upload_mb ?? 1024}
        nextOrder={plans.length}
        allPlans={plans}
        onOpenChange={(o) => !o && setDialog(null)}
        onSaved={reload}
      />
      {confirmDialog}
    </div>
  );
}
