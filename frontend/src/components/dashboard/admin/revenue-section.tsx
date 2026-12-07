"use client";

import * as React from "react";
import {
  BadgePercent,
  IndianRupee,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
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
import { cn } from "@/lib/utils";
import {
  adminApi,
  type AdRevenueEntry,
  type AdRevenueInput,
  type RevenueRange,
  type RevenueReport,
} from "@/lib/admin-api";
import {
  ADS_COLOR,
  BarList,
  KpiCard,
  Legend,
  planColorMap,
  StackedBarChart,
  money,
  percent,
  type ChartSeries,
} from "./charts";
import { Card, EmptyRow, ErrorNote, Field, Pill, TableShell, THead, fmtDate, fmtDateTime, useAdminData, useConfirm } from "./shared";

export const RANGES: { key: RevenueRange; label: string; long: string }[] = [
  { key: "7d", label: "7 days", long: "the last 7 days" },
  { key: "30d", label: "30 days", long: "the last 30 days" },
  { key: "90d", label: "90 days", long: "the last 90 days" },
  { key: "12m", label: "12 months", long: "the last 12 months" },
];

/** Chart series (one per plan that earned money, plus ads) and points. */
export function revenueChart(r: RevenueReport) {
  const colors = planColorMap(r.plans.map((p) => p.key));
  const earning = r.plans.filter((p) => r.series.some((s) => s.plans[p.key]));
  const series: ChartSeries[] = [
    ...earning.map((p) => ({ key: p.key, label: p.name, color: colors[p.key] })),
    ...(r.series.some((s) => s.ads) || r.ads.entries ? [{ key: "__ads", label: "Ads", color: ADS_COLOR }] : []),
  ];
  const data = r.series.map((s) => ({ label: s.label, values: { ...s.plans, __ads: s.ads } }));
  return { series: series.length ? series : [{ key: "__none", label: "Revenue", color: "#2563eb" }], data };
}

export function RangePicker({ value, onChange }: { value: RevenueRange; onChange: (r: RevenueRange) => void }) {
  return (
    <div role="radiogroup" aria-label="Period" className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
      {RANGES.map((r) => (
        <button
          key={r.key}
          type="button"
          role="radio"
          aria-checked={value === r.key}
          onClick={() => onChange(r.key)}
          className={cn(
            "min-h-8 rounded-md px-2.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm",
            value === r.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900",
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

/* ── Ad revenue entries ─────────────────────────────────────── */
function todayIso() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function monthBounds(month: string): [string, string] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, "0")}`];
}

function AdEntryDialog({
  open,
  entry,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  entry: AdRevenueEntry | null;
  onOpenChange: (o: boolean) => void;
  onSaved: () => void;
}) {
  const [mode, setMode] = React.useState<"month" | "range">("month");
  const [month, setMonth] = React.useState(todayIso().slice(0, 7));
  const [start, setStart] = React.useState(todayIso());
  const [end, setEnd] = React.useState(todayIso());
  const [amount, setAmount] = React.useState("");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setError(null);
    if (entry) {
      const [ms, me] = monthBounds(entry.period_start.slice(0, 7));
      const wholeMonth = entry.period_start === ms && entry.period_end === me;
      setMode(wholeMonth ? "month" : "range");
      setMonth(entry.period_start.slice(0, 7));
      setStart(entry.period_start);
      setEnd(entry.period_end);
      setAmount(String(entry.amount / 100));
      setNote(entry.note);
    } else {
      setMode("month");
      setMonth(todayIso().slice(0, 7));
      setStart(todayIso());
      setEnd(todayIso());
      setAmount("");
      setNote("");
    }
  }, [open, entry]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const rupees = Number(amount);
    if (!amount.trim() || !Number.isFinite(rupees) || rupees < 0) {
      setError("Enter the amount earned in rupees.");
      return;
    }
    const [period_start, period_end] = mode === "month" ? monthBounds(month) : [start, end];
    if (period_end < period_start) {
      setError("The end date must be on or after the start date.");
      return;
    }
    const body: AdRevenueInput = { period_start, period_end, amount: Math.round(rupees * 100), note };
    setBusy(true);
    setError(null);
    try {
      if (entry) await adminApi.editAdRevenue(entry.id, body);
      else await adminApi.addAdRevenue(body);
      toast.success(entry ? "Ad revenue updated." : "Ad revenue added.");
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
      <DialogContent>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{entry ? "Edit ad revenue" : "Add ad revenue"}</DialogTitle>
            <DialogDescription>
              Copy the earnings from your AdSense account (Reports → Estimated earnings). Amounts for a range are spread
              evenly over its days in the charts.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <div role="radiogroup" className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
              {(
                [
                  ["month", "A whole month"],
                  ["range", "Specific dates"],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={mode === k}
                  onClick={() => setMode(k)}
                  className={cn(
                    "min-h-9 rounded-md px-3 text-sm font-medium",
                    mode === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-600",
                  )}
                >
                  {l}
                </button>
              ))}
            </div>
            {mode === "month" ? (
              <Field label="Month" htmlFor="ad-month">
                <Input id="ad-month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} required />
              </Field>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="From" htmlFor="ad-start">
                  <Input id="ad-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
                </Field>
                <Field label="To" htmlFor="ad-end">
                  <Input id="ad-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} required />
                </Field>
              </div>
            )}
            <Field label="Amount earned (₹)" htmlFor="ad-amount">
              <Input
                id="ad-amount"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 1250.50"
                required
              />
            </Field>
            <Field label="Note (optional)" htmlFor="ad-note">
              <Input id="ad-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="AdSense November payout" />
            </Field>
            {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {entry ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AdRevenueCard({ refreshKey, onChanged }: { refreshKey: number; onChanged: () => void }) {
  const { data, error, loading, reload } = useAdminData(() => adminApi.adRevenue(), [refreshKey]);
  const [dialog, setDialog] = React.useState<{ entry: AdRevenueEntry | null } | null>(null);
  const [syncing, setSyncing] = React.useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const manual = (data?.entries ?? []).filter((e) => e.source === "manual");
  const imported = (data?.entries ?? []).filter((e) => e.source === "adsense");
  const adsense = data?.adsense;

  async function sync() {
    setSyncing(true);
    try {
      const { imported: n } = await adminApi.syncAdsense();
      toast.success(`Imported ${n} day${n === 1 ? "" : "s"} of AdSense earnings.`);
      reload();
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <Card
      title="Ad revenue"
      actions={
        <div className="flex gap-2">
          {adsense?.configured && (
            <Button size="sm" variant="outline" onClick={sync} disabled={syncing}>
              <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} /> Import from AdSense
            </Button>
          )}
          <Button size="sm" onClick={() => setDialog({ entry: null })}>
            <Plus className="h-3.5 w-3.5" /> Add earnings
          </Button>
        </div>
      }
    >
      <ErrorNote error={error} />
      <div className="mb-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
        {adsense?.configured ? (
          <>
            <b className="text-emerald-700">AdSense connected.</b> Daily earnings import automatically (every few hours
            when you open Revenue){adsense.last_sync ? ` — last import ${fmtDateTime(adsense.last_sync)}` : ""}. Don&apos;t
            also add the same days by hand.
          </>
        ) : (
          <>
            Free-plan visitors see ads. Add your AdSense earnings here (a whole month or specific dates) to see them next
            to plan sales. To import them automatically instead, connect the AdSense API (see DEPLOYMENT.md → Revenue).
          </>
        )}
      </div>
      <TableShell minWidth={560}>
        <THead cols={["Period", { label: "Amount", right: true }, "Source", "Note", { label: "", right: true }]} />
        <tbody className="divide-y divide-slate-100">
          {manual.map((e) => (
            <tr key={e.id} className="hover:bg-slate-50">
              <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                {e.period_start === e.period_end ? fmtDate(e.period_start) : `${fmtDate(e.period_start)} – ${fmtDate(e.period_end)}`}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{money(e.amount)}</td>
              <td className="px-4 py-3">
                <Pill tone="slate">Entered</Pill>
              </td>
              <td className="max-w-[14rem] truncate px-4 py-3 text-slate-500">{e.note || "—"}</td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setDialog({ entry: e })} aria-label="Edit entry">
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                    aria-label="Delete entry"
                    onClick={() =>
                      confirm({
                        title: "Delete this ad revenue entry?",
                        description: `${money(e.amount)} will be removed from your revenue reports.`,
                        confirmLabel: "Delete",
                        destructive: true,
                        action: async () => {
                          await adminApi.deleteAdRevenue(e.id);
                          toast.success("Entry deleted.");
                          reload();
                          onChanged();
                        },
                      })
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </td>
            </tr>
          ))}
          {imported.length > 0 && (
            <tr className="bg-amber-50/40">
              <td className="px-4 py-3 text-slate-700">
                {imported.length} day{imported.length === 1 ? "" : "s"} ({fmtDate(imported[imported.length - 1].period_start)} –{" "}
                {fmtDate(imported[0].period_end)})
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                {money(imported.reduce((s, e) => s + e.amount, 0))}
              </td>
              <td className="px-4 py-3">
                <Pill tone="amber">AdSense</Pill>
              </td>
              <td className="px-4 py-3 text-slate-500">Imported automatically</td>
              <td />
            </tr>
          )}
          {manual.length === 0 && imported.length === 0 && (
            <EmptyRow cols={5} loading={loading && !data}>
              No ad revenue recorded yet.
            </EmptyRow>
          )}
        </tbody>
      </TableShell>
      <AdEntryDialog
        open={!!dialog}
        entry={dialog?.entry ?? null}
        onOpenChange={(o) => !o && setDialog(null)}
        onSaved={() => {
          reload();
          onChanged();
        }}
      />
      {confirmDialog}
    </Card>
  );
}

/* ── Section ────────────────────────────────────────────────── */
export function RevenueSection({ refreshKey }: { refreshKey: number }) {
  const [range, setRange] = React.useState<RevenueRange>("30d");
  const [bump, setBump] = React.useState(0);
  const [view, setView] = React.useState<"revenue" | "signups">("revenue");
  const { data: r, error, loading } = useAdminData(() => adminApi.revenue(range), [range, refreshKey, bump]);
  const long = RANGES.find((x) => x.key === range)!.long;
  const vs = `vs previous ${RANGES.find((x) => x.key === range)!.label}`;

  const chart = r ? revenueChart(r) : null;
  const k = r?.kpis;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          Showing {long}
          {r ? ` (${fmtDate(r.start)} – ${fmtDate(r.end)}, India time)` : ""}.
        </p>
        <RangePicker value={range} onChange={setRange} />
      </div>
      <ErrorNote error={error} />

      {!r ? (
        loading && (
          <div className="flex items-center justify-center gap-2 py-24 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" /> Crunching the numbers…
          </div>
        )
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <KpiCard label="Total revenue" value={money(k!.revenue.value)} delta={k!.revenue} hint={vs} icon={IndianRupee} />
            <KpiCard
              label="Plan sales"
              value={money(k!.plan_revenue.value)}
              delta={k!.plan_revenue}
              hint={`${k!.orders.value} order${k!.orders.value === 1 ? "" : "s"}`}
              icon={ShoppingBag}
              accent="text-violet-600 bg-violet-50"
            />
            <KpiCard
              label="Ad revenue"
              value={money(k!.ad_revenue.value)}
              delta={k!.ad_revenue}
              hint="from free-plan ads"
              icon={Megaphone}
              accent="text-amber-600 bg-amber-50"
            />
            <KpiCard
              label="Free → paid"
              value={percent(k!.conversion_rate.value)}
              delta={k!.conversion_rate}
              hint={`${r.funnel.paid} of ${r.funnel.signups} new sign-ups paid`}
              icon={TrendingUp}
              accent="text-emerald-600 bg-emerald-50"
            />
            <KpiCard label="Average order" value={money(k!.avg_order.value)} delta={k!.avg_order} icon={Wallet} accent="text-sky-600 bg-sky-50" />
            <KpiCard
              label="New paying customers"
              value={k!.new_customers.value.toLocaleString()}
              delta={k!.new_customers}
              hint="first purchase"
              icon={Sparkles}
              accent="text-pink-600 bg-pink-50"
            />
            <KpiCard label="New sign-ups" value={k!.signups.value.toLocaleString()} delta={k!.signups} icon={UserPlus} accent="text-indigo-600 bg-indigo-50" />
            <KpiCard
              label="Coupon discounts"
              value={money(k!.discount.value)}
              delta={k!.discount}
              invert
              hint={k!.free_activations.value ? `${k!.free_activations.value} free activation${k!.free_activations.value === 1 ? "" : "s"}` : "given away"}
              icon={BadgePercent}
              accent="text-orange-600 bg-orange-50"
            />
          </div>

          <Card
            title={view === "revenue" ? "Revenue over time" : "Sign-ups over time"}
            actions={
              <div role="tablist" className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                {(
                  [
                    ["revenue", "Revenue"],
                    ["signups", "Sign-ups"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={view === key}
                    onClick={() => setView(key)}
                    className={cn(
                      "min-h-7 rounded-md px-2.5 text-xs font-semibold",
                      view === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-600",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            {view === "revenue" ? (
              <>
                <Legend series={chart!.series} />
                <div className="mt-3">
                  <StackedBarChart
                    data={chart!.data}
                    series={chart!.series}
                    format={(n, compact) => money(n, compact)}
                    ariaLabel={`Revenue for ${long}: total ${money(k!.revenue.value)}`}
                  />
                </div>
              </>
            ) : (
              <StackedBarChart
                data={r.series.map((s) => ({ label: s.label, values: { signups: s.signups } }))}
                series={[{ key: "signups", label: "Sign-ups", color: "#4f46e5" }]}
                format={(n) => Math.round(n).toLocaleString()}
                emptyText="No sign-ups in this period."
                ariaLabel={`Sign-ups for ${long}: ${k!.signups.value}`}
              />
            )}
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="Revenue by plan">
              <BarList
                items={r.by_plan.map((b) => ({
                  key: b.key,
                  label: b.name,
                  value: b.revenue,
                  color: chart!.series.find((s) => s.key === b.key)?.color,
                  sub: `${b.orders} order${b.orders === 1 ? "" : "s"} · ${percent(b.revenue / Math.max(1, k!.plan_revenue.value), 0)} of plan sales`,
                }))}
                format={(n) => money(n)}
                empty="No plan sales in this period."
              />
            </Card>
            <Card title="Free → paid">
              <div className="space-y-4">
                <BarList
                  items={[
                    { key: "s", label: "Signed up in this period", value: r.funnel.signups, color: "#94a3b8" },
                    { key: "p", label: "…and bought a plan", value: r.funnel.paid, color: "#16a34a" },
                  ]}
                  format={(n) => n.toLocaleString()}
                />
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                  <Users className="h-5 w-5 shrink-0 text-slate-400" />
                  <p className="text-sm text-slate-600">
                    <b className="text-slate-900">{r.customers.paying_now.toLocaleString()}</b> of{" "}
                    {r.customers.total_users.toLocaleString()} users are on a paid plan right now (
                    {percent(r.customers.rate)}).
                  </p>
                </div>
              </div>
            </Card>
          </div>

          <Card title="Coupons in this period">
            <TableShell minWidth={560}>
              <THead cols={["Coupon", { label: "Uses", right: true }, { label: "Earned", right: true }, { label: "Given away", right: true }, "Return"]} />
              <tbody className="divide-y divide-slate-100">
                {r.coupons.map((c) => {
                  const total = c.revenue + c.discount;
                  return (
                    <tr key={c.code}>
                      <td className="px-4 py-3">
                        <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-sm font-semibold">{c.code}</code>
                      </td>
                      <td className="px-4 py-3 text-right">{c.uses}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-emerald-700">{money(c.revenue)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-orange-700">{money(c.discount)}</td>
                      <td className="px-4 py-3">
                        <div className="flex h-2 w-28 overflow-hidden rounded-full bg-orange-100" title={`${percent(total ? c.revenue / total : 0, 0)} of list price collected`}>
                          <div className="h-full bg-emerald-500" style={{ width: `${total ? (c.revenue / total) * 100 : 0}%` }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {r.coupons.length === 0 && <EmptyRow cols={5}>No coupons were used in this period.</EmptyRow>}
              </tbody>
            </TableShell>
            <p className="mt-2 text-xs text-slate-400">
              Earned = what customers paid with the coupon. Given away = the discount. The bar shows how much of the full
              price you collected.
            </p>
          </Card>

          <AdRevenueCard refreshKey={refreshKey} onChanged={() => setBump((b) => b + 1)} />
        </>
      )}
    </div>
  );
}
