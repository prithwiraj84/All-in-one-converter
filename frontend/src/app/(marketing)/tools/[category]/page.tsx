import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BookOpen } from "lucide-react";
import { breadcrumbSchema, collectionSchema, faqSchema, JsonLd } from "@/components/seo/structured-data";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { Container } from "@/components/shared/container";
import { FaqList } from "@/components/shared/faq-list";
import { ToolCard } from "@/components/tools/tool-card";
import { CATEGORIES, categoryHref } from "@/lib/categories";
import { CATEGORY_PAGES } from "@/lib/category-pages";
import { GUIDES } from "@/lib/guides";
import { pageMetadata } from "@/lib/seo";
import { getTool, toolsByCategory } from "@/lib/tools-registry";
import type { ToolCategory } from "@/lib/types";
import { absoluteUrl, cn } from "@/lib/utils";

type Props = { params: Promise<{ category: string }> };

// No `dynamicParams = false`: see the note in ../../[slug]/page.tsx.
export function generateStaticParams() {
  return Object.keys(CATEGORY_PAGES).map((category) => ({ category }));
}

async function find(params: Props["params"]) {
  const key = (await params).category as ToolCategory;
  const page = Object.hasOwn(CATEGORY_PAGES, key) ? CATEGORY_PAGES[key] : undefined;
  return page ? { page, category: CATEGORIES.find((c) => c.key === key)! } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await find(params);
  if (!found) return {};
  return pageMetadata({ title: found.page.title, description: found.page.description, path: categoryHref(found.category.key) });
}

/** One kind of tool: what's in it, which one to use, and where files are processed. */
export default async function CategoryPage({ params }: Props) {
  const found = await find(params);
  if (!found) notFound();
  const { page, category } = found;
  const tools = toolsByCategory(category.key);
  const slugs = new Set(tools.map((t) => t.slug));
  const guides = GUIDES.filter((g) => slugs.has(g.tool)).slice(0, 6);
  const url = absoluteUrl(categoryHref(category.key));

  return (
    <>
      <JsonLd
        data={[
          collectionSchema({ name: page.h1, description: page.description, url, items: tools.map((t) => ({ name: t.title, url: absoluteUrl(`/${t.slug}`) })) }),
          breadcrumbSchema([
            { name: "Home", url: absoluteUrl("/") },
            { name: "Tools", url: absoluteUrl("/tools") },
            { name: category.label, url },
          ]),
          faqSchema(page.faqs),
        ]}
      />
      <Container size="wide" className="py-6 sm:py-12">
        <Breadcrumbs items={[{ name: "Tools", href: "/tools" }, { name: category.label }]} />
        <div className="flex items-start gap-4">
          <span className={cn("hidden h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-card sm:grid", category.gradient)}>
            <category.icon className="h-7 w-7" />
          </span>
          <div className="max-w-3xl">
            <h1 className="text-balance font-display text-[1.75rem] font-bold leading-tight tracking-tight sm:text-4xl">{page.h1}</h1>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{page.intro}</p>
          </div>
        </div>

        <section aria-labelledby="all" className="mt-8 sm:mt-10">
          <h2 id="all" className="font-display text-xl font-bold">
            All {tools.length} {category.label}
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
            {tools.map((tool) => (
              <ToolCard key={tool.slug} tool={tool} />
            ))}
          </div>
        </section>

        <section aria-labelledby="which" className="mt-12">
          <h2 id="which" className="font-display text-xl font-bold sm:text-2xl">
            Which tool do I need?
          </h2>
          <ul className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
            {page.jobs.map(([job, slug]) => (
              <li key={slug}>
                <Link href={`/${slug}`} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-0.5 px-4 py-3 hover:bg-muted/50 sm:px-5">
                  <span className="min-w-0 flex-1 basis-56 font-medium">{job}</span>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
                    {getTool(slug)!.title} <ArrowRight className="h-4 w-4" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <section aria-labelledby="faq">
            <h2 id="faq" className="font-display text-xl font-bold sm:text-2xl">
              Questions people ask
            </h2>
            <FaqList faqs={page.faqs} className="mt-4" />
          </section>
          {guides.length > 0 && (
            <section aria-labelledby="guides">
              <h2 id="guides" className="font-display text-xl font-bold sm:text-2xl">
                Step-by-step guides
              </h2>
              <ul className="mt-4">
                {guides.map((g) => (
                  <li key={g.slug} className="border-b border-border">
                    <Link href={`/guides/${g.slug}`} className="flex min-h-12 items-center gap-3 py-2.5 text-[15px] font-medium hover:text-primary">
                      <BookOpen className="h-4 w-4 shrink-0 text-primary" /> {g.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <nav aria-labelledby="other" className="mt-12">
          <h2 id="other" className="font-display text-xl font-bold">
            Other tools
          </h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {CATEGORIES.filter((c) => c.key !== category.key).map((c) => (
              <li key={c.key}>
                <Link href={categoryHref(c.key)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium hover:border-primary/40 hover:text-primary">
                  <c.icon className={cn("h-4 w-4", c.accent)} /> {c.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </Container>
    </>
  );
}
