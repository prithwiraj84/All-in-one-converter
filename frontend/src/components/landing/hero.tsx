import Link from "next/link";
import { ArrowRight, BookOpen, FileText, Film, Image as ImageIcon, Lock, Music, Star, UploadCloud } from "lucide-react";
import { InstallCard } from "@/components/pwa/install-card";
import { Button } from "@/components/ui/button";
import { ToolSearch } from "@/components/tools/tool-search";
import { FEATURED_TOOLS } from "@/lib/tools-registry";

const floatingCards = [
  { icon: FileText, label: "Merge PDF", className: "left-[1%] top-[20%]", color: "from-rose-500 to-orange-500" },
  { icon: ImageIcon, label: "Convert Image", className: "right-[1%] top-[14%] [animation-delay:-1s]", color: "from-cyan-500 to-blue-500" },
  { icon: Film, label: "Video → MP4", className: "left-[5%] bottom-[16%] [animation-delay:-2s]", color: "from-violet-500 to-fuchsia-500" },
  { icon: Music, label: "Audio Converter", className: "right-[4%] bottom-[12%] [animation-delay:-3s]", color: "from-emerald-500 to-teal-500" },
];

const avatarColors = [
  "from-rose-500 to-orange-500",
  "from-violet-500 to-fuchsia-600",
  "from-cyan-500 to-sky-600",
  "from-emerald-500 to-teal-600",
  "from-amber-400 to-yellow-500",
];

/**
 * Everything here is plain HTML with CSS animation, so the headline shows as
 * soon as the page arrives. On phones the search box comes before the buttons.
 */
