"use client";

import * as React from "react";
import { Ban, Check, ChevronDown, Loader2, Pencil, Trash2, UserMinus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, formatBytes } from "@/lib/utils";
import { adminApi, type TeamRow } from "@/lib/admin-api";
import {
  EmptyRow,
  ErrorNote,
  Pill,
  PlanBadge,
  SearchInput,
  TableShell,
  THead,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  statusTone,
  useAdminData,
  useConfirm,
} from "./shared";

function DeleteIcon({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button size="sm" variant="ghost" className="h-8 px-2 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={onClick} aria-label={label} title={label}>
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { key: T; label: string }[] }) {
  return (
    <div role="tablist" className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="tab"
          aria-selected={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn(
            "min-h-9 rounded-md px-3 text-sm font-medium transition-colors",
            value === o.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ── Files & conversion history ─────────────────────────────── */
export function FilesSection({ refreshKey }: { refreshKey: number }) {
  const [view, setView] = React.useState<"files" | "conversions">("files");
  return (
    <div className="space-y-4">
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { key: "files", label: "Stored files" },
          { key: "conversions", label: "Conversion history" },
        ]}
      />
      {view === "files" ? <FilesTable refreshKey={refreshKey} /> : <ConversionsTable refreshKey={refreshKey} />}
    </div>
  );
}

function FilesTable({ refreshKey }: { refreshKey: number }) {
  const [q, setQ] = React.useState("");
  const { confirm, dialog } = useConfirm();
  const { data, error, loading, reload } = useAdminData(() => adminApi.files(q), [q, refreshKey]);
  const files = data?.files ?? [];
  const now = Date.now();

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput placeholder="Search by file name" onSearch={setQ} className="sm:max-w-xs sm:flex-1" />
        <Button
          variant="outline"
          className="sm:ml-auto"
          onClick={() =>
            confirm({
              title: "Clean up expired files?",
              description: "Removes every file record whose download link has already expired. Active files are kept.",
              confirmLabel: "Delete expired",
              destructive: true,
              action: async () => {
                const { deleted } = await adminApi.deleteExpiredFiles();
                toast.success(deleted ? `Removed ${deleted} expired ${deleted === 1 ? "file" : "files"}.` : "Nothing to clean up.");
                reload();
              },
            })
          }
        >
          <Trash2 className="h-4 w-4" /> Delete expired
        </Button>
      </div>
      <ErrorNote error={error} />
      <TableShell minWidth={760}>
        <THead cols={["File", "Owner", { label: "Size", right: true }, "Status", "Uploaded", "Expires", { label: "", right: true }]} />
        <tbody className="divide-y divide-slate-100">
          {files.map((f) => {
            const expired = f.expires_at ? new Date(f.expires_at).getTime() < now : false;
            return (
              <tr key={f.id} className="hover:bg-slate-50">
                <td className="max-w-[14rem] px-4 py-3">
                  <p className="truncate font-medium text-slate-900" title={f.filename}>
                    {f.filename}
                  </p>
                  {f.type && <p className="truncate text-xs text-slate-400">{f.type}</p>}
                </td>
                <td className="max-w-[12rem] truncate px-4 py-3 text-slate-600">{f.user_email ?? "—"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">{formatBytes(f.size)}</td>
                <td className="px-4 py-3">
                  <Pill tone={statusTone(f.status)}>{f.status}</Pill>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDateTime(f.created_at)}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  {expired ? <Pill tone="red">expired</Pill> : <span className="text-slate-500">{fmtDateTime(f.expires_at)}</span>}
                </td>
                <td className="px-4 py-3 text-right">
                  <DeleteIcon
                    label={`Delete ${f.filename}`}
                    onClick={() =>
                      confirm({
                        title: "Delete this file record?",
                        description: (
                          <p className="break-words">
                            “{f.filename}” will disappear from {f.user_email ?? "the user"}'s dashboard. The file itself is
                            erased automatically at its expiry time, as the Privacy Policy promises.
                          </p>
                        ),
                        confirmLabel: "Delete",
                        destructive: true,
                        action: async () => {
                          await adminApi.deleteFile(f.id);
                          toast.success("File deleted.");
                          reload();
                        },
                      })
                    }
                  />
                </td>
              </tr>
            );
          })}
          {files.length === 0 && (
            <EmptyRow cols={7} loading={loading && !data}>
              {q ? "No files match that search." : "No stored files."}
            </EmptyRow>
          )}
        </tbody>
      </TableShell>
      {dialog}
    </div>
  );
}

function ConversionsTable({ refreshKey }: { refreshKey: number }) {
  const [q, setQ] = React.useState("");
  const { confirm, dialog } = useConfirm();
  const { data, error, loading, reload } = useAdminData(() => adminApi.conversions(q), [q, refreshKey]);
  const rows = data?.conversions ?? [];

  return (
    <div className="space-y-4">
      <SearchInput placeholder="Search by tool or file name" onSearch={setQ} className="sm:max-w-xs" />
      <ErrorNote error={error} />
      <TableShell minWidth={760}>
        <THead cols={["Tool", "User", "File", "Status", "When", { label: "", right: true }]} />
        <tbody className="divide-y divide-slate-100">
          {rows.map((c) => (
            <tr key={c.id} className="hover:bg-slate-50">
              <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">{c.tool}</td>
              <td className="max-w-[12rem] truncate px-4 py-3 text-slate-600">{c.user_email ?? "—"}</td>
              <td className="max-w-[14rem] px-4 py-3">
                <p className="truncate text-slate-700" title={c.source_file ?? undefined}>
                  {c.source_file ?? "—"}
                </p>
                {c.error && (
                  <p className="truncate text-xs text-red-500" title={c.error}>
                    {c.error}
                  </p>
                )}
              </td>
              <td className="px-4 py-3">
                <Pill tone={statusTone(c.status)}>{c.status}</Pill>
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDateTime(c.created_at)}</td>
              <td className="px-4 py-3 text-right">
                <DeleteIcon
                  label="Delete history entry"
                  onClick={() =>
                    confirm({
                      title: "Delete this history entry?",
                      description: `The ${c.tool} entry will be removed from ${c.user_email ?? "the user"}'s history and usage stats.`,
                      confirmLabel: "Delete",
                      destructive: true,
                      action: async () => {
                        await adminApi.deleteConversion(c.id);
                        toast.success("History entry deleted.");
                        reload();
                      },
                    })
                  }
                />
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <EmptyRow cols={6} loading={loading && !data}>
              {q ? "Nothing matches that search." : "No conversions yet."}
            </EmptyRow>
          )}
        </tbody>
      </TableShell>
      {dialog}
    </div>
  );
}

/* ── Teams ──────────────────────────────────────────────────── */
function TeamCard({ team, onChanged, confirm }: { team: TeamRow; onChanged: () => void; confirm: ReturnType<typeof useConfirm>["confirm"] }) {
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [name, setName] = React.useState(team.name);
  const [saving, setSaving] = React.useState(false);

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || name.trim() === team.name) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await adminApi.renameTeam(team.id, name.trim());
      toast.success("Team renamed.");
      setEditing(false);
      onChanged();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-0 flex-1">
          {editing ? (
            <form onSubmit={rename} className="flex items-center gap-2">
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus className="h-9 max-w-xs" aria-label="Team name" />
              <Button type="submit" size="sm" className="h-9 px-2.5" disabled={saving} aria-label="Save name">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-9 px-2.5" onClick={() => { setName(team.name); setEditing(false); }} aria-label="Cancel">
                <X className="h-4 w-4" />
              </Button>
            </form>
          ) : (
            <p className="truncate font-semibold text-slate-900">{team.name}</p>
          )}
          <p className="truncate text-xs text-slate-500">
            Owner: {team.owner_email ?? "—"} · created {fmtDate(team.created_at)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          {team.members.length} {team.members.length === 1 ? "member" : "members"}
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
        </button>
        {!editing && (
          <Button size="sm" variant="ghost" className="h-9 px-2" onClick={() => setEditing(true)} aria-label={`Rename ${team.name}`} title="Rename">
            <Pencil className="h-4 w-4" />
          </Button>
        )}
        <DeleteIcon
          label={`Delete ${team.name}`}
          onClick={() =>
            confirm({
              title: `Delete the team “${team.name}”?`,
              description: "All members lose their shared Business access from this team. The owner's own account is not affected.",
              confirmLabel: "Delete team",
              destructive: true,
              action: async () => {
                await adminApi.deleteTeam(team.id);
                toast.success("Team deleted.");
                onChanged();
              },
            })
          }
        />
      </div>
      {open && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {team.members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
              <span className="min-w-0 flex-1 truncate text-sm text-slate-800">{m.email}</span>
              <Pill tone="blue">{m.role}</Pill>
              <Pill tone={statusTone(m.status)}>{m.status}</Pill>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                aria-label={`Remove ${m.email}`}
                title="Remove from team"
                onClick={() =>
                  confirm({
                    title: `Remove ${m.email}?`,
                    description: `They'll lose access to “${team.name}”.`,
                    confirmLabel: "Remove",
                    destructive: true,
                    action: async () => {
                      await adminApi.removeMember(team.id, m.id);
                      toast.success("Member removed.");
                      onChanged();
                    },
                  })
                }
              >
                <UserMinus className="h-4 w-4" />
              </Button>
            </li>
          ))}
          {team.members.length === 0 && <li className="px-4 py-4 text-center text-sm text-slate-400">No members yet.</li>}
        </ul>
      )}
    </div>
  );
}

