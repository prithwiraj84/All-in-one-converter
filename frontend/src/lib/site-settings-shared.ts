import { SITE } from "./site-config";

/** Website settings an admin edits in Admin Panel → Site & app. Stored in the
 *  Supabase `site_settings` table (public, read-only to visitors). Safe to
 *  import from client and server code. */
export interface SiteIcon {
  version: string;
  /** Folder in the public `site-assets` bucket holding every icon size. */
  base_url: string;
}

export type AnnouncementTone = "info" | "success" | "warning";

export interface Announcement {
  enabled: boolean;
  text: string;
  link: string;
  tone: AnnouncementTone;
}

export interface SiteSettings {
  site_name: string;
  short_name: string;
  tagline: string;
  description: string;
  contact_email: string;
  theme_color: string;
  background_color: string;
  icon: SiteIcon | null;
  announcement: Announcement;
  updated_at?: string | null;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  site_name: SITE.name,
  short_name: SITE.shortName,
  tagline: SITE.tagline,
  description: SITE.description,
  contact_email: SITE.email,
  theme_color: "#2563EB",
  background_color: "#ffffff",
  icon: null,
  announcement: { enabled: false, text: "", link: "", tone: "info" },
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Stored values over the defaults; anything malformed falls back. */
export function mergeSiteSettings(stored: Partial<SiteSettings> | null | undefined): SiteSettings {
  const s = stored ?? {};
  const str = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v : fallback);
  const icon =
    s.icon && typeof s.icon.base_url === "string" && s.icon.base_url.startsWith("https://") ? s.icon : null;
  const a = { ...DEFAULT_SITE_SETTINGS.announcement, ...(s.announcement ?? {}) };
  return {
    site_name: str(s.site_name, DEFAULT_SITE_SETTINGS.site_name),
    short_name: str(s.short_name, DEFAULT_SITE_SETTINGS.short_name),
    tagline: typeof s.tagline === "string" ? s.tagline : DEFAULT_SITE_SETTINGS.tagline,
    description: str(s.description, DEFAULT_SITE_SETTINGS.description),
    contact_email: str(s.contact_email, DEFAULT_SITE_SETTINGS.contact_email),
    theme_color: HEX.test(s.theme_color ?? "") ? s.theme_color! : DEFAULT_SITE_SETTINGS.theme_color,
    background_color: HEX.test(s.background_color ?? "") ? s.background_color! : DEFAULT_SITE_SETTINGS.background_color,
    icon,
    announcement: {
      enabled: Boolean(a.enabled) && Boolean(a.text?.trim()),
      text: a.text ?? "",
      link: a.link ?? "",
      tone: (["info", "success", "warning"] as const).includes(a.tone) ? a.tone : "info",
    },
    updated_at: s.updated_at ?? null,
  };
}

/** Every icon URL the site and installed app use — the uploaded set, or the
 *  built-in defaults in /public. */
export function iconUrls(settings: Pick<SiteSettings, "icon">) {
  const base = settings.icon?.base_url;
  if (!base) {
    return {
      custom: false,
      favicon: "/icon.svg",
      faviconType: "image/svg+xml",
      png32: null as string | null,
      apple: "/apple-icon.png",
      icon192: "/icon-192.png",
      icon512: "/icon-512.png",
      maskable: "/icon-512.png",
    };
  }
  return {
    custom: true,
    favicon: `${base}/favicon.ico`,
    faviconType: "image/x-icon",
    png32: `${base}/icon-32.png`,
    apple: `${base}/apple-touch-icon.png`,
    icon192: `${base}/icon-192.png`,
    icon512: `${base}/icon-512.png`,
    maskable: `${base}/icon-maskable-512.png`,
  };
}

/** Cache tag for the server-side settings fetch (revalidated after an admin saves). */
export const SITE_SETTINGS_TAG = "site-settings";
