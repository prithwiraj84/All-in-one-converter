"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, FolderOpen, House, LayoutGrid, Search, UserRound } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { useAppMode } from "@/hooks/use-app-mode";
import { useUser } from "@/hooks/use-user";
import { cn } from "@/lib/utils";

/**
 * Bars for the installed app on phones and tablets, in place of the website's
 * header and footer. They're in every page but hidden by CSS (`app:`), so the
 * app never flashes the website first.
 */
export function AppTopBar() {
  const pathname = usePathname();
  const router = useRouter();
  const app = useAppMode();
  const { user } = useUser();
  const [title, setTitle] = useState("");
  const [past, setPast] = useState(false);
  const home = pathname === "/app";

  // Links to the website's front page open the app's home screen instead.
  useEffect(() => {
    if (app && pathname === "/" && !window.location.hash) router.replace("/app");
  }, [app, pathname, router]);

  // The page's heading moves into the bar once it has scrolled away.
  useEffect(() => {
    setPast(false);
    const heading = app ? document.querySelector("main h1") : null;
    setTitle(heading?.textContent ?? "");
    if (!heading) return;
    const seen = new IntersectionObserver(([entry]) => setPast(!entry.isIntersecting), { rootMargin: "-64px 0px 0px" });
    seen.observe(heading);
    return () => seen.disconnect();
  }, [app, pathname]);

  const back = () => (window.history.length > 1 ? router.back() : router.push("/app"));
  const initial = String(user?.user_metadata?.full_name || user?.email || "").trim().charAt(0).toUpperCase();

  return (
    <header
      className={cn(
        "safe-x fixed top-0 z-50 hidden h-16 items-center gap-1 border-b bg-white/95 px-2 backdrop-blur app:flex",
        past || home ? "border-border/70" : "border-transparent",
      )}
    >
      {home ? (
        <Logo className="px-2" />
      ) : (
        <button type="button" onClick={back} aria-label="Go back" className="grid h-12 w-12 shrink-0 place-items-center rounded-full active:bg-muted">
          <ChevronLeft className="h-6 w-6" />
        </button>
      )}
      <p aria-hidden className={cn("min-w-0 flex-1 truncate text-[17px] font-semibold transition-opacity duration-200", past && !home ? "opacity-100" : "opacity-0")}>
        {title}
      </p>
      {home ? (
        user ? (
          <Link href="/dashboard?tab=settings" aria-label="Your account" className="grid h-12 w-12 place-items-center">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">{initial || <UserRound className="h-4 w-4" />}</span>
          </Link>
        ) : (
          <Link href="/login" prefetch={false} className="mr-2 inline-flex h-10 items-center rounded-full bg-primary/10 px-4 text-sm font-semibold text-primary">
            Sign in
          </Link>
        )
      ) : (
        pathname !== "/tools" && (
          <Link href="/tools" aria-label="Search tools" className="grid h-12 w-12 shrink-0 place-items-center rounded-full active:bg-muted">
            <Search className="h-5 w-5" />
          </Link>
        )
      )}
    </header>
  );
}

const TABS = [
  { key: "home", label: "Home", href: "/app", icon: House },
  { key: "tools", label: "Tools", href: "/tools", icon: LayoutGrid },
  { key: "files", label: "My files", href: "/dashboard?tab=files", icon: FolderOpen },
  { key: "account", label: "Account", href: "/dashboard?tab=settings", icon: UserRound },
] as const;

function Tabs({ tab = null }: { tab?: string | null }) {
  const pathname = usePathname();
  const active = pathname === "/app" ? "home" : !pathname.startsWith("/dashboard") ? "tools" : tab === "files" || tab === "conversions" ? "files" : "account";
  return (
    <nav
      aria-label="App"
      className="app-tabs safe-x fixed bottom-0 z-40 hidden h-[var(--app-tabs)] grid-cols-4 border-t border-border bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur app:grid"
    >
      {TABS.map(({ key, label, href, icon: Icon }) => (
        <Link
          key={key}
          href={href}
          // Guests are sent from the dashboard to the sign-in page; don't download that in advance.
          prefetch={href.startsWith("/dashboard") ? false : undefined}
          aria-current={active === key ? "page" : undefined}
          className={cn("flex flex-col items-center justify-center gap-0.5 text-xs font-medium", active === key ? "text-primary" : "text-muted-foreground")}
        >
          <span className={cn("grid h-7 w-14 place-items-center rounded-full transition-colors", active === key && "bg-primary/10")}>
            <Icon className="h-[22px] w-[22px]" strokeWidth={active === key ? 2.4 : 2} />
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}

function TabsFromUrl() {
  return <Tabs tab={useSearchParams().get("tab")} />;
}

/** Bottom tabs. Suspense keeps public pages static, as the tab is read from the address. */
export function AppTabs() {
  return (
    <Suspense fallback={<Tabs />}>
      <TabsFromUrl />
    </Suspense>
  );
}
