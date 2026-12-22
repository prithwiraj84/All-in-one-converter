import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, ShieldCheck, Upload, Cpu, Download, PenLine, Palette } from "lucide-react";
import {
  ALL_TOOL_SLUGS,
  getTool,
  getCategory,
  toolsByCategory,
  FEATURED_TOOLS,
} from "@/lib/tools-registry";
import { FAQS, SITE } from "@/lib/site-config";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { fillPlanCopy } from "@/lib/plan-copy";
import { absoluteUrl, cn } from "@/lib/utils";
import { Container } from "@/components/shared/container";
import { Reveal } from "@/components/shared/reveal";
import { Badge } from "@/components/ui/badge";
import { ToolWorkspace } from "@/components/tools/tool-workspace";
import { GeneratorWorkspace } from "@/components/generators/generator-workspace";
import { ToolCard } from "@/components/tools/tool-card";
import { AdUnit } from "@/components/ads/ad-unit";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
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
  const url = absoluteUrl(`/${tool.slug}`);
  return {
    title: tool.seo.title,
    description: tool.seo.description,
    keywords: tool.seo.keywords,
    alternates: { canonical: url },
    openGraph: {
      title: tool.seo.title,
      description: tool.seo.description,
      url,
      type: "website",
    },
    twitter: { card: "summary_large_image", title: tool.seo.title, description: tool.seo.description },
  };
}

const STEPS = [
  { icon: Upload, title: "Upload your file", text: "Drag & drop or browse — your file uploads over an encrypted connection." },
  { icon: Cpu, title: "We process it", text: "Our optimized engine does the work in seconds, right in the cloud." },
  { icon: Download, title: "Download the result", text: "Grab your file instantly. We delete it automatically afterwards." },
];

const GENERATOR_STEPS = [
  { icon: PenLine, title: "Add your content", text: "Pick a type and fill in the details — the preview updates as you type." },
  { icon: Palette, title: "Customize the design", text: "Set colors, size, style and text until it looks exactly right." },
  { icon: Download, title: "Download", text: "Save print-ready PNG or SVG files, or a whole batch as a ZIP." },
];

const FILE_HIGHLIGHTS = [
  "100% free with no watermark",
  "Secure, encrypted processing",
  "Files auto-deleted after {free_retention}",
  "Works on any device",
];

