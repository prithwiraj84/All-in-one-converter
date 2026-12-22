import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site-config";

/** Open to every crawler, including the ones behind AI answers (ChatGPT, Claude,
 *  Perplexity, Google AI Overviews). Only private and technical paths are closed. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/api/", "/auth/"] },
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
