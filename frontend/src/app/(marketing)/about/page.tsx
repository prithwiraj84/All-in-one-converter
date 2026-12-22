import Link from "next/link";
import { ArrowRight, Mail } from "lucide-react";
import { JsonLd, breadcrumbSchema, organizationSchema } from "@/components/seo/structured-data";
import { InstallCard } from "@/components/pwa/install-card";
import { Breadcrumbs } from "@/components/shared/breadcrumbs";
import { Container } from "@/components/shared/container";
import { CATEGORIES, categoryHref } from "@/lib/categories";
import { GUIDES } from "@/lib/guides";
import { retentionSummary } from "@/lib/plan-catalog";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { pageMetadata } from "@/lib/seo";
import { SITE, SOCIAL } from "@/lib/site-config";
import { getSiteSettings } from "@/lib/site-settings";
import { toolPlace, type Place } from "@/lib/tool-place";
import { TOOLS, toolsByCategory } from "@/lib/tools-registry";
import { absoluteUrl } from "@/lib/utils";

export const generateMetadata = () =>
  pageMetadata({
    title: `About ${SITE.name}`,
    description: `What ${SITE.name} is, how your files are handled, what is free, and how to get in touch.`,
    path: "/about",
  });

/** Facts only: numbers here are counted from the tool list and the plan settings. */
export default async function AboutPage() {
  const [site, plans] = await Promise.all([getSiteSettings(), getPlanCatalog()]);
  const count = (...places: Place[]) => TOOLS.filter((t) => places.includes(toolPlace(t))).length;
  const url = absoluteUrl("/about");
  const heading = "mt-10 font-display text-2xl font-bold";
  const text = "mt-3 text-[17px] leading-relaxed text-muted-foreground";

  return (
    <>
      <JsonLd
        data={[
          { "@type": "AboutPage", name: `About ${site.site_name}`, url, mainEntity: { "@id": `${SITE.url}/#organization` } },
          organizationSchema(site.contact_email),
          breadcrumbSchema([
            { name: "Home", url: absoluteUrl("/") },
            { name: "About", url },
          ]),
        ]}
      />
      <Container size="narrow" className="py-3 sm:py-14">
        <Breadcrumbs items={[{ name: "About" }]} />
        <h1 className="font-display text-[1.75rem] font-bold leading-tight tracking-tight sm:text-4xl">About {site.site_name}</h1>
        <p className="mt-4 text-[17px] leading-relaxed sm:text-lg">
          {site.site_name} is a website with {TOOLS.length} tools for everyday file jobs, such as making a PDF smaller, turning
          photos into a PDF, preparing an exam photo or converting a video. It works in the browser on phones, tablets and
          computers, and it can be installed as an app.
        </p>

        <h2 className={heading}>What you can do here</h2>
        <ul className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
          {CATEGORIES.map((c) => {
            const count = toolsByCategory(c.key).length;
            return (
              <li key={c.key}>
                <Link href={categoryHref(c.key)} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-muted/50">
                  <c.icon className="h-5 w-5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{c.label}</span>
                    <span className="block text-sm text-muted-foreground">{c.description}</span>
                  </span>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {count} {count === 1 ? "tool" : "tools"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className={text}>
          There are also{" "}
          <Link href="/guides" className="font-medium text-primary underline underline-offset-2">
            {GUIDES.length} how-to guides
          </Link>
          , and a{" "}
          <Link href="/api-docs" className="font-medium text-primary underline underline-offset-2">
            REST API
          </Link>{" "}
          for developers.
        </p>

        <h2 className={heading}>What happens to your files</h2>
        <p className={text}>
          {count("browser")} tools work completely in your browser, so the file never leaves your device. Another{" "}
          {count("first", "mixed")} do most or all of the work there and use our server only when they have to. The other{" "}
          {count("server")} always need our server, because a phone or browser can&apos;t do that job by itself. Uploads travel over
          an encrypted connection and are deleted automatically {retentionSummary(plans)}. Every tool page says where it runs.
        </p>
        <p className={text}>
          Some AI tools send the text or picture to Google or Microsoft to get a result. The{" "}
          <Link href="/privacy" className="font-medium text-primary underline underline-offset-2">
            privacy policy
          </Link>{" "}
          lists which ones and what they receive. We don&apos;t sell your data or use your files to train AI.
        </p>

        <h2 className={heading}>What it costs</h2>
        <p className={text}>
          Every tool is free to use, with a daily limit and a file size limit. A free account is needed to download most results. Paid plans
          have higher limits and no ads. You can compare them under{" "}
          <Link href="/#pricing" className="font-medium text-primary underline underline-offset-2">
            pricing
          </Link>
          .
        </p>

        <h2 className={heading}>Contact</h2>
        <p className={text}>Questions, problems and ideas for new tools are welcome.</p>
        <p className="mt-4 flex flex-wrap gap-3">
          <a href={`mailto:${site.contact_email}`} className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-border bg-card px-4 font-medium hover:border-primary/40">
            <Mail className="h-4 w-4 text-primary" /> {site.contact_email}
          </a>
          <a href={SOCIAL.github} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-border bg-card px-4 font-medium hover:border-primary/40">
            Source code on GitHub <ArrowRight className="h-4 w-4 text-primary" />
          </a>
        </p>

        <div className="mt-10">
          <InstallCard />
        </div>
      </Container>
    </>
  );
}
