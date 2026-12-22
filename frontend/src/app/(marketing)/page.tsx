import { Hero } from "@/components/landing/hero";
import { StatsSection } from "@/components/landing/stats-section";
import { FeaturesSection } from "@/components/landing/features-section";
import { PopularToolsSection } from "@/components/landing/popular-tools-section";
import { HowItWorksSection } from "@/components/landing/how-it-works-section";
import { SecuritySection } from "@/components/landing/security-section";
import { PricingSection } from "@/components/landing/pricing-section";
import { GuidesSection } from "@/components/landing/guides-section";
import { FaqSection } from "@/components/landing/faq-section";
import { CtaSection } from "@/components/landing/cta-section";
import {
  JsonLd,
  softwareAppSchema,
  faqSchema,
  organizationSchema,
  websiteSchema,
} from "@/components/seo/structured-data";
import { FAQS, SITE } from "@/lib/site-config";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { fillFaqs } from "@/lib/plan-copy";
import { pageMetadata } from "@/lib/seo";
import { getSiteSettings } from "@/lib/site-settings";

// Force static rendering so the full marketing content is baked into the
// initial HTML — SEO crawlers must not receive a streamed "Loading…" shell.
export const dynamic = "force-static";

export const generateMetadata = () =>
  pageMetadata({ title: "All in one converter — Free PDF, Image & Video Tools", description: SITE.description, path: "/" });

export default async function HomePage() {
  const [plans, site] = await Promise.all([getPlanCatalog(), getSiteSettings()]);
  return (
    <>
      <JsonLd
        data={[
          organizationSchema(site.contact_email),
          websiteSchema(),
          softwareAppSchema({ name: SITE.name, description: SITE.description, url: SITE.url }),
          faqSchema(fillFaqs(FAQS, plans)),
        ]}
      />
      <Hero />
      <StatsSection />
      <FeaturesSection />
      <PopularToolsSection />
      <HowItWorksSection />
      <GuidesSection />
      <SecuritySection />
      <PricingSection />
      <FaqSection />
      <CtaSection />
    </>
  );
}
