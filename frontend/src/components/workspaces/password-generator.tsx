"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { easyPassword, pin, randomPassword, strength, type CharSet } from "@/lib/passwords";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { RangeField, Segmented, ToggleField } from "@/components/generators/generator-ui";
import { WorkspaceCard } from "./workspace-ui";

const KINDS: { id: CharSet; label: string }[] = [
  { id: "upper", label: "Capital letters (A-Z)" }, { id: "lower", label: "Small letters (a-z)" }, { id: "digits", label: "Numbers (0-9)" }, { id: "symbols", label: "Symbols (!@#$)" },
];

export function PasswordGenerator({ slug }: { slug: string }) {
  const [mode, setMode] = useState<"random" | "easy" | "pin">("random");
  const [length, setLength] = useState(16);
  const [words, setWords] = useState(4);
  const [pinLength, setPinLength] = useState(6);
  const [sets, setSets] = useState<CharSet[]>(["upper", "lower", "digits", "symbols"]);
  const [clear, setClear] = useState(true);
  const [list, setList] = useState<{ value: string; bits: number }[]>([]);

  const make = useCallback(() => {
    setList(Array.from({ length: 5 }, () => (mode === "random" ? randomPassword(length, sets, clear) : mode === "easy" ? easyPassword(words) : pin(pinLength))));
  }, [mode, length, words, pinLength, sets, clear]);
  useEffect(make, [make]);

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Password copied");
    } catch {
      toast.error("Your browser didn't allow copying. Select the password instead.");
    }
  }

  const [main, ...others] = list;
  const s = strength(main?.bits ?? 0);
  return (
    <WorkspaceCard slug={slug} icon={KeyRound} title="Password Generator" description="Made on your device, never sent or saved">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
          <p className="select-all break-all text-center font-mono text-xl font-semibold sm:text-2xl" aria-label="Your new password">{main?.value || "Choose at least one kind of character"}</p>
          {mode !== "pin" && (
            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full transition-all", s.tone)} style={{ width: `${s.share}%` }} /></div>
              <span className="text-sm font-medium">{s.label}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={make}><RefreshCw /> New one</Button>
            <Button variant="gradient" onClick={() => void copy(main.value)} disabled={!main?.value}><Copy /> Copy</Button>
          </div>
        </div>
        <Segmented className="w-full" value={mode} onChange={setMode} options={[{ value: "random", label: "Strongest" }, { value: "easy", label: "Easy to type" }, { value: "pin", label: "PIN" }]} />
        {mode === "random" && (
          <div className="space-y-4">
            <RangeField id="pw-length" label="Length" value={length} min={8} max={64} onChange={setLength} format={(v) => `${v} characters`} />
            <div className="grid gap-2 sm:grid-cols-2">
              {KINDS.map((k) => <ToggleField key={k.id} label={k.label} checked={sets.includes(k.id)} onChange={(on) => setSets((all) => (on ? KINDS.map((x) => x.id).filter((x) => x === k.id || all.includes(x)) : all.filter((x) => x !== k.id)))} />)}
            </div>
            <ToggleField label="Leave out characters that look alike" hint="I, l, 1, O, 0, o" checked={clear} onChange={setClear} />
          </div>
        )}
        {mode === "easy" && <RangeField id="pw-words" label="Length" value={words} min={3} max={7} onChange={setWords} format={(v) => `${v} made-up words`} />}
        {mode === "pin" && (
          <>
            <RangeField id="pin-length" label="Length" value={pinLength} min={4} max={12} onChange={setPinLength} format={(v) => `${v} digits`} />
            <p className="text-xs text-muted-foreground">Use a PIN only where wrong tries are limited, such as a card or a phone.</p>
          </>
        )}
        {others.length > 0 && main?.value && (
          <div>
            <p className="mb-2 text-sm font-medium">More choices</p>
            <ul className="divide-y divide-border rounded-xl border border-border">
              {others.map((p) => (
                <li key={p.value} className="flex items-center gap-2 px-3 py-1.5">
                  <span className="min-w-0 flex-1 select-all break-all font-mono text-sm">{p.value}</span>
                  <Button variant="ghost" size="icon" aria-label="Copy this password" onClick={() => void copy(p.value)}><Copy /></Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Use a different password for every account and keep them in a password manager. We can&apos;t see or recover the ones made here.</p>
      </div>
    </WorkspaceCard>
  );
}
