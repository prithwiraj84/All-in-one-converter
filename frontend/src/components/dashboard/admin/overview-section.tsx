"use client";

import * as React from "react";
import { ArrowRight, CheckCircle2, CircleDashed, Cpu, HardDrive, IndianRupee, MemoryStick, RefreshCw, UserPlus, Users } from "lucide-react";
import { cn, formatBytes } from "@/lib/utils";
import { adminApi, type OverviewResp } from "@/lib/admin-api";
import { usePlans } from "@/providers/plans-provider";
import { BarList, KpiCard, Legend, StackedBarChart, money, percent, planColorMap } from "./charts";
import { revenueChart } from "./revenue-section";
import { Card, ErrorNote, PlanBadge, fmtDateTime, useAdminData } from "./shared";

function Meter({ label, pct, detail, icon: Icon }: { label: string; pct: number | null | undefined; detail: string; icon: typeof Cpu }) {
  const p = Math.max(0, Math.min(100, pct ?? 0));
  const color = p > 85 ? "bg-red-500" : p > 60 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 font-medium text-slate-600">
          <Icon className="h-4 w-4 text-slate-400" /> {label}
        </span>
        <span className="font-semibold text-slate-900">{pct == null ? "—" : `${Math.round(p)}%`}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${p}%` }} />
      </div>
      <p className="mt-1 text-xs text-slate-400">{detail}</p>
    </div>
  );
}

function LinkButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
      {children} <ArrowRight className="h-3.5 w-3.5" />
    </button>
  );
}

export function OverviewDashboard({
  overview,
  refreshKey,
  go,
}: {
  overview: OverviewResp;
  refreshKey: number;
  go: (section: string) => void;
}) {
  const { data: r, error, loading } = useAdminData(() => adminApi.revenue("30d"), [refreshKey]);
  const { get, plans } = usePlans();
  const s = overview.stats;
  const sys = overview.system;
  const chart = r ? revenueChart(r) : null;
  // Same plan colors as the revenue chart (catalog order).
  const order = r?.plans.map((p) => p.key) ?? plans.map((p) => p.key);
  const colors = planColorMap([...order, ...Object.keys(s.plans ?? {}).filter((k) => !order.includes(k))]);
  const planCounts = Object.entries(s.plans ?? {})
    .filter(([, n]) => n != null)
    .sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))
    .map(([key, n]) => ({ key, label: get(key)?.name ?? key, value: n ?? 0, color: colors[key] }));

  return (
    <div className="space-y-5">
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          label="Revenue · 30 days"
          value={r ? money(r.kpis.revenue.value) : loading ? "…" : "—"}
          delta={r?.kpis.revenue}
          hint="vs previous 30 days"
          icon={IndianRupee}
        />
        <KpiCard
          label="New users · 30 days"
          value={r ? r.kpis.signups.value.toLocaleString() : loading ? "…" : "—"}
          delta={r?.kpis.signups}
          hint={`${(s.users ?? 0).toLocaleString()} in total`}
          icon={UserPlus}
          accent="text-indigo-600 bg-indigo-50"
        />
        <KpiCard
          label="Paying customers"
          value={r ? r.customers.paying_now.toLocaleString() : loading ? "…" : "—"}
          hint={r ? `${percent(r.customers.rate)} of all users` : undefined}
          icon={Users}
          accent="text-emerald-600 bg-emerald-50"
        />
        <KpiCard
          label="Conversions today"
          value={(s.conversions_today ?? 0).toLocaleString()}
          hint={`${(s.conversions ?? 0).toLocaleString()} all-time`}
          icon={RefreshCw}
          accent="text-sky-600 bg-sky-50"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Revenue · last 30 days" actions={<LinkButton onClick={() => go("revenue")}>Full report</LinkButton>}>
            {chart ? (
              <>
                <Legend series={chart.series} />
                <div className="mt-3">
                  <StackedBarChart
                    data={chart.data}
                    series={chart.series}
                    format={(n, compact) => money(n, compact)}
                    height={220}
                    ariaLabel={`Revenue for the last 30 days: ${money(r!.kpis.revenue.value)}`}
                  />
                </div>
              </>
            ) : (
              <div className="h-[244px] animate-pulse rounded-xl bg-slate-100" />
            )}
          </Card>
        </div>
        <Card title="People per plan" actions={<LinkButton onClick={() => go("plans")}>Plans</LinkButton>}>
          <BarList items={planCounts} format={(n) => n.toLocaleString()} empty="No users yet." />
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Recent payments" actions={<LinkButton onClick={() => go("payments")}>All payments</LinkButton>}>
            <ul className="divide-y divide-slate-100">
              {(r?.recent ?? []).slice(0, 6).map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                    <IndianRupee className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{p.user_email ?? "Deleted account"}</p>
                    <p className="text-xs text-slate-400">{fmtDateTime(p.created_at)}</p>
                  </div>
                  <PlanBadge plan={p.plan} />
                  <span className="w-20 shrink-0 text-right text-sm font-semibold text-slate-900">
                    {p.amount ? money(p.amount) : "Free"}
                  </span>
                </li>
              ))}
              {r && r.recent.length === 0 && <li className="py-8 text-center text-sm text-slate-400">No payments in the last 30 days.</li>}
              {!r && loading && <li className="py-8 text-center text-sm text-slate-400">Loading…</li>}
            </ul>
          </Card>
        </div>
        <Card title="Server health" actions={<LinkButton onClick={() => go("system")}>Details</LinkButton>}>
          <div className="space-y-4">
            <Meter label="CPU" pct={sys.cpu_percent} detail={`${sys.cpu_count ?? "?"} vCPU`} icon={Cpu} />
            <Meter
              label="Memory"
              pct={sys.memory_percent}
              detail={sys.memory_used && sys.memory_total ? `${formatBytes(sys.memory_used)} of ${formatBytes(sys.memory_total)}` : "—"}
              icon={MemoryStick}
            />
            <Meter
              label="Disk"
              pct={sys.disk_percent}
              detail={sys.disk_used && sys.disk_total ? `${formatBytes(sys.disk_used)} of ${formatBytes(sys.disk_total)}` : "—"}
              icon={HardDrive}
            />
            <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-slate-100 pt-3 text-xs">
              {Object.entries(overview.integrations)
                .filter(([, v]) => typeof v === "boolean")
                .map(([k, v]) => (
                  <li key={k} className="flex items-center gap-1.5 capitalize text-slate-600">
                    {v ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <CircleDashed className="h-3.5 w-3.5 text-slate-300" />}
                    {k}
                  </li>
                ))}
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
}
