import Link from "next/link";
import { Github, Twitter } from "lucide-react";
import { SOCIAL, FOOTER_SECTIONS } from "@/lib/site-config";
import { getSiteSettings } from "@/lib/site-settings";
import { Logo } from "@/components/shared/logo";
import { Container } from "@/components/shared/container";
import { InstallAppButton } from "@/components/pwa/install-app-button";

export async function Footer() {
  const site = await getSiteSettings();
  const sections = FOOTER_SECTIONS.map((section) => ({
    ...section,
    links: section.links.map((link) =>
      link.href.startsWith("mailto:") ? { ...link, href: `mailto:${site.contact_email}` } : link,
    ),
  }));
  return (
    <footer className="app:hidden border-t border-border bg-surface">
      <Container size="wide" className="py-10 sm:py-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-[1.4fr_repeat(4,1fr)] lg:gap-12">
          <div className="col-span-2 space-y-4 lg:col-span-1">
            <Logo />
            <p className="max-w-xs text-sm text-muted-foreground">{site.tagline}</p>
            <div className="flex gap-2">
              {[
                { icon: Twitter, href: SOCIAL.twitter, label: "Twitter" },
                { icon: Github, href: SOCIAL.github, label: "GitHub" },
              ].map(({ icon: Icon, href, label }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${site.site_name} on ${label}`}
                  className="grid h-11 w-11 place-items-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                >
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
          </div>

          {sections.map((section) => (
            <div key={section.title}>
              {/* Not a heading — navigation labels (keeps the page's heading count lean). */}
              <p className="text-sm font-semibold text-foreground">{section.title}</p>
              <ul className="mt-2 lg:mt-4">
                {section.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      prefetch={link.href === "/dashboard" ? false : undefined}
                      className="inline-flex min-h-10 min-w-10 items-center text-sm text-muted-foreground transition-colors hover:text-primary lg:min-h-8"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-4 border-t border-border pt-6 sm:flex-row sm:pt-8">
          <p className="text-sm text-muted-foreground">
            © {new Date().getFullYear()} {site.site_name}. All rights reserved.
          </p>
          <InstallAppButton />
        </div>
      </Container>
    </footer>
  );
}
