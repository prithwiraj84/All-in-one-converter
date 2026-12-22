import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BookOpen, CheckCircle2, ShieldCheck, Upload, Cpu, Download, PenLine, Palette } from "lucide-react";
import {
  ALL_TOOL_SLUGS,
  getTool,
  getCategory,
  toolsByCategory,
  FEATURED_TOOLS,
} from "@/lib/tools-registry";
import { categoryHref } from "@/lib/categories";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { fillPlanCopy } from "@/lib/plan-copy";
import { guidesForTool } from "@/lib/guides";
import { pageMetadata } from "@/lib/seo";
import { toolFacts, toolFaqs, toolHighlights, toolSteps } from "@/lib/tool-place";
import { absoluteUrl, cn } from "@/lib/utils";
import { RememberTool } from "@/components/pwa/remember-tool";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { Container } from "@/components/shared/container";
import { FaqList } from "@/components/shared/faq-list";
import { Reveal } from "@/components/shared/reveal";
import { Badge } from "@/components/ui/badge";
import { ToolWorkspace } from "@/components/tools/tool-workspace";
import { ToolScreen } from "@/components/workspaces/tool-screen";
import { ToolCard } from "@/components/tools/tool-card";
import { AdUnit } from "@/components/ads/ad-unit";
import {
  JsonLd,
  softwareAppSchema,
  faqSchema,
  breadcrumbSchema,
} from "@/components/seo/structured-data";

// Don't set `dynamicParams = false` here: on a self-hosted server (Render,
// Docker) every tool page would turn into a 404 once an admin save refreshes the
// cached pages. Unknown addresses still get a 404 from notFound() below.
export function generateStaticParams() {
  return ALL_TOOL_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) return {};
  return pageMetadata({ ...tool.seo, path: `/${tool.slug}` });
}

