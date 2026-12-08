"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, Loader2, Send, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminApi, type EmailTestResult } from "@/lib/admin-api";
import { Card, ErrorNote, Field, Pill, useAdminData } from "./shared";

const PROVIDER: Record<string, string> = { resend: "Resend", smtp: "SMTP" };

/** Admin → Email: is sending set up right, and a test email with the exact reason if it fails. */
export function EmailSection({ refreshKey }: { refreshKey: number }) {
  const { data, error, loading } = useAdminData(() => adminApi.emailStatus(), [refreshKey]);
  const [to, setTo] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<EmailTestResult | null>(null);
  const [testError, setTestError] = React.useState<string | null>(null);

  async function test(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setTestError(null);
    setResult(null);
    try {
      setResult(await adminApi.sendTestEmail(to.trim()));
    } catch (err) {
      setTestError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <ErrorNote error={error} />
      <Card
        title="Email delivery"
        actions={
          data &&
          (data.ready ? <Pill tone="green">Ready</Pill> : <Pill tone="red">{data.provider ? "Needs attention" : "Not set up"}</Pill>)
        }
      >
        {!data ? (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />} Checking…
          </p>
        ) : (
          <div className="space-y-4">
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500">Provider</dt>
                <dd className="font-medium text-slate-800">
                  {data.provider ? PROVIDER[data.provider] : "None"}
                  {data.fallback_smtp && <span className="text-slate-500"> (SMTP as backup)</span>}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-slate-500">Sends from (EMAIL_FROM)</dt>
                <dd className="break-all font-medium text-slate-800">{data.sender || "—"}</dd>
              </div>
            </dl>
            {data.problems.map((p) => (
              <p key={p} className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {p}
              </p>
            ))}
            {data.ready && (
              <p className="flex items-center gap-2 text-sm text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Set up correctly. Emails are sent the moment something happens — send a test
                to be sure.
              </p>
            )}
          </div>
        )}
      </Card>

      <Card title="Send a test email">
        <form onSubmit={test} className="space-y-3">
          <Field label="Send to" htmlFor="e-to" hint="Leave empty to send it to your own admin email.">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input id="e-to" type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="Your admin email" />
              <Button type="submit" disabled={busy} className="shrink-0">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send test
              </Button>
            </div>
          </Field>
          {testError && <p className="text-sm text-red-600">{testError}</p>}
          {result &&
            (result.sent ? (
              <div className="flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Handed to {result.status.provider ? PROVIDER[result.status.provider] : "the provider"} in {result.seconds}s for{" "}
                  <b>{result.to}</b>. It should arrive within a few seconds — check spam if it doesn&apos;t.
                </p>
              </div>
            ) : (
              <div className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                <p className="flex items-center gap-2 font-semibold">
                  <XCircle className="h-4 w-4" /> Not sent to {result.to}
                </p>
                {result.hint && <p>{result.hint}</p>}
                {result.error && <p className="break-words font-mono text-xs text-red-700">{result.error}</p>}
              </div>
            ))}
        </form>
      </Card>

      <Card title="Sign-up and password emails">
        <p className="text-sm text-slate-600">
          Confirm-your-email, password-reset and magic-link emails are sent by <b>Supabase</b>, not by this server. Supabase&apos;s
          built-in sender is limited to a few emails an hour and is often slow. To make them instant, open Supabase →{" "}
          <b>Authentication → Emails → SMTP Settings</b>, turn on custom SMTP and enter Resend&apos;s details: host{" "}
          <code className="rounded bg-slate-100 px-1">smtp.resend.com</code>, port{" "}
          <code className="rounded bg-slate-100 px-1">465</code>, username{" "}
          <code className="rounded bg-slate-100 px-1">resend</code>, password = your Resend API key, and the same sender address
          as above. Then raise the email limit under <b>Authentication → Rate Limits</b>.
        </p>
      </Card>
    </div>
  );
}
