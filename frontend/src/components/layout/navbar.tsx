"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, ChevronDown, Menu, X } from "lucide-react";
import { CATEGORIES, categoryHref } from "@/lib/categories";
import { NAV_LINKS } from "@/lib/site-config";
import type { ToolCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useUser } from "@/hooks/use-user";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/shared/logo";
import { ToolSearch } from "@/components/tools/tool-search";
import { InstallAppButton } from "@/components/pwa/install-app-button";

const UserMenu = dynamic(() => import("./user-menu").then((m) => m.UserMenu), {
  ssr: false,
  loading: () => <span className="h-9 w-9 animate-pulse rounded-full bg-muted" />,
});

const LINKS = NAV_LINKS.filter((l) => l.label !== "Tools");

/** Site header. The installed app on phones has its own bars instead (components/pwa/app-bars). */
export function Navbar({ counts }: { counts: Partial<Record<ToolCategory, number>> }) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const { user, loading } = useUser();
  const close = () => setMobileOpen(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    // Turning the phone or widening the window can bring back the full menu.
    const wide = matchMedia("(min-width: 1024px)");
    const onWide = () => wide.matches && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [mobileOpen]);

  return (
    <header
      className={cn(
        "safe-x fixed top-0 z-50 transition-colors duration-300 app:hidden",
        mobileOpen ? "bg-white" : scrolled ? "border-b border-border/70 bg-white/80 shadow-sm backdrop-blur-xl" : "bg-transparent",
      )}
    >
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-6 lg:px-8">
        <div className="flex items-center gap-8">
          <Logo />
          <div className="hidden items-center gap-1 lg:flex">
            {/* Tools menu: always in the page, so its links can be followed without opening it. */}
            <div
              className="relative"
              onMouseEnter={() => setToolsOpen(true)}
              onMouseLeave={() => setToolsOpen(false)}
              onKeyDown={(e) => e.key === "Escape" && setToolsOpen(false)}
            >
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                aria-expanded={toolsOpen}
                aria-controls="tools-menu"
                className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Tools <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", toolsOpen && "rotate-180")} />
              </button>
              <div
                id="tools-menu"
                className={cn(
                  "absolute left-0 top-full w-[640px] pt-3 transition-[opacity,transform,visibility] duration-150",
                  toolsOpen ? "visible opacity-100" : "invisible translate-y-2 opacity-0",
                )}
              >
                <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-popover p-3 shadow-card-hover">
                  {CATEGORIES.map((cat) => (
                    <Link
                      key={cat.key}
                      href={categoryHref(cat.key)}
                      prefetch={false}
                      onClick={() => setToolsOpen(false)}
                      className="flex items-start gap-3 rounded-xl p-3 transition-colors hover:bg-muted"
                    >
                      <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white", cat.gradient)}>
                        <cat.icon className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="block text-sm font-medium">{cat.label}</span>
                        <span className="block text-xs text-muted-foreground">
                          {counts[cat.key]} {counts[cat.key] === 1 ? "tool" : "tools"}
                        </span>
                      </span>
                    </Link>
                  ))}
                  <Link
                    href="/tools"
                    onClick={() => setToolsOpen(false)}
                    className="col-span-3 mt-1 flex items-center justify-center gap-1.5 rounded-xl bg-primary/5 py-2.5 text-sm font-medium text-primary hover:bg-primary/10"
                  >
                    View all tools <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>

            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        <div className="hidden items-center gap-2 lg:flex">
          {!loading && user ? (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard">Dashboard</Link>
              </Button>
              <UserMenu user={user} />
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/login" prefetch={false}>Sign in</Link>
              </Button>
              <Button asChild variant="gradient" size="sm">
                <Link href="/signup" prefetch={false}>Start Free</Link>
              </Button>
            </>
          )}
        </div>

        <button
          type="button"
          className="-mr-2 grid h-11 w-11 place-items-center rounded-lg text-foreground lg:hidden"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label={mobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </nav>

      {/* Phone and tablet menu */}
      {mobileOpen && (
        <div className="h-[calc(100dvh-4rem)] animate-in overflow-y-auto overscroll-contain border-t border-border bg-white px-5 py-4 fade-in-0 slide-in-from-top-2 duration-200 lg:hidden">
          <div className="mx-auto max-w-2xl">
            <ToolSearch placeholder="What do you want to do?" onNavigate={close} />

            <p className="mb-2 mt-5 text-sm font-semibold">Browse tools</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {CATEGORIES.map((cat) => (
                <Link
                  key={cat.key}
                  href={categoryHref(cat.key)}
                  onClick={close}
                  className="flex min-h-12 items-center gap-2.5 rounded-xl border border-border px-3 py-2 text-sm font-medium active:bg-muted"
                >
                  <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white", cat.gradient)}>
                    <cat.icon className="h-4 w-4" />
                  </span>
                  <span className="leading-tight">{cat.short}</span>
                </Link>
              ))}
            </div>
            <Link
              href="/tools"
              onClick={close}
              className="mt-2 flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-primary/5 text-sm font-semibold text-primary"
            >
              See all tools <ArrowRight className="h-4 w-4" />
            </Link>

            <div className="mt-4 grid grid-cols-2 border-t border-border pt-2 sm:grid-cols-3">
              {LINKS.map((link) => (
                <Link key={link.href} href={link.href} onClick={close} className="flex min-h-12 items-center rounded-lg px-3 text-[15px] font-medium active:bg-muted">
                  {link.label}
                </Link>
              ))}
            </div>
            <div className="mt-2 grid gap-2 pb-6">
              {!loading && user ? (
                <Button asChild variant="gradient" size="lg">
                  <Link href="/dashboard" onClick={close}>
                    Go to Dashboard
                  </Link>
                </Button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Button asChild variant="outline" size="lg">
                    <Link href="/login" prefetch={false} onClick={close}>
                      Sign in
                    </Link>
                  </Button>
                  <Button asChild variant="gradient" size="lg">
                    <Link href="/signup" prefetch={false} onClick={close}>
                      Start Free
                    </Link>
                  </Button>
                </div>
              )}
              <InstallAppButton size="lg" className="w-full" />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
