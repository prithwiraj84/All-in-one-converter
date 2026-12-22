import type { Metadata } from "next";
import { SITE } from "./site-config";
import { getSiteSettings } from "./site-settings";
import { absoluteUrl } from "./utils";

/** When the tool pages' text last changed. Shown to search engines in the
 *  sitemap, so move it only when the content really changes. */
export const TOOLS_UPDATED = "2026-12-22";

/** Google shows about 60 characters, so the site name is added only when it fits. */
const TITLE_MAX = 60;

/**
 * Title, description, canonical address and share cards for one page.
 * Next.js replaces a parent's `openGraph` completely instead of merging it, so
 * every page has to repeat the picture and site name. This does that in one place.
 */
export async function pageMetadata({
  title,
  description,
  path,
  keywords,
  article,
  index = true,
}: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  /** For guides: the date it was last changed. */
  article?: string;
  /** False keeps the page out of search results. */
  index?: boolean;
}): Promise<Metadata> {
  const { site_name } = await getSiteSettings();
  const full = title.includes(site_name) ? title : `${title} · ${site_name}`;
  const url = absoluteUrl(path);
  const images = [{ url: SITE.ogImage, width: 1200, height: 630, alt: site_name }];
  const social = { title, description, images };
  return {
    title: { absolute: full.length <= TITLE_MAX ? full : title },
    description,
    keywords,
    alternates: { canonical: url },
    ...(index ? {} : { robots: { index: false, follow: true } }),
    openGraph: { ...social, url, siteName: site_name, locale: "en_US", ...(article ? { type: "article", modifiedTime: article } : { type: "website" }) },
    twitter: { ...social, card: "summary_large_image" },
  };
}
