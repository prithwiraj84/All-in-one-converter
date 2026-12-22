"use client";

import { Home } from "lucide-react";
import { PAN, rupees, today } from "@/lib/docs/india";
import { buildRentReceipts, rentMonths, STAMP_ABOVE, type RentData } from "@/lib/docs/rent";
import { Button } from "@/components/ui/button";
import { Notice, SelectField } from "@/components/generators/generator-ui";
import { AreaField, DocMaker, Field, NumberField, Section, useDraft } from "./doc-maker";

const EMPTY: RentData = { tenant: "", landlord: "", pan: "", address: "", rent: 0, from: "", to: "", mode: "bank", day: 0, start: 1 };

/** The Indian financial year (April to March) that contains today. */
function financialYear(): [string, string] {
  const [y, m] = today().split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return [`${start}-04`, `${start + 1}-03`];
}

export function RentReceipt({ slug }: { slug: string }) {
  const { data: saved, set, clear } = useDraft<RentData>("rent-receipt", EMPTY);
  const now = today().slice(0, 7);
  const d = { ...saved, from: saved.from || now, to: saved.to || saved.from || now };
  const months = rentMonths(d.from, d.to);
  const [fyFrom, fyTo] = financialYear();
  const future = d.to > now;
  const missing = [!d.tenant && "your name", !d.landlord && "the landlord's name", !d.address && "the address", !d.rent && "the rent", !months.length && "the months"].filter(Boolean) as string[];

  return (
    <DocMaker
      slug={slug} icon={Home} title="Rent Receipt Maker" description="Monthly receipts for your HRA claim"
      build={() => buildRentReceipts(d)} version={JSON.stringify(d)} filename={`rent-receipts-${d.from}-to-${d.to}.pdf`}
      saveLabel={`Download ${months.length || ""} receipt${months.length === 1 ? "" : "s"}`} onClear={clear} disabled={missing.length > 0 || (d.pan !== "" && !PAN.test(d.pan))}
      aside={missing.length > 0 && <Notice tone="info">Still needed: {missing.join(", ")}.</Notice>}
    >
      <Section title="Who and where">
        <Field id="tenant" label="Your name (tenant)" value={d.tenant} onChange={(tenant) => set({ tenant })} autoComplete="name" />
        <AreaField id="address" label="Address of the rented home" rows={2} value={d.address} onChange={(address) => set({ address })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="landlord" label="Landlord's name" value={d.landlord} onChange={(landlord) => set({ landlord })} />
          <Field id="pan" label="Landlord's PAN (optional)" value={d.pan} maxLength={10} spellCheck={false} onChange={(v) => set({ pan: v.toUpperCase().replace(/[^A-Z0-9]/g, "") })} error={d.pan !== "" && !PAN.test(d.pan) && "A PAN looks like ABCDE1234F."} />
        </div>
        {d.rent * 12 > 100000 && !d.pan && <Notice>If you pay more than ₹1,00,000 in rent in a year, you need the landlord&apos;s PAN to claim HRA. At {rupees(d.rent)} a month, a full year is {rupees(d.rent * 12)}.</Notice>}
      </Section>
      <Section title="Rent">
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField id="rent" label="Rent for one month (₹)" value={d.rent} onChange={(rent) => set({ rent })} max={1e8} />
          <SelectField id="mode" label="Paid by" value={d.mode} onChange={(mode) => set({ mode })} options={[{ value: "bank", label: "Bank transfer" }, { value: "upi", label: "UPI" }, { value: "cheque", label: "Cheque" }, { value: "cash", label: "Cash" }]} />
          <Field id="from" label="First month" type="month" value={d.from} onChange={(from) => set({ from, ...(d.to < from ? { to: from } : {}) })} />
          <Field id="to" label="Last month" type="month" value={d.to} min={d.from} onChange={(to) => set({ to })} error={d.to < d.from && "This is before the first month."} />
        </div>
        <Button variant="outline" size="sm" className="h-auto min-h-9 whitespace-normal py-2" onClick={() => set({ from: fyFrom, to: fyTo })}>Use this financial year (Apr {fyFrom.slice(0, 4)} to Mar {fyTo.slice(0, 4)})</Button>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField id="day" label="Date on each receipt" value={String(d.day)} onChange={(v) => set({ day: Number(v) })} options={[{ value: "0", label: "Last day of the month" }, ...Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: `Day ${i + 1} of the month` }))]} />
          <NumberField id="start" label="First receipt number" value={d.start} onChange={(start) => set({ start: Math.round(start) })} max={99999} />
        </div>
        {future && <Notice tone="info">Some of these months are still to come. Ask your landlord to sign each receipt only after the rent is paid.</Notice>}
        {d.mode === "cash" && d.rent > STAMP_ABOVE && <Notice tone="info">Cash receipts above ₹5,000 usually need a revenue stamp, so there is a space for one.</Notice>}
      </Section>
      <Notice tone="info">Your landlord signs the printed receipts. Only make receipts for rent that was really paid.</Notice>
    </DocMaker>
  );
}
