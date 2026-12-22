import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { GUIDES, GUIDES_BY_SLUG, GUIDES_UPDATED } from "@/lib/guides";
import { pageMetadata } from "@/lib/seo";
import { getTool, type Tool } from "@/lib/tools-registry";
import { absoluteUrl } from "@/lib/utils";
import { AdUnit } from "@/components/ads/ad-unit";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { Container } from "@/components/shared/container";
import { FaqList } from "@/components/shared/faq-list";
import { articleSchema, breadcrumbSchema, faqSchema, howToSchema, JsonLd } from "@/components/seo/structured-data";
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
  return pageMetadata({ title: guide.seoTitle, description: guide.description, path: `/guides/${guide.slug}`, article: GUIDES_UPDATED });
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
          howToSchema({ name: guide.title, description: guide.description, url, steps: guide.steps }),
          faqSchema(guide.faqs),
          breadcrumbSchema([{ name: "Home", url: absoluteUrl("/") }, { name: "Guides", url: absoluteUrl("/guides") }, { name: guide.title, url }]),
        ]}
      />
      <article>
        <Container size="narrow" className="py-3 sm:py-14">
          <Breadcrumbs items={[{ name: "Guides", href: "/guides" }, { name: guide.title }]} />
          <h1 className="text-balance font-display text-[1.75rem] font-bold leading-tight tracking-tight sm:text-4xl">{guide.title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Updated <time dateTime={GUIDES_UPDATED}>{new Date(`${GUIDES_UPDATED}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</time>
          </p>
          <p className="mt-4 text-[17px] leading-relaxed sm:mt-6 sm:text-lg">{guide.intro}</p>
          <Button asChild variant="gradient" size="lg" className="mt-5 h-auto min-h-12 w-full whitespace-normal py-3 sm:w-auto">
            <Link href={`/${tool.slug}`}>Open {tool.title} <ArrowRight className="h-4 w-4" /></Link>
          </Button>

          <h2 className="mt-10 font-display text-2xl font-bold sm:mt-12">Step by step</h2>
          <ol className="mt-5 space-y-5">
            {guide.steps.map((s, i) => (
              <li key={s.title} id={`step-${i + 1}`} className="flex scroll-mt-24 gap-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">{i + 1}</span>
                <div>
                  <h3 className="font-semibold leading-8">{s.title}</h3>
                  <p className="leading-relaxed text-muted-foreground">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>

          {guide.sections.map((s) => (
            <section key={s.heading} className="mt-10 sm:mt-12">
              <h2 className="font-display text-2xl font-bold">{s.heading}</h2>
              {s.text && <p className="mt-3 leading-relaxed text-muted-foreground">{s.text}</p>}
              {s.list && (
                <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground marker:text-primary">
                  {s.list.map((line) => <li key={line}>{line}</li>)}
                </ul>
              )}
            </section>
          ))}

          <section className="mt-10 sm:mt-12">
            <h2 className="font-display text-2xl font-bold">Questions people ask</h2>
            <FaqList faqs={guide.faqs} className="mt-4" />
          </section>
          <AdUnit minHeight={110} />
        </Container>
      </article>

      <section className="border-t border-border bg-surface/50 py-10 sm:py-14">
        <Container size="wide">
          <h2 className="font-display text-2xl font-bold">Tools for this job</h2>
          <div className="mt-4 grid gap-3 sm:mt-6 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {[tool, ...also].slice(0, 4).map((t) => <ToolCard key={t.slug} tool={t} />)}
          </div>
          <h2 className="mt-10 font-display text-2xl font-bold sm:mt-12">More guides</h2>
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
