import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { GUIDES, type Guide } from "@/lib/guides";
import { pageMetadata } from "@/lib/seo";
import { getTool } from "@/lib/tools-registry";
import { absoluteUrl } from "@/lib/utils";
import { Container } from "@/components/shared/container";
import { breadcrumbSchema, collectionSchema, JsonLd } from "@/components/seo/structured-data";

const TITLE = "How-to Guides for PDFs, Photos, Videos and Forms";
const DESCRIPTION = "Short, practical guides: compress a PDF to 100 KB, prepare exam photos, sign documents, convert iPhone photos and more.";

export const generateMetadata = () => pageMetadata({ title: TITLE, description: DESCRIPTION, path: "/guides" });

const GROUPS: Guide["group"][] = ["PDF", "Exams and ID", "Photos", "Video and audio", "Business and work"];

export default function GuidesPage() {
  return (
    <>
      <JsonLd
        data={[
          collectionSchema({ name: "How-to guides", description: DESCRIPTION, url: absoluteUrl("/guides"), items: GUIDES.map((g) => ({ name: g.title, url: absoluteUrl(`/guides/${g.slug}`) })) }),
          breadcrumbSchema([{ name: "Home", url: absoluteUrl("/") }, { name: "Guides", url: absoluteUrl("/guides") }]),
        ]}
      />
      <Container size="wide" className="py-6 sm:py-16">
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-5xl">How-to guides</h1>
        <p className="mt-4 max-w-2xl text-base text-muted-foreground sm:text-lg">
          Step-by-step help for everyday file jobs, each with the free tool you need to do it.
        </p>
        {GROUPS.map((group) => (
          <section key={group} className="mt-9 sm:mt-12">
            <h2 className="font-display text-xl font-semibold">{group}</h2>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {GUIDES.filter((g) => g.group === group).map((g) => {
                const Icon = getTool(g.tool)!.icon;
                return (
                  <li key={g.slug}>
                    <Link href={`/guides/${g.slug}`} className="group flex h-full flex-col rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5 transition-colors hover:border-primary/40">
                      <Icon className="hidden h-5 w-5 text-primary sm:block" />
                      <span className="font-display text-base sm:mt-3 font-semibold leading-snug">{g.title}</span>
                      <span className="mt-2 flex-1 text-sm text-muted-foreground">{g.description}</span>
                      <span className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary">Read <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </Container>
    </>
  );
}
