"use client";

import * as React from "react";
import {
  ShieldCheck,
  ShieldAlert,
  Users,
  Wrench,
  Server,
  ScrollText,
  Database,
  Triangle,
  Activity,
  LayoutDashboard,
  RefreshCw,
  Loader2,
  Cpu,
  MemoryStick,
  HardDrive,
  Crown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { API_BASE } from "@/lib/api";
import { cn, formatBytes } from "@/lib/utils";
import {
  AdminError,
  adminFetch,
  setUserPlan,
  type AdminUser,
  type LogEntry,
  type ObservabilityResp,
  type OverviewResp,
  type PlanName,
  type ToolUse,
} from "@/lib/admin-api";

function fmtNum(n: number | null | undefined): string {
  return n == null ? "—" : n.toLocaleString();
}
function fmtUptime(s?: number): string {
  if (!s) return "—";
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [d && `${d}d`, h && `${h}h`, `${m}m`].filter(Boolean).join(" ");
}
function fmtTime(ts: number): string {
  return new Date(ts * 1000).toLocaleTimeString();
}
function fmtDate(s?: string | null): string {
  if (!s) return "—";
  return new Date(s).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

/* ── primitives ─────────────────────────────────────────────── */
function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 font-display text-2xl font-bold text-slate-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-400">{sub}</p>}
    </div>
  );
}

function Gauge({ label, pct, detail, icon: Icon }: { label: string; pct: number | null | undefined; detail: string; icon: typeof Cpu }) {
  const p = Math.max(0, Math.min(100, pct ?? 0));
  const color = p > 85 ? "bg-red-500" : p > 60 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-medium text-slate-600">
          <Icon className="h-4 w-4" /> {label}
        </span>
        <span className="text-sm font-bold text-slate-900">{pct == null ? "—" : `${p}%`}</span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${p}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-slate-400">{detail}</p>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="mb-3 text-sm font-semibold text-slate-700">{title}</h3>
      {children}
    </div>
  );
}

function Dot({ on }: { on: boolean }) {
  return <span className={cn("inline-block h-2 w-2 rounded-full", on ? "bg-emerald-500" : "bg-slate-300")} />;
}

