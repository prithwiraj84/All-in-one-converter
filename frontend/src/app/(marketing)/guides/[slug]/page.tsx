import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { GUIDES, GUIDES_BY_SLUG, GUIDES_UPDATED } from "@/lib/guides";
import { SITE } from "@/lib/site-config";
import { getTool, type Tool } from "@/lib/tools-registry";
import { absoluteUrl } from "@/lib/utils";
import { AdUnit } from "@/components/ads/ad-unit";
import { Container } from "@/components/shared/container";
import { articleSchema, breadcrumbSchema, faqSchema, JsonLd } from "@/components/seo/structured-data";
import { ToolCard } from "@/components/tools/tool-card";
import { Button } from "@/components/ui/button";

// No `dynamicParams = false`: see the note in ../../[slug]/page.tsx.
export function generateStaticParams() {
  return GUIDES.map(({ slug }) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = GUIDES_BY_SLUG[(await params).slug];
  if (!guide) return {};
  const url = absoluteUrl(`/guides/${guide.slug}`);
  return {
    title: guide.seoTitle,
    description: guide.description,
    alternates: { canonical: url },
    openGraph: { title: guide.seoTitle, description: guide.description, url, type: "article", modifiedTime: GUIDES_UPDATED },
    twitter: { card: "summary_large_image", title: guide.seoTitle, description: guide.description },
  };
}

export default async function GuidePage({ params }: Props) {
  const guide = GUIDES_BY_SLUG[(await params).slug];
  if (!guide) notFound();
  const tool = getTool(guide.tool)!;
  const also = guide.also.map(getTool).filter((t): t is Tool => Boolean(t));
  const more = [...GUIDES.filter((g) => g !== guide && g.group === guide.group), ...GUIDES.filter((g) => g.group !== guide.group)].slice(0, 4);
  const url = absoluteUrl(`/guides/${guide.slug}`);

  return (
    <>
      <JsonLd
        data={[
          articleSchema({ title: guide.title, description: guide.description, url, modified: GUIDES_UPDATED }),
          faqSchema(guide.faqs),
          breadcrumbSchema([{ name: "Home", url: SITE.url }, { name: "Guides", url: absoluteUrl("/guides") }, { name: guide.title, url }]),
        ]}
      />
      <article>
        <Container size="narrow" className="py-8 sm:py-14">
          <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-1.5 text-sm text-muted-foreground">
            <Link href="/" className="-mx-1 inline-flex min-h-9 items-center px-1 hover:text-foreground">Home</Link>
            <span aria-hidden>/</span>
            <Link href="/guides" className="-mx-1 inline-flex min-h-9 items-center px-1 hover:text-foreground">Guides</Link>
          </nav>
          <h1 className="font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{guide.title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Updated <time dateTime={GUIDES_UPDATED}>{new Date(`${GUIDES_UPDATED}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</time>
          </p>
          <p className="mt-6 text-lg leading-relaxed">{guide.intro}</p>
          <Button asChild variant="gradient" size="lg" className="mt-6">
            <Link href={`/${tool.slug}`}>Open {tool.title} <ArrowRight className="h-4 w-4" /></Link>
          </Button>

          <h2 className="mt-12 font-display text-2xl font-bold">Step by step</h2>
          <ol className="mt-5 space-y-5">
            {guide.steps.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">{i + 1}</span>
                <div>
                  <h3 className="font-semibold leading-8">{s.title}</h3>
                  <p className="leading-relaxed text-muted-foreground">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>

          {guide.sections.map((s) => (
            <section key={s.heading} className="mt-12">
              <h2 className="font-display text-2xl font-bold">{s.heading}</h2>
              {s.text && <p className="mt-3 leading-relaxed text-muted-foreground">{s.text}</p>}
              {s.list && (
                <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground marker:text-primary">
                  {s.list.map((line) => <li key={line}>{line}</li>)}
                </ul>
              )}
            </section>
          ))}

          <section className="mt-12">
            <h2 className="font-display text-2xl font-bold">Questions people ask</h2>
            <dl className="mt-4 space-y-5">
              {guide.faqs.map((f) => (
                <div key={f.question}>
                  <dt className="font-semibold">{f.question}</dt>
                  <dd className="mt-1 leading-relaxed text-muted-foreground">{f.answer}</dd>
                </div>
              ))}
            </dl>
          </section>
          <AdUnit minHeight={110} />
        </Container>
      </article>

      <section className="border-t border-border bg-surface/50 py-14">
        <Container size="wide">
          <h2 className="font-display text-2xl font-bold">Tools for this job</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[tool, ...also].slice(0, 4).map((t) => <ToolCard key={t.slug} tool={t} />)}
          </div>
          <h2 className="mt-12 font-display text-2xl font-bold">More guides</h2>
          <ul className="mt-4 grid gap-x-8 sm:grid-cols-2">
            {more.map((g) => (
              <li key={g.slug} className="border-b border-border">
                <Link href={`/guides/${g.slug}`} className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm font-medium hover:text-primary">{g.title} <ArrowRight className="h-4 w-4 shrink-0" /></Link>
              </li>
            ))}
          </ul>
        </Container>
      </section>
    </>
  );
}
