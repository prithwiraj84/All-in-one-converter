import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, ChevronRight } from "lucide-react";
import { Greeting, MyTools, OpenFile, SignInCard } from "@/components/pwa/app-home-parts";
import { ToolSearch } from "@/components/tools/tool-search";
import { CATEGORIES, categoryHref, getCategory } from "@/lib/categories";
import { GUIDES_BY_SLUG } from "@/lib/guides";
import { getTool, TOOLS, toolsByCategory } from "@/lib/tools-registry";
import { cn } from "@/lib/utils";

/** Where the installed app opens (see app/manifest.ts). Not meant for search engines. */
export const metadata: Metadata = { title: "Home", robots: { index: false, follow: true } };

/** Short names, so four fit across a small phone. */
const QUICK: [slug: string, label: string][] = [
  ["compress-pdf", "Compress PDF"],
  ["merge-pdf", "Merge PDF"],
  ["jpg-to-pdf", "Photo to PDF"],
  ["pdf-to-word", "PDF to Word"],
  ["edit-pdf", "Edit PDF"],
  ["compress-image-to-kb", "Photo size in KB"],
  ["exam-photo-resizer", "Exam photo"],
  ["qr-code-generator", "QR code"],
];
const GUIDE_PICKS = ["compress-pdf-to-100kb", "photos-to-pdf-on-phone", "resize-photo-signature-for-exam-form"];

export default function AppHomePage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-4 sm:px-6 lg:pt-10">
      <Greeting />
      <h1 className="font-display text-2xl font-bold tracking-tight">What do you want to do?</h1>
      <ToolSearch placeholder={`Search ${TOOLS.length} tools`} className="mt-4" />
      <div className="mt-3">
        <OpenFile />
      </div>

      <h2 className="sr-only">Quick tools</h2>
      <ul className="mt-5 grid grid-cols-4 gap-x-1 gap-y-3">
        {QUICK.map(([slug, label]) => {
          const tool = getTool(slug)!;
          return (
            <li key={slug}>
              <Link href={`/${slug}`} className="flex h-full flex-col items-center gap-1.5 rounded-2xl px-0.5 py-1.5 text-center text-[13px] font-medium leading-tight active:bg-muted">
                <span className={cn("grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-sm", getCategory(tool.category).gradient)}>
                  <tool.icon className="h-6 w-6" />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>

      <MyTools />

      <section className="mt-7">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Browse by type</h2>
          <Link href="/tools" className="inline-flex min-h-10 items-center gap-1 px-1 text-sm font-semibold text-primary">
            All tools <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <ul className="mt-1 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {CATEGORIES.map((c) => {
            const count = toolsByCategory(c.key).length;
            return (
              <li key={c.key}>
                <Link href={categoryHref(c.key)} className="flex min-h-16 items-center gap-3 rounded-2xl border border-border bg-card p-3 active:bg-muted">
                  <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white", c.gradient)}>
                    <c.icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold leading-tight">{c.short}</span>
                    <span className="block text-xs text-muted-foreground">
                      {count} {count === 1 ? "tool" : "tools"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <SignInCard />

      <section className="mt-7">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">How-to guides</h2>
          <Link href="/guides" className="inline-flex min-h-10 items-center gap-1 px-1 text-sm font-semibold text-primary">
            All guides <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <ul className="mt-1 divide-y divide-border rounded-2xl border border-border bg-card">
          {GUIDE_PICKS.map((slug) => (
            <li key={slug}>
              <Link href={`/guides/${slug}`} className="flex min-h-14 items-center gap-3 px-4 py-2 text-sm font-medium active:bg-muted">
                <BookOpen className="h-4 w-4 shrink-0 text-primary" />
                <span className="flex-1">{GUIDES_BY_SLUG[slug].title}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
