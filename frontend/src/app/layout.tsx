import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { SITE } from "@/lib/site-config";
import { getSiteSettings, iconUrls } from "@/lib/site-settings";
import { PWA_EARLY_SCRIPT } from "@/lib/pwa-install";
import { SiteSettingsProvider } from "@/providers/site-settings-provider";
import { PlansProvider } from "@/providers/plans-provider";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { CouponCapture } from "@/components/checkout/coupon-capture";
import { ReferralCapture } from "@/components/checkout/referral-capture";
import { DropAnywhere } from "@/components/tools/drop-anywhere";
import { ThemeProvider } from "@/providers/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { NavProgress } from "@/components/shared/nav-progress";
import { ErrorReporter } from "@/components/error-reporter";
import { WelcomeOnboard } from "@/components/welcome-onboard";
import { ConsentBanner } from "@/components/ads/consent-banner";
import { AdsenseLoader } from "@/components/ads/adsense-loader";
import { FundingChoices } from "@/components/ads/funding-choices";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
  preload: false, // only used for code and keys
});

/** Name, description and icons come from Admin Panel → Site & app (falling
 *  back to the built-in values), so an admin can rebrand without a deploy. */
export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteSettings();
  const icons = iconUrls(site);
  const title = site.tagline ? `${site.site_name} — ${site.tagline}` : site.site_name;
  return {
    metadataBase: new URL(SITE.url),
    title: { default: title, template: `%s · ${site.site_name}` },
    description: site.description,
    applicationName: site.site_name,
    keywords: [
      "file converter",
      "pdf tools",
      "merge pdf",
      "compress pdf",
      "image converter",
      "video converter",
      "ocr",
      "online file tools",
    ],
    authors: [{ name: site.site_name }],
    creator: site.site_name,
    icons: {
      icon: [
        { url: icons.favicon, type: icons.faviconType, sizes: "any" },
        ...(icons.png32 ? [{ url: icons.png32, type: "image/png", sizes: "32x32" }] : []),
      ],
      apple: [{ url: icons.apple, sizes: "180x180", type: "image/png" }],
    },
    appleWebApp: { capable: true, title: site.short_name, statusBarStyle: "default" },
    openGraph: {
      type: "website",
      locale: "en_US",
      url: SITE.url,
      siteName: site.site_name,
      title,
      description: site.description,
      images: [{ url: SITE.ogImage, width: 1200, height: 630, alt: site.site_name }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: site.description,
      images: [SITE.ogImage],
    },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
    // Codes from Google Search Console and Bing Webmaster Tools (both optional).
    verification: {
      google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
      other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
    },
  };
}

export const viewport: Viewport = {
  // One colour: the site is always light, whatever the phone's own theme is.
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [site, plans] = await Promise.all([getSiteSettings(), getPlanCatalog()]);
  return (
    <html
      lang="en"
      className={`light ${inter.variable} ${jetbrains.variable}`}
      style={{ colorScheme: "light" }}
      suppressHydrationWarning
    >
      <head>
        {/* Catch the browser's "install app" event before React loads. */}
        <script dangerouslySetInnerHTML={{ __html: PWA_EARLY_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-background font-sans antialiased">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} forcedTheme="light">
          <SiteSettingsProvider value={site}>
            <PlansProvider value={plans}>
              <NavProgress />
              <ErrorReporter />
              <WelcomeOnboard />
              <FundingChoices />
              <AdsenseLoader />
              {children}
              <Toaster />
              <ConsentBanner />
              <PwaRegister />
              <CouponCapture />
              <ReferralCapture />
              <DropAnywhere />
            </PlansProvider>
          </SiteSettingsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