export function TeamsSection({ refreshKey }: { refreshKey: number }) {
  const { confirm, dialog } = useConfirm();
  const { data, error, loading, reload } = useAdminData(() => adminApi.teams(), [refreshKey]);
  const teams = data?.teams ?? [];
  return (
    <div className="space-y-3">
      <ErrorNote error={error} />
      {loading && !data && (
        <div className="flex items-center justify-center gap-2 py-14 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading…
        </div>
      )}
      {teams.map((t) => (
        <TeamCard key={t.id} team={t} onChanged={reload} confirm={confirm} />
      ))}
      {data && teams.length === 0 && (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center text-sm text-slate-400">
          No teams yet. Business customers create them from their dashboard.
        </p>
      )}
      {dialog}
    </div>
  );
}

/* ── API keys ───────────────────────────────────────────────── */
export function ApiKeysSection({ refreshKey }: { refreshKey: number }) {
  const [q, setQ] = React.useState("");
  const { confirm, dialog } = useConfirm();
  const { data, error, loading, reload } = useAdminData(() => adminApi.apiKeys(q), [q, refreshKey]);
  const keys = data?.keys ?? [];

  return (
    <div className="space-y-4">
      <SearchInput placeholder="Search by key name" onSearch={setQ} className="sm:max-w-xs" />
      <ErrorNote error={error} />
      <TableShell minWidth={780}>
        <THead cols={["Key", "Owner", "Status", "Last used", "Created", { label: "Actions", right: true }]} />
        <tbody className="divide-y divide-slate-100">
          {keys.map((k) => (
            <tr key={k.id} className="hover:bg-slate-50">
              <td className="px-4 py-3">
                <p className="font-medium text-slate-900">{k.name}</p>
                <code className="text-xs text-slate-400">{k.key_prefix}…</code>
              </td>
              <td className="max-w-[12rem] truncate px-4 py-3 text-slate-600">{k.user_email ?? "—"}</td>
              <td className="px-4 py-3">{k.revoked ? <Pill tone="red">revoked</Pill> : <Pill tone="green">active</Pill>}</td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDateTime(k.last_used_at)}</td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDate(k.created_at)}</td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-1">
                  {!k.revoked && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 px-2.5 text-xs"
                      onClick={() =>
                        confirm({
                          title: `Revoke “${k.name}”?`,
                          description: "Apps using this key stop working immediately. The record stays for reference.",
                          confirmLabel: "Revoke key",
                          destructive: true,
                          action: async () => {
                            await adminApi.revokeKey(k.id);
                            toast.success("Key revoked.");
                            reload();
                          },
                        })
                      }
                    >
                      <Ban className="h-3.5 w-3.5" /> Revoke
                    </Button>
                  )}
                  <DeleteIcon
                    label={`Delete ${k.name}`}
                    onClick={() =>
                      confirm({
                        title: `Delete “${k.name}”?`,
                        description: "The key stops working and is removed from the owner's list. This can't be undone.",
                        confirmLabel: "Delete key",
                        destructive: true,
                        action: async () => {
                          await adminApi.deleteKey(k.id);
                          toast.success("Key deleted.");
                          reload();
                        },
                      })
                    }
                  />
                </div>
              </td>
            </tr>
          ))}
          {keys.length === 0 && (
            <EmptyRow cols={6} loading={loading && !data}>
              {q ? "No keys match that search." : "No API keys yet."}
            </EmptyRow>
          )}
        </tbody>
      </TableShell>
      {dialog}
    </div>
  );
}

