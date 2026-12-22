"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronRight, FileUp, LogIn } from "lucide-react";
import { useFavorites } from "@/hooks/use-favorites";
import { useUser } from "@/hooks/use-user";
import { getCategory } from "@/lib/categories";
import { forgetRecentTools, recentTools } from "@/lib/recent-tools";
import type { Tool } from "@/lib/tools-registry";
import { cn } from "@/lib/utils";

const DropDialog = dynamic(() => import("@/components/tools/drop-dialog").then((m) => m.DropDialog), { ssr: false });

/** "Good evening, Asha". Filled in on the device, which knows the local time. */
export function Greeting() {
  const { user } = useUser();
  const [part, setPart] = useState("");
  useEffect(() => {
    const h = new Date().getHours();
    setPart(h >= 5 && h < 12 ? "Good morning" : h >= 12 && h < 17 ? "Good afternoon" : "Good evening");
  }, []);
  const first = String(user?.user_metadata?.full_name ?? "").trim().split(/\s+/)[0];
  return <p className="min-h-6 text-[15px] text-muted-foreground">{part && (first ? `${part}, ${first}` : part)}</p>;
}

/** Start from the file instead of the tool. */
export function OpenFile() {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[] | null>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="flex w-full items-center gap-4 rounded-2xl bg-gradient-to-r from-primary to-secondary p-4 text-left text-white shadow-card transition-transform active:scale-[0.99]"
      >
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/20">
          <FileUp className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">Open a file</span>
          <span className="block text-sm text-white/90">See what you can do with it</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0" />
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        aria-label="Open a file"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length) setFiles(picked);
        }}
      />
      {files && <DropDialog files={files} onClose={() => setFiles(null)} />}
    </>
  );
}

function ToolRow({ title, tools, action }: { title: string; tools: Tool[]; action?: ReactNode }) {
  return (
    <section className="mt-7">
      <div className="flex min-h-9 items-center justify-between">
        <h2 className="text-base font-bold">{title}</h2>
        {action}
      </div>
      <ul className="no-scrollbar -mx-4 mt-1 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {tools.map((t) => (
          <li key={t.slug} className="snap-start">
            <Link href={`/${t.slug}`} className="flex min-h-12 items-center gap-2.5 whitespace-nowrap rounded-xl border border-border bg-card py-2 pl-2 pr-3.5 text-sm font-medium active:bg-muted">
              <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white", getCategory(t.category).gradient)}>
                <t.icon className="h-4 w-4" />
              </span>
              {t.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Recently used and favourite tools. Nothing shows until there are some. */
export function MyTools() {
  const { favorites } = useFavorites();
  const [recent, setRecent] = useState<string[]>([]);
  const [getTool, setGetTool] = useState<((slug: string) => Tool | undefined) | null>(null);
  const any = recent.length > 0 || favorites.length > 0;

  useEffect(() => setRecent(recentTools()), []);
  useEffect(() => {
    if (any) void import("@/lib/tools-registry").then((m) => setGetTool(() => m.getTool), () => undefined);
  }, [any]);

  if (!getTool) return null;
  const find = (slugs: string[]) => slugs.map(getTool).filter((t): t is Tool => Boolean(t));
  const starred = find(favorites);
  const used = find(recent);
  return (
    <>
      {used.length > 0 && (
        <ToolRow
          title="Recently used"
          tools={used}
          action={
            <button
              type="button"
              onClick={() => {
                forgetRecentTools();
                setRecent([]);
              }}
              className="min-h-10 px-1 text-sm font-medium text-muted-foreground"
            >
              Clear
            </button>
          }
        />
      )}
      {starred.length > 0 && <ToolRow title="Favourites" tools={starred} />}
    </>
  );
}

export function SignInCard() {
  const { user, loading } = useUser();
  if (loading || user) return null;
  return (
    <Link href="/login" prefetch={false} className="mt-7 flex items-center gap-3 rounded-2xl border border-border bg-card p-4 active:bg-muted">
      <LogIn className="h-5 w-5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-semibold">Sign in to download your files</span>
        <span className="block text-muted-foreground">It&apos;s free, and your favourites follow you.</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}
