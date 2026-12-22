import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { AnnouncementBar } from "@/components/layout/announcement-bar";
import { AppTabs, AppTopBar } from "@/components/pwa/app-bars";
import { CATEGORIES } from "@/lib/categories";
import { getSiteSettings } from "@/lib/site-settings";
import { toolsByCategory } from "@/lib/tools-registry";
import type { ToolCategory } from "@/lib/types";

const COUNTS = Object.fromEntries(CATEGORIES.map((c) => [c.key, toolsByCategory(c.key).length])) as Record<ToolCategory, number>;

/** Shell for all public pages: header and footer on the website, and bars with
 *  tabs in the installed app. Plus the admin's announcement, when it's on. */
export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const site = await getSiteSettings();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[130] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-white">
        Skip to content
      </a>
      <Navbar counts={COUNTS} />
      <AppTopBar />
      <main id="content" className="flex-1 pt-16 app:pb-[var(--app-tabs)]">
        <AnnouncementBar announcement={site.announcement} />
        {children}
      </main>
      <Footer />
      <AppTabs />
    </div>
  );
}
