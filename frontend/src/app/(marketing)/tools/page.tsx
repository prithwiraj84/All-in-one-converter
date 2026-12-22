import { Sparkles } from "lucide-react";
import { TOOLS, CATEGORIES } from "@/lib/tools-registry";
import { pageMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/utils";
import { breadcrumbSchema, collectionSchema, JsonLd } from "@/components/seo/structured-data";
import { Container } from "@/components/shared/container";
import { Reveal } from "@/components/shared/reveal";
import { Badge } from "@/components/ui/badge";
import { ToolsBrowser } from "@/components/tools/tools-browser";

const TITLE = `All ${TOOLS.length} Free File Tools: PDF, Image, Video, AI`;
const DESCRIPTION = "Every tool in one place: edit and compress PDFs, convert photos, videos and audio, read scans, make QR codes and invoices. Free, with no watermark.";

export const generateMetadata = () => pageMetadata({ title: TITLE, description: DESCRIPTION, path: "/tools" });

export default async function ToolsIndexPage() {
  return (
    <>
      <JsonLd
        data={[
          collectionSchema({ name: "All file tools", description: DESCRIPTION, url: absoluteUrl("/tools"), items: TOOLS.map((t) => ({ name: t.title, url: absoluteUrl(`/${t.slug}`) })) }),
          breadcrumbSchema([{ name: "Home", url: absoluteUrl("/") }, { name: "Tools", url: absoluteUrl("/tools") }]),
        ]}
      />
      {/* ── Hero header ─────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-[-20%] h-[480px] w-[900px] -translate-x-1/2 rounded-full bg-brand-gradient opacity-[0.1] blur-[120px]" />
          <div className="absolute inset-0 bg-grid opacity-50" />
        </div>

        <Container size="wide" className="py-6 text-center sm:py-12">
          <Reveal>
            <Badge variant="secondary" className="mb-5 hidden gap-1.5 sm:inline-flex">
              <Sparkles className="h-3.5 w-3.5" />
              Every tool, free forever
            </Badge>
          </Reveal>

          <Reveal delay={0.05}>
            <h1 className="text-balance font-display text-[1.75rem] font-bold tracking-tight sm:text-5xl lg:text-6xl">
              All your file tools,
              <br className="hidden sm:block" />{" "}
              <span className="text-gradient">in one place</span>
            </h1>
          </Reveal>

          <Reveal delay={0.1}>
            <p className="mx-auto mt-3 max-w-2xl text-[15px] text-muted-foreground app:hidden sm:mt-5 sm:text-lg">
              Convert, compress, edit, protect and optimize PDFs, images, videos,
              audio and documents — free to try, no watermarks, sign in to
              download.
            </p>
          </Reveal>

          <Reveal delay={0.15}>
            <p className="mt-6 hidden items-center gap-2 rounded-full border border-border bg-white/60 px-4 py-1.5 text-sm font-medium text-muted-foreground shadow-sm backdrop-blur sm:inline-flex">
              <span className="font-semibold text-foreground">{TOOLS.length} tools</span>
              across
              <span className="font-semibold text-foreground">{CATEGORIES.length} categories</span>
            </p>
          </Reveal>
        </Container>
      </section>

      <ToolsBrowser />
    </>
  );
}