const UPLOAD_ICONS = [Upload, Cpu, Download];
const SCREEN_ICONS = [PenLine, Palette, Download];

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) notFound();

  const category = getCategory(tool.category);
  // The next tools in the same category, so every tool page gets links from others.
  const siblings = toolsByCategory(tool.category);
  const at = siblings.indexOf(tool);
  const related = [...siblings.slice(at + 1), ...siblings.slice(0, at)]
    .concat(FEATURED_TOOLS.filter((t) => t.category !== tool.category))
    .slice(0, 8);

  // Icons are functions and can't be sent to the browser, and the text is only used here.
  const { icon: _icon, seo: _seo, longDescription: _long, faqs: _faqs, ...workspaceTool } = tool;
  const screen = tool.workspace ? <ToolScreen kind={tool.workspace} slug={tool.slug} /> : null;
  const plans = await getPlanCatalog();
  const steps = toolSteps(tool);
  const icons = screen ? SCREEN_ICONS : UPLOAD_ICONS;
  const highlights = toolHighlights(tool).map((h) => fillPlanCopy(h, plans));
  const guides = guidesForTool(tool.slug);

  const facts = toolFacts(tool);
  const faqs = toolFaqs(tool).map((f) => ({ ...f, answer: fillPlanCopy(f.answer, plans) }));

  return (
    <>
      <JsonLd
        data={[
          softwareAppSchema({
            name: tool.title,
            description: tool.seo.description,
            url: absoluteUrl(`/${tool.slug}`),
            features: highlights,
          }),
          faqSchema(faqs),
          breadcrumbSchema([
            { name: "Home", url: absoluteUrl("/") },
            { name: "Tools", url: absoluteUrl("/tools") },
            { name: category.label, url: absoluteUrl(categoryHref(category.key)) },
            { name: tool.title, url: absoluteUrl(`/${tool.slug}`) },
          ]),
        ]}
      />

      {/* Hero + tool. overflow-x-clip keeps the sticky previews and toolbars working. */}
      <section className={cn("relative", screen ? "overflow-x-clip" : "overflow-hidden")}>
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[480px] w-[820px] -translate-x-1/2 rounded-full bg-brand-gradient opacity-[0.08] blur-3xl" />
          <div className="absolute inset-0 bg-grid opacity-[0.4]" />
        </div>

        <Container size="wide" className="py-3 sm:py-12 lg:py-16">
          <RememberTool slug={tool.slug} />
          <Breadcrumbs items={[{ name: "Tools", href: "/tools" }, { name: category.label, href: categoryHref(category.key) }, { name: tool.title }]} />

          {screen ? (
            <>
              <Reveal className="mx-auto max-w-3xl text-center">
                <Badge variant="outline" className="mb-4 hidden sm:inline-flex">
                  <span className={category.accent}>●</span> {category.label}
                </Badge>
                <h1 className="text-balance font-display text-[1.75rem] font-bold leading-tight tracking-tight sm:text-5xl">
                  {tool.title}
                </h1>
                <p className="mt-2 text-[15px] text-muted-foreground sm:mt-4 sm:text-lg">{tool.longDescription}</p>
                <ul className="mt-6 hidden gap-y-2 text-left sm:flex sm:flex-wrap sm:justify-center sm:gap-x-6">
                  {highlights.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-sm">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      {point}
                    </li>
                  ))}
                </ul>
              </Reveal>
              <div className="mt-5 sm:mt-10">{screen}</div>
            </>
          ) : (
            /* Phones: title → tool → details, so the tool is visible without scrolling.
               Desktop: title + details on the left, tool on the right. */
            <div className="grid items-start gap-5 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-0">
              <Reveal direction="right" className="lg:col-start-1 lg:row-start-1 lg:pt-6">
                <Badge variant="outline" className="mb-4 hidden sm:inline-flex">
                  <span className={category.accent}>●</span> {category.label}
                </Badge>
                <h1 className="text-balance font-display text-[1.75rem] font-bold leading-tight tracking-tight sm:text-5xl">
                  {tool.title}
                </h1>
                <p className="mt-2 text-[15px] text-muted-foreground sm:mt-4 sm:text-lg">{tool.longDescription}</p>
              </Reveal>

              <Reveal direction="left" className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <ToolWorkspace tool={workspaceTool} icon={<tool.icon />} />
              </Reveal>

              <Reveal direction="right" className="lg:col-start-1 lg:row-start-2">
                <ul className="space-y-3 lg:mt-6">
                  {highlights.map((point) => (
                    <li key={point} className="flex items-center gap-2.5 text-sm">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                      {point}
                    </li>
                  ))}
                </ul>

                <div className="mt-6 flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-muted-foreground lg:mt-8">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                  Trusted by 50,000+ users · 1M+ files processed
                </div>
              </Reveal>
            </div>
          )}
        </Container>
      </section>

      {/* How it works */}
      <section className="border-t border-border bg-surface/50 py-10 sm:py-16">
        <Container size="wide">
          <Reveal className="mx-auto mb-6 max-w-xl text-center sm:mb-10">
            <h2 className="font-display text-2xl font-bold sm:text-3xl">
              How to use {tool.title}
            </h2>
            <p className="mt-2 text-muted-foreground">Three steps, nothing to install.</p>
          </Reveal>
          <ol className="grid gap-3 md:grid-cols-3 md:gap-6">
            {steps.map((step, i) => {
              const Icon = icons[i];
              return (
                <li key={step.title}>
                  <Reveal delay={i * 0.1} className="relative flex h-full gap-4 rounded-2xl border border-border bg-card p-4 shadow-card md:block md:p-6">
                    <span aria-hidden className="absolute right-5 top-5 hidden font-display text-4xl font-bold text-muted-foreground/20 md:block">
                      {i + 1}
                    </span>
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-gradient text-white">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <h3 className="font-display text-base font-semibold md:mt-4 md:text-lg">
                        <span className="md:sr-only">{i + 1}. </span>
                        {step.title}
                      </h3>
                      <p className="mt-1 text-[15px] text-muted-foreground md:text-sm">{step.text}</p>
                    </div>
                  </Reveal>
                </li>
              );
            })}
          </ol>
          {guides.length > 0 && (
            <ul className="mx-auto mt-6 flex max-w-3xl flex-wrap gap-2 sm:mt-8 sm:justify-center sm:gap-3">
              {guides.map((g) => (
                <li key={g.slug}>
                  <Link href={`/guides/${g.slug}`} className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-border bg-card px-4 py-2 text-sm font-medium transition-colors hover:border-primary/40 hover:text-primary">
                    <BookOpen className="h-4 w-4 shrink-0 text-primary" /> {g.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Container>
      </section>

      {/* In-content ad (free/consented users only) */}
      <Container size="wide" className="pt-10">
        <AdUnit minHeight={110} />
      </Container>

      {/* Facts and FAQ */}
      <section className="py-10 sm:py-16">
        <Container size="wide" className="grid gap-10 lg:grid-cols-[24rem_minmax(0,1fr)] lg:gap-14">
          <div>
            <h2 className="font-display text-xl font-bold sm:text-2xl">{tool.title} at a glance</h2>
            <table className="mt-4 w-full overflow-hidden rounded-2xl border border-border bg-card text-left text-[15px] shadow-card [border-collapse:separate] [border-spacing:0]">
              <tbody>
                {facts.map(([label, value]) => (
                  <tr key={label} className="[&:not(:last-child)>*]:border-b [&>*]:border-border [&>*]:px-4 [&>*]:py-3 [&>*]:align-top">
                    <th scope="row" className="w-[8.5rem] font-medium text-muted-foreground">{label}</th>
                    <td>{fillPlanCopy(value, plans)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <h2 className="font-display text-xl font-bold sm:text-2xl">Questions about {tool.title}</h2>
            <FaqList faqs={faqs} className="mt-4" />
          </div>
        </Container>
      </section>

      {/* Related tools */}
      <section className="border-t border-border bg-surface/50 py-10 sm:py-16">
        <Container size="wide">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 sm:mb-8">
            <h2 className="font-display text-2xl font-bold sm:text-3xl">Related tools</h2>
            <Link href={categoryHref(category.key)} className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap text-sm font-medium text-primary">
              All {category.label} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {related.map((t) => (
              <ToolCard key={t.slug} tool={t} />
            ))}
          </div>
        </Container>
      </section>
    </>
  );
}