/* ── sections ───────────────────────────────────────────────── */
function Overview({ data }: { data: OverviewResp }) {
  const s = data.stats;
  const sys = data.system;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Total users" value={fmtNum(s.users)} sub={`${fmtNum(s.plans.pro)} Pro · ${fmtNum(s.plans.business)} Business`} />
        <Stat label="Conversions today" value={fmtNum(s.conversions_today)} sub={`${fmtNum(s.conversions)} all-time`} />
        <Stat label="Stored files" value={fmtNum(s.files)} sub="active + expired rows" />
        <Stat label="Storage in use" value={s.storage_used == null ? "—" : formatBytes(s.storage_used)} sub="non-expired files" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Gauge label="CPU" pct={sys.cpu_percent} detail={`${sys.cpu_count ?? "?"} vCPU`} icon={Cpu} />
        <Gauge
          label="Memory"
          pct={sys.memory_percent}
          detail={sys.memory_used && sys.memory_total ? `${formatBytes(sys.memory_used)} / ${formatBytes(sys.memory_total)}` : "—"}
          icon={MemoryStick}
        />
        <Gauge
          label="Disk"
          pct={sys.disk_percent}
          detail={sys.disk_used && sys.disk_total ? `${formatBytes(sys.disk_used)} / ${formatBytes(sys.disk_total)}` : "—"}
          icon={HardDrive}
        />
      </div>
      <Card title="Integrations">
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600">
          {Object.entries(data.integrations).map(([k, v]) => (
            <span key={k} className="flex items-center gap-2">
              {typeof v === "boolean" ? <Dot on={v} /> : null} {k}
              {typeof v === "string" ? <span className="font-medium text-slate-900">: {v}</span> : null}
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}

function PlanBadge({ plan }: { plan: string }) {
  if (plan === "free") return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Free</span>;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-gradient px-2 py-0.5 text-xs font-semibold capitalize text-white">
      <Crown className="h-3 w-3" /> {plan}
    </span>
  );
}

const PLAN_DURATIONS = [
  { days: 30, label: "1 month" },
  { days: 365, label: "1 year" },
] as const;

/** Per-row plan switcher — admin sets a user to free / pro / business, and for
 * paid plans chooses the validity window (1 month or 1 year). Apply commits it
 * (also lets you re-grant/extend a paid plan with a fresh duration). */
function PlanControl({
  user,
  onChanged,
}: {
  user: AdminUser;
  onChanged: () => void | Promise<void>;
}) {
  const [plan, setPlan] = React.useState<PlanName>(user.plan as PlanName);
  const [days, setDays] = React.useState<number>(user.plan === "pro" ? 30 : 365);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const paid = plan !== "free";
  // Enable Apply when switching plans, or to re-grant/extend a paid plan.
  const canApply = plan !== user.plan || paid;

  function pickPlan(p: PlanName) {
    setPlan(p);
    if (p === "pro") setDays(30);
    else if (p === "business") setDays(365);
  }

  async function apply() {
    if (busy || !canApply) return;
    const human = PLAN_DURATIONS.find((d) => d.days === days)?.label ?? `${days} days`;
    const desc = plan === "free" ? "downgrade to Free" : `set ${plan.toUpperCase()} for ${human}`;
    if (!window.confirm(`${desc} for ${user.email}?`)) return;
    setBusy(true);
    setErr(null);
    try {
      await setUserPlan(user.id, plan, paid ? days : undefined);
      await onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const selectCls =
    "rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 outline-none focus:border-slate-900 disabled:opacity-50";

  return (
    <div className="flex items-center gap-1.5">
      <select value={plan} disabled={busy} onChange={(e) => pickPlan(e.target.value as PlanName)} className={selectCls}>
        <option value="free">Free</option>
        <option value="pro">Pro</option>
        <option value="business">Business</option>
      </select>
      {paid && (
        <select value={days} disabled={busy} onChange={(e) => setDays(Number(e.target.value))} className={selectCls}>
          {PLAN_DURATIONS.map((d) => (
            <option key={d.days} value={d.days}>
              {d.label}
            </option>
          ))}
        </select>
      )}
      <Button
        size="sm"
        variant="outline"
        className="h-7 px-2.5 text-xs"
        disabled={busy || !canApply}
        onClick={apply}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Apply"}
      </Button>
      {err && (
        <span title={err} className="cursor-help text-xs font-semibold text-red-500">
          failed
        </span>
      )}
    </div>
  );
}

function UsersTable({
  users,
  onChanged,
}: {
  users: AdminUser[];
  onChanged: () => void | Promise<void>;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-3">User</th>
            <th className="px-4 py-3">Plan</th>
            <th className="px-4 py-3">Manage plan</th>
            <th className="px-4 py-3 text-right">Conversions</th>
            <th className="px-4 py-3">Last active</th>
            <th className="px-4 py-3">Joined</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {users.map((u) => (
            <tr key={u.id} className="hover:bg-slate-50">
              <td className="px-4 py-3">
                <p className="font-medium text-slate-900">{u.email}</p>
                {u.name && <p className="text-xs text-slate-400">{u.name}</p>}
              </td>
              <td className="px-4 py-3">
                <PlanBadge plan={u.plan} />
                {u.plan !== "free" && u.pro_until && (
                  <p className="mt-1 text-[11px] text-slate-400">until {fmtDate(u.pro_until)}</p>
                )}
              </td>
              <td className="px-4 py-3"><PlanControl user={u} onChanged={onChanged} /></td>
              <td className="px-4 py-3 text-right font-medium">{fmtNum(u.conversions)}</td>
              <td className="px-4 py-3 text-slate-500">{fmtDate(u.last_active)}</td>
              <td className="px-4 py-3 text-slate-500">{fmtDate(u.created_at)}</td>
            </tr>
          ))}
          {users.length === 0 && (
            <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">No users yet.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function ToolsList({ tools }: { tools: ToolUse[] }) {
  const max = Math.max(1, ...tools.map((t) => t.uses));
  return (
    <Card title={`Tool usage (${tools.length} tools)`}>
      <div className="space-y-2.5">
        {tools.map((t) => (
          <div key={t.tool} className="flex items-center gap-3">
            <span className="w-44 shrink-0 truncate text-sm text-slate-700">{t.tool}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-brand-gradient" style={{ width: `${(t.uses / max) * 100}%` }} />
            </div>
            <span className="w-12 shrink-0 text-right text-sm font-semibold">{fmtNum(t.uses)}</span>
          </div>
        ))}
        {tools.length === 0 && <p className="py-6 text-center text-sm text-slate-400">No usage recorded yet.</p>}
      </div>
    </Card>
  );
}

function SystemSection({ data }: { data: OverviewResp }) {
  const sys = data.system;
  return (
    <div className="space-y-5">
      {!sys.available && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Live stats need <code>psutil</code> (installed on the deployed backend) — showing limited info here.
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Gauge label="CPU" pct={sys.cpu_percent} detail={`${sys.cpu_count ?? "?"} vCPU · load ${sys.load_avg?.map((l) => l.toFixed(2)).join(" ") ?? "—"}`} icon={Cpu} />
        <Gauge label="Memory" pct={sys.memory_percent} detail={sys.memory_used && sys.memory_total ? `${formatBytes(sys.memory_used)} / ${formatBytes(sys.memory_total)}` : "—"} icon={MemoryStick} />
        <Gauge label="Disk" pct={sys.disk_percent} detail={sys.disk_used && sys.disk_total ? `${formatBytes(sys.disk_used)} / ${formatBytes(sys.disk_total)}` : "—"} icon={HardDrive} />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Uptime" value={fmtUptime(sys.uptime_seconds)} />
        <Stat label="Backend RAM" value={sys.process_memory ? formatBytes(sys.process_memory) : "—"} />
        <Stat label="Threads" value={fmtNum(sys.threads)} />
        <Stat label="Environment" value={String(data.integrations.environment ?? "—")} />
      </div>
      <Card title="Limits & configuration">
        <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-3">
          {Object.entries(data.limits).map(([k, v]) => (
            <div key={k} className="flex items-center justify-between border-b border-slate-100 py-1.5">
              <span className="text-slate-500">{k}</span>
              <span className="font-medium text-slate-900">{String(v)}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

const LOG_SCOPES = [
  { key: "backend", label: "Backend" },
  { key: "frontend", label: "Frontend" },
  { key: "hf-run", label: "HF Container" },
  { key: "hf-build", label: "HF Build" },
] as const;
type LogScope = (typeof LOG_SCOPES)[number]["key"];

function LogsSection() {
  const [scope, setScope] = React.useState<LogScope>("backend");
  const [logs, setLogs] = React.useState<LogEntry[]>([]);
  const [note, setNote] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const isHf = scope === "hf-run" || scope === "hf-build";

  const load = React.useCallback(async () => {
    setBusy(true);
    setNote(null);
    try {
      if (scope === "hf-run" || scope === "hf-build") {
        const kind = scope === "hf-build" ? "build" : "run";
        const r = await adminFetch<{ configured: boolean; error?: string; logs: LogEntry[] }>(
          `/hf-logs?kind=${kind}`,
        );
        if (!r.configured) setNote("Set HF_TOKEN, HF_USERNAME and HF_SPACE on the backend to view HF logs.");
        else if (r.error) setNote(r.error);
        setLogs(r.logs ?? []);
      } else {
        const r = await adminFetch<{ logs: LogEntry[] }>(`/logs?scope=${scope}&limit=400`);
        setLogs(r.logs);
      }
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [scope]);

  React.useEffect(() => {
    load();
    if (isHf) return; // HF logs are a slow streaming fetch — manual refresh only
    const id = window.setInterval(load, 8000);
    return () => window.clearInterval(id);
  }, [load, isHf]);

  const levelColor = (l: string) =>
    l === "ERROR" || l === "CRITICAL" ? "text-red-400" : l === "WARNING" ? "text-amber-400" : "text-slate-400";

  async function sendTest() {
    try {
      await fetch(`${API_BASE}/api/admin/client-error`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "Test log from admin panel", source: "admin-test", level: "info" }),
      });
      setScope("frontend");
      setTimeout(load, 400);
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
          {LOG_SCOPES.map((s) => (
            <button
              key={s.key}
              onClick={() => setScope(s.key)}
              className={cn(
                "min-h-9 rounded-md px-2.5 py-1 text-xs sm:text-sm",
                scope === s.key ? "bg-slate-900 text-white" : "text-slate-600",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={busy}>
          <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} /> Refresh
        </Button>
        <Button variant="ghost" size="sm" onClick={sendTest}>
          Send test log
        </Button>
        <span className="text-xs text-slate-400">{isHf ? "manual · streamed from HF" : "auto-refresh 8s"}</span>
      </div>
      {note && <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">{note}</p>}
      <div className="h-[28rem] overflow-auto rounded-2xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs leading-relaxed">
        {logs.length === 0 ? (
          <p className="p-4 text-center text-slate-500">
            {scope === "frontend"
              ? "No frontend errors captured — that's good. Uncaught JS errors appear here automatically; click “Send test log” to verify the pipeline."
              : isHf
                ? busy
                  ? "Fetching from Hugging Face…"
                  : "No HF logs returned."
                : "No backend logs yet."}
          </p>
        ) : (
          logs.map((l, i) => (
            <div key={i} className="flex gap-2 whitespace-pre-wrap break-all py-0.5">
              <span className="shrink-0 text-slate-600">{fmtTime(l.ts)}</span>
              <span className={cn("w-14 shrink-0 font-semibold", levelColor(l.level))}>{l.level}</span>
              <span className="shrink-0 text-cyan-500">{l.source}</span>
              <span className="text-slate-300">{l.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function SupabaseSection({ data }: { data: OverviewResp }) {
  const s = data.stats;
  const ss = data.supabase_system;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="profiles" value={fmtNum(s.users)} />
        <Stat label="conversions" value={fmtNum(s.conversions)} />
        <Stat label="files" value={fmtNum(s.files)} />
        <Stat label="active storage" value={s.storage_used == null ? "—" : formatBytes(s.storage_used)} />
      </div>

      {ss?.available ? (
        <div>
          <p className="mb-3 text-sm font-semibold text-slate-700">Database instance (live)</p>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Gauge label="CPU (load)" pct={ss.cpu_percent} detail={`load ${ss.load1 ?? "—"} · ${ss.cpus ?? "?"} vCPU`} icon={Cpu} />
            <Gauge
              label="Memory"
              pct={ss.memory_percent}
              detail={ss.memory_used && ss.memory_total ? `${formatBytes(ss.memory_used)} / ${formatBytes(ss.memory_total)}` : "—"}
              icon={MemoryStick}
            />
            <Gauge
              label="Disk"
              pct={ss.disk_percent}
              detail={ss.disk_used && ss.disk_total ? `${formatBytes(ss.disk_used)} / ${formatBytes(ss.disk_total)}` : "—"}
              icon={HardDrive}
            />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Database size" value={ss.db_size ? formatBytes(ss.db_size) : "—"} />
          </div>
        </div>
      ) : (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Live Supabase instance metrics unavailable (check the service-role key / project).
        </p>
      )}
      <Card title="Plan distribution">
        <div className="space-y-2.5">
          {Object.entries(s.plans).map(([plan, n]) => {
            const total = s.users || 1;
            const pct = Math.round(((n ?? 0) / total) * 100);
            return (
              <div key={plan} className="flex items-center gap-3">
                <span className="w-20 shrink-0 text-sm capitalize text-slate-700">{plan}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand-gradient" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-16 shrink-0 text-right text-sm font-semibold">{fmtNum(n)} ({pct}%)</span>
              </div>
            );
          })}
        </div>
      </Card>
      <p className="text-xs text-slate-400">
        Live database/platform metrics are in the Supabase dashboard. These counts are read with the service-role key.
      </p>
    </div>
  );
}

function VercelSection() {
  const [count, setCount] = React.useState<number | null>(null);
  React.useEffect(() => {
    adminFetch<{ logs: LogEntry[] }>("/logs?scope=frontend&limit=400")
      .then((r) => setCount(r.logs.length))
      .catch(() => setCount(null));
  }, []);
  return (
    <div className="space-y-4">
      <Card title="Frontend (Vercel)">
        <p className="text-sm text-slate-600">
          Vercel hosts the frontend <strong>serverlessly</strong> — there is no fixed server, so there is no persistent
          CPU / RAM / disk to report (functions spin up per request and shut down). Bandwidth & invocation usage live in
          the Vercel dashboard; what this panel captures in real time are <strong>client-side JavaScript errors</strong>
          (see the “Logs → frontend” tab).
        </p>
        <div className="mt-4 flex items-center gap-4">
          <Stat label="Captured client errors" value={count == null ? "—" : fmtNum(count)} />
          <a
            href="https://vercel.com/dashboard"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Open Vercel dashboard ↗
          </a>
        </div>
      </Card>
      <p className="text-xs text-slate-400">Tip: see the captured errors under the “Logs → frontend” tab.</p>
    </div>
  );
}

function ObservabilitySection() {
  const [data, setData] = React.useState<ObservabilityResp | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    adminFetch<ObservabilityResp>("/observability")
      .then((d) => alive && setData(d))
      .catch((e) => alive && setErr((e as Error).message));
    return () => {
      alive = false;
    };
  }, []);

  if (err) return <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</p>;
  if (!data)
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading…
      </div>
    );

  const s = data.sentry;
  const m = data.metrics;
  const code = (k: string) => Number(m.by_status?.[k] ?? 0);
  const errors = Object.entries(m.by_status ?? {})
    .filter(([k]) => k.startsWith("4") || k.startsWith("5"))
    .reduce((a, [, v]) => a + v, 0);

  return (
    <div className="space-y-5">
      {/* Sentry */}
      <Card title="Sentry — error tracking">
        {!s.enabled ? (
          <p className="text-sm text-slate-600">
            Not configured. Set <code>SENTRY_DSN</code> in the backend env (and redeploy) to capture exceptions — it&apos;s
            a no-op while blank. Frontend JS errors are still captured under the “Logs → frontend” tab.
          </p>
        ) : (
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center gap-2">
              <Dot on={s.active} />
              <span className="font-medium text-slate-900">
                {s.active ? "Active — capturing errors" : "DSN set, but the SDK isn’t active"}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
              <KV k="Environment" v={s.environment} />
              <KV k="Traces sample rate" v={`${s.traces_sample_rate}`} />
              <KV k="DSN" v={s.dsn_masked ?? "—"} />
            </div>
            <a
              href="https://sentry.io"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Open Sentry dashboard ↗
            </a>
          </div>
        )}
      </Card>

      {/* Prometheus request metrics */}
      <Card title="Request metrics (Prometheus)">
        {!m.enabled ? (
          <p className="text-sm text-slate-600">{m.reason}</p>
        ) : !m.available ? (
          <p className="text-sm text-slate-600">
            Metrics are on (scrape endpoint <code>/metrics</code>) but no requests have been recorded yet — make a few
            conversions and refresh.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <Stat label="Total requests" value={fmtNum(m.total_requests ?? 0)} />
              <Stat label="Error rate" value={`${m.error_rate ?? 0}%`} sub={`${fmtNum(errors)} 4xx/5xx`} />
              <Stat label="Successful (2xx)" value={fmtNum(code("2xx"))} />
              <Stat label="Server errors (5xx)" value={fmtNum(code("5xx"))} />
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-slate-500">Top endpoints</p>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Endpoint</th>
                      <th className="px-3 py-2 text-right font-medium">Requests</th>
                      <th className="px-3 py-2 text-right font-medium">Avg latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(m.endpoints ?? []).map((e) => (
                      <tr key={e.handler} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-mono text-xs text-slate-700">{e.handler}</td>
                        <td className="px-3 py-2 text-right text-slate-900">{fmtNum(e.count)}</td>
                        <td className="px-3 py-2 text-right text-slate-600">{e.avg_ms} ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-400">
          Raw Prometheus scrape: <code>{m.endpoint ?? "/metrics"}</code> — point Grafana here for dashboards.
        </p>
      </Card>
    </div>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between border-b border-slate-100 py-1.5">
      <span className="text-slate-500">{k}</span>
      <span className="max-w-[60%] truncate font-medium text-slate-900" title={v}>
        {v}
      </span>
    </div>
  );
}

/* ── shell ──────────────────────────────────────────────────── */
const TABS = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "users", label: "Users", icon: Users },
  { key: "tools", label: "Tools", icon: Wrench },
  { key: "system", label: "System", icon: Server },
  { key: "observability", label: "Observability", icon: Activity },
  { key: "logs", label: "Logs", icon: ScrollText },
  { key: "supabase", label: "Supabase", icon: Database },
  { key: "vercel", label: "Vercel", icon: Triangle },
] as const;

type TabKey = (typeof TABS)[number]["key"];


/** Shown instead of the panel when access is refused (not an admin, panel
 *  disabled, or the session expired). */
function AccessNotice({ error }: { error: AdminError }) {
  const title =
    error.status === 404 ? "Admin panel is turned off" : error.status === 401 ? "Please sign in again" : "No admin access";
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-xl bg-amber-100 text-amber-600">
        <ShieldAlert className="h-6 w-6" />
      </span>
      <p className="font-display text-lg font-semibold text-slate-900">{title}</p>
      <p className="max-w-md text-sm text-slate-500">{error.message}</p>
    </div>
  );
}

/**
 * Admin panel, shown in the dashboard (?tab=admin) to users whose email is in
 * the backend's ADMIN_EMAILS. The sidebar link is only a convenience — every
 * request is authorized again on the server.
 */
export function AdminPanel() {
  const [tab, setTab] = React.useState<TabKey>("overview");
  const [overview, setOverview] = React.useState<OverviewResp | null>(null);
  const [users, setUsers] = React.useState<AdminUser[] | null>(null);
  const [tools, setTools] = React.useState<ToolUse[] | null>(null);
  const [err, setErr] = React.useState<Error | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);

  const refresh = React.useCallback(async () => {
    setRefreshing(true);
    setErr(null);
    try {
      const [o, u, t] = await Promise.all([
        adminFetch<OverviewResp>("/overview"),
        adminFetch<{ users: AdminUser[] }>("/users"),
        adminFetch<{ tools: ToolUse[] }>("/tools"),
      ]);
      setOverview(o);
      setUsers(u.users);
      setTools(t.tools);
    } catch (e) {
      setErr(e as Error);
    } finally {
      setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    refresh();
  }, [refresh]);

  const accessError = err instanceof AdminError && [401, 403, 404].includes(err.status) ? err : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-gradient text-white">
              <ShieldCheck className="h-5 w-5" />
            </span>
            Admin Panel
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Users, plans, usage and system health — visible only to admin accounts.
          </p>
        </div>
        {!accessError && (
          <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing} className="self-start sm:self-auto">
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} /> Refresh
          </Button>
        )}
      </div>

      {accessError ? (
        <AccessNotice error={accessError} />
      ) : (
        <>
          <nav
            aria-label="Admin sections"
            className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                aria-pressed={tab === t.key}
                className={cn(
                  "inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors",
                  tab === t.key
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
                )}
              >
                <t.icon className="h-4 w-4" /> {t.label}
              </button>
            ))}
          </nav>

          {err && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err.message}</p>}

          {!overview ? (
            !err && (
              <div className="flex items-center justify-center gap-2 py-20 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin" /> Loading…
              </div>
            )
          ) : (
            <>
              {tab === "overview" && <Overview data={overview} />}
              {tab === "users" && <UsersTable users={users ?? []} onChanged={refresh} />}
              {tab === "tools" && <ToolsList tools={tools ?? []} />}
              {tab === "system" && <SystemSection data={overview} />}
              {tab === "observability" && <ObservabilitySection />}
              {tab === "logs" && <LogsSection />}
              {tab === "supabase" && <SupabaseSection data={overview} />}
              {tab === "vercel" && <VercelSection />}
            </>
          )}
        </>
      )}
    </div>
  );
}
