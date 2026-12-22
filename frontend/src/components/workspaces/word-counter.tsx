"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Copy, FileText, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { TEXT_ACTIONS, textStats, topWords } from "@/lib/text-stats";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { WorkspaceCard } from "./workspace-ui";

function minutes(m: number): string {
  const s = Math.round(m * 60);
  return s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} sec` : ""}`;
}

export function WordCounter({ slug }: { slug: string }) {
  const [text, setText] = useState("");
  const [undo, setUndo] = useState<string | null>(null);
  const deferred = useDeferredValue(text); // typing stays smooth in long texts
  const stats = useMemo(() => textStats(deferred), [deferred]);
  const top = useMemo(() => topWords(deferred), [deferred]);

  const change = (next: string) => {
    setUndo(text);
    setText(next);
  };
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Your browser didn't allow copying. Select the text instead.");
    }
  }

  return (
    <WorkspaceCard slug={slug} icon={FileText} title="Word Counter" description="Counts as you type, in any language">
      <div className="space-y-5">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([["Words", stats.words], ["Characters", stats.characters], ["Without spaces", stats.noSpaces], ["Sentences", stats.sentences]] as const).map(([label, n]) => (
            <div key={label} className="rounded-xl border border-border bg-surface px-4 py-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-display text-2xl font-semibold tabular-nums">{n.toLocaleString("en-IN")}</dd>
            </div>
          ))}
        </dl>
        <Textarea value={text} onChange={(e) => { setText(e.target.value); setUndo(null); }} placeholder="Type or paste your text here" aria-label="Your text" className="min-h-72 leading-relaxed" autoFocus />
        <div className="flex flex-wrap gap-2">
          {TEXT_ACTIONS.map((a) => <Button key={a.label} variant="outline" size="sm" disabled={!text} onClick={() => change(a.run(text))}>{a.label}</Button>)}
          {undo !== null && <Button variant="ghost" size="sm" onClick={() => { setText(undo); setUndo(null); }}><Undo2 /> Undo</Button>}
          <span className="flex-1" />
          <Button variant="outline" size="sm" disabled={!text} onClick={() => void copy()}><Copy /> Copy</Button>
          <Button variant="outline" size="sm" disabled={!text} onClick={() => change("")}><Trash2 /> Clear</Button>
        </div>
        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <ul className="space-y-1.5 text-muted-foreground">
            <li>Paragraphs: <strong className="text-foreground">{stats.paragraphs}</strong></li>
            <li>Reading time: <strong className="text-foreground">{minutes(stats.reading)}</strong></li>
            <li>Speaking time: <strong className="text-foreground">{minutes(stats.speaking)}</strong></li>
          </ul>
          {top.length > 0 && (
            <div>
              <p className="mb-2 text-muted-foreground">Most used words</p>
              <div className="flex flex-wrap gap-1.5">{top.map((w) => <span key={w.word} className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs">{w.word} <strong>{w.count}</strong></span>)}</div>
            </div>
          )}
        </div>
      </div>
    </WorkspaceCard>
  );
}
