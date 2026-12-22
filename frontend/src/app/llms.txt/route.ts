import { CATEGORIES } from "@/lib/categories";
import { GUIDES } from "@/lib/guides";
import { getPlanCatalog } from "@/lib/plan-catalog-server";
import { fillPlanCopy } from "@/lib/plan-copy";
import { SITE } from "@/lib/site-config";
import { getSiteSettings } from "@/lib/site-settings";
import { PLACE_LABELS, toolPlace, type Place } from "@/lib/tool-place";
import { TOOLS, toolsByCategory } from "@/lib/tools-registry";
import { absoluteUrl } from "@/lib/utils";

export const dynamic = "force-static";

/** A plain-text overview for AI assistants (https://llmstxt.org). */
export async function GET() {
  const [site, plans] = await Promise.all([getSiteSettings(), getPlanCatalog()]);
  const count = (...places: Place[]) => TOOLS.filter((t) => places.includes(toolPlace(t))).length;
  const text = `# ${site.site_name}

> A website with ${TOOLS.length} free tools to edit, convert and compress PDFs, images, video, audio and Office files. It works in any browser on phones and computers, and can be installed as an app.

## Facts

- Address: ${SITE.url}
- Price: every tool is free, with daily and file size limits. Results have no watermark. Paid plans raise the limits and remove ads.
- File size: ${fillPlanCopy("{file_limits}", plans)}
- Account: not needed to try a tool. A free sign-in is needed to download most results. The word counter, password generator and unit converter need no account.
- Privacy: ${count("browser")} tools run completely in the browser and never upload the file. ${count("first", "mixed")} do most or all of the work in the browser and use a server only when they have to, and ${count("server")} use a server. Uploads travel over an encrypted connection and are deleted automatically ${fillPlanCopy("{retention}", plans)}.
- Made for India too: exam photo and signature sizes, Aadhaar on one A4 page, GST invoices and HRA rent receipts. The website is independent and not connected to any exam body or government office.
- Text recognition reads English, Hindi, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Punjabi, Urdu, Spanish, French and German.
- Contact: ${site.contact_email}

${CATEGORIES.map(
  (c) => `## ${c.label}

${toolsByCategory(c.key)
  .map((t) => `- [${t.title}](${absoluteUrl(`/${t.slug}`)}): ${t.description} ${PLACE_LABELS[toolPlace(t)]}`)
  .join("\n")}`,
).join("\n\n")}

## Guides

${GUIDES.map((g) => `- [${g.title}](${absoluteUrl(`/guides/${g.slug}`)}): ${g.description}`).join("\n")}

## More

- [About](${absoluteUrl("/about")}): what the website is and how files are handled
- [API documentation](${absoluteUrl("/api-docs")}): endpoints, options, limits and examples
- [Privacy policy](${absoluteUrl("/privacy")})
- [Terms of service](${absoluteUrl("/terms")})
`;
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
