"use client";

import * as React from "react";
import { Eye, Loader2, Pencil, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useUser } from "@/hooks/use-user";
import { formatBytes } from "@/lib/utils";
import { adminApi, type AdminUser, type PlanName, type UserChanges, type UserDetail } from "@/lib/admin-api";
import {
  EmptyRow,
  ErrorNote,
  Field,
  PLAN_DURATIONS,
  usePlanOptions,
  type PlanOption,
  PlanBadge,
  Pill,
  SearchInput,
  TableShell,
  THead,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  fmtNum,
  statusTone,
  useAdminData,
  useConfirm,
} from "./shared";

/** Plan + validity picker shared by "Add user" and "Edit user". */
function PlanPicker({
  plan,
  days,
  onPlan,
  onDays,
  idPrefix,
  options,
}: {
  options: PlanOption[];
  plan: PlanName;
  days: number;
  onPlan: (p: PlanName) => void;
  onDays: (d: number) => void;
  idPrefix: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Plan" htmlFor={`${idPrefix}-plan`}>
        <Select id={`${idPrefix}-plan`} value={plan} onChange={(e) => onPlan(e.target.value as PlanName)}>
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.name}
            </option>
          ))}
        </Select>
      </Field>
      {plan !== "free" && (
        <Field label="Valid for" htmlFor={`${idPrefix}-days`} hint="Starts today. Switch back to Free any time.">
          <Select id={`${idPrefix}-days`} value={days} onChange={(e) => onDays(Number(e.target.value))}>
            {PLAN_DURATIONS.map((d) => (
              <option key={d.days} value={d.days}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
    </div>
  );
}

/** Default validity for a plan: its own period (30 days if unknown). */
function periodOf(options: PlanOption[], key: string | null | undefined): number {
  return options.find((o) => o.key === key)?.period_days ?? 30;
}

/* ── Add user ───────────────────────────────────────────────── */
function AddUserDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: () => void }) {
  const planOptions = usePlanOptions();
  const [email, setEmail] = React.useState("");
  const [name, setName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [plan, setPlan] = React.useState<PlanName>("free");
  const [days, setDays] = React.useState(30);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setEmail("");
      setName("");
      setPassword("");
      setPlan("free");
      setDays(30);
      setError(null);
    }
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await adminApi.createUser({
        email,
        name: name || undefined,
        password: password || undefined,
        plan,
        days: plan === "free" ? undefined : days,
      });
      toast.success(res.invited ? `Invite sent to ${res.email}.` : `${res.email} can now sign in.`);
      onOpenChange(false);
      onCreated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>Add a user</DialogTitle>
            <DialogDescription>
              Create an account for someone who asked for one, optionally on a paid plan. They should read the Terms and
              Privacy Policy, which apply to their account.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            <Field label="Email address" htmlFor="new-email">
              <Input id="new-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="off" />
            </Field>
            <Field label="Name (optional)" htmlFor="new-name">
              <Input id="new-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" />
            </Field>
            <Field
              label="Password (optional)"
              htmlFor="new-password"
              hint={
                password
                  ? "They can sign in right away — ask them to change it afterwards. An invite is more private."
                  : "Recommended: leave empty and we'll email them an invite link to choose their own password."
              }
            >
              <Input id="new-password" type="text" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} maxLength={72} autoComplete="new-password" placeholder="At least 6 characters" />
            </Field>
            <PlanPicker
              options={planOptions}
              plan={plan}
              days={days}
              onPlan={(p) => {
                setPlan(p);
                setDays(periodOf(planOptions, p));
              }}
              onDays={setDays}
              idPrefix="new"
            />
            {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !email}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {password ? "Create user" : "Send invite"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── View / edit user ───────────────────────────────────────── */
function UserDialog({
  userId,
  startEditing,
  onClose,
  onChanged,
  onDelete,
}: {
  userId: string | null;
  startEditing: boolean;
  onClose: () => void;
  onChanged: () => void;
  onDelete: (u: AdminUser) => void;
}) {
  const planOptions = usePlanOptions();
  const [detail, setDetail] = React.useState<UserDetail | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [plan, setPlan] = React.useState<PlanName>("free");
  const [days, setDays] = React.useState(30);
  const [planTouched, setPlanTouched] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const firstField = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!userId) return;
    setDetail(null);
    setLoadError(null);
    setError(null);
    setPlanTouched(false);
    adminApi
      .user(userId)
      .then((d) => {
        setDetail(d);
        setName(d.profile.name ?? "");
        setEmail(d.profile.email ?? "");
        setPlan((d.profile.plan as PlanName) ?? "free");
        setDays(periodOf(planOptions, d.profile.plan));
        if (startEditing) setTimeout(() => firstField.current?.focus(), 50);
      })
      .catch((e) => setLoadError((e as Error).message));
  }, [userId, startEditing]);

  const p = detail?.profile;
  const changes: UserChanges = {};
  if (p) {
    if (name.trim() !== (p.name ?? "")) changes.name = name.trim();
    if (email.trim().toLowerCase() !== (p.email ?? "").toLowerCase()) changes.email = email.trim();
    if (planTouched) {
      changes.plan = plan;
      if (plan !== "free") changes.days = days;
    }
  }
  const dirty = Object.keys(changes).length > 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!userId || !dirty) return;
    setBusy(true);
    setError(null);
    try {
      await adminApi.updateUser(userId, changes);
      toast.success("User updated.");
      onChanged();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!userId} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent wide>
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>{p?.email ?? "User"}</DialogTitle>
            <DialogDescription>
              {p ? `Joined ${fmtDate(p.created_at)}` : "Loading account…"}
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-5">
            {loadError && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}
            {!detail && !loadError && (
              <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin" /> Loading…
              </div>
            )}
            {detail && p && (
              <>
                <section className="space-y-3">
                  <h4 className="text-sm font-semibold text-slate-900">Account</h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Name" htmlFor="edit-name">
                      <Input id="edit-name" ref={firstField} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
                    </Field>
                    <Field label="Email" htmlFor="edit-email" hint="Changing it signs them in with the new address.">
                      <Input id="edit-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                    </Field>
                  </div>
                </section>

                <section className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">Plan</h4>
                    <PlanBadge plan={p.plan} />
                    {p.plan !== "free" && p.pro_until && <span className="text-xs text-slate-500">until {fmtDate(p.pro_until)}</span>}
                  </div>
                  <PlanPicker
                    options={planOptions}
                    plan={plan}
                    days={days}
                    onPlan={(v) => {
                      setPlan(v);
                      setPlanTouched(true);
                      setDays(periodOf(planOptions, v));
                    }}
                    onDays={(d) => {
                      setDays(d);
                      setPlanTouched(true);
                    }}
                    idPrefix="edit"
                  />
                  {planTouched && (
                    <p className="text-xs text-amber-700">
                      {plan === "free" ? "They'll move to the Free plan when you save." : `Saving starts a fresh ${plan} period from today.`}
                    </p>
                  )}
                </section>

                <section className="grid gap-4 lg:grid-cols-3">
                  <MiniList
                    title={`Recent conversions (${detail.conversions.length})`}
                    empty="No conversions yet."
                    rows={detail.conversions.map((c) => ({
                      key: c.id,
                      main: c.tool,
                      sub: fmtDateTime(c.created_at),
                      badge: <Pill tone={statusTone(c.status)}>{c.status}</Pill>,
                    }))}
                  />
                  <MiniList
                    title={`Stored files (${detail.files.length})`}
                    empty="No stored files."
                    rows={detail.files.map((f) => ({
                      key: f.id,
                      main: f.filename,
                      sub: `${formatBytes(f.size)} · ${fmtDate(f.created_at)}`,
                    }))}
                  />
                  <MiniList
                    title={`Payments (${detail.payments.length})`}
                    empty="No payments."
                    rows={detail.payments.map((pay) => ({
                      key: pay.id,
                      main: fmtMoney(pay.amount, pay.currency),
                      sub: `${pay.plan} · ${fmtDate(pay.created_at)}`,
                    }))}
                  />
                </section>
              </>
            )}
            {error && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          </DialogBody>
          <DialogFooter className="sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
              disabled={!p || busy}
              onClick={() => p && onDelete(p)}
            >
              <Trash2 className="h-4 w-4" /> Delete user
            </Button>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
                Close
              </Button>
              <Button type="submit" disabled={!dirty || busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save changes
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MiniList({
  title,
  rows,
  empty,
}: {
  title: string;
  empty: string;
  rows: { key: string; main: string; sub: string; badge?: React.ReactNode }[];
}) {
  return (
    <div className="rounded-xl border border-slate-200">
      <p className="border-b border-slate-100 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <ul className="max-h-56 divide-y divide-slate-100 overflow-y-auto">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-2 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800" title={r.main}>
                {r.main}
              </p>
              <p className="text-xs text-slate-400">{r.sub}</p>
            </div>
            {r.badge}
          </li>
        ))}
        {rows.length === 0 && <li className="px-3 py-6 text-center text-xs text-slate-400">{empty}</li>}
      </ul>
    </div>
  );
}

