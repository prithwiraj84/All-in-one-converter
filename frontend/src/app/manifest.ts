import type { MetadataRoute } from "next";
import { getSiteSettings, iconUrls } from "@/lib/site-settings";

/** Web app manifest — what makes the site installable ("Install app" / "Add to
 *  Home Screen"). Name, colors and icons follow Admin Panel → Site & app. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const site = await getSiteSettings();
  const icons = iconUrls(site);
  return {
    id: "/",
    name: site.site_name,
    short_name: site.short_name,
    description: site.description,
    // The app opens on its own home screen, not on the website's front page.
    start_url: "/app",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: site.background_color,
    theme_color: site.theme_color,
    categories: ["utilities", "productivity"],
    icons: [
      { src: icons.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: icons.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: icons.maskable, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Shown by Android on a long press of the app icon.
    shortcuts: [
      ["Compress PDF", "/compress-pdf"],
      ["Merge PDF", "/merge-pdf"],
      ["All tools", "/tools"],
      ["My files", "/dashboard?tab=files"],
    ].map(([name, url]) => ({ name, url, icons: [{ src: icons.icon192, sizes: "192x192" }] })),
    // Shown in the install window.
    screenshots: ["home", "tools", "tool"].map((name, i) => ({
      src: `/screenshots/${name}.jpg`,
      sizes: "1080x2160",
      type: "image/jpeg",
      form_factor: "narrow",
      label: ["Home screen with quick tools", "All tools by type", "Compress a PDF on your phone"][i],
    })),
  };
}
