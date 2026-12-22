"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Copy, Loader2, MessageSquareText, Send } from "lucide-react";
import { toast } from "sonner";
import { askDocument, type ChatTurn } from "@/lib/api";
import { baseName } from "@/lib/canvas";
import { getTool } from "@/lib/tools-registry";
import { cn } from "@/lib/utils";
import { useServerRun } from "@/hooks/use-server-run";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Notice } from "@/components/generators/generator-ui";
import { Busy, FileStart, SaveButton, StartOver, WorkspaceCard } from "./workspace-ui";

interface Doc {
  id: string;
  name: string;
  pages: number;
  suggestions: string[];
}

export function ChatWithPdf({ slug }: { slug: string }) {
  const tool = getTool(slug)!;
  const { run, busy: opening } = useServerRun();
  const [doc, setDoc] = useState<Doc | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [left, setLeft] = useState(0);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const current = useRef<string | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const docId = doc?.id;

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [turns, asking]);

  // On a phone the page heading fills half the screen, so bring the chat up.
  useEffect(() => {
    if (docId && window.matchMedia("(max-width: 639px)").matches) card.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [docId]);

  async function open(files: File[]) {
    const result = await run(tool, files.slice(0, 1));
    const meta = result?.meta as { doc_id?: string; pages?: number; questions?: string[]; questions_left?: number } | undefined;
    if (!result || !meta?.doc_id) return;
    current.current = meta.doc_id;
    setDoc({ id: meta.doc_id, name: files[0].name, pages: meta.pages ?? 0, suggestions: meta.questions ?? [] });
    setLeft(meta.questions_left ?? 0);
    setTurns([{ role: "assistant", text: result.text ?? "Your document is ready. Ask anything about it." }]);
    setError(null);
  }

  async function ask(text: string) {
    const q = text.trim();
    if (!q || !doc || asking) return;
    const before = turns;
    setTurns([...before, { role: "user", text: q }]);
    setQuestion("");
    setAsking(true);
    setError(null);
    try {
      const r = await askDocument(doc.id, q, before.slice(-8).map((t) => ({ ...t, text: t.text.slice(0, 8000) })));
      if (current.current !== doc.id) return; // another document was opened meanwhile
      setTurns((t) => [...t, { role: "assistant", text: r.answer }]);
      setLeft(r.questions_left);
    } catch (err) {
      if (current.current !== doc.id) return;
      setTurns(before);
      setQuestion(q); // nothing typed is lost
      setError((err as Error).message);
    } finally {
      setAsking(false);
    }
  }

  function close() {
    current.current = null;
    setDoc(null);
    setTurns([]);
    setQuestion("");
    setError(null);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Your browser didn't allow copying. Select the text instead.");
    }
  }

  return (
    <WorkspaceCard cardRef={card} slug={slug} icon={MessageSquareText} title="Chat with PDF" description={doc ? `${doc.name}${doc.pages > 1 ? `, ${doc.pages} pages` : ""}` : "Answers with page numbers"} actions={doc && <StartOver onClick={close} label="Different document" />}>
      {opening ? (
        <Busy>Reading your document. This can take up to a minute…</Busy>
      ) : !doc ? (
        <FileStart slug={slug} title="Chat with PDF" accept={tool.accept} onFiles={(f) => void open(f)} note="Your document is sent to our server, and its text goes to our AI provider to answer your questions. Please don't use it for secrets." />
      ) : (
        <div className="mx-auto max-w-3xl space-y-4">
          <div ref={list} className="max-h-[50svh] min-h-32 space-y-4 overflow-y-auto overscroll-contain rounded-xl bg-surface p-3 sm:max-h-[60vh] sm:min-h-64 sm:p-4" role="log" aria-live="polite" aria-label="Conversation">
            {turns.map((t, i) => (
              <div key={i} className={cn("group flex", t.role === "user" && "justify-end")}>
                <div className={cn("max-w-[88%] whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-sm leading-relaxed", t.role === "user" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border border-border bg-card")}>
                  {t.text}
                  {t.role === "assistant" && i > 0 && (
                    <button type="button" onClick={() => void copy(t.text)} className="mt-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"><Copy className="h-3.5 w-3.5" /> Copy</button>
                  )}
                </div>
              </div>
            ))}
            {asking && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Looking through the document…</p>}
          </div>
          {turns.length === 1 && doc.suggestions.length > 0 && !asking && (
            <div className="flex flex-wrap gap-2">
              {doc.suggestions.map((q) => <button key={q} type="button" onClick={() => void ask(q)} className="rounded-full border border-border bg-card px-3.5 py-2 text-left text-sm hover:border-primary/50 hover:text-primary">{q}</button>)}
            </div>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); void ask(question); }} className="flex items-end gap-2">
            <Textarea
              value={question} rows={2} maxLength={2000} placeholder="Ask about this document" aria-label="Your question" disabled={left <= 0} className="min-h-0 flex-1 resize-none"
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void ask(question);
                }
              }}
            />
            <Button type="submit" variant="gradient" size="icon" aria-label="Ask" disabled={!question.trim() || asking || left <= 0} className="h-11 w-11 shrink-0"><Send /></Button>
          </form>
          <p className="text-xs text-muted-foreground">
            {left > 0 ? `${left} question${left === 1 ? "" : "s"} left for this document.` : "You've asked all the questions for this document. Open it again to continue."} AI can be wrong, so check important answers on the page it names.
          </p>
          {turns.length > 2 && (
            <SaveButton slug={slug} label="Download the conversation" make={async () => ({
              blob: new Blob([`${doc.name}\n\n${turns.map((t) => `${t.role === "user" ? "Question" : "Answer"}:\n${t.text}`).join("\n\n")}\n`], { type: "text/plain;charset=utf-8" }),
              filename: `${baseName(doc.name)}-chat.txt`,
            })} />
          )}
        </div>
      )}
    </WorkspaceCard>
  );
}
