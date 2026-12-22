import type { MetadataRoute } from "next";
import { CATEGORY_PAGES } from "@/lib/category-pages";
import { GUIDES, GUIDES_UPDATED } from "@/lib/guides";
import { TOOLS_UPDATED } from "@/lib/seo";
import { ALL_TOOL_SLUGS } from "@/lib/tools-registry";
import { absoluteUrl } from "@/lib/utils";

/** Search engines trust `lastModified` only when it's true, so the dates come
 *  from constants that change with the content, not from the build time. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = (paths: string[], lastModified: string) => paths.map((path) => ({ url: absoluteUrl(path), lastModified }));
  return [
    ...pages(["/", "/tools", ...Object.keys(CATEGORY_PAGES).map((key) => `/tools/${key}`)], TOOLS_UPDATED),
    ...pages(ALL_TOOL_SLUGS.map((slug) => `/${slug}`), TOOLS_UPDATED),
    ...pages(["/guides", ...GUIDES.map((g) => `/guides/${g.slug}`)], GUIDES_UPDATED),
    ...pages(["/about", "/api-docs", "/privacy", "/terms"], TOOLS_UPDATED),
  ];
}
