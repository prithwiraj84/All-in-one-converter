import { SITE, SOCIAL } from "@/lib/site-config";

type Json = Record<string, unknown>;

/** Renders one or more JSON-LD blocks. Server component. */
export function JsonLd({ data }: { data: Json | Json[] }) {
  return (
    <>
      {[data].flat().map((block, i) => (
        <script
          key={i}
          type="application/ld+json"
          // "<" is escaped so no text can close the script tag.
          dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", ...block }).replace(/</g, "\\u003c") }}
        />
      ))}
    </>
  );
}

// Every page points at the same organisation and website by id.
const ORG = `${SITE.url}/#organization`;
const WEBSITE = `${SITE.url}/#website`;

export const organizationSchema = (email: string): Json => ({
  "@type": "Organization",
  "@id": ORG,
  name: SITE.name,
  alternateName: SITE.shortName,
  url: SITE.url,
  logo: { "@type": "ImageObject", url: `${SITE.url}/icon-512.png`, width: 512, height: 512 },
  description: SITE.description,
  sameAs: Object.values(SOCIAL),
  contactPoint: { "@type": "ContactPoint", contactType: "customer support", email, availableLanguage: "English" },
});

export const websiteSchema = (): Json => ({
  "@type": "WebSite",
  "@id": WEBSITE,
  name: SITE.name,
  alternateName: SITE.shortName,
  url: SITE.url,
  description: SITE.description,
  inLanguage: "en",
  publisher: { "@id": ORG },
});

/**
 * A free web tool. No `aggregateRating`: Google allows it only for reviews that
 * were really collected and are shown on the page.
 */
export const softwareAppSchema = (app: { name: string; description: string; url: string; features?: string[] }): Json => ({
  "@type": "WebApplication",
  "@id": `${app.url}#app`,
  name: app.name,
  description: app.description,
  url: app.url,
  applicationCategory: "UtilitiesApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires JavaScript",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  ...(app.features?.length ? { featureList: app.features } : {}),
  publisher: { "@id": ORG },
});

export const faqSchema = (faqs: { question: string; answer: string }[]): Json => ({
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
});

export const howToSchema = (guide: { name: string; description: string; url: string; steps: { title: string; text: string }[] }): Json => ({
  "@type": "HowTo",
  name: guide.name,
  description: guide.description,
  step: guide.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: s.title, text: s.text, url: `${guide.url}#step-${i + 1}` })),
});

export const articleSchema = ({ title, description, url, modified }: { title: string; description: string; url: string; modified: string }): Json => ({
  "@type": "Article",
  headline: title,
  description,
  mainEntityOfPage: url,
  image: `${SITE.url}${SITE.ogImage}`,
  datePublished: "2026-12-22",
  dateModified: modified,
  inLanguage: "en",
  author: { "@type": "Organization", "@id": ORG, name: SITE.name, url: SITE.url },
  publisher: { "@type": "Organization", "@id": ORG, name: SITE.name, logo: { "@type": "ImageObject", url: `${SITE.url}/icon-512.png` } },
});

export const breadcrumbSchema = (items: { name: string; url: string }[]): Json => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: item.url })),
});

/** A page that lists other pages, such as one category of tools. */
export const collectionSchema = (page: { name: string; description: string; url: string; items: { name: string; url: string }[] }): Json => ({
  "@type": "CollectionPage",
  name: page.name,
  description: page.description,
  url: page.url,
  isPartOf: { "@id": WEBSITE },
  mainEntity: {
    "@type": "ItemList",
    numberOfItems: page.items.length,
    itemListElement: page.items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, url: item.url })),
  },
});
