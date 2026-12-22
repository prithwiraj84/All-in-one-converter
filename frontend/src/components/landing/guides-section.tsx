import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { Container } from "@/components/shared/container";
import { SectionHeading } from "@/components/shared/section-heading";
import { GUIDES_BY_SLUG } from "@/lib/guides";

const PICKS = [
  "compress-pdf-to-100kb",
  "compress-photo-to-20kb-50kb",
  "resize-photo-signature-for-exam-form",
  "sign-pdf-online",
  "convert-heic-to-jpg",
  "aadhaar-front-back-one-page",
];

/** Six of the most searched guides, so both people and search engines find them from the home page. */
export function GuidesSection() {
  const guides = PICKS.map((slug) => GUIDES_BY_SLUG[slug]).filter(Boolean);
  return (
    <section id="guides" className="border-t border-border/70 bg-surface/60 py-14 sm:py-20">
      <Container size="wide">
        <SectionHeading eyebrow="How-to guides" title="Quick answers for common jobs" description="Short steps, with the free tool you need for each one." />
        <ul className="mt-8 grid gap-3 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
          {guides.map((g) => (
            <li key={g.slug}>
              <Link href={`/guides/${g.slug}`} className="flex h-full min-h-14 items-center gap-3 rounded-2xl border border-border bg-card p-4 font-medium leading-snug shadow-card transition-colors hover:border-primary/40 hover:text-primary">
                <BookOpen className="h-5 w-5 shrink-0 text-primary" />
                <span className="flex-1">{g.title}</span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-center">
          <Link href="/guides" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-primary">
            See all guides <ArrowRight className="h-4 w-4" />
          </Link>
        </p>
      </Container>
    </section>
  );
}