export function Hero() {
  return (
    <section className="relative overflow-hidden pb-12 pt-7 sm:pb-28 sm:pt-28 lg:pt-32">
      {/* ── Colourful blobs: still on phones, where moving blurs drain the battery.
          Phone positions are in pixels, so they stay put while the page loads. ── */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute left-[6%] top-20 h-72 w-72 rounded-full bg-rose-400/25 blur-[90px] sm:top-[12%] sm:bg-rose-400/40 lg:animate-blob" />
        <div className="absolute right-[8%] top-12 h-80 w-80 rounded-full bg-cyan-400/25 blur-[100px] [animation-delay:-3s] sm:top-[8%] sm:bg-cyan-400/40 lg:animate-blob" />
        <div className="absolute left-[38%] top-[2%] hidden h-72 w-72 rounded-full bg-amber-300/40 blur-[90px] [animation-delay:-6s] sm:block lg:animate-blob" />
        <div className="absolute left-[20%] top-[26rem] h-80 w-80 rounded-full bg-violet-500/20 blur-[110px] [animation-delay:-9s] sm:bottom-[6%] sm:top-auto sm:bg-violet-500/35 lg:animate-blob" />
        <div className="absolute bottom-[2%] right-[24%] hidden h-72 w-72 rounded-full bg-emerald-400/35 blur-[100px] [animation-delay:-12s] sm:block lg:animate-blob" />
        <div className="absolute inset-0 bg-grid opacity-40" />
      </div>

      {/* ── Floating tool bubbles (large screens) ─────────────── */}
      {floatingCards.map((card) => (
        <div key={card.label} aria-hidden className={`absolute hidden animate-bounce-slow xl:block ${card.className}`}>
          <div className="glass flex items-center gap-2.5 rounded-2xl px-4 py-3 shadow-card-hover">
            <span className={`grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br ${card.color} text-white shadow-md`}>
              <card.icon className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold">{card.label}</span>
          </div>
        </div>
      ))}

      <div className="mx-auto flex max-w-4xl flex-col px-5 text-center sm:px-6">
        {/* Social-proof pill */}
        <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border-2 border-white bg-white/80 py-1 pl-2 pr-3.5 shadow-card backdrop-blur sm:mb-7 sm:gap-3 sm:py-1.5 sm:pr-4">
          <span aria-hidden className="hidden -space-x-2 sm:flex">
            {avatarColors.map((c) => (
              <span key={c} className={`h-6 w-6 rounded-full bg-gradient-to-br ${c} ring-2 ring-white`} />
            ))}
          </span>
          <span aria-hidden className="flex items-center gap-0.5 text-amber-400">
            {avatarColors.map((c) => (
              <Star key={c} className="h-3.5 w-3.5 fill-current" />
            ))}
          </span>
          <span className="whitespace-nowrap text-[13px] font-semibold text-foreground sm:text-sm">Loved by 50,000+ creators</span>
        </div>

        <h1 className="font-display text-[min(2.6rem,9vw)] font-extrabold leading-[1.05] tracking-tight sm:text-6xl sm:leading-[1.02] lg:text-[5rem]">
          <span className="inline-block animate-rise">Transform</span>{" "}
          <span className="inline-block animate-rise [animation-delay:60ms]">
            <span className="text-rainbow">Any File</span>
          </span>{" "}
          <br />
          <span className="inline-block animate-rise [animation-delay:120ms]">In Seconds</span>{" "}
          <span aria-hidden className="inline-block animate-wiggle">✨</span>
        </h1>

        {/* Room for three lines, so nothing below moves when the font arrives. */}
        <p className="mx-auto mt-4 min-h-[4.5rem] max-w-2xl text-base text-muted-foreground sm:mt-7 sm:min-h-0 sm:text-xl">
          Convert, compress, edit and sign PDFs, images, videos, audio and documents with 100+ free online
          tools. Nothing to install.
        </p>

        {/* "What do you want to do?" — the quickest way in. First on phones, after the buttons elsewhere. */}
        <div className="relative mx-auto mt-6 w-full max-w-2xl sm:order-1 sm:mt-14">
          <div aria-hidden className="absolute -inset-x-6 -bottom-6 top-2 -z-10 hidden rounded-[2rem] bg-fun-gradient opacity-25 blur-2xl sm:block" />
          <div className="gradient-border p-1.5 shadow-card-hover">
            <div className="rounded-[calc(var(--radius)-2px)] bg-white/90 p-3.5 text-left backdrop-blur sm:p-6">
              <p className="mb-3 flex items-center gap-2.5 text-base font-bold">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-fun-gradient bg-[length:200%_200%] shadow-glow">
                  <UploadCloud className="h-4 w-4 text-white" />
                </span>
                What do you want to do?
              </p>
              <ToolSearch placeholder="e.g. compress PDF" showExamples limit={5} />
            </div>
          </div>

          <ul className="mt-6 hidden flex-wrap items-center justify-center gap-2 sm:flex">
            {FEATURED_TOOLS.slice(0, 6).map((tool) => (
              <li key={tool.slug}>
                <Link
                  href={`/${tool.slug}`}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 border-border bg-white px-3.5 text-sm font-semibold text-muted-foreground shadow-sm transition-all hover:-translate-y-1 hover:border-primary/50 hover:text-foreground hover:shadow-card"
                >
                  <tool.icon className="h-3.5 w-3.5" />
                  {tool.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 sm:mt-9 sm:gap-3">
          <Button asChild variant="gradient" size="xl" className="group flex-1 glow-fun px-3 text-[15px] sm:flex-none sm:px-8 sm:text-base">
            <Link href="/tools">
              Explore 100+ tools
              <ArrowRight className="hidden h-4 w-4 transition-transform group-hover:translate-x-1 min-[360px]:block" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="xl" className="border-2 px-3 text-[15px] sm:px-8 sm:text-base">
            <Link href="/guides">
              <BookOpen className="h-4 w-4" /> Guides
            </Link>
          </Button>
        </div>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
          <Lock className="h-3.5 w-3.5 text-primary" />
          Free to use · Sign in to download your results
        </p>

        <InstallCard className="mt-5 sm:hidden" />
      </div>
    </section>
  );
}
