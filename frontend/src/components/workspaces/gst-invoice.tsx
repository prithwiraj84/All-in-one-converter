"use client";

import { useState } from "react";
import { BadgeIndianRupee, PenLine, Plus, Trash2, X } from "lucide-react";
import { rupees, STATES, today, validGstin } from "@/lib/docs/india";
import { buildInvoice, charges, invoiceTotals, INVOICE_TITLES, isIntra, type InvoiceData, type InvoiceItem } from "@/lib/docs/invoice";
import { slugify } from "@/lib/generators/shared";
import { Button } from "@/components/ui/button";
import { ColorField, Notice, SelectField, ToggleField } from "@/components/generators/generator-ui";
import { AreaField, DocMaker, Field, NumberField, PictureField, Section, useDraft } from "./doc-maker";
import { SignatureDialog } from "./signature-dialog";

const ITEM: InvoiceItem = { name: "", hsn: "", qty: 1, unit: "", rate: 0, discount: 0, gst: 18 };
const RATES = [0, 0.25, 1.5, 3, 5, 12, 18, 28, 40];
const EMPTY: InvoiceData = {
  kind: "tax", number: "INV-001", date: "", due: "",
  seller: { name: "", address: "", gstin: "", state: "", phone: "", email: "" },
  buyer: { name: "", address: "", gstin: "", state: "", phone: "" },
  shipTo: "", place: "", supply: "normal", composition: false, reverse: false, inclusive: false, roundOff: true,
  items: [ITEM], upi: "", bank: "", notes: "", terms: "", logo: "", signature: "", color: "#1e3a8a",
};
const stateOptions = (first: string) => [{ label: first, value: "" }, ...STATES.map(([value, label]) => ({ value, label: `${label} (${value})` }))];