/* ── Auto-renew subscribers ─────────────────────────────────── */
function AutoRenewList({ refreshKey }: { refreshKey: number }) {
  const { data } = useAdminData(() => adminApi.autoRenew(), [refreshKey]);
  const rows = data?.subscriptions ?? [];
  if (!rows.length) return null;
  return (
    <div className="space-y-2 pt-2">
      <h3 className="text-sm font-semibold text-slate-700">Auto-renew subscriptions ({rows.filter((r) => r.auto_renew).length} active)</h3>
      <TableShell minWidth={620}>
        <THead cols={["Customer", "Plan", "Auto-renew", "Razorpay ID", "Since"]} />
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.razorpay_subscription_id} className="hover:bg-slate-50">
              <td className="max-w-[14rem] truncate px-4 py-3">{r.user_email ?? "—"}</td>
              <td className="px-4 py-3">
                <PlanBadge plan={r.plan} />
              </td>
              <td className="px-4 py-3">{r.auto_renew ? <Pill tone="green">on</Pill> : <Pill tone="slate">{r.status}</Pill>}</td>
              <td className="px-4 py-3">
                <code className="text-xs text-slate-500">{r.razorpay_subscription_id}</code>
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDate(r.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </TableShell>
    </div>
  );
}

/* ── Payments (read-only) ───────────────────────────────────── */
export function PaymentsSection({ refreshKey }: { refreshKey: number }) {
  const { data, error, loading } = useAdminData(() => adminApi.payments(), [refreshKey]);
  const payments = data?.payments ?? [];
  const totals = Object.entries(data?.totals ?? {});

  return (
    <div className="space-y-4">
      <ErrorNote error={error} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Payments</p>
          <p className="mt-1 font-display text-2xl font-bold text-slate-900">{data ? payments.length : "—"}</p>
        </div>
        {totals.map(([cur, amount]) => (
          <div key={cur} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Revenue ({cur})</p>
            <p className="mt-1 font-display text-2xl font-bold text-slate-900">{fmtMoney(amount, cur)}</p>
          </div>
        ))}
      </div>
      <TableShell minWidth={820}>
        <THead cols={["Date", "Customer", "Plan", { label: "Amount", right: true }, "Coupon", "Payment ID"]} />
        <tbody className="divide-y divide-slate-100">
          {payments.map((p) => (
            <tr key={p.id} className="hover:bg-slate-50">
              <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDateTime(p.created_at)}</td>
              <td className="max-w-[14rem] truncate px-4 py-3 text-slate-700">{p.user_email ?? "—"}</td>
              <td className="px-4 py-3">
                <PlanBadge plan={p.plan} />
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                {p.amount ? fmtMoney(p.amount, p.currency) : "Free"}
              </td>
              <td className="whitespace-nowrap px-4 py-3">
                {p.coupon_code ? (
                  <span className="text-xs">
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-800">{p.coupon_code}</code>
                    {p.discount_amount ? <span className="ml-1 text-emerald-700">−{fmtMoney(p.discount_amount, p.currency)}</span> : null}
                  </span>
                ) : (
                  <span className="text-slate-300">—</span>
                )}
              </td>
              <td className="px-4 py-3">
                <code className="text-xs text-slate-500">{p.id}</code>
              </td>
            </tr>
          ))}
          {payments.length === 0 && (
            <EmptyRow cols={6} loading={loading && !data}>
              No payments yet.
            </EmptyRow>
          )}
        </tbody>
      </TableShell>
      <p className="text-xs text-slate-400">
        Payments are read-only so your records always match Razorpay, and they're kept even if a customer deletes their
        account (tax law requires it). Refunds are made in the Razorpay dashboard.
      </p>
      <AutoRenewList refreshKey={refreshKey} />
    </div>
  );
}
