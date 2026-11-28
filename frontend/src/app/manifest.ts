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
    start_url: "/",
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
    shortcuts: [
      { name: "All tools", short_name: "Tools", url: "/tools", icons: [{ src: icons.icon192, sizes: "192x192" }] },
      { name: "My dashboard", short_name: "Dashboard", url: "/dashboard", icons: [{ src: icons.icon192, sizes: "192x192" }] },
    ],
  };
}