export function GstInvoice({ slug }: { slug: string }) {
  const { data: saved, set, clear } = useDraft<InvoiceData>("gst-invoice", EMPTY);
  const [signing, setSigning] = useState(false);
  const d = saved.date ? saved : { ...saved, date: today() };
  const totals = invoiceTotals(d);
  const gst = d.kind === "tax" || d.kind === "proforma";

  const gstin = (who: "seller" | "buyer") => (value: string) => {
    const v = value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15);
    const code = v.slice(0, 2);
    // The state is part of the number, so there's no need to choose it as well.
    const state = STATES.some(([c]) => c === code) ? code : d[who].state;
    set({ [who]: { ...d[who], gstin: v, state } });
  };
  const gstinError = (v: string) => v !== "" && !validGstin(v) && (v.length < 15 ? "A GSTIN has 15 characters." : "This GSTIN isn't valid. Check it for a typing mistake.");
  const item = (i: number, change: Partial<InvoiceItem>) => set({ items: d.items.map((it, n) => (n === i ? { ...it, ...change } : it)) });
  const badNumber = !/^[A-Za-z0-9/-]{1,16}$/.test(d.number) && "Use up to 16 letters, digits, - and /. GST rules allow nothing else.";

  const missing = [
    !d.seller.name && "your business name", !d.seller.address && "your address", d.kind !== "plain" && d.kind !== "proforma" && !d.seller.gstin && "your GSTIN",
    d.kind !== "plain" && [d.seller.gstin, d.buyer.gstin].some((v) => v && !validGstin(v)) && "a corrected GSTIN",
    gst && !d.seller.state && "your state", !d.buyer.name && "the customer's name", !d.items.some((i) => i.name && i.rate > 0) && "an item with a price",
  ].filter(Boolean) as string[];

  return (
    <DocMaker
      slug={slug} icon={BadgeIndianRupee} title="GST Invoice Maker" description="Tax invoice, bill of supply or quotation"
      build={() => buildInvoice(d)} version={JSON.stringify(d)} filename={`${slugify(`${INVOICE_TITLES[d.kind]}-${d.number}`)}.pdf`}
      saveLabel="Download invoice PDF" onClear={clear} disabled={missing.length > 0}
      aside={
        <>
          <p className="text-center text-sm" aria-live="polite">Total <strong>{rupees(totals.total)}</strong>{totals.taxed && totals.tax > 0 && <span className="text-muted-foreground"> with {isIntra(d) ? "CGST and SGST" : "IGST"} of {rupees(totals.tax)}</span>}</p>
          {missing.length > 0 && <Notice tone="info">Still needed: {missing.join(", ")}.</Notice>}
          {gst && !d.buyer.gstin && totals.taxable >= 50000 && (!d.buyer.address || !d.buyer.state) && (
            <Notice>For a customer without a GSTIN, an invoice of ₹50,000 or more must show their address and state.</Notice>
          )}
        </>
      }
    >
      <Section title="Invoice">
        <SelectField
          id="kind" label="Type" value={d.kind} onChange={(v) => set({ kind: v as InvoiceData["kind"] })}
          options={[
            { value: "tax", label: "Tax invoice (you charge GST)" }, { value: "supply", label: "Bill of supply (composition scheme or exempt goods)" },
            { value: "plain", label: "Invoice (you're not registered for GST)" }, { value: "proforma", label: "Proforma invoice or quotation" },
          ]}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="inv-no" label="Invoice number" value={d.number} onChange={(number) => set({ number })} error={d.kind !== "proforma" && badNumber} />
          <Field id="inv-date" label="Date" type="date" value={d.date} onChange={(date) => set({ date })} />
          <Field id="inv-due" label="Due date (optional)" type="date" value={d.due} onChange={(due) => set({ due })} />
        </div>
        {d.kind === "supply" && <ToggleField label="I'm in the composition scheme" hint="Prints the sentence the rules require." checked={d.composition} onChange={(composition) => set({ composition })} />}
      </Section>

      <Section title="Your business">
        <PictureField label="Add your logo" value={d.logo} onChange={(logo) => set({ logo })} />
        <Field id="s-name" label="Business name" value={d.seller.name} onChange={(name) => set({ seller: { ...d.seller, name } })} autoComplete="organization" />
        <AreaField id="s-address" label="Address" rows={2} value={d.seller.address} onChange={(address) => set({ seller: { ...d.seller, address } })} />
        <div className="grid gap-3 sm:grid-cols-2">
          {d.kind !== "plain" && <Field id="s-gstin" label="GSTIN" value={d.seller.gstin} onChange={gstin("seller")} error={gstinError(d.seller.gstin)} spellCheck={false} />}
          <SelectField id="s-state" label="State" value={d.seller.state} onChange={(state) => set({ seller: { ...d.seller, state } })} options={stateOptions("Choose your state")} />
          <Field id="s-phone" label="Phone (optional)" type="tel" value={d.seller.phone} onChange={(phone) => set({ seller: { ...d.seller, phone } })} />
          <Field id="s-email" label="Email (optional)" type="email" value={d.seller.email} onChange={(email) => set({ seller: { ...d.seller, email } })} />
        </div>
      </Section>

      <Section title="Customer">
        <Field id="b-name" label="Name" value={d.buyer.name} onChange={(name) => set({ buyer: { ...d.buyer, name } })} />
        <AreaField id="b-address" label="Address" rows={2} value={d.buyer.address} onChange={(address) => set({ buyer: { ...d.buyer, address } })} />
        <div className="grid gap-3 sm:grid-cols-2">
          {d.kind !== "plain" && <Field id="b-gstin" label="GSTIN (if they have one)" value={d.buyer.gstin} onChange={gstin("buyer")} error={gstinError(d.buyer.gstin)} spellCheck={false} />}
          <SelectField id="b-state" label="State" value={d.buyer.state} onChange={(state) => set({ buyer: { ...d.buyer, state } })} options={stateOptions("Choose a state")} />
          <Field id="b-phone" label="Phone (optional)" type="tel" value={d.buyer.phone} onChange={(phone) => set({ buyer: { ...d.buyer, phone } })} />
          {gst && d.supply === "normal" && <SelectField id="place" label="Place of supply" value={d.place} onChange={(place) => set({ place })} options={stateOptions("Same as the customer's state")} />}
        </div>
        <AreaField id="ship" label="Delivery address, if different (optional)" rows={2} value={d.shipTo} onChange={(shipTo) => set({ shipTo })} />
      </Section>

      <Section title="Items" hint={gst && d.supply === "normal" ? "GST is split into CGST and SGST for the same state, and IGST for another state." : undefined}>
        {d.items.map((it, i) => (
          <div key={i} className="space-y-3 rounded-xl border border-border p-3">
            <div className="flex items-end gap-2">
              <Field id={`i${i}-name`} className="flex-1" label={`Item ${i + 1}`} value={it.name} onChange={(name) => item(i, { name })} placeholder="What you sold" />
              {d.items.length > 1 && <Button variant="ghost" size="icon" aria-label={`Remove item ${i + 1}`} onClick={() => set({ items: d.items.filter((_, n) => n !== i) })}><Trash2 /></Button>}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <NumberField id={`i${i}-qty`} label="Quantity" value={it.qty} onChange={(qty) => item(i, { qty })} max={1e7} />
              <Field id={`i${i}-unit`} label="Unit" value={it.unit} maxLength={8} onChange={(unit) => item(i, { unit })} placeholder="pcs, kg, hrs" />
              <NumberField id={`i${i}-rate`} label="Price for one" value={it.rate} onChange={(rate) => item(i, { rate })} />
              {gst && charges(d) && (
                <SelectField id={`i${i}-gst`} label="GST" value={String(it.gst)} onChange={(v) => item(i, { gst: Number(v) })} options={RATES.map((r) => ({ value: String(r), label: `${r}%${r === 12 || r === 28 ? " (before 22 Sep 2025)" : ""}` }))} />
              )}
              {d.kind !== "plain" && <Field id={`i${i}-hsn`} label="HSN or SAC" value={it.hsn} inputMode="numeric" maxLength={8} onChange={(v) => item(i, { hsn: v.replace(/\D/g, "") })} />}
              <NumberField id={`i${i}-disc`} label="Discount %" value={it.discount} max={100} onChange={(discount) => item(i, { discount })} />
            </div>
          </div>
        ))}
        <Button variant="outline" className="w-full" onClick={() => set({ items: [...d.items, { ...ITEM, gst: d.items.at(-1)?.gst ?? 18 }] })} disabled={d.items.length >= 100}><Plus /> Add an item</Button>
        {gst && charges(d) && !d.reverse && <ToggleField label="My prices already include GST" checked={d.inclusive} onChange={(inclusive) => set({ inclusive })} />}
        <ToggleField label="Round the total to a full rupee" checked={d.roundOff} onChange={(roundOff) => set({ roundOff })} />
      </Section>

      {gst && (
        <Section title="Special cases">
          <SelectField
            id="supply" label="Export or SEZ" value={d.supply} onChange={(v) => set({ supply: v as InvoiceData["supply"] })}
            options={[{ value: "normal", label: "No, a normal sale in India" }, { value: "igst", label: "Yes, IGST is charged" }, { value: "lut", label: "Yes, under LUT or bond (no IGST)" }]}
          />
          {d.supply === "normal" && <ToggleField label="Reverse charge" hint="The customer pays the GST to the government, so it isn't added to the total." checked={d.reverse} onChange={(reverse) => set({ reverse })} />}
        </Section>
      )}

      <Section title="Payment and signature">
        <Field id="upi" label="UPI ID (adds a QR code to scan)" value={d.upi} onChange={(upi) => set({ upi: upi.trim() })} placeholder="yourname@bank" spellCheck={false} error={d.upi !== "" && !/^[\w.-]{2,}@[a-zA-Z][\w.-]+$/.test(d.upi) && "A UPI ID looks like name@bank."} />
        <AreaField id="bank" label="Bank details (optional)" value={d.bank} onChange={(bank) => set({ bank })} placeholder={"Account name\nAccount number\nIFSC code"} />
        <AreaField id="notes" label="Notes (optional)" rows={2} value={d.notes} onChange={(notes) => set({ notes })} />
        <AreaField id="terms" label="Terms (optional)" rows={2} value={d.terms} onChange={(terms) => set({ terms })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Signature</p>
            {d.signature ? (
              <div className="flex h-11 items-center gap-2 rounded-lg border border-border bg-white px-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.signature} alt="Your signature" className="h-8 max-w-32 object-contain" />
                <Button variant="ghost" size="sm" className="ml-auto text-slate-600" onClick={() => set({ signature: "" })}><X /> Remove</Button>
              </div>
            ) : (
              <Button variant="outline" className="w-full" onClick={() => setSigning(true)}><PenLine /> Add your signature</Button>
            )}
          </div>
          <ColorField id="inv-color" label="Colour" value={d.color} onChange={(color) => set({ color })} />
        </div>
      </Section>
      <Notice tone="info">This tool makes the PDF. It doesn&apos;t register an e-invoice (IRN) or file a return, and it isn&apos;t tax advice. Check rates and HSN codes with your accountant.</Notice>
      <SignatureDialog open={signing} onClose={() => setSigning(false)} onDone={(sig) => { set({ signature: sig.src }); setSigning(false); }} />
    </DocMaker>
  );
}