/* ── Section ────────────────────────────────────────────────── */
export function UsersSection({ refreshKey }: { refreshKey: number }) {
  const planOptions = usePlanOptions();
  const [q, setQ] = React.useState("");
  const [plan, setPlan] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [open, setOpen] = React.useState<{ id: string; edit: boolean } | null>(null);
  const { user: me } = useUser();
  const { confirm, dialog } = useConfirm();
  const { data, error, loading, reload } = useAdminData(() => adminApi.users(q, plan), [q, plan, refreshKey]);
  const users = data?.users ?? [];

  function askDelete(u: AdminUser) {
    confirm({
      title: `Delete ${u.email}?`,
      description: (
        <p>
          This permanently removes their account and everything in it — file list, conversion history, API keys and
          teams they own. Payment records are kept (without the account) because tax law requires it.{" "}
          <b>This can't be undone.</b>
        </p>
      ),
      confirmLabel: "Delete user",
      destructive: true,
      action: async () => {
        await adminApi.deleteUser(u.id);
        toast.success(`${u.email} was deleted.`);
        setOpen(null);
        reload();
      },
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput placeholder="Search by email or name" onSearch={setQ} className="sm:max-w-xs sm:flex-1" />
        <div className="sm:w-40">
          <Select aria-label="Filter by plan" value={plan} onChange={(e) => setPlan(e.target.value)} className="h-10">
            <option value="">All plans</option>
            {planOptions.map((o) => (
              <option key={o.key} value={o.key}>
                {o.name}
              </option>
            ))}
          </Select>
        </div>
        <Button onClick={() => setAdding(true)} className="sm:ml-auto">
          <UserPlus className="h-4 w-4" /> Add user
        </Button>
      </div>

      <ErrorNote error={error} />

      <TableShell minWidth={760}>
        <THead cols={["User", "Plan", { label: "Conversions", right: true }, "Last active", "Joined", { label: "Actions", right: true }]} />
        <tbody className="divide-y divide-slate-100">
          {users.map((u) => (
            <tr key={u.id} className="hover:bg-slate-50">
              <td className="max-w-[16rem] px-4 py-3">
                <button type="button" onClick={() => setOpen({ id: u.id, edit: false })} className="block max-w-full text-left">
                  <p className="truncate font-medium text-slate-900 hover:text-primary">{u.email}</p>
                  {u.name && <p className="truncate text-xs text-slate-400">{u.name}</p>}
                </button>
              </td>
              <td className="px-4 py-3">
                <PlanBadge plan={u.plan} />
                {u.plan !== "free" && u.pro_until && <p className="mt-1 text-[11px] text-slate-400">until {fmtDate(u.pro_until)}</p>}
              </td>
              <td className="px-4 py-3 text-right font-medium">{fmtNum(u.conversions)}</td>
              <td className="px-4 py-3 text-slate-500">{fmtDate(u.last_active)}</td>
              <td className="px-4 py-3 text-slate-500">{fmtDate(u.created_at)}</td>
              <td className="px-4 py-3">
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setOpen({ id: u.id, edit: false })} aria-label={`View ${u.email}`}>
                    <Eye className="h-4 w-4" />
                  </Button>
                  <Button size="sm" variant="ghost" className="h-8 px-2" onClick={() => setOpen({ id: u.id, edit: true })} aria-label={`Edit ${u.email}`}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-red-600 hover:bg-red-50 hover:text-red-700"
                    onClick={() => askDelete(u)}
                    disabled={u.id === me?.id}
                    title={u.id === me?.id ? "You can't delete your own admin account" : undefined}
                    aria-label={`Delete ${u.email}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </td>
            </tr>
          ))}
          {users.length === 0 && (
            <EmptyRow cols={6} loading={loading && !data}>
              {q || plan ? "No users match that search." : "No users yet."}
            </EmptyRow>
          )}
        </tbody>
      </TableShell>
      {data && <p className="text-xs text-slate-400">Showing {users.length} most recent {users.length === 1 ? "user" : "users"}.</p>}

      <AddUserDialog open={adding} onOpenChange={setAdding} onCreated={reload} />
      <UserDialog
        userId={open?.id ?? null}
        startEditing={open?.edit ?? false}
        onClose={() => setOpen(null)}
        onChanged={reload}
        onDelete={askDelete}
      />
      {dialog}
    </div>
  );
}
