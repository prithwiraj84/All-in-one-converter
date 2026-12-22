"use client";

import { useState } from "react";
import { ArrowRightLeft, Copy, Ruler } from "lucide-react";
import { toast } from "sonner";
import { convertUnit, showNumber, UNIT_GROUPS } from "@/lib/units";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/generators/generator-ui";
import { WorkspaceCard } from "./workspace-ui";

export function UnitConverter({ slug }: { slug: string }) {
  const [groupId, setGroupId] = useState(UNIT_GROUPS[0].id);
  const group = UNIT_GROUPS.find((g) => g.id === groupId)!;
  const [pair, setPair] = useState<[string, string]>(group.start);
  const [text, setText] = useState("1");
  const value = Number(text.replace(/,/g, ""));
  const valid = text.trim() !== "" && Number.isFinite(value);
  const from = group.units.find((x) => x.id === pair[0])!;
  const to = group.units.find((x) => x.id === pair[1])!;
  const options = group.units.map((x) => ({ value: x.id, label: x.label }));
  const result = valid ? showNumber(convertUnit(value, from, to)) : "";

  async function copy(v: string) {
    try {
      await navigator.clipboard.writeText(v.replace(/,/g, ""));
      toast.success("Copied");
    } catch {
      toast.error("Your browser didn't allow copying.");
    }
  }

  return (
    <WorkspaceCard slug={slug} icon={Ruler} title="Unit Converter" description="Metric, imperial and Indian units">
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What to convert">
          {UNIT_GROUPS.map((g) => (
            <button key={g.id} type="button" role="radio" aria-checked={g.id === groupId} onClick={() => { setGroupId(g.id); setPair(g.start); }} className={cn("min-h-10 rounded-full border px-3.5 text-sm font-medium", g.id === groupId ? "border-primary bg-primary/5 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
              {g.label}
            </button>
          ))}
        </div>
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto_1fr]">
          <div className="space-y-1.5">
            <Label htmlFor="unit-value">Number</Label>
            <Input id="unit-value" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} aria-invalid={!valid} />
          </div>
          <SelectField id="unit-from" label="From" value={pair[0]} onChange={(v) => setPair([v, pair[1]])} options={options} />
          <Button variant="outline" size="icon" className="h-11 w-11" aria-label="Swap the units" onClick={() => setPair([pair[1], pair[0]])}><ArrowRightLeft /></Button>
          <SelectField id="unit-to" label="To" value={pair[1]} onChange={(v) => setPair([pair[0], v])} options={options} />
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-4" aria-live="polite">
          <p className="min-w-0 flex-1 break-words">
            {valid ? (
              <><span className="text-sm text-muted-foreground">{showNumber(value)} {from.label} =</span><br /><span className="font-display text-2xl font-semibold">{result}</span> {to.label}</>
            ) : (
              <span className="text-sm text-muted-foreground">Type a number to convert it.</span>
            )}
          </p>
          {valid && <Button variant="outline" size="icon" aria-label="Copy the result" onClick={() => void copy(result)}><Copy /></Button>}
        </div>
        {valid && (
          <div>
            <p className="mb-2 text-sm font-medium">The same amount in every unit</p>
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {group.units.filter((x) => x.id !== from.id).map((x) => (
                <li key={x.id} className="flex items-baseline justify-between gap-3 border-b border-border py-2 text-sm">
                  <span className="text-muted-foreground">{x.label}</span>
                  <span className="break-all text-right font-medium tabular-nums">{showNumber(convertUnit(value, from, x))}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {groupId === "area" && <p className="text-xs text-muted-foreground">Bigha and katha are left out on purpose: their size changes from state to state.</p>}
      </div>
    </WorkspaceCard>
  );
}
