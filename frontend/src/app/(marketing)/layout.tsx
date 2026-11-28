import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { AnnouncementBar } from "@/components/layout/announcement-bar";
import { getSiteSettings } from "@/lib/site-settings";

/** Shell for all public marketing + tool pages: persistent navbar and footer,
 *  plus the admin's announcement banner when one is switched on. */
export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const site = await getSiteSettings();
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1 pt-16">
        <AnnouncementBar announcement={site.announcement} />
        {children}
      </main>
      <Footer />
    </div>
  );
}