const GENERATOR_HIGHLIGHTS = [
  "100% free, no watermark",
  "Private — made in your browser",
  "PNG, SVG & batch ZIP",
  "Works on any device",
];

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) notFound();

  const category = getCategory(tool.category);
  const related = toolsByCategory(tool.category)
    .filter((t) => t.slug !== tool.slug)
    .concat(FEATURED_TOOLS.filter((t) => t.category !== tool.category))
    .slice(0, 4);

  const generator = tool.workspace ? <GeneratorWorkspace kind={tool.workspace} slug={tool.slug} /> : null;
  const plans = await getPlanCatalog();
  const steps = generator ? GENERATOR_STEPS : STEPS;
  const highlights = (generator ? GENERATOR_HIGHLIGHTS : FILE_HIGHLIGHTS).map((h) => fillPlanCopy(h, plans));

  const toolFaqs = [
    ...(tool.faqs ?? []),
    {
      question: `Is ${tool.title} free to use?`,
      answer: `Yes — ${tool.title} is completely free with generous daily limits. No signup or watermark required.`,
    },
    generator
      ? {
          question: "Is my data private?",
          answer:
            "Yes. Everything is generated right in your browser — nothing you type or upload is sent to our servers.",
        }
      : {
          question: "Are my files safe?",
          answer:
            "Absolutely. Files are transferred over encrypted TLS connections and deleted automatically {retention}. We never share or sell your data.",
        },
    ...FAQS.slice(0, 2),
  ].map((f) => ({ ...f, answer: fillPlanCopy(f.answer, plans) }));

  return (
    <>
      <JsonLd
        data={[
          softwareAppSchema({
            name: tool.title,
            description: tool.seo.description,
            url: absoluteUrl(`/${tool.slug}`),
          }),
          faqSchema(toolFaqs),
          breadcrumbSchema([
            { name: "Home", url: SITE.url },
            { name: "Tools", url: absoluteUrl("/tools") },
            { name: tool.title, url: absoluteUrl(`/${tool.slug}`) },
          ]),
        ]}
      />

      {/* Hero + workspace. Generators use overflow-x-clip so their sticky preview works. */}
      <section className={cn("relative", generator ? "overflow-x-clip" : "overflow-hidden")}>
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-0 h-[480px] w-[820px] -translate-x-1/2 rounded-full bg-brand-gradient opacity-[0.08] blur-3xl" />
          <div className="absolute inset-0 bg-grid opacity-[0.4]" />
        </div>

        <Container size="wide" className="py-6 sm:py-12 lg:py-16">
          {/* Breadcrumb */}
          <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-sm text-muted-foreground sm:mb-6">
            <Link href="/" className="-mx-1 inline-flex min-h-9 items-center px-1 hover:text-foreground">Home</Link>
            <span aria-hidden>/</span>
            <Link href="/tools" className="-mx-1 inline-flex min-h-9 items-center px-1 hover:text-foreground">Tools</Link>
            <span aria-hidden>/</span>
            <span className="truncate text-foreground">{tool.title}</span>
          </nav>

          {generator ? (
            <>
              <Reveal className="mx-auto max-w-3xl text-center">
                <Badge variant="outline" className="mb-3 sm:mb-4">
                  <span className={category.accent}>●</span> {category.label}
                </Badge>
                <h1 className="font-display text-3xl font-bold tracking-tight sm:text-5xl">
                  {tool.title}
                </h1>
                {/* Clamped on phones so the generator itself is close to the top. */}
                <p className="mt-3 line-clamp-3 text-base text-muted-foreground sm:mt-4 sm:line-clamp-none sm:text-lg">
                  {tool.longDescription}
                </p>
                <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-left sm:mt-6 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-6">
                  {highlights.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-sm">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                      {point}
                    </li>
                  ))}
                </ul>
              </Reveal>
              <Reveal className="mt-6 sm:mt-10">{generator}</Reveal>
            </>
          ) : (
            /* Phones: title → tool → details, so the tool is visible without scrolling.
               Desktop: title + details on the left, tool on the right. */
            <div className="grid items-start gap-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-0">
              <Reveal direction="right" className="lg:col-start-1 lg:row-start-1 lg:pt-6">
                <Badge variant="outline" className="mb-3 sm:mb-4">
                  <span className={category.accent}>●</span> {category.label}
                </Badge>
                <h1 className="font-display text-3xl font-bold tracking-tight sm:text-5xl">
                  {tool.title}
                </h1>
                <p className="mt-3 text-base text-muted-foreground sm:mt-4 sm:text-lg">{tool.longDescription}</p>
              </Reveal>

              <Reveal direction="left" className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <ToolWorkspace slug={tool.slug} />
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
      <section className="border-t border-border bg-surface/50 py-16">
        <Container size="wide">
          <Reveal className="mx-auto mb-10 max-w-xl text-center">
            <h2 className="font-display text-2xl font-bold sm:text-3xl">
              How to use {generator ? `the ${tool.title}` : tool.title}
            </h2>
            <p className="mt-2 text-muted-foreground">Three simple steps. No software to install.</p>
          </Reveal>
          <div className="grid gap-6 md:grid-cols-3">
            {steps.map((step, i) => (
              <Reveal key={step.title} delay={i * 0.1}>
                <div className="relative rounded-2xl border border-border bg-card p-6 shadow-card">
                  <span className="absolute right-5 top-5 font-display text-4xl font-bold text-muted/60">
                    {i + 1}
                  </span>
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-gradient text-white">
                    <step.icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 font-display text-lg font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-sm text-muted-foreground">{step.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </Container>
      </section>

      {/* In-content ad (free/consented users only) */}
      <Container size="wide" className="pt-10">
        <AdUnit minHeight={110} />
      </Container>

      {/* FAQ */}
      <section className="py-16">
        <Container size="narrow">
          <Reveal className="mb-8 text-center">
            <h2 className="font-display text-2xl font-bold sm:text-3xl">Frequently asked questions</h2>
          </Reveal>
          <Accordion type="single" collapsible className="rounded-2xl border border-border bg-card px-6">
            {toolFaqs.map((faq, i) => (
              <AccordionItem key={i} value={`faq-${i}`} className={i === toolFaqs.length - 1 ? "border-b-0" : ""}>
                <AccordionTrigger>{faq.question}</AccordionTrigger>
                <AccordionContent>{faq.answer}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Container>
      </section>

      {/* Related tools */}
      <section className="border-t border-border bg-surface/50 py-16">
        <Container size="wide">
          <div className="mb-8 flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold sm:text-3xl">Related tools</h2>
            <Link href="/tools" className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-primary">
              All tools <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((t) => (
              <ToolCard key={t.slug} tool={t} />
            ))}
          </div>
        </Container>
      </section>
    </>
  );
}
